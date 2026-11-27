
CREATE TABLE IF NOT EXISTS public.user_skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  verification TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_skills TO authenticated, anon;
GRANT ALL ON public.user_skills TO service_role;
ALTER TABLE public.user_skills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_skills all" ON public.user_skills FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.user_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  link TEXT,
  technologies TEXT[] DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_projects TO authenticated, anon;
GRANT ALL ON public.user_projects TO service_role;
ALTER TABLE public.user_projects ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_projects all" ON public.user_projects FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.user_certifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  issuer TEXT,
  issue_date TEXT,
  credential_url TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_certifications TO authenticated, anon;
GRANT ALL ON public.user_certifications TO service_role;
ALTER TABLE public.user_certifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_certifications all" ON public.user_certifications FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.user_languages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  proficiency TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_languages TO authenticated, anon;
GRANT ALL ON public.user_languages TO service_role;
ALTER TABLE public.user_languages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_languages all" ON public.user_languages FOR ALL USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.resume_parsing_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  resume_url TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  extracted JSONB,
  error TEXT,
  model TEXT,
  used_ocr BOOLEAN DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_parsing_logs TO authenticated, anon;
GRANT ALL ON public.resume_parsing_logs TO service_role;
ALTER TABLE public.resume_parsing_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "resume_parsing_logs all" ON public.resume_parsing_logs FOR ALL USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS user_skills_user_idx ON public.user_skills(user_id);
CREATE INDEX IF NOT EXISTS user_projects_user_idx ON public.user_projects(user_id);
CREATE INDEX IF NOT EXISTS user_certifications_user_idx ON public.user_certifications(user_id);
CREATE INDEX IF NOT EXISTS user_languages_user_idx ON public.user_languages(user_id);
CREATE INDEX IF NOT EXISTS resume_parsing_logs_user_idx ON public.resume_parsing_logs(user_id);

INSERT INTO public.reward_rules (key, amount, one_time, active, description) VALUES
  ('resume_parsed_approved', 25, false, true, 'Resume parsed and approved'),
  ('resume_education_added', 10, false, true, 'Education imported from resume'),
  ('resume_projects_added', 10, false, true, 'Projects imported from resume'),
  ('resume_skills_added', 10, false, true, 'Skills imported from resume'),
  ('resume_links_added', 10, false, true, 'Links imported from resume'),
  ('profile_100_complete', 50, true, true, 'Profile 100% complete')
ON CONFLICT (key) DO NOTHING;
