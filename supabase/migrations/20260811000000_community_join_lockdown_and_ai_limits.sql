-- =========================================================================
-- 1. Lock down public.community_members & enforce coin-deducting join RPC
-- 2. Extend public.ai_daily_usage & consume_ai_daily_quota to all AI features
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- PART A: community_members & communities security lockdown
-- -------------------------------------------------------------------------

-- Make has_community_role SECURITY DEFINER so RLS policies on community_members
-- can call it without triggering policy recursion.
CREATE OR REPLACE FUNCTION public.has_community_role(
  _user_id text,
  _community_id uuid,
  _min_role text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user_id IS NOT NULL AND (
    EXISTS (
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
    )
  );
$$;

REVOKE ALL ON FUNCTION public.has_community_role(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_community_role(text, uuid, text) TO authenticated, service_role;

-- Remove anon access and direct INSERT rights on community_members.
-- Only community admins may update a member's role column.
REVOKE ALL ON public.community_members FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON public.community_members TO authenticated;
GRANT UPDATE (role) ON public.community_members TO authenticated;
GRANT ALL ON public.community_members TO service_role;

ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "cm public read" ON public.community_members;
DROP POLICY IF EXISTS "cm member read" ON public.community_members;
DROP POLICY IF EXISTS "cm self insert" ON public.community_members;
DROP POLICY IF EXISTS "cm creator admin insert" ON public.community_members;
DROP POLICY IF EXISTS "cm admin update" ON public.community_members;
DROP POLICY IF EXISTS "cm self or admin delete" ON public.community_members;

CREATE POLICY "cm member read" ON public.community_members
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR (
      (
        public.is_community_member(public.clerk_user_id(), community_id)
        OR public.has_role(public.clerk_user_id(), 'admin')
      )
      AND NOT public.is_blocked_between(public.clerk_user_id(), user_id)
    )
  );

CREATE POLICY "cm admin update" ON public.community_members
  FOR UPDATE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
  )
  WITH CHECK (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
    AND role IN ('admin', 'moderator', 'contributor', 'follower', 'member')
    AND NOT EXISTS (
      SELECT 1
      FROM public.communities c
      WHERE c.id = community_members.community_id
        AND c.admin_user_id = community_members.user_id
        AND community_members.role <> 'admin'
    )
  );

CREATE POLICY "cm self or admin delete" ON public.community_members
  FOR DELETE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR (
      NOT public.is_user_suspended(public.clerk_user_id())
      AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
    )
  );

-- Lock down communities UPDATE columns so moderators cannot hijack admin_user_id
-- or tamper with member_count / moderation flags.
REVOKE ALL ON public.communities FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.communities TO anon, authenticated;
GRANT INSERT (
  name,
  description,
  purpose,
  interest_category_id,
  admin_user_id,
  join_cost_coins,
  theme_color,
  guidelines,
  contributor_settings,
  moderator_settings
) ON public.communities TO authenticated;
GRANT UPDATE (
  name,
  description,
  purpose,
  interest_category_id,
  join_cost_coins,
  theme_color,
  guidelines,
  contributor_settings,
  moderator_settings
) ON public.communities TO authenticated;
GRANT DELETE ON public.communities TO authenticated;
GRANT ALL ON public.communities TO service_role;

-- Creating a community automatically inserts its creator as 'admin' in community_members.
CREATE OR REPLACE FUNCTION public.add_community_creator_as_admin()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  INSERT INTO public.community_members (community_id, user_id, role)
  VALUES (NEW.id, NEW.admin_user_id, 'admin')
  ON CONFLICT (community_id, user_id) DO UPDATE SET role = 'admin';
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.add_community_creator_as_admin() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.add_community_creator_as_admin() TO service_role;

DROP TRIGGER IF EXISTS trg_communities_add_creator_admin ON public.communities;
CREATE TRIGGER trg_communities_add_creator_admin
  AFTER INSERT ON public.communities
  FOR EACH ROW
  EXECUTE FUNCTION public.add_community_creator_as_admin();

-- Replace old client-cost-trusting join RPC with a single SECURITY DEFINER function
-- that derives the user from clerk_user_id(), reads join_cost_coins from the DB,
-- deducts coins atomically, and always creates role 'member'.
DROP FUNCTION IF EXISTS public.deduct_coins_and_join_community(text, uuid, integer);

