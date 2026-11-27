CREATE OR REPLACE FUNCTION public.is_community_member(_user_id text, _community_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user_id IS NOT NULL AND (
    EXISTS (
      SELECT 1 FROM public.community_members cm
      WHERE cm.community_id = _community_id AND cm.user_id = _user_id
    )
    OR EXISTS (
      SELECT 1 FROM public.communities c
      WHERE c.id = _community_id AND c.admin_user_id = _user_id
    )
  );
$$;

REVOKE ALL ON FUNCTION public.is_community_member(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_community_member(text, uuid) TO authenticated, service_role;

DROP POLICY IF EXISTS "cm public read" ON public.community_members;

CREATE POLICY "cm member read"
ON public.community_members
FOR SELECT
TO authenticated
USING (
  user_id = public.clerk_user_id()
  OR public.is_community_member(public.clerk_user_id(), community_id)
);

REVOKE SELECT ON public.community_members FROM anon;