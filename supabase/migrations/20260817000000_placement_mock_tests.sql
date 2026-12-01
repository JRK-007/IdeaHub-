-- =========================================================================
-- Placement Mock Tests: Resumable Batched Generation, Section Metadata,
-- Marked-for-Review / Section-Timer Session State, Section Results &
-- Strict Daily Limit (1 mock test per day)
-- =========================================================================
BEGIN;

-- 1. Allow up to 180 minutes (10,800 seconds) and track quiz_kind on public.quizzes
ALTER TABLE public.quizzes
  ADD COLUMN IF NOT EXISTS quiz_kind text NOT NULL DEFAULT 'standard';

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
      AND t.relname = 'quizzes'
      AND c.contype = 'c'
      AND pg_get_constraintdef(c.oid) ILIKE '%time_limit_seconds%'
  LOOP
    EXECUTE format('ALTER TABLE public.quizzes DROP CONSTRAINT %I', v_con.conname);
  END LOOP;
END $$;

ALTER TABLE public.quizzes
  ADD CONSTRAINT quizzes_time_limit_seconds_check
  CHECK (
    time_limit_seconds IS NULL
    OR (time_limit_seconds >= 30 AND time_limit_seconds <= 10800)
  );

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quizzes'::regclass
      AND conname = 'quizzes_quiz_kind_check'
  ) THEN
    ALTER TABLE public.quizzes
      ADD CONSTRAINT quizzes_quiz_kind_check
      CHECK (quiz_kind IN ('standard', 'ai_practice', 'placement_mock'));
  END IF;
END $$;

UPDATE public.quizzes
SET quiz_kind = 'ai_practice'
WHERE is_ai_generated = true AND quiz_kind = 'standard';

-- 2. Extend quiz_questions with section_key and topic_tag for section-wise mock scoring
ALTER TABLE public.quiz_questions
  ADD COLUMN IF NOT EXISTS section_key text NULL,
  ADD COLUMN IF NOT EXISTS topic_tag text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quiz_questions'::regclass
      AND conname = 'quiz_questions_section_key_check'
  ) THEN
    ALTER TABLE public.quiz_questions
      ADD CONSTRAINT quiz_questions_section_key_check
      CHECK (
        section_key IS NULL
        OR section_key IN ('aptitude', 'reasoning', 'verbal', 'core_subject', 'coding_theory')
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quiz_questions'::regclass
      AND conname = 'quiz_questions_topic_tag_check'
  ) THEN
    ALTER TABLE public.quiz_questions
      ADD CONSTRAINT quiz_questions_topic_tag_check
      CHECK (topic_tag IS NULL OR char_length(trim(topic_tag)) <= 120);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS quiz_questions_quiz_section_pos_idx
  ON public.quiz_questions (quiz_id, section_key, position ASC);

-- 3. Extend quiz_sessions so marked_questions and section_elapsed autosave across refresh
ALTER TABLE public.quiz_sessions
  ADD COLUMN IF NOT EXISTS marked_questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS section_elapsed jsonb NOT NULL DEFAULT '{}'::jsonb;

-- 4. Placement Mock Tests table (tracks company, role, duration, section blueprint & resumable batch progress)
CREATE TABLE IF NOT EXISTS public.placement_mock_tests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL UNIQUE REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  company text NOT NULL CHECK (char_length(trim(company)) BETWEEN 2 AND 100),
  role text NOT NULL CHECK (char_length(trim(role)) BETWEEN 2 AND 120),
  duration_minutes integer NOT NULL CHECK (duration_minutes IN (60, 120, 180)),
  sections jsonb NOT NULL DEFAULT '[]'::jsonb,
  generation_status text NOT NULL DEFAULT 'generating'
    CHECK (generation_status IN ('generating', 'ready', 'failed')),
  generation_attempts integer NOT NULL DEFAULT 0 CHECK (generation_attempts >= 0),
  last_error text NULL CHECK (last_error IS NULL OR char_length(last_error) <= 400),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS placement_mock_tests_user_created_idx
  ON public.placement_mock_tests (user_id, created_at DESC);

DROP TRIGGER IF EXISTS placement_mock_tests_set_updated_at ON public.placement_mock_tests;
CREATE TRIGGER placement_mock_tests_set_updated_at
  BEFORE UPDATE ON public.placement_mock_tests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.placement_mock_tests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.placement_mock_tests TO authenticated;
GRANT ALL ON public.placement_mock_tests TO service_role;

ALTER TABLE public.placement_mock_tests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "placement_mock_tests owner or admin read" ON public.placement_mock_tests;
CREATE POLICY "placement_mock_tests owner or admin read" ON public.placement_mock_tests
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 5. Placement Mock Test Results (per-section scores, weak topics, study-next guidance)
CREATE TABLE IF NOT EXISTS public.placement_mock_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  mock_test_id uuid NOT NULL REFERENCES public.placement_mock_tests(id) ON DELETE CASCADE,
  attempt_id uuid NOT NULL UNIQUE REFERENCES public.quiz_attempts(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  section_scores jsonb NOT NULL DEFAULT '[]'::jsonb,
  weak_topics jsonb NOT NULL DEFAULT '[]'::jsonb,
  study_next jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS placement_mock_results_user_created_idx
  ON public.placement_mock_results (user_id, created_at DESC);

REVOKE ALL ON public.placement_mock_results FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.placement_mock_results TO authenticated;
GRANT ALL ON public.placement_mock_results TO service_role;

ALTER TABLE public.placement_mock_results ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "placement_mock_results owner or admin read" ON public.placement_mock_results;
CREATE POLICY "placement_mock_results owner or admin read" ON public.placement_mock_results
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 6. Extend ai_daily_usage & consume_ai_daily_quota for 'placement_mock' (1 per day)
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
  CHECK (
    feature IN ('chat', 'slides', 'resume_parse', 'expertise', 'quiz_generate', 'placement_mock')
  );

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

  IF p_feature NOT IN ('chat', 'slides', 'resume_parse', 'expertise', 'quiz_generate', 'placement_mock')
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