CREATE OR REPLACE FUNCTION public.join_community(
  p_community_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_community public.communities%ROWTYPE;
  v_cost integer;
  v_spend jsonb;
  v_remaining numeric;
BEGIN
  IF v_uid IS NULL OR length(trim(v_uid)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;

  IF p_community_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Community is required');
  END IF;

  IF public.is_user_suspended(v_uid) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Account is suspended');
  END IF;

  SELECT * INTO v_community
  FROM public.communities
  WHERE id = p_community_id
  FOR SHARE;

  IF NOT FOUND OR COALESCE(v_community.is_hidden, false) = true THEN
    RETURN jsonb_build_object('success', false, 'error', 'Community not found');
  END IF;

  IF public.is_blocked_between(v_uid, v_community.admin_user_id) THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot join this community');
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext('join_community:' || v_uid || ':' || p_community_id::text));

  IF EXISTS (
    SELECT 1
    FROM public.community_members
    WHERE community_id = p_community_id
      AND user_id = v_uid
  ) OR v_community.admin_user_id = v_uid THEN
    RETURN jsonb_build_object('success', false, 'error', 'Already a member');
  END IF;

  -- Ensure profile row exists to satisfy community_members_user_id_fkey
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (v_uid, 'Member')
  ON CONFLICT (user_id) DO NOTHING;

  v_cost := GREATEST(COALESCE(v_community.join_cost_coins, 0), 0);

  IF v_cost > 0 THEN
    v_spend := public.spend_coins(
      p_user_id        => v_uid,
      p_amount         => v_cost,
      p_type           => 'community_join',
      p_reference_id   => p_community_id::text,
      p_reference_type => 'community',
      p_notes          => 'Joined community: ' || v_community.name
    );

    IF (v_spend->>'success')::boolean IS DISTINCT FROM true THEN
      RETURN v_spend;
    END IF;

    v_remaining := COALESCE((v_spend->>'balance')::numeric, 0);
  ELSE
    SELECT COALESCE(total_coins, 0) INTO v_remaining
    FROM public.user_coins
    WHERE user_id = v_uid;
    v_remaining := COALESCE(v_remaining, 0);
  END IF;

  INSERT INTO public.community_members (user_id, community_id, role)
  VALUES (v_uid, p_community_id, 'member');

  RETURN jsonb_build_object(
    'success', true,
    'role', 'member',
    'cost_paid', v_cost,
    'remaining_coins', v_remaining
  );
END;
$$;

REVOKE ALL ON FUNCTION public.join_community(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_community(uuid) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- PART B: Extend ai_daily_usage & consume_ai_daily_quota to all AI features
-- -------------------------------------------------------------------------

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT c.conname
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'public'
      AND t.relname = 'ai_daily_usage'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%feature%'
  LOOP
    EXECUTE format('ALTER TABLE public.ai_daily_usage DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.ai_daily_usage
  ADD CONSTRAINT ai_daily_usage_feature_check
  CHECK (feature IN ('chat', 'slides', 'resume_parse', 'expertise'));

CREATE OR REPLACE FUNCTION public.consume_ai_daily_quota(
  p_user_id text,
  p_feature text,
  p_limit integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_today date := (now() AT TIME ZONE 'utc')::date;
  v_count integer;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RETURN jsonb_build_object('allowed', false, 'error', 'Invalid user');
  END IF;

  IF p_feature NOT IN ('chat', 'slides', 'resume_parse', 'expertise')
     OR p_limit IS NULL OR p_limit <= 0 THEN
    RETURN jsonb_build_object('allowed', false, 'error', 'Invalid quota parameters');
  END IF;

  INSERT INTO public.ai_daily_usage (user_id, feature, usage_date, request_count)
  VALUES (p_user_id, p_feature, v_today, 0)
  ON CONFLICT (user_id, feature, usage_date) DO NOTHING;

  UPDATE public.ai_daily_usage
  SET request_count = request_count + 1,
      updated_at = now()
  WHERE user_id = p_user_id
    AND feature = p_feature
    AND usage_date = v_today
    AND request_count < p_limit
  RETURNING request_count INTO v_count;

  IF NOT FOUND THEN
    SELECT request_count INTO v_count
    FROM public.ai_daily_usage
    WHERE user_id = p_user_id
      AND feature = p_feature
      AND usage_date = v_today;

    RETURN jsonb_build_object(
      'allowed', false,
      'used', COALESCE(v_count, p_limit),
      'limit', p_limit,
      'remaining', 0,
      'reset_at', ((v_today + 1)::timestamp AT TIME ZONE 'utc')
    );
  END IF;

  RETURN jsonb_build_object(
    'allowed', true,
    'used', v_count,
    'limit', p_limit,
    'remaining', GREATEST(p_limit - v_count, 0),
    'reset_at', ((v_today + 1)::timestamp AT TIME ZONE 'utc')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.consume_ai_daily_quota(text, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.consume_ai_daily_quota(text, text, integer) TO service_role;

NOTIFY pgrst, 'reload schema';
COMMIT;
