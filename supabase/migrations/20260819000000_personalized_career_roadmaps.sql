-- =========================================================================
-- Personalized Career Roadmaps, Admin Trusted Sources, and 'career_roadmap' Quota
-- Safe to run twice (idempotent). RLS enabled on all new tables.
-- =========================================================================
BEGIN;

-- 1. Admin-maintained catalog of trusted career & skill sources
CREATE TABLE IF NOT EXISTS public.career_trusted_sources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 180),
  publisher text NOT NULL CHECK (char_length(trim(publisher)) BETWEEN 2 AND 140),
  url text NOT NULL CHECK (
    url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/.*)?$'
    AND char_length(url) <= 500
  ),
  published_date date NOT NULL,
  roles text[] NOT NULL DEFAULT '{}' CHECK (cardinality(roles) BETWEEN 1 AND 25),
  notes text NULL CHECK (notes IS NULL OR char_length(trim(notes)) <= 400),
  is_active boolean NOT NULL DEFAULT true,
  created_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (url)
);

CREATE INDEX IF NOT EXISTS career_trusted_sources_active_date_idx
  ON public.career_trusted_sources (is_active, published_date DESC);

DROP TRIGGER IF EXISTS career_trusted_sources_set_updated_at ON public.career_trusted_sources;
CREATE TRIGGER career_trusted_sources_set_updated_at
  BEFORE UPDATE ON public.career_trusted_sources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.career_trusted_sources FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.career_trusted_sources TO anon, authenticated;
GRANT ALL ON public.career_trusted_sources TO service_role;

ALTER TABLE public.career_trusted_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "career_trusted_sources read active or admin" ON public.career_trusted_sources;
CREATE POLICY "career_trusted_sources read active or admin" ON public.career_trusted_sources
  FOR SELECT TO anon, authenticated
  USING (
    is_active = true
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- Seed initial official career & government skill sources (admins can add/edit/remove)
INSERT INTO public.career_trusted_sources (
  title,
  publisher,
  url,
  published_date,
  roles,
  notes,
  is_active
)
VALUES
  (
    'Occupational Outlook Handbook: Computer and Information Technology',
    'U.S. Bureau of Labor Statistics',
    'https://www.bls.gov/ooh/computer-and-information-technology/home.htm',
    '2025-04-18',
    ARRAY['Software Engineer', 'Backend Developer', 'Frontend Developer', 'Full Stack Developer', 'Data Analyst', 'Cloud Engineer', 'Cybersecurity Analyst'],
    'Official occupational scope, typical education paths, and core technical duties.',
    true
  ),
  (
    'Engineering Occupations Overview',
    'U.S. Bureau of Labor Statistics',
    'https://www.bls.gov/ooh/architecture-and-engineering/home.htm',
    '2025-04-18',
    ARRAY['Embedded Engineer', 'Electronics Engineer', 'Mechanical Engineer', 'Robotics Engineer', 'Hardware Engineer'],
    'Official engineering discipline pathways, foundational coursework, and competencies.',
    true
  ),
  (
    'National Career Service Career Paths & Skills',
    'Ministry of Labour & Employment, Government of India',
    'https://www.ncs.gov.in/',
    '2025-01-15',
    ARRAY['Software Engineer', 'Data Analyst', 'Embedded Engineer', 'Business Analyst', 'Digital Marketing'],
    'Official government career counseling portal and national skill frameworks.',
    true
  ),
  (
    'Skill India Digital Hub Qualification Packs',
    'Ministry of Skill Development and Entrepreneurship (NSDC)',
    'https://www.skillindiadigital.gov.in/',
    '2025-02-01',
    ARRAY['Software Engineer', 'Embedded Engineer', 'Electronics Engineer', 'Data Analyst', 'Cloud Engineer'],
    'Government-endorsed skill courses and national occupational standards.',
    true
  ),
  (
    'How We Hire & Student Technical Prep Guide',
    'Google Careers',
    'https://careers.google.com/how-we-hire/',
    '2025-01-10',
    ARRAY['Software Engineer', 'Backend Developer', 'Frontend Developer', 'Full Stack Developer', 'Machine Learning Engineer', 'Product Manager'],
    'Official company hiring process overview, role competencies, and interview preparation focus.',
    true
  ),
  (
    'Microsoft Learn Career Paths',
    'Microsoft',
    'https://learn.microsoft.com/en-us/training/career-paths/',
    '2025-03-01',
    ARRAY['Software Engineer', 'Cloud Engineer', 'DevOps Engineer', 'Data Analyst', 'Data Engineer', 'AI Engineer'],
    'Official role-based technical learning paths and free structured modules.',
    true
  )
ON CONFLICT (url) DO NOTHING;

-- 2. Per-user Personalized Career Roadmaps (written strictly server-side)
CREATE TABLE IF NOT EXISTS public.personalized_roadmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  target_role text NOT NULL CHECK (char_length(trim(target_role)) BETWEEN 2 AND 140),
  weekly_hours integer NOT NULL CHECK (weekly_hours BETWEEN 1 AND 80),
  skill_ratings jsonb NOT NULL DEFAULT '[]'::jsonb,
  starting_level text NOT NULL CHECK (starting_level IN ('Beginner', 'Intermediate', 'Advanced')),
  summary text NOT NULL CHECK (char_length(trim(summary)) BETWEEN 5 AND 1500),
  known_skills jsonb NOT NULL DEFAULT '[]'::jsonb,
  skill_gaps jsonb NOT NULL DEFAULT '[]'::jsonb,
  profile_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  estimated_total_hours integer NOT NULL DEFAULT 0 CHECK (estimated_total_hours >= 0),
  estimated_weeks integer NOT NULL DEFAULT 1 CHECK (estimated_weeks >= 1),
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  completed_step_ids text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS personalized_roadmaps_user_updated_idx
  ON public.personalized_roadmaps (user_id, updated_at DESC);

DROP TRIGGER IF EXISTS personalized_roadmaps_set_updated_at ON public.personalized_roadmaps;
CREATE TRIGGER personalized_roadmaps_set_updated_at
  BEFORE UPDATE ON public.personalized_roadmaps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.personalized_roadmaps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.personalized_roadmaps TO authenticated;
GRANT ALL ON public.personalized_roadmaps TO service_role;

ALTER TABLE public.personalized_roadmaps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "personalized_roadmaps owner read" ON public.personalized_roadmaps;
CREATE POLICY "personalized_roadmaps owner read" ON public.personalized_roadmaps
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 3. Extend ai_daily_usage & consume_ai_daily_quota for 'career_roadmap' (3 per day)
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
      'career_roadmap'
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
    'career_roadmap'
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
