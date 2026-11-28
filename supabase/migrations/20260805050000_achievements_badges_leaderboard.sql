-- =========================================================================
-- Achievements: Badge Definitions, Server-Awarded User Badges,
-- Server-Side Badge Evaluator, and Weekly/Monthly Public Leaderboard RPC
-- =========================================================================

-- 1. Badge definitions catalog (read-only to clients; managed by service_role)
CREATE TABLE IF NOT EXISTS public.badge_definitions (
  key text PRIMARY KEY,
  title text NOT NULL,
  description text NOT NULL,
  category text NOT NULL CHECK (
    category IN ('Learning', 'Contribution', 'Community', 'Consistency', 'Profile')
  ),
  action_metric text NOT NULL,
  threshold integer NOT NULL CHECK (threshold > 0),
  bonus_coins integer NOT NULL DEFAULT 0 CHECK (bonus_coins >= 0 AND bonus_coins <= 500),
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

REVOKE ALL ON public.badge_definitions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.badge_definitions TO anon, authenticated;
GRANT ALL ON public.badge_definitions TO service_role;

ALTER TABLE public.badge_definitions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "badge_definitions public read" ON public.badge_definitions;
CREATE POLICY "badge_definitions public read" ON public.badge_definitions
  FOR SELECT TO anon, authenticated
  USING (active = true);

INSERT INTO public.badge_definitions (key, title, description, category, action_metric, threshold, bonus_coins, sort_order, active)
VALUES
  ('first_goal_done', 'First Milestone', 'Complete your first goal to build momentum.', 'Contribution', 'goals_completed', 1, 15, 10, true),
  ('goal_crusher_5', 'Goal Finisher', 'Complete 5 goals tracked in your planner.', 'Contribution', 'goals_completed', 5, 40, 20, true),
  ('streak_7', 'Seven-Day Streak', 'Claim your daily login reward 7 days in a row.', 'Consistency', 'login_streak', 7, 30, 30, true),
  ('quiz_starter_1', 'Quiz Challenger', 'Complete your first server-scored quiz.', 'Learning', 'quizzes_completed', 1, 15, 40, true),
  ('quiz_ace_80', 'Sharp Scholar', 'Score 80% or higher on any published quiz.', 'Learning', 'quiz_high_scores', 1, 35, 50, true),
  ('quiz_master_3', 'Quiz Specialist', 'Complete 3 distinct published quizzes.', 'Learning', 'quizzes_completed', 3, 50, 60, true),
  ('material_contributor_1', 'Resource Sharer', 'Upload 1 verified study material PDF.', 'Contribution', 'materials_uploaded', 1, 25, 70, true),
  ('community_voice_5', 'Active Contributor', 'Publish 5 posts or comments across communities.', 'Community', 'community_interactions', 5, 25, 80, true),
  ('community_builder_1', 'Community Builder', 'Create a community space for learners.', 'Community', 'communities_created', 1, 30, 90, true),
  ('verified_member', 'Verified Member', 'Verify your primary email or resume on your profile.', 'Profile', 'profile_verified', 1, 20, 100, true)
ON CONFLICT (key) DO UPDATE
SET
  title = EXCLUDED.title,
  description = EXCLUDED.description,
  category = EXCLUDED.category,
  action_metric = EXCLUDED.action_metric,
  threshold = EXCLUDED.threshold,
  bonus_coins = EXCLUDED.bonus_coins,
  sort_order = EXCLUDED.sort_order,
  active = EXCLUDED.active;

-- 2. User badges award ledger (strictly server-written via service_role)
CREATE TABLE IF NOT EXISTS public.user_badges (
  user_id text NOT NULL,
  badge_key text NOT NULL REFERENCES public.badge_definitions(key) ON DELETE CASCADE,
  progress_value integer NOT NULL DEFAULT 0 CHECK (progress_value >= 0),
  bonus_coins_awarded integer NOT NULL DEFAULT 0 CHECK (bonus_coins_awarded >= 0),
  transaction_id uuid NULL REFERENCES public.coin_transactions(id) ON DELETE SET NULL,
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, badge_key)
);

CREATE INDEX IF NOT EXISTS user_badges_user_awarded_idx
  ON public.user_badges (user_id, awarded_at DESC);

