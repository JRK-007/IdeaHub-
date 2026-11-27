
CREATE OR REPLACE FUNCTION public.has_role(_user_id text, _role app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  );
$$;

CREATE OR REPLACE FUNCTION public.has_community_role(_user_id text, _community_id uuid, _min_role text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.community_members cm
    WHERE cm.user_id = _user_id
      AND cm.community_id = _community_id
      AND public.community_role_rank(cm.role) >= public.community_role_rank(_min_role)
  )
  OR EXISTS (
    SELECT 1
    FROM public.communities c
    WHERE c.id = _community_id
      AND c.admin_user_id = _user_id
  );
$$;
