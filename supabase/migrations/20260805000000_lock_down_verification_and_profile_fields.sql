-- =========================================================================
-- Lock down verification & profile identity/verification columns
-- 1. Revoke client INSERT/UPDATE/DELETE on public.user_verifications (owner may read).
-- 2. Prevent anon and authenticated from inserting/changing profiles.email,
--    profiles.email_verified, profiles.phone_verified, profiles.resume_verified
--    via BOTH column-level privileges AND a BEFORE INSERT/UPDATE trigger.
-- 3. Guarantee profiles.user_type changes immediately recompute portal_access
--    and cannot grant elevated access without a matching verified email domain.
-- =========================================================================

-- 1. USER VERIFICATIONS ---------------------------------------------------
DROP POLICY IF EXISTS "user_verif owner write" ON public.user_verifications;

REVOKE ALL ON public.user_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_verifications TO authenticated;
GRANT ALL ON public.user_verifications TO service_role;

DROP POLICY IF EXISTS "user_verif owner read" ON public.user_verifications;
CREATE POLICY "user_verif owner read" ON public.user_verifications
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

-- 2. PROFILES COLUMN PRIVILEGES & TRIGGER GUARD ---------------------------
REVOKE ALL ON public.profiles FROM PUBLIC, anon, authenticated;

-- Authenticated owners may read/delete their own row (enforced by RLS).
GRANT SELECT, DELETE ON public.profiles TO authenticated;

-- Authenticated owners may ONLY insert/update non-verification profile fields.
-- Excluded: id, created_at, updated_at, email, email_verified, phone_verified, resume_verified.
GRANT INSERT (
  user_id,
  display_name,
  avatar_url,
  background,
  expertise,
  resume_url,
  about_me,
  cover_url,
  social_links,
  professional_links,
  experience,
  education,
  user_type,
  country_id,
  state_id,
  district_id,
  city_id,
  phone,
  onboarding_step,
  onboarding_completed_at
) ON public.profiles TO authenticated;

GRANT UPDATE (
  user_id,
  display_name,
  avatar_url,
  background,
  expertise,
  resume_url,
  about_me,
  cover_url,
  social_links,
  professional_links,
  experience,
  education,
  user_type,
  country_id,
  state_id,
  district_id,
  city_id,
  phone,
  onboarding_step,
  onboarding_completed_at
) ON public.profiles TO authenticated;

GRANT ALL ON public.profiles TO service_role;

CREATE OR REPLACE FUNCTION public.guard_profiles_verification_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    IF TG_OP = 'INSERT' THEN
      IF NEW.email IS NOT NULL
         OR COALESCE(NEW.email_verified, false) IS TRUE
         OR COALESCE(NEW.phone_verified, false) IS TRUE
         OR COALESCE(NEW.resume_verified, false) IS TRUE THEN
        RAISE EXCEPTION 'Protected email and verification fields may only be set by server-side verification'
          USING ERRCODE = '42501';
      END IF;
      NEW.email := NULL;
      NEW.email_verified := false;
      NEW.phone_verified := false;
      NEW.resume_verified := false;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.user_id IS DISTINCT FROM OLD.user_id THEN
        RAISE EXCEPTION 'user_id cannot be modified'
          USING ERRCODE = '42501';
      END IF;
      IF NEW.email IS DISTINCT FROM OLD.email
         OR NEW.email_verified IS DISTINCT FROM OLD.email_verified
         OR NEW.phone_verified IS DISTINCT FROM OLD.phone_verified
         OR NEW.resume_verified IS DISTINCT FROM OLD.resume_verified THEN
        RAISE EXCEPTION 'Protected email and verification fields may only be modified by server-side verification'
          USING ERRCODE = '42501';
      END IF;
      -- Invalidate resume/phone verification automatically when client replaces them
      IF NEW.resume_url IS DISTINCT FROM OLD.resume_url THEN
        NEW.resume_verified := false;
      END IF;
      IF NEW.phone IS DISTINCT FROM OLD.phone THEN
        NEW.phone_verified := false;
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_guard_profiles_verification_fields ON public.profiles;
CREATE TRIGGER trg_guard_profiles_verification_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.guard_profiles_verification_fields();

-- 3. PORTAL ACCESS & TRUSTED DOMAIN HARDENING -----------------------------
REVOKE ALL ON public.portal_access FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.portal_access TO authenticated;
GRANT ALL ON public.portal_access TO service_role;

REVOKE ALL ON public.trusted_email_domains FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.trusted_email_domains TO authenticated;
GRANT ALL ON public.trusted_email_domains TO service_role;

