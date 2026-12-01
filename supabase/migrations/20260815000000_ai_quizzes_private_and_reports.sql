-- =========================================================================
-- Private AI Quizzes, Domain Tags, Non-AI Badge/Leaderboard Exclusion,
-- AI Daily Quota Extension ('quiz_generate'), and Question Reports
-- =========================================================================
BEGIN;

-- 1. Extend public.quizzes for AI-generated private quizzes & domain tags
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS is_ai_generated boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'curated',
  ADD COLUMN IF NOT EXISTS source_label text NULL,
  ADD COLUMN IF NOT EXISTS domain_tags text[] NOT NULL DEFAULT '{}'::text[];

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quizzes'::regclass
      AND conname = 'quizzes_source_type_check'
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT quizzes_source_type_check
      CHECK (source_type IN ('curated', 'topic', 'file'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quizzes'::regclass
      AND conname = 'quizzes_source_label_len_check'
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT quizzes_source_label_len_check
      CHECK (source_label IS NULL OR char_length(trim(source_label)) <= 200);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quizzes'::regclass
      AND conname = 'quizzes_ai_no_rewards_private_check'
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT quizzes_ai_no_rewards_private_check
      CHECK (
        NOT is_ai_generated
        OR (is_published = false AND reward_coins = 0 AND created_by IS NOT NULL)
      );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS quizzes_creator_ai_idx
  ON public.quizzes (created_by, is_ai_generated, created_at DESC)
  WHERE is_ai_generated = true;

-- Widen explanation limit slightly to accommodate grounded file source quotes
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
      AND t.relname = 'quiz_question_keys'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%explanation%'
  LOOP
    EXECUTE format('ALTER TABLE public.quiz_question_keys DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.quiz_question_keys
  ADD CONSTRAINT quiz_question_keys_explanation_check
  CHECK (explanation IS NULL OR char_length(explanation) <= 1500);

-- 2. RLS updates: AI quizzes are strictly private to their creator
DROP POLICY IF EXISTS "quizzes public read" ON public.quizzes;
CREATE POLICY "quizzes public read" ON public.quizzes
  FOR SELECT TO anon, authenticated
  USING (
    (is_published = true AND COALESCE(is_ai_generated, false) = false)
    OR (
      COALESCE(is_ai_generated, false) = true
      AND created_by = public.clerk_user_id()
    )
    OR (
      COALESCE(is_ai_generated, false) = false
      AND public.has_role(public.clerk_user_id(), 'admin')
    )
  );

DROP POLICY IF EXISTS "quiz_questions public read" ON public.quiz_questions;
CREATE POLICY "quiz_questions public read" ON public.quiz_questions
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = quiz_id
        AND (
          (q.is_published = true AND COALESCE(q.is_ai_generated, false) = false)
          OR (
            COALESCE(q.is_ai_generated, false) = true
            AND q.created_by = public.clerk_user_id()
          )
          OR (
            COALESCE(q.is_ai_generated, false) = false
            AND public.has_role(public.clerk_user_id(), 'admin')
          )
        )
    )
  );

-- 3. Exclude AI quizzes from quiz leaderboard
CREATE OR REPLACE FUNCTION public.get_quiz_leaderboard(
  p_quiz_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank integer,
  user_id text,
  display_name text,
  avatar_url text,
  quizzes_completed integer,
  avg_score_percent integer,
  best_score_percent integer,
  total_points integer,
  best_duration_seconds integer,
  coins_earned integer,
  last_attempt_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH best_per_quiz AS (
    SELECT DISTINCT ON (a.user_id, a.quiz_id)
      a.user_id,
      a.quiz_id,
      a.score_percent,
      a.correct_count,
      a.total_questions,
      a.duration_seconds,
      a.created_at
    FROM public.quiz_attempts a
    INNER JOIN public.quizzes q ON q.id = a.quiz_id
    WHERE q.is_published = true
      AND COALESCE(q.is_ai_generated, false) = false
      AND (p_quiz_id IS NULL OR a.quiz_id = p_quiz_id)
      AND NOT public.is_user_suspended(a.user_id)
      AND NOT public.is_blocked_between(public.clerk_user_id(), a.user_id)
    ORDER BY a.user_id, a.quiz_id, a.score_percent DESC, a.duration_seconds ASC NULLS LAST, a.created_at ASC
  ),
  user_coins_from_quizzes AS (
    SELECT
      w.user_id,
      COALESCE(SUM(w.coins_awarded), 0)::integer AS coins_earned
    FROM public.quiz_coin_awards w
    INNER JOIN public.quizzes q ON q.id = w.quiz_id
    WHERE COALESCE(q.is_ai_generated, false) = false
      AND (p_quiz_id IS NULL OR w.quiz_id = p_quiz_id)
    GROUP BY w.user_id
  ),
  aggregated AS (
    SELECT
      b.user_id,
      COUNT(*)::integer AS quizzes_completed,
      ROUND(AVG(b.score_percent))::integer AS avg_score_percent,
      MAX(b.score_percent)::integer AS best_score_percent,
      SUM(b.score_percent + (b.correct_count * 10))::integer AS total_points,
      MIN(b.duration_seconds)::integer AS best_duration_seconds,
      COALESCE(c.coins_earned, 0)::integer AS coins_earned,
      MAX(b.created_at) AS last_attempt_at
    FROM best_per_quiz b
    LEFT JOIN user_coins_from_quizzes c ON c.user_id = b.user_id
    GROUP BY b.user_id, c.coins_earned
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY ag.total_points DESC, ag.avg_score_percent DESC, ag.best_duration_seconds ASC NULLS LAST, ag.last_attempt_at ASC
    )::integer AS rank,
    ag.user_id,
    COALESCE(p.display_name, 'Learner') AS display_name,
    p.avatar_url,
    ag.quizzes_completed,
    ag.avg_score_percent,
    ag.best_score_percent,
    ag.total_points,
    ag.best_duration_seconds,
    ag.coins_earned,
    ag.last_attempt_at
  FROM aggregated ag
  LEFT JOIN public.profiles p ON p.user_id = ag.user_id
  ORDER BY rank ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION public.get_quiz_leaderboard(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_quiz_leaderboard(uuid, integer) TO anon, authenticated, service_role;

-- 4. Exclude AI quizzes from server badge evaluation (no badges for AI quizzes)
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

  SELECT COUNT(DISTINCT qa.quiz_id)::integer INTO v_quizzes_completed
  FROM public.quiz_attempts qa
  INNER JOIN public.quizzes q ON q.id = qa.quiz_id
  WHERE qa.user_id = p_user_id
    AND q.is_published = true
    AND COALESCE(q.is_ai_generated, false) = false;

  SELECT COUNT(*)::integer INTO v_quiz_high_scores
  FROM public.quiz_attempts qa
  INNER JOIN public.quizzes q ON q.id = qa.quiz_id
  WHERE qa.user_id = p_user_id
    AND qa.score_percent >= 80
    AND q.is_published = true
    AND COALESCE(q.is_ai_generated, false) = false;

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

-- 5. Extend ai_daily_usage & consume_ai_daily_quota for 'quiz_generate'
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
  CHECK (feature IN ('chat', 'slides', 'resume_parse', 'expertise', 'quiz_generate'));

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

  IF p_feature NOT IN ('chat', 'slides', 'resume_parse', 'expertise', 'quiz_generate')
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

-- 6. Wrong-question reports (for AI quizzes and published quizzes)
CREATE TABLE IF NOT EXISTS public.quiz_question_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  question_id uuid NOT NULL REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 3 AND 500),
  quiz_title text NOT NULL DEFAULT '',
  question_prompt text NOT NULL DEFAULT '',
  is_ai_generated boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'reviewed', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_id)
);

