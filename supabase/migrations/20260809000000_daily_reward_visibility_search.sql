BEGIN;

-- 1. Daily reward: one transaction that records the claim and credits the coins.
CREATE OR REPLACE FUNCTION public.claim_daily_reward(p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_coins public.user_coins%ROWTYPE;
  v_first boolean;
  v_amount numeric;
  v_key text;
  v_award jsonb;
  v_streak integer;
BEGIN
  INSERT INTO public.user_coins (user_id, total_coins)
    VALUES (p_user_id, 0) ON CONFLICT (user_id) DO NOTHING;
  -- The row lock makes simultaneous claims wait for each other.
  SELECT * INTO v_coins FROM public.user_coins WHERE user_id = p_user_id FOR UPDATE;

  IF EXISTS (SELECT 1 FROM public.daily_rewards
             WHERE user_id = p_user_id AND claimed_date = v_today) THEN
    RETURN jsonb_build_object('success', false, 'already_claimed', true,
      'coins', v_coins.total_coins, 'streak', v_coins.streak);
  END IF;

  v_first := NOT EXISTS (SELECT 1 FROM public.reward_claims
                         WHERE user_id = p_user_id AND reward_key = 'first_login')
         AND NOT EXISTS (SELECT 1 FROM public.daily_rewards WHERE user_id = p_user_id);
  v_amount := CASE WHEN v_first THEN 150 ELSE 5 END;
  v_key := CASE WHEN v_first THEN 'first_login' ELSE 'daily_login' END;
  v_streak := CASE WHEN v_coins.last_claim_date = v_today - 1
                   THEN v_coins.streak + 1 ELSE 1 END;

  INSERT INTO public.daily_rewards (user_id, claimed_date, coins_earned)
    VALUES (p_user_id, v_today, v_amount);

  v_award := public.award_coins(p_user_id, v_amount, 'reward', v_key);
  IF (v_award->>'success')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'coin award failed';
  END IF;

  IF v_first THEN
    INSERT INTO public.reward_claims (user_id, reward_key, transaction_id)
      VALUES (p_user_id, 'first_login', (v_award->>'transaction_id')::uuid)
      ON CONFLICT (user_id, reward_key) DO NOTHING;
  END IF;

  UPDATE public.user_coins SET streak = v_streak, last_claim_date = v_today
    WHERE user_id = p_user_id;

  RETURN jsonb_build_object('success', true, 'coins', v_award->'balance',
    'streak', v_streak, 'coins_earned', v_amount, 'first_login', v_first);
END;
$$;
REVOKE ALL ON FUNCTION public.claim_daily_reward(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_daily_reward(text) TO service_role;

-- 2. Repair claims made earlier: mark the welcome bonus as used and bring the
--    history in line with the saved balance. No coins are added.
INSERT INTO public.reward_claims (user_id, reward_key)
SELECT DISTINCT user_id, 'first_login' FROM public.daily_rewards
ON CONFLICT (user_id, reward_key) DO NOTHING;

INSERT INTO public.coin_transactions (user_id, amount, type, balance_after, notes)
SELECT u.user_id, u.total_coins - COALESCE(t.balance_after, 0), 'adjustment',
       u.total_coins, 'Balance repair for earlier daily claims'
FROM public.user_coins u
LEFT JOIN LATERAL (
  SELECT balance_after FROM public.coin_transactions c
  WHERE c.user_id = u.user_id ORDER BY created_at DESC LIMIT 1
) t ON true
WHERE u.total_coins <> COALESCE(t.balance_after, 0);

-- 3. Each person chooses what other signed-in members can see.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS visibility jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_visibility_object;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_visibility_object
  CHECK (jsonb_typeof(visibility) = 'object');
GRANT INSERT (visibility), UPDATE (visibility) ON public.profiles TO authenticated;

-- A section is shown unless switched off. Location is hidden unless switched on.
-- Email, phone and the resume file are never part of this view.
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  p.user_id,
  p.display_name,
  p.avatar_url,
  CASE WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.about_me END AS about_me,
  CASE WHEN COALESCE(p.visibility->'expertise', 'true') = 'true' THEN p.expertise END AS expertise,
  CASE WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.background END AS background,
  CASE WHEN COALESCE(p.visibility->'education', 'true') = 'true' THEN p.education END AS education,
  CASE WHEN COALESCE(p.visibility->'experience', 'true') = 'true' THEN p.experience END AS experience,
  CASE WHEN COALESCE(p.visibility->'professional_links', 'true') = 'true'
       THEN p.professional_links END AS professional_links,
  CASE WHEN COALESCE(p.visibility->'social_links', 'true') = 'true'
       THEN p.social_links END AS social_links,
  CASE WHEN p.visibility->'location' = 'true' THEN (
    SELECT concat_ws(', ', ci.name, d.name, s.name, co.name)
    FROM (SELECT 1) one
    LEFT JOIN public.cities ci ON ci.id = p.city_id
    LEFT JOIN public.districts d ON d.id = p.district_id
    LEFT JOIN public.states s ON s.id = p.state_id
    LEFT JOIN public.countries co ON co.id = p.country_id
  ) END AS location
FROM public.profiles p
WHERE NOT public.is_blocked_between(public.clerk_user_id(), p.user_id);
REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated, service_role;

-- 4. Institution search: every word typed must match, so "psg coimbatore" works.
CREATE OR REPLACE FUNCTION public.search_institutions(
  q text, p_state_id uuid DEFAULT NULL, p_type_key text DEFAULT NULL, p_limit integer DEFAULT 20)
RETURNS TABLE(id uuid, name text, short_name text, aliases text[], logo_url text,
              city_name text, state_name text, type_key text, score real)
LANGUAGE sql STABLE SET search_path TO 'public'
AS $$
  WITH input AS (
    SELECT lower(btrim(coalesce(q, ''))) AS term
  )
  SELECT i.id, i.name, i.short_name, i.aliases, i.logo_url, c.name, s.name, t.key,
    (CASE WHEN lower(i.name) LIKE input.term || '%' THEN 2
          WHEN i.search_text LIKE '%' || input.term || '%' THEN 1
          ELSE 0 END + similarity(i.search_text, input.term))::real
  FROM input
  CROSS JOIN public.institutions i
  LEFT JOIN public.cities c ON c.id = i.city_id
  LEFT JOIN public.states s ON s.id = i.state_id
  LEFT JOIN public.institution_types t ON t.id = i.type_id
  WHERE i.status = 'active'
    AND (p_state_id IS NULL OR i.state_id = p_state_id OR i.state_id IS NULL)
    AND (p_type_key IS NULL OR t.key = p_type_key OR i.type_id IS NULL)
    AND NOT EXISTS (
      SELECT 1 FROM unnest(regexp_split_to_array(input.term, '\s+')) AS word
      WHERE strpos(i.search_text, word) = 0)
  ORDER BY 9 DESC, i.popularity DESC, i.name
  LIMIT p_limit;
$$;

NOTIFY pgrst, 'reload schema';
COMMIT;