-- Internal/service_role helper that enforces strict dot-boundary domain matching
-- and requires email_verified = true AND a matching user_type to grant elevated access.
CREATE OR REPLACE FUNCTION public.refresh_portal_access_for_user(p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_domain text;
  v_rule public.trusted_email_domains%ROWTYPE;
  v_portal text;
  v_elevated boolean := false;
  v_reason text;
  v_source text := 'self_declared';
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not signed in');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE user_id = p_user_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Profile not found');
  END IF;

  v_portal := public.portal_for_user_type(v_profile.user_type);
  v_domain := lower(nullif(split_part(coalesce(v_profile.email, ''), '@', 2), ''));

  IF v_profile.email_verified IS NOT TRUE THEN
    v_reason := 'Verify your email address to unlock your full portal.';
    v_domain := NULL;
  ELSIF v_domain IS NULL THEN
    v_reason := 'No email address on file.';
  ELSE
    SELECT * INTO v_rule
    FROM public.trusted_email_domains t
    WHERE t.active
      AND (
        (
          t.is_suffix AND (
            v_domain = ltrim(lower(t.domain), '.')
            OR right(v_domain, length(ltrim(lower(t.domain), '.')) + 1) = '.' || ltrim(lower(t.domain), '.')
          )
        )
        OR (NOT t.is_suffix AND lower(t.domain) = v_domain)
      )
    ORDER BY t.is_suffix ASC, length(t.domain) DESC
    LIMIT 1;

    IF FOUND THEN
      IF v_profile.user_type IS NOT NULL
         AND (
           cardinality(v_rule.grants_user_types) = 0
           OR v_profile.user_type = ANY (v_rule.grants_user_types)
         ) THEN
        v_elevated := true;
        v_source := 'verified_domain';
        v_reason := 'Verified via ' || v_domain;
      ELSE
        v_reason := 'Your email domain does not match the selected member type.';
      END IF;
    ELSE
      v_reason := 'Use your institution or work email to unlock elevated features.';
    END IF;
  END IF;

  INSERT INTO public.portal_access AS pa
    (user_id, portal, elevated, verified_domain, domain_kind, institution_id, company_id, source, reason)
  VALUES
    (p_user_id, v_portal, v_elevated,
     CASE WHEN v_elevated THEN v_domain ELSE NULL END,
     CASE WHEN v_elevated THEN v_rule.kind ELSE NULL END,
     CASE WHEN v_elevated THEN v_rule.institution_id ELSE NULL END,
     CASE WHEN v_elevated THEN v_rule.company_id ELSE NULL END,
     v_source, v_reason)
  ON CONFLICT (user_id) DO UPDATE SET
    portal = EXCLUDED.portal,
    elevated = EXCLUDED.elevated,
    verified_domain = EXCLUDED.verified_domain,
    domain_kind = EXCLUDED.domain_kind,
    institution_id = EXCLUDED.institution_id,
    company_id = EXCLUDED.company_id,
    source = EXCLUDED.source,
    reason = EXCLUDED.reason,
    updated_at = now();

  RETURN jsonb_build_object(
    'success', true,
    'portal', v_portal,
    'elevated', v_elevated,
    'verified_domain', CASE WHEN v_elevated THEN v_domain ELSE NULL END,
    'source', v_source,
    'reason', v_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_portal_access_for_user(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.refresh_portal_access_for_user(text) TO service_role;

-- Public RPC: authenticated callers can only refresh their own user_id;
-- service_role server code (e.g. sync-verification) may pass p_user_id.
DROP FUNCTION IF EXISTS public.refresh_portal_access();

CREATE OR REPLACE FUNCTION public.refresh_portal_access(p_user_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid text;
BEGIN
  IF current_user IN ('anon', 'authenticated') THEN
    v_uid := public.clerk_user_id();
    IF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_uid THEN
      RAISE EXCEPTION 'Cannot refresh portal access for another user'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    v_uid := COALESCE(NULLIF(trim(p_user_id), ''), public.clerk_user_id());
  END IF;

  RETURN public.refresh_portal_access_for_user(v_uid);
END;
$$;

REVOKE ALL ON FUNCTION public.refresh_portal_access(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_portal_access(text) TO authenticated, service_role;

-- Automatically recompute portal_access whenever user_type, email, or email_verified changes
-- so changing user_type can never preserve stale elevated access.
CREATE OR REPLACE FUNCTION public.sync_portal_access_on_profile_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM public.refresh_portal_access_for_user(NEW.user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sync_portal_access ON public.profiles;
CREATE TRIGGER trg_profiles_sync_portal_access
  AFTER INSERT OR UPDATE OF user_type, email, email_verified ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_portal_access_on_profile_change();

-- Reconcile existing portal_access rows with the tightened domain & user_type rules
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN SELECT user_id FROM public.profiles LOOP
    PERFORM public.refresh_portal_access_for_user(r.user_id);
  END LOOP;
END $$;
