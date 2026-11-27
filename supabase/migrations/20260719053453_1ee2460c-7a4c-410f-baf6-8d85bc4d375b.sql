
CREATE OR REPLACE FUNCTION public.search_institutions(
  q text, p_state_id uuid DEFAULT NULL, p_type_key text DEFAULT NULL, p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid, name text, short_name text, aliases text[], logo_url text,
  city_name text, state_name text, type_key text, score real
)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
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
    AND (p_state_id IS NULL OR i.state_id = p_state_id)
    AND (p_type_key IS NULL OR t.key = p_type_key)
    AND (
      coalesce(q,'') = ''
      OR i.search_text % lower(q)
      OR i.search_text ILIKE '%' || lower(q) || '%'
    )
  ORDER BY 9 DESC, i.popularity DESC, i.name ASC
  LIMIT p_limit;
$$;

CREATE OR REPLACE FUNCTION public.search_companies(
  q text, p_limit integer DEFAULT 20
)
RETURNS TABLE (id uuid, name text, aliases text[], logo_url text, industry text, website text, score real)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$
  SELECT c.id, c.name, c.aliases, c.logo_url, c.industry, c.website,
    GREATEST(
      similarity(c.search_text, lower(coalesce(q,''))),
      CASE WHEN c.search_text ILIKE lower(coalesce(q,'')) || '%' THEN 1.0 ELSE 0 END,
      CASE WHEN c.search_text ILIKE '%' || lower(coalesce(q,'')) || '%' THEN 0.5 ELSE 0 END
    )::real
  FROM public.companies c
  WHERE c.status = 'active'
    AND (coalesce(q,'') = '' OR c.search_text % lower(q) OR c.search_text ILIKE '%' || lower(q) || '%')
  ORDER BY 7 DESC, c.popularity DESC, c.name ASC
  LIMIT p_limit;
$$;