CREATE INDEX IF NOT EXISTS quiz_question_reports_status_idx
  ON public.quiz_question_reports (status, created_at DESC);

DROP TRIGGER IF EXISTS quiz_question_reports_set_updated_at ON public.quiz_question_reports;
CREATE TRIGGER quiz_question_reports_set_updated_at
  BEFORE UPDATE ON public.quiz_question_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.quiz_question_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON public.quiz_question_reports TO authenticated;
GRANT ALL ON public.quiz_question_reports TO service_role;

ALTER TABLE public.quiz_question_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_question_reports owner or admin read" ON public.quiz_question_reports;
CREATE POLICY "quiz_question_reports owner or admin read" ON public.quiz_question_reports
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

DROP POLICY IF EXISTS "quiz_question_reports self insert" ON public.quiz_question_reports;
CREATE POLICY "quiz_question_reports self insert" ON public.quiz_question_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (
      SELECT 1
      FROM public.quizzes q
      JOIN public.quiz_questions qq ON qq.quiz_id = q.id
      WHERE q.id = quiz_id
        AND qq.id = question_id
        AND (
          (q.is_published = true AND COALESCE(q.is_ai_generated, false) = false)
          OR (COALESCE(q.is_ai_generated, false) = true AND q.created_by = public.clerk_user_id())
        )
    )
  );

DROP POLICY IF EXISTS "quiz_question_reports admin update" ON public.quiz_question_reports;
CREATE POLICY "quiz_question_reports admin update" ON public.quiz_question_reports
  FOR UPDATE TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

NOTIFY pgrst, 'reload schema';
COMMIT;
