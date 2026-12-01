-- =========================================================================
-- Private Resume Report & AI Resume Comments:
-- 1. public.resume_reports (strictly owner-readable via RLS; written server-side)
-- 2. Extend ai_daily_usage & consume_ai_daily_quota for 'resume_report_ai'
-- Safe to run twice (idempotent). RLS enabled.
-- =========================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.resume_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL UNIQUE,
  resume_url text NULL,
  file_name text NULL,
  file_sha256 text NOT NULL CHECK (char_length(file_sha256) = 64),
  job_description text NOT NULL DEFAULT '' CHECK (char_length(job_description) <= 8000),
  total_score integer NOT NULL CHECK (total_score BETWEEN 0 AND 100),
  rubric_version text NOT NULL DEFAULT 'v1.0',
  rubric_breakdown jsonb NOT NULL DEFAULT '[]'::jsonb,
  originality_hints jsonb NOT NULL DEFAULT '[]'::jsonb,
  word_count integer NOT NULL DEFAULT 0 CHECK (word_count >= 0),
  ai_comments jsonb NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS resume_reports_user_updated_idx
  ON public.resume_reports (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS resume_reports_set_updated_at ON public.resume_reports;
CREATE TRIGGER resume_reports_set_updated_at
  BEFORE UPDATE ON public.resume_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.resume_reports FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.resume_reports TO authenticated;
GRANT ALL ON public.resume_reports TO service_role;

ALTER TABLE public.resume_reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resume_reports owner read only" ON public.resume_reports;
CREATE POLICY "resume_reports owner read only" ON public.resume_reports
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

-- Extend ai_daily_usage & consume_ai_daily_quota for 'resume_report_ai'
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
      'interview_feedback',
      'resume_report_ai'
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
    'interview_feedback',
    'resume_report_ai'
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
