-- Members may add their own interest category; badges can be shown on public profiles.
BEGIN;

ALTER TABLE public.interest_categories ADD COLUMN IF NOT EXISTS created_by text;

CREATE OR REPLACE FUNCTION public.add_interest_category(p_name text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user text := public.clerk_user_id();
  v_name text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
  v_id uuid;
BEGIN
  IF v_user IS NULL OR v_user = '' THEN
    RAISE EXCEPTION 'Sign in to add a category.' USING ERRCODE = '42501';
  END IF;
  IF public.is_user_suspended(v_user) THEN
    RAISE EXCEPTION 'Your account cannot add categories right now.' USING ERRCODE = '42501';
  END IF;
  IF length(v_name) < 2 OR length(v_name) > 40
     OR v_name !~ '^[A-Za-z0-9][A-Za-z0-9 &+#./()-]*$'
     OR v_name !~ '[A-Za-z]'
     OR lower(v_name) ~ '(.)\1\1' THEN
    RAISE EXCEPTION 'Use a real category name of 2 to 40 letters, e.g. Robotics.' USING ERRCODE = '23514';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('interest_category:' || v_user));
  SELECT id INTO v_id FROM public.interest_categories WHERE lower(name) = lower(v_name) LIMIT 1;
  IF v_id IS NOT NULL THEN RETURN v_id; END IF;

  IF (SELECT count(*) FROM public.interest_categories WHERE created_by = v_user) >= 5 THEN
    RAISE EXCEPTION 'You can add up to 5 categories.' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.interest_categories (name, created_by) VALUES (v_name, v_user)
  ON CONFLICT (name) DO NOTHING
  RETURNING id INTO v_id;
  IF v_id IS NULL THEN
    SELECT id INTO v_id FROM public.interest_categories WHERE name = v_name;
  END IF;
  RETURN v_id;
END $$;
REVOKE ALL ON FUNCTION public.add_interest_category(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_interest_category(text) TO authenticated, service_role;

CREATE OR REPLACE VIEW public.public_badges AS
SELECT b.user_id, b.badge_key, b.awarded_at
FROM public.user_badges b
JOIN public.profiles p ON p.user_id = b.user_id
WHERE COALESCE(p.visibility->'badges', 'true') = 'true'
  AND NOT public.is_blocked_between(public.clerk_user_id(), b.user_id);
REVOKE ALL ON public.public_badges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_badges TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
