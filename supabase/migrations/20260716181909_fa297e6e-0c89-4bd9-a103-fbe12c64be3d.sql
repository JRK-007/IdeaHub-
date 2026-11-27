
-- =========================================================
-- 1. PROFILES: resume support
-- =========================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS resume_url TEXT,
  ADD COLUMN IF NOT EXISTS resume_verified BOOLEAN NOT NULL DEFAULT false;

-- =========================================================
-- 2. COMMUNITY POSTS: media attachments
-- =========================================================
ALTER TABLE public.community_posts
  ADD COLUMN IF NOT EXISTS media JSONB NOT NULL DEFAULT '[]'::jsonb;
-- media entries expected shape: [{ url, type: 'image'|'video', width?, height?, size?, mime? }]

-- =========================================================
-- 3. ROLES
-- =========================================================
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'moderator', 'user');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.community_role AS ENUM ('admin', 'moderator', 'contributor', 'follower');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  role public.app_role NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
CREATE POLICY "Users can view their own roles"
  ON public.user_roles FOR SELECT
  TO authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_user_roles_user ON public.user_roles(user_id);

-- Allow both community_role values and legacy 'member' in community_members.role
ALTER TABLE public.community_members
  DROP CONSTRAINT IF EXISTS community_members_role_check;
ALTER TABLE public.community_members
  ADD CONSTRAINT community_members_role_check
  CHECK (role IN ('admin','moderator','contributor','follower','member'));

-- Global role checker (Clerk user ids are TEXT)
CREATE OR REPLACE FUNCTION public.has_role(_user_id TEXT, _role public.app_role)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role
  );
$$;

-- Community role checker: is _user_id in _community_id with at least _min_role?
-- Rank: admin > moderator > contributor > follower/member
CREATE OR REPLACE FUNCTION public.community_role_rank(_role TEXT)
RETURNS INTEGER
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE _role
    WHEN 'admin' THEN 4
    WHEN 'moderator' THEN 3
    WHEN 'contributor' THEN 2
    WHEN 'follower' THEN 1
    WHEN 'member' THEN 1
    ELSE 0
  END;
$$;

CREATE OR REPLACE FUNCTION public.has_community_role(
  _user_id TEXT,
  _community_id UUID,
  _min_role TEXT
) RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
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

GRANT EXECUTE ON FUNCTION public.has_role(TEXT, public.app_role) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.has_community_role(TEXT, UUID, TEXT) TO authenticated, anon, service_role;
GRANT EXECUTE ON FUNCTION public.community_role_rank(TEXT) TO authenticated, anon, service_role;

