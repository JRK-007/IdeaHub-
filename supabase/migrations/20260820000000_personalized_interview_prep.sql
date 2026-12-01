-- =========================================================================
-- Personalized Interview Prep:
-- 1. Optional difficulty + source-verified company attribution on admin interview_questions
-- 2. User personalized_interview_sets (Technical, Project, HR AI practice)
-- 3. User interview_answer_feedback (Strengths & Gaps)
-- 4. Extend ai_daily_usage & consume_ai_daily_quota for 'interview_generate' and 'interview_feedback'
-- Safe to run twice (idempotent). RLS enabled on all new tables.
-- =========================================================================
BEGIN;

-- 1. Extend admin-curated interview_questions with optional difficulty & source-verified company link
ALTER TABLE public.interview_questions
  ADD COLUMN IF NOT EXISTS difficulty text NULL,
  ADD COLUMN IF NOT EXISTS company_name text NULL,
  ADD COLUMN IF NOT EXISTS source_url text NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.interview_questions'::regclass
      AND conname = 'interview_questions_difficulty_check'
  ) THEN
    ALTER TABLE public.interview_questions
      ADD CONSTRAINT interview_questions_difficulty_check
      CHECK (difficulty IS NULL OR difficulty IN ('Beginner', 'Intermediate', 'Advanced'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.interview_questions'::regclass
      AND conname = 'interview_questions_company_name_check'
  ) THEN
    ALTER TABLE public.interview_questions
      ADD CONSTRAINT interview_questions_company_name_check
      CHECK (company_name IS NULL OR char_length(trim(company_name)) BETWEEN 2 AND 120);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.interview_questions'::regclass
      AND conname = 'interview_questions_source_url_check'
  ) THEN
    ALTER TABLE public.interview_questions
      ADD CONSTRAINT interview_questions_source_url_check
      CHECK (
        source_url IS NULL
        OR (
          source_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/.*)?$'
          AND char_length(source_url) <= 500
        )
      );
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'public.interview_questions'::regclass
      AND conname = 'interview_questions_company_requires_source'
  ) THEN
    ALTER TABLE public.interview_questions
      ADD CONSTRAINT interview_questions_company_requires_source
      CHECK (company_name IS NULL OR source_url IS NOT NULL);
  END IF;
END $$;

-- 2. Per-user Personalized AI Interview Question Sets (written strictly server-side)
CREATE TABLE IF NOT EXISTS public.personalized_interview_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  target_role text NOT NULL CHECK (char_length(trim(target_role)) BETWEEN 2 AND 140),
  level text NOT NULL CHECK (level IN ('Beginner', 'Intermediate', 'Advanced')),
  skills text[] NOT NULL DEFAULT '{}',
  resume_projects text[] NOT NULL DEFAULT '{}',
  questions jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS personalized_interview_sets_user_updated_idx
  ON public.personalized_interview_sets (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS personalized_interview_sets_set_updated_at ON public.personalized_interview_sets;
CREATE TRIGGER personalized_interview_sets_set_updated_at
  BEFORE UPDATE ON public.personalized_interview_sets
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.personalized_interview_sets FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.personalized_interview_sets TO authenticated;
GRANT ALL ON public.personalized_interview_sets TO service_role;

ALTER TABLE public.personalized_interview_sets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "personalized_interview_sets owner read" ON public.personalized_interview_sets;
CREATE POLICY "personalized_interview_sets owner read" ON public.personalized_interview_sets
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 3. Per-user Interview Answer Practice & AI Feedback (written strictly server-side)
CREATE TABLE IF NOT EXISTS public.interview_answer_feedback (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  question_source text NOT NULL CHECK (question_source IN ('admin', 'ai')),
  admin_question_id uuid NULL REFERENCES public.interview_questions(id) ON DELETE CASCADE,
  personalized_set_id uuid NULL REFERENCES public.personalized_interview_sets(id) ON DELETE CASCADE,
  question_key text NOT NULL CHECK (char_length(trim(question_key)) BETWEEN 1 AND 120),
  question_prompt text NOT NULL CHECK (char_length(trim(question_prompt)) BETWEEN 5 AND 1200),
  answer_text text NOT NULL CHECK (char_length(trim(answer_text)) BETWEEN 10 AND 4000),
  summary text NOT NULL CHECK (char_length(trim(summary)) BETWEEN 3 AND 1000),
  strengths text[] NOT NULL DEFAULT '{}',
  gaps text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, question_key)
);

CREATE INDEX IF NOT EXISTS interview_answer_feedback_user_updated_idx
  ON public.interview_answer_feedback (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS interview_answer_feedback_set_updated_at ON public.interview_answer_feedback;
CREATE TRIGGER interview_answer_feedback_set_updated_at
  BEFORE UPDATE ON public.interview_answer_feedback
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.interview_answer_feedback FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.interview_answer_feedback TO authenticated;
GRANT ALL ON public.interview_answer_feedback TO service_role;

ALTER TABLE public.interview_answer_feedback ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "interview_answer_feedback owner read" ON public.interview_answer_feedback;
CREATE POLICY "interview_answer_feedback owner read" ON public.interview_answer_feedback
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 4. Extend ai_daily_usage & consume_ai_daily_quota for 'interview_generate' and 'interview_feedback'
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
    feature IN (
      'chat',
      'slides',
      'resume_parse',
      'expertise',
      'quiz_generate',
      'placement_mock',
      'career_roadmap',
      'interview_generate',
      'interview_feedback'
    )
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

  IF p_feature NOT IN (
    'chat',
    'slides',
    'resume_parse',
    'expertise',
    'quiz_generate',
    'placement_mock',
    'career_roadmap',
    'interview_generate',
    'interview_feedback'
  ) OR p_limit IS NULL OR p_limit <= 0 THEN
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
