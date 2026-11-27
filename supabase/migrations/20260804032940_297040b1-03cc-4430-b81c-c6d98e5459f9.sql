CREATE TABLE IF NOT EXISTS public.trusted_email_domains (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  domain text NOT NULL,
  is_suffix boolean NOT NULL DEFAULT false,
  kind text NOT NULL DEFAULT 'academic' CHECK (kind IN ('academic','company','organization','government')),
  grants_user_types user_type[] NOT NULL DEFAULT '{}',
  institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS trusted_email_domains_domain_key ON public.trusted_email_domains (lower(domain));

GRANT SELECT ON public.trusted_email_domains TO authenticated;
GRANT ALL ON public.trusted_email_domains TO service_role;
ALTER TABLE public.trusted_email_domains ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "ted read" ON public.trusted_email_domains;
CREATE POLICY "ted read" ON public.trusted_email_domains
  FOR SELECT TO authenticated USING (active);

DROP TRIGGER IF EXISTS trg_ted_updated ON public.trusted_email_domains;
CREATE TRIGGER trg_ted_updated BEFORE UPDATE ON public.trusted_email_domains
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE IF NOT EXISTS public.portal_access (
  user_id text PRIMARY KEY,
  portal text NOT NULL DEFAULT 'explorer',
  elevated boolean NOT NULL DEFAULT false,
  verified_domain text,
  domain_kind text,
  institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  source text NOT NULL DEFAULT 'self_declared',
  reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.portal_access TO authenticated;
GRANT ALL ON public.portal_access TO service_role;
ALTER TABLE public.portal_access ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "portal_access self read" ON public.portal_access;
CREATE POLICY "portal_access self read" ON public.portal_access
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());

DROP TRIGGER IF EXISTS trg_portal_access_updated ON public.portal_access;
CREATE TRIGGER trg_portal_access_updated BEFORE UPDATE ON public.portal_access
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.portal_for_user_type(_t user_type)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT CASE _t
    WHEN 'faculty' THEN 'faculty'
    WHEN 'research_scholar' THEN 'research'
    WHEN 'college_student' THEN 'college'
    WHEN 'school_student' THEN 'school'
    WHEN 'professional' THEN 'professional'
    WHEN 'industry_mentor' THEN 'mentor'
    WHEN 'recruiter' THEN 'recruiter'
    WHEN 'startup_founder' THEN 'founder'
    WHEN 'institution' THEN 'institution'
    WHEN 'organization' THEN 'organization'
    ELSE 'explorer'
  END;
$$;

CREATE OR REPLACE FUNCTION public.refresh_portal_access()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_profile public.profiles%ROWTYPE;
  v_domain text;
  v_rule public.trusted_email_domains%ROWTYPE;
  v_portal text;
  v_elevated boolean := false;
  v_reason text;
  v_source text := 'self_declared';
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not signed in');
  END IF;

  SELECT * INTO v_profile FROM public.profiles WHERE user_id = v_uid;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Profile not found');
  END IF;

  v_portal := public.portal_for_user_type(v_profile.user_type);
  v_domain := lower(nullif(split_part(coalesce(v_profile.email,''), '@', 2), ''));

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
        (t.is_suffix AND v_domain LIKE '%' || lower(t.domain))
        OR (NOT t.is_suffix AND lower(t.domain) = v_domain)
      )
    ORDER BY t.is_suffix ASC, length(t.domain) DESC
    LIMIT 1;

    IF FOUND THEN
      IF cardinality(v_rule.grants_user_types) = 0
         OR v_profile.user_type = ANY (v_rule.grants_user_types) THEN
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
    (v_uid, v_portal, v_elevated,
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

REVOKE ALL ON FUNCTION public.refresh_portal_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.refresh_portal_access() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.my_portal_access()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT to_jsonb(pa) FROM public.portal_access pa WHERE pa.user_id = public.clerk_user_id();
$$;

REVOKE ALL ON FUNCTION public.my_portal_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_portal_access() TO authenticated, service_role;

INSERT INTO public.trusted_email_domains (domain, is_suffix, kind, grants_user_types) VALUES
  ('.edu', true, 'academic', '{faculty,research_scholar,college_student,institution}'),
  ('.edu.in', true, 'academic', '{faculty,research_scholar,college_student,institution}'),
  ('.ac.in', true, 'academic', '{faculty,research_scholar,college_student,institution}'),
  ('.ac.uk', true, 'academic', '{faculty,research_scholar,college_student,institution}'),
  ('.edu.au', true, 'academic', '{faculty,research_scholar,college_student,institution}'),
  ('.sch.in', true, 'academic', '{school_student,faculty,institution}'),
  ('.gov.in', true, 'government', '{professional,organization,institution}'),
  ('.res.in', true, 'academic', '{research_scholar,faculty}')
ON CONFLICT DO NOTHING;