-- =========================================================
-- 4. COIN LEDGER
-- =========================================================
CREATE TABLE IF NOT EXISTS public.reward_rules (
  key TEXT PRIMARY KEY,
  amount NUMERIC(12,2) NOT NULL,
  one_time BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.reward_rules TO authenticated, anon;
GRANT ALL ON public.reward_rules TO service_role;
ALTER TABLE public.reward_rules ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read reward rules" ON public.reward_rules;
CREATE POLICY "Anyone can read reward rules"
  ON public.reward_rules FOR SELECT
  USING (true);

CREATE TRIGGER trg_reward_rules_updated_at
  BEFORE UPDATE ON public.reward_rules
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.reward_rules (key, amount, one_time, description) VALUES
  ('first_login',            150, true,  'One-time welcome bonus on first login'),
  ('profile_completion',      25, true,  'Completing your profile'),
  ('resume_verified',         25, true,  'Uploading a verified resume'),
  ('expertise_added',         25, true,  'Adding expertise to your profile'),
  ('tools_added',             25, true,  'Adding tools you use to your profile'),
  ('community_contribution',  25, false, 'Making a valued community contribution'),
  ('pomodoro_completion',    0.5, false, 'Completing a Pomodoro study session'),
  ('daily_login',              5, false, 'Daily login streak reward (base)')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.coin_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  amount NUMERIC(12,2) NOT NULL, -- positive credit, negative debit
  type TEXT NOT NULL,            -- e.g. 'reward','pomodoro','daily_login','community_join','purchase','admin_adjust'
  reward_key TEXT REFERENCES public.reward_rules(key),
  reference_id TEXT,             -- goal_id, community_id, post_id, etc.
  reference_type TEXT,           -- 'goal','community','post', etc.
  balance_after NUMERIC(12,2) NOT NULL,
  notes TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT ON public.coin_transactions TO authenticated;
GRANT ALL ON public.coin_transactions TO service_role;
ALTER TABLE public.coin_transactions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view coin transactions" ON public.coin_transactions;
CREATE POLICY "Users can view coin transactions"
  ON public.coin_transactions FOR SELECT
  TO authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_coin_tx_user_created ON public.coin_transactions(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_coin_tx_type ON public.coin_transactions(type);
CREATE INDEX IF NOT EXISTS idx_coin_tx_reference ON public.coin_transactions(reference_type, reference_id);

CREATE TABLE IF NOT EXISTS public.reward_claims (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  reward_key TEXT NOT NULL REFERENCES public.reward_rules(key),
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  transaction_id UUID REFERENCES public.coin_transactions(id) ON DELETE SET NULL,
  UNIQUE (user_id, reward_key)
);

GRANT SELECT ON public.reward_claims TO authenticated;
GRANT ALL ON public.reward_claims TO service_role;
ALTER TABLE public.reward_claims ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view reward claims" ON public.reward_claims;
CREATE POLICY "Users can view reward claims"
  ON public.reward_claims FOR SELECT
  TO authenticated
  USING (true);

CREATE INDEX IF NOT EXISTS idx_reward_claims_user ON public.reward_claims(user_id);

-- =========================================================
-- 5. COIN RPCs (single write path)
-- =========================================================

-- Credit coins to a user. Always inserts a ledger row.
CREATE OR REPLACE FUNCTION public.award_coins(
  p_user_id TEXT,
  p_amount NUMERIC,
  p_type TEXT,
  p_reward_key TEXT DEFAULT NULL,
  p_reference_id TEXT DEFAULT NULL,
  p_reference_type TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance NUMERIC;
  v_tx_id UUID;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount must be positive');
  END IF;

  INSERT INTO public.user_coins (user_id, total_coins)
    VALUES (p_user_id, 0)
    ON CONFLICT (user_id) DO NOTHING;

  UPDATE public.user_coins
    SET total_coins = total_coins + p_amount,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING total_coins INTO v_balance;

  INSERT INTO public.coin_transactions
    (user_id, amount, type, reward_key, reference_id, reference_type, balance_after, notes, metadata)
    VALUES
    (p_user_id, p_amount, p_type, p_reward_key, p_reference_id, p_reference_type, v_balance, p_notes, COALESCE(p_metadata,'{}'::jsonb))
    RETURNING id INTO v_tx_id;

  RETURN jsonb_build_object('success', true, 'balance', v_balance, 'transaction_id', v_tx_id);
END;
$$;

-- Debit coins with row-lock + balance check. Always inserts a ledger row.
CREATE OR REPLACE FUNCTION public.spend_coins(
  p_user_id TEXT,
  p_amount NUMERIC,
  p_type TEXT,
  p_reference_id TEXT DEFAULT NULL,
  p_reference_type TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_metadata JSONB DEFAULT '{}'::jsonb
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance NUMERIC;
  v_tx_id UUID;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'amount must be positive');
  END IF;

  SELECT total_coins INTO v_balance FROM public.user_coins WHERE user_id = p_user_id FOR UPDATE;
  IF v_balance IS NULL THEN
    INSERT INTO public.user_coins (user_id, total_coins) VALUES (p_user_id, 0);
    v_balance := 0;
  END IF;

  IF v_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient coins', 'balance', v_balance);
  END IF;

  UPDATE public.user_coins
    SET total_coins = total_coins - p_amount,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING total_coins INTO v_balance;

  INSERT INTO public.coin_transactions
    (user_id, amount, type, reference_id, reference_type, balance_after, notes, metadata)
    VALUES
    (p_user_id, -p_amount, p_type, p_reference_id, p_reference_type, v_balance, p_notes, COALESCE(p_metadata,'{}'::jsonb))
    RETURNING id INTO v_tx_id;

  RETURN jsonb_build_object('success', true, 'balance', v_balance, 'transaction_id', v_tx_id);
END;
$$;

-- Claim a one-time reward defined in reward_rules.
CREATE OR REPLACE FUNCTION public.claim_one_time_reward(
  p_user_id TEXT,
  p_reward_key TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rule public.reward_rules%ROWTYPE;
  v_award JSONB;
  v_tx_id UUID;
BEGIN
  SELECT * INTO v_rule FROM public.reward_rules WHERE key = p_reward_key AND active = true;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unknown or inactive reward');
  END IF;

  IF v_rule.one_time THEN
    IF EXISTS (SELECT 1 FROM public.reward_claims WHERE user_id = p_user_id AND reward_key = p_reward_key) THEN
      RETURN jsonb_build_object('success', false, 'error', 'Already claimed', 'already_claimed', true);
    END IF;
  END IF;

  v_award := public.award_coins(
    p_user_id      => p_user_id,
    p_amount       => v_rule.amount,
    p_type         => 'reward',
    p_reward_key   => p_reward_key,
    p_notes        => v_rule.description
  );

  IF (v_award->>'success')::boolean IS DISTINCT FROM true THEN
    RETURN v_award;
  END IF;

  v_tx_id := (v_award->>'transaction_id')::uuid;

  IF v_rule.one_time THEN
    INSERT INTO public.reward_claims (user_id, reward_key, transaction_id)
      VALUES (p_user_id, p_reward_key, v_tx_id)
      ON CONFLICT (user_id, reward_key) DO NOTHING;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'amount', v_rule.amount,
    'balance', v_award->'balance',
    'transaction_id', v_tx_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.award_coins(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.spend_coins(TEXT, NUMERIC, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.claim_one_time_reward(TEXT, TEXT) TO authenticated, service_role;

-- =========================================================
-- 6. Rewire deduct_coins_and_join_community to the ledger
-- =========================================================
CREATE OR REPLACE FUNCTION public.deduct_coins_and_join_community(
  p_user_id TEXT,
  p_community_id UUID,
  p_coin_cost INTEGER
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_spend JSONB;
BEGIN
  IF EXISTS (SELECT 1 FROM public.community_members WHERE user_id = p_user_id AND community_id = p_community_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already a member');
  END IF;

  IF p_coin_cost > 0 THEN
    v_spend := public.spend_coins(
      p_user_id       => p_user_id,
      p_amount        => p_coin_cost,
      p_type          => 'community_join',
      p_reference_id  => p_community_id::text,
      p_reference_type=> 'community',
      p_notes         => 'Community join fee'
    );
    IF (v_spend->>'success')::boolean IS DISTINCT FROM true THEN
      RETURN v_spend;
    END IF;
  END IF;

  INSERT INTO public.community_members (user_id, community_id, role)
    VALUES (p_user_id, p_community_id, 'follower');

  UPDATE public.communities
    SET member_count = COALESCE(member_count, 0) + 1
    WHERE id = p_community_id;

  RETURN jsonb_build_object(
    'success', true,
    'remaining_coins', COALESCE(v_spend->'balance', to_jsonb(0))
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.deduct_coins_and_join_community(TEXT, UUID, INTEGER) TO authenticated, service_role;

-- =========================================================
-- 7. STORAGE RLS for post-media and resumes buckets
-- =========================================================
-- Convention: path is "<clerk_user_id>/<...>"
-- Because Clerk JWTs don't populate auth.uid(), policies stay permissive but
-- constrain by bucket_id; the app enforces per-user ownership at the API layer.

-- post-media: authenticated can read/write; each user only manages their own subpath
DROP POLICY IF EXISTS "post-media authenticated read" ON storage.objects;
CREATE POLICY "post-media authenticated read"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'post-media');

DROP POLICY IF EXISTS "post-media authenticated insert" ON storage.objects;
CREATE POLICY "post-media authenticated insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'post-media');

DROP POLICY IF EXISTS "post-media authenticated update" ON storage.objects;
CREATE POLICY "post-media authenticated update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'post-media')
  WITH CHECK (bucket_id = 'post-media');

DROP POLICY IF EXISTS "post-media authenticated delete" ON storage.objects;
CREATE POLICY "post-media authenticated delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'post-media');

-- resumes: authenticated can manage; app enforces that user only touches their own path
DROP POLICY IF EXISTS "resumes authenticated read" ON storage.objects;
CREATE POLICY "resumes authenticated read"
  ON storage.objects FOR SELECT
  TO authenticated
  USING (bucket_id = 'resumes');

DROP POLICY IF EXISTS "resumes authenticated insert" ON storage.objects;
CREATE POLICY "resumes authenticated insert"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'resumes');

DROP POLICY IF EXISTS "resumes authenticated update" ON storage.objects;
CREATE POLICY "resumes authenticated update"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'resumes')
  WITH CHECK (bucket_id = 'resumes');

DROP POLICY IF EXISTS "resumes authenticated delete" ON storage.objects;
CREATE POLICY "resumes authenticated delete"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'resumes');