REVOKE ALL ON public.user_badges FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.user_badges TO authenticated;
GRANT ALL ON public.user_badges TO service_role;

ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_badges owner or admin read" ON public.user_badges;
CREATE POLICY "user_badges owner or admin read" ON public.user_badges
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 3. Server-only badge & bonus-coin evaluator (callable by service_role only)
CREATE OR REPLACE FUNCTION public.evaluate_user_badges(p_user_id text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_goals_completed integer := 0;
  v_login_streak integer := 0;
  v_quizzes_completed integer := 0;
  v_quiz_high_scores integer := 0;
  v_materials_uploaded integer := 0;
  v_community_interactions integer := 0;
  v_communities_created integer := 0;
  v_profile_verified integer := 0;
  v_suspended boolean := false;

  v_badge record;
  v_metric integer;
  v_inserted_key text;
  v_award jsonb;
  v_tx_id uuid;
  v_newly_awarded jsonb := '[]'::jsonb;
BEGIN
  IF p_user_id IS NULL OR length(trim(p_user_id)) = 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'user_id required');
  END IF;

  v_suspended := public.is_user_suspended(p_user_id);

  SELECT COUNT(*)::integer INTO v_goals_completed
  FROM public.goal_completions
  WHERE user_id = p_user_id;

  SELECT COALESCE(MAX(streak), 0)::integer INTO v_login_streak
  FROM public.user_coins
  WHERE user_id = p_user_id;

  SELECT COUNT(DISTINCT quiz_id)::integer INTO v_quizzes_completed
  FROM public.quiz_attempts
  WHERE user_id = p_user_id;

  SELECT COUNT(*)::integer INTO v_quiz_high_scores
  FROM public.quiz_attempts
  WHERE user_id = p_user_id
    AND score_percent >= 80;

  SELECT COUNT(*)::integer INTO v_materials_uploaded
  FROM public.study_materials
  WHERE user_id = p_user_id
    AND COALESCE(is_hidden, false) = false;

  SELECT (
    (SELECT COUNT(*)::integer FROM public.community_posts WHERE user_id = p_user_id AND COALESCE(is_hidden, false) = false)
    +
    (SELECT COUNT(*)::integer FROM public.post_comments WHERE user_id = p_user_id AND COALESCE(is_hidden, false) = false)
  ) INTO v_community_interactions;

  SELECT COUNT(*)::integer INTO v_communities_created
  FROM public.communities
  WHERE admin_user_id = p_user_id
    AND COALESCE(is_hidden, false) = false;

  SELECT CASE
    WHEN EXISTS (
      SELECT 1
      FROM public.profiles
      WHERE user_id = p_user_id
        AND (email_verified = true OR resume_verified = true)
    ) THEN 1 ELSE 0
  END INTO v_profile_verified;

  IF NOT v_suspended THEN
    FOR v_badge IN
      SELECT *
      FROM public.badge_definitions
      WHERE active = true
      ORDER BY sort_order ASC
    LOOP
      v_metric := CASE v_badge.action_metric
        WHEN 'goals_completed' THEN v_goals_completed
        WHEN 'login_streak' THEN v_login_streak
        WHEN 'quizzes_completed' THEN v_quizzes_completed
        WHEN 'quiz_high_scores' THEN v_quiz_high_scores
        WHEN 'materials_uploaded' THEN v_materials_uploaded
        WHEN 'community_interactions' THEN v_community_interactions
        WHEN 'communities_created' THEN v_communities_created
        WHEN 'profile_verified' THEN v_profile_verified
        ELSE 0
      END;

      IF v_metric >= v_badge.threshold THEN
        v_inserted_key := NULL;
        INSERT INTO public.user_badges (user_id, badge_key, progress_value, bonus_coins_awarded)
        VALUES (p_user_id, v_badge.key, v_metric, 0)
        ON CONFLICT (user_id, badge_key) DO NOTHING
        RETURNING badge_key INTO v_inserted_key;

        IF v_inserted_key IS NOT NULL THEN
          v_tx_id := NULL;
          IF v_badge.bonus_coins > 0 THEN
            v_award := public.award_coins(
              p_user_id,
              v_badge.bonus_coins,
              'badge_reward',
              NULL,
              v_badge.key,
              'badge',
              'Earned badge: ' || v_badge.title,
              jsonb_build_object('badge_key', v_badge.key, 'threshold', v_badge.threshold)
            );

            IF COALESCE((v_award->>'success')::boolean, false) THEN
              v_tx_id := NULLIF(v_award->>'transaction_id', '')::uuid;
              UPDATE public.user_badges
              SET bonus_coins_awarded = v_badge.bonus_coins,
                  transaction_id = v_tx_id
              WHERE user_id = p_user_id
                AND badge_key = v_badge.key;
            END IF;
          END IF;

          v_newly_awarded := v_newly_awarded || jsonb_build_object(
            'key', v_badge.key,
            'title', v_badge.title,
            'bonus_coins', v_badge.bonus_coins
          );
        END IF;
      END IF;
    END LOOP;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'newly_awarded', v_newly_awarded,
    'metrics', jsonb_build_object(
      'goals_completed', v_goals_completed,
      'login_streak', v_login_streak,
      'quizzes_completed', v_quizzes_completed,
      'quiz_high_scores', v_quiz_high_scores,
      'materials_uploaded', v_materials_uploaded,
      'community_interactions', v_community_interactions,
      'communities_created', v_communities_created,
      'profile_verified', v_profile_verified
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.evaluate_user_badges(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.evaluate_user_badges(text) TO service_role;

-- 4. Weekly & Monthly Leaderboard RPC (returns public display name only — no emails, phones, or other user IDs)
CREATE OR REPLACE FUNCTION public.get_achievements_leaderboard(
  p_period text DEFAULT 'weekly',
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank integer,
  display_name text,
  is_current_user boolean,
  coins_earned numeric,
  awards_count integer,
  badges_count integer,
  period_start timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller text;
  v_start timestamptz;
  v_lim integer;
BEGIN
  v_caller := public.clerk_user_id();
  v_lim := GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));

  IF lower(COALESCE(p_period, 'weekly')) = 'monthly' THEN
    v_start := date_trunc('month', timezone('UTC', now())) AT TIME ZONE 'UTC';
  ELSE
    v_start := date_trunc('week', timezone('UTC', now())) AT TIME ZONE 'UTC';
  END IF;

  RETURN QUERY
  WITH period_awards AS (
    SELECT
      ct.user_id,
      COALESCE(SUM(ct.amount), 0) AS coins_earned,
      COUNT(*)::integer AS awards_count,
      MIN(ct.created_at) AS first_award_at
    FROM public.coin_transactions ct
    INNER JOIN public.profiles p ON p.user_id = ct.user_id
    WHERE ct.amount > 0
      AND ct.created_at >= v_start
      AND NOT public.is_user_suspended(ct.user_id)
      AND NOT public.is_blocked_between(v_caller, ct.user_id)
    GROUP BY ct.user_id
    HAVING COALESCE(SUM(ct.amount), 0) > 0
  ),
  badge_totals AS (
    SELECT
      ub.user_id,
      COUNT(*)::integer AS badges_count
    FROM public.user_badges ub
    GROUP BY ub.user_id
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY pa.coins_earned DESC, COALESCE(bt.badges_count, 0) DESC, pa.awards_count DESC, pa.first_award_at ASC
    )::integer AS rank,
    COALESCE(NULLIF(trim(p.display_name), ''), 'Community Member') AS display_name,
    (v_caller IS NOT NULL AND pa.user_id = v_caller) AS is_current_user,
    ROUND(pa.coins_earned, 2) AS coins_earned,
    pa.awards_count,
    COALESCE(bt.badges_count, 0)::integer AS badges_count,
    v_start AS period_start
  FROM period_awards pa
  INNER JOIN public.profiles p ON p.user_id = pa.user_id
  LEFT JOIN badge_totals bt ON bt.user_id = pa.user_id
  ORDER BY rank ASC
  LIMIT v_lim;
END;
$$;

REVOKE ALL ON FUNCTION public.get_achievements_leaderboard(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_achievements_leaderboard(text, integer) TO anon, authenticated, service_role;
