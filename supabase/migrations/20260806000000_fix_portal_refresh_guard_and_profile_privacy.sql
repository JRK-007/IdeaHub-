-- 1. Guard trigger must run as the caller, otherwise current_user is the
--    function owner and none of its checks ever fire.
ALTER FUNCTION public.guard_profiles_verification_fields() SECURITY INVOKER;

-- 2. Only server code (service_role) may refresh another user's portal access.
--    current_setting('role') keeps the caller's role inside SECURITY DEFINER.
CREATE OR REPLACE FUNCTION public.refresh_portal_access(p_user_id text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
BEGIN
  IF current_setting('role', true) = 'service_role' THEN
    v_uid := COALESCE(NULLIF(trim(p_user_id), ''), v_uid);
  ELSIF p_user_id IS NOT NULL AND p_user_id IS DISTINCT FROM v_uid THEN
    RAISE EXCEPTION 'Cannot refresh portal access for another user'
      USING ERRCODE = '42501';
  END IF;
  RETURN public.refresh_portal_access_for_user(v_uid);
END;
$$;

-- 3. Full profile rows (email, phone, resume) are private to the owner/admin.
DROP POLICY IF EXISTS "profiles public read" ON public.profiles;
DROP POLICY IF EXISTS "profiles admin read" ON public.profiles;
CREATE POLICY "profiles admin read" ON public.profiles
  FOR SELECT TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'));

-- Other members see only name and picture.
CREATE OR REPLACE VIEW public.public_profiles AS
  SELECT user_id, display_name, avatar_url
  FROM public.profiles
  WHERE NOT public.is_blocked_between(public.clerk_user_id(), user_id);

REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
