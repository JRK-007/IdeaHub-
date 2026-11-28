-- Let a community's creator add themselves as its admin, and repair
-- communities that were created without their admin member row.
BEGIN;

DROP POLICY IF EXISTS "cm creator admin insert" ON public.community_members;
CREATE POLICY "cm creator admin insert" ON public.community_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND role = 'admin'
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (
      SELECT 1 FROM public.communities c
      WHERE c.id = community_members.community_id
        AND c.admin_user_id = public.clerk_user_id()
    )
  );

INSERT INTO public.community_members (community_id, user_id, role)
SELECT c.id, c.admin_user_id, 'admin'
FROM public.communities c
JOIN public.profiles p ON p.user_id = c.admin_user_id
ON CONFLICT (community_id, user_id) DO UPDATE SET role = 'admin';

-- Institution search: do not hide entries that have no state/type recorded yet.
CREATE OR REPLACE FUNCTION public.search_institutions(q text, p_state_id uuid DEFAULT NULL::uuid, p_type_key text DEFAULT NULL::text, p_limit integer DEFAULT 20)
 RETURNS TABLE(id uuid, name text, short_name text, aliases text[], logo_url text, city_name text, state_name text, type_key text, score real)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  SELECT
    i.id, i.name, i.short_name, i.aliases, i.logo_url,
    c.name, s.name, t.key,
    GREATEST(
      similarity(i.search_text, lower(coalesce(q,''))),
      CASE WHEN i.search_text ILIKE lower(coalesce(q,'')) || '%' THEN 1.0 ELSE 0 END,
      CASE WHEN i.search_text ILIKE '%' || lower(coalesce(q,'')) || '%' THEN 0.5 ELSE 0 END
    )::real
  FROM public.institutions i
  LEFT JOIN public.cities c ON c.id = i.city_id
  LEFT JOIN public.states s ON s.id = i.state_id
  LEFT JOIN public.institution_types t ON t.id = i.type_id
  WHERE i.status = 'active'
    AND (p_state_id IS NULL OR i.state_id = p_state_id OR i.state_id IS NULL)
    AND (p_type_key IS NULL OR t.key = p_type_key OR i.type_id IS NULL)
    AND (
      coalesce(q,'') = ''
      OR i.search_text % lower(q)
      OR i.search_text ILIKE '%' || lower(q) || '%'
    )
  ORDER BY 9 DESC, i.popularity DESC, i.name ASC
  LIMIT p_limit;
$function$;

COMMIT;
