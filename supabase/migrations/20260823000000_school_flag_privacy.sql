-- A member may only learn their own school-student flag (admins: anyone).
-- Stops signed-in users from checking which other accounts belong to school students.
BEGIN;

CREATE OR REPLACE FUNCTION public.is_school_student(_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user_id IS NOT NULL
    AND (
      _user_id = public.clerk_user_id()
      OR public.has_role(public.clerk_user_id(), 'admin')
    )
    AND (
      EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = _user_id AND p.user_type = 'school_student')
      OR EXISTS (SELECT 1 FROM public.portal_access pa WHERE pa.user_id = _user_id AND pa.portal = 'school')
    );
$$;

REVOKE ALL ON FUNCTION public.is_school_student(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_school_student(text) TO authenticated, service_role;

COMMIT;
