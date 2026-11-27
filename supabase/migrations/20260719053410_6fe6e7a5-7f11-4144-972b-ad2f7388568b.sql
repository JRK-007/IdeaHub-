
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- USER TYPE ENUM --------------------------------------------------------
DO $$ BEGIN
  CREATE TYPE public.user_type AS ENUM (
    'school_student','college_student','professional','faculty','research_scholar','other'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- LOCATION --------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.countries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  iso2 text UNIQUE,
  phone_code text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.countries TO anon, authenticated;
GRANT ALL ON public.countries TO service_role;
ALTER TABLE public.countries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "countries public read" ON public.countries FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "countries admin write" ON public.countries FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE TABLE IF NOT EXISTS public.states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  country_id uuid NOT NULL REFERENCES public.countries(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (country_id, name)
);
CREATE INDEX IF NOT EXISTS idx_states_country ON public.states(country_id);
GRANT SELECT ON public.states TO anon, authenticated;
GRANT ALL ON public.states TO service_role;
ALTER TABLE public.states ENABLE ROW LEVEL SECURITY;
CREATE POLICY "states public read" ON public.states FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "states admin write" ON public.states FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE TABLE IF NOT EXISTS public.districts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  state_id uuid NOT NULL REFERENCES public.states(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (state_id, name)
);
CREATE INDEX IF NOT EXISTS idx_districts_state ON public.districts(state_id);
GRANT SELECT ON public.districts TO anon, authenticated;
GRANT ALL ON public.districts TO service_role;
ALTER TABLE public.districts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "districts public read" ON public.districts FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "districts admin write" ON public.districts FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE TABLE IF NOT EXISTS public.cities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id uuid NOT NULL REFERENCES public.districts(id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (district_id, name)
);
CREATE INDEX IF NOT EXISTS idx_cities_district ON public.cities(district_id);
GRANT SELECT ON public.cities TO anon, authenticated;
GRANT ALL ON public.cities TO service_role;
ALTER TABLE public.cities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cities public read" ON public.cities FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "cities admin write" ON public.cities FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

-- BOARDS & INSTITUTION TYPES -------------------------------------------
CREATE TABLE IF NOT EXISTS public.boards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  is_state boolean NOT NULL DEFAULT false,
  state_id uuid REFERENCES public.states(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.boards TO anon, authenticated;
GRANT ALL ON public.boards TO service_role;
ALTER TABLE public.boards ENABLE ROW LEVEL SECURITY;
CREATE POLICY "boards public read" ON public.boards FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "boards admin write" ON public.boards FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE TABLE IF NOT EXISTS public.institution_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  label text NOT NULL,
  category text NOT NULL DEFAULT 'higher_education',
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.institution_types TO anon, authenticated;
GRANT ALL ON public.institution_types TO service_role;
ALTER TABLE public.institution_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inst_types public read" ON public.institution_types FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "inst_types admin write" ON public.institution_types FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

-- INSTITUTIONS ---------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institutions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type_id uuid REFERENCES public.institution_types(id) ON DELETE SET NULL,
  name text NOT NULL,
  short_name text,
  aliases text[] NOT NULL DEFAULT '{}',
  country_id uuid REFERENCES public.countries(id) ON DELETE SET NULL,
  state_id uuid REFERENCES public.states(id) ON DELETE SET NULL,
  city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  logo_url text,
  website text,
  nirf_rank integer,
  source text,
  verified boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','rejected','duplicate')),
  duplicate_of uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  popularity integer NOT NULL DEFAULT 0,
  search_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_institutions_trgm ON public.institutions USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_institutions_state ON public.institutions(state_id);
CREATE INDEX IF NOT EXISTS idx_institutions_type ON public.institutions(type_id);
CREATE INDEX IF NOT EXISTS idx_institutions_status ON public.institutions(status);
GRANT SELECT ON public.institutions TO anon, authenticated;
GRANT ALL ON public.institutions TO service_role;
ALTER TABLE public.institutions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "institutions public read" ON public.institutions FOR SELECT TO anon, authenticated USING (status = 'active');
CREATE POLICY "institutions admin write" ON public.institutions FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE OR REPLACE FUNCTION public.institutions_refresh_search()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.search_text := lower(coalesce(NEW.name,'') || ' ' || coalesce(NEW.short_name,'') || ' ' || array_to_string(coalesce(NEW.aliases,'{}'::text[]), ' '));
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_institutions_search ON public.institutions;
CREATE TRIGGER trg_institutions_search BEFORE INSERT OR UPDATE ON public.institutions
  FOR EACH ROW EXECUTE FUNCTION public.institutions_refresh_search();

-- Institution requests -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.institution_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewer_id text,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_inst_req_status ON public.institution_requests(status);
GRANT SELECT, INSERT ON public.institution_requests TO authenticated;
GRANT ALL ON public.institution_requests TO service_role;
ALTER TABLE public.institution_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "inst_req owner read" ON public.institution_requests FOR SELECT TO authenticated
  USING (requested_by = public.clerk_user_id() OR public.has_role(public.clerk_user_id(), 'admin'));
CREATE POLICY "inst_req owner insert" ON public.institution_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = public.clerk_user_id());
CREATE POLICY "inst_req admin update" ON public.institution_requests FOR UPDATE TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

-- COMPANIES ------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  aliases text[] NOT NULL DEFAULT '{}',
  industry text,
  size text,
  hq_city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  hq_country_id uuid REFERENCES public.countries(id) ON DELETE SET NULL,
  logo_url text,
  website text,
  linkedin_url text,
  email_domains text[] NOT NULL DEFAULT '{}',
  verified boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','pending','rejected')),
  popularity integer NOT NULL DEFAULT 0,
  search_text text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_companies_trgm ON public.companies USING gin (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_companies_status ON public.companies(status);
GRANT SELECT ON public.companies TO anon, authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "companies public read" ON public.companies FOR SELECT TO anon, authenticated USING (status = 'active');
CREATE POLICY "companies admin write" ON public.companies FOR ALL TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

CREATE OR REPLACE FUNCTION public.companies_refresh_search()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.search_text := lower(coalesce(NEW.name,'') || ' ' || array_to_string(coalesce(NEW.aliases,'{}'::text[]), ' '));
  NEW.updated_at := now();
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_companies_search ON public.companies;
CREATE TRIGGER trg_companies_search BEFORE INSERT OR UPDATE ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.companies_refresh_search();

CREATE TABLE IF NOT EXISTS public.company_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requested_by text NOT NULL,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  reviewer_id text,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz
);
GRANT SELECT, INSERT ON public.company_requests TO authenticated;
GRANT ALL ON public.company_requests TO service_role;
ALTER TABLE public.company_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "co_req owner read" ON public.company_requests FOR SELECT TO authenticated
  USING (requested_by = public.clerk_user_id() OR public.has_role(public.clerk_user_id(), 'admin'));
CREATE POLICY "co_req owner insert" ON public.company_requests FOR INSERT TO authenticated
  WITH CHECK (requested_by = public.clerk_user_id());
CREATE POLICY "co_req admin update" ON public.company_requests FOR UPDATE TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

-- PROFILES additions ---------------------------------------------------
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS user_type public.user_type,
  ADD COLUMN IF NOT EXISTS country_id uuid REFERENCES public.countries(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS state_id uuid REFERENCES public.states(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS district_id uuid REFERENCES public.districts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS phone_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS email_verified boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS onboarding_step smallint NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

-- USER EDUCATION -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_education (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  institution_id uuid REFERENCES public.institutions(id) ON DELETE SET NULL,
  board_id uuid REFERENCES public.boards(id) ON DELETE SET NULL,
  level text CHECK (level IN ('school','undergraduate','postgraduate','doctorate','other')),
  class text,
  section text,
  degree text,
  department text,
  semester text,
  batch text,
  roll_number text,
  student_id text,
  graduation_year integer,
  is_current boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_user_education_user ON public.user_education(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_education TO authenticated;
GRANT ALL ON public.user_education TO service_role;
ALTER TABLE public.user_education ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_education owner" ON public.user_education FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "user_education public read" ON public.user_education FOR SELECT TO anon, authenticated USING (true);

-- PROFESSIONAL PROFILE -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.professional_profile (
  user_id text PRIMARY KEY,
  summary text,
  headline text,
  current_company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL,
  designation text,
  industry text,
  years_experience numeric,
  employment_type text,
  department text,
  managerial_level text,
  office_city_id uuid REFERENCES public.cities(id) ON DELETE SET NULL,
  professional_email text,
  linkedin_url text,
  portfolio_url text,
  github_url text,
  website_url text,
  expertise_areas text[] NOT NULL DEFAULT '{}',
  tools text[] NOT NULL DEFAULT '{}',
  tech_stack text[] NOT NULL DEFAULT '{}',
  languages text[] NOT NULL DEFAULT '{}',
  current_salary_band text,
  expected_salary_band text,
  open_to_jobs boolean NOT NULL DEFAULT false,
  open_to_freelance boolean NOT NULL DEFAULT false,
  open_to_mentoring boolean NOT NULL DEFAULT false,
  open_to_collaboration boolean NOT NULL DEFAULT false,
  mentorship_availability text,
  consulting_availability text,
  speaking_experience text,
  faculty_subject text,
  research_area text,
  supervisor text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.professional_profile TO authenticated;
GRANT ALL ON public.professional_profile TO service_role;
ALTER TABLE public.professional_profile ENABLE ROW LEVEL SECURITY;
CREATE POLICY "prof_profile owner write" ON public.professional_profile FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "prof_profile public read" ON public.professional_profile FOR SELECT TO anon, authenticated USING (true);

-- USER VERIFICATIONS ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('email','phone','student','faculty','professional','resume','linkedin','organization')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','verified','rejected')),
  evidence_url text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind)
);
CREATE INDEX IF NOT EXISTS idx_user_verif_user ON public.user_verifications(user_id);
GRANT SELECT ON public.user_verifications TO anon, authenticated;
GRANT INSERT, UPDATE ON public.user_verifications TO authenticated;
GRANT ALL ON public.user_verifications TO service_role;
ALTER TABLE public.user_verifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "user_verif public read" ON public.user_verifications FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "user_verif owner write" ON public.user_verifications FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

-- Updated_at triggers --------------------------------------------------
DROP TRIGGER IF EXISTS trg_user_edu_updated ON public.user_education;
CREATE TRIGGER trg_user_edu_updated BEFORE UPDATE ON public.user_education
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS trg_prof_profile_updated ON public.professional_profile;
CREATE TRIGGER trg_prof_profile_updated BEFORE UPDATE ON public.professional_profile
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS trg_user_verif_updated ON public.user_verifications;
CREATE TRIGGER trg_user_verif_updated BEFORE UPDATE ON public.user_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Fuzzy search RPCs ----------------------------------------------------
CREATE OR REPLACE FUNCTION public.search_institutions(
  q text,
  p_state_id uuid DEFAULT NULL,
  p_type_key text DEFAULT NULL,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid, name text, short_name text, aliases text[], logo_url text,
  city_name text, state_name text, type_key text, score real
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT
    i.id, i.name, i.short_name, i.aliases, i.logo_url,
    c.name, s.name, t.key,
    GREATEST(
      similarity(i.search_text, lower(coalesce(q,''))),
      CASE WHEN i.search_text ILIKE lower(coalesce(q,'')) || '%' THEN 1.0 ELSE 0 END,
      CASE WHEN i.search_text ILIKE '%' || lower(coalesce(q,'')) || '%' THEN 0.5 ELSE 0 END
    )::real
  FROM public.institutions i
  LEFT JOIN public.cities c ON c.id = i.city_id
  LEFT JOIN public.states s ON s.id = i.state_id
  LEFT JOIN public.institution_types t ON t.id = i.type_id
  WHERE i.status = 'active'
    AND (p_state_id IS NULL OR i.state_id = p_state_id)
    AND (p_type_key IS NULL OR t.key = p_type_key)
    AND (
      coalesce(q,'') = ''
      OR i.search_text % lower(q)
      OR i.search_text ILIKE '%' || lower(q) || '%'
    )
  ORDER BY 9 DESC, i.popularity DESC, i.name ASC
  LIMIT p_limit;
$$;
REVOKE EXECUTE ON FUNCTION public.search_institutions(text, uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_institutions(text, uuid, text, integer) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.search_companies(
  q text,
  p_limit integer DEFAULT 20
)
RETURNS TABLE (
  id uuid, name text, aliases text[], logo_url text,
  industry text, website text, score real
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT c.id, c.name, c.aliases, c.logo_url, c.industry, c.website,
    GREATEST(
      similarity(c.search_text, lower(coalesce(q,''))),
      CASE WHEN c.search_text ILIKE lower(coalesce(q,'')) || '%' THEN 1.0 ELSE 0 END,
      CASE WHEN c.search_text ILIKE '%' || lower(coalesce(q,'')) || '%' THEN 0.5 ELSE 0 END
    )::real
  FROM public.companies c
  WHERE c.status = 'active'
    AND (
      coalesce(q,'') = ''
      OR c.search_text % lower(q)
      OR c.search_text ILIKE '%' || lower(q) || '%'
    )
  ORDER BY 7 DESC, c.popularity DESC, c.name ASC
  LIMIT p_limit;
$$;
REVOKE EXECUTE ON FUNCTION public.search_companies(text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.search_companies(text, integer) TO anon, authenticated, service_role;

-- SEED countries + states ---------------------------------------------
INSERT INTO public.countries (name, iso2, phone_code) VALUES
  ('India','IN','+91'),('United States','US','+1'),('United Kingdom','GB','+44'),
  ('Canada','CA','+1'),('Australia','AU','+61'),('Singapore','SG','+65'),
  ('United Arab Emirates','AE','+971'),('Germany','DE','+49')
ON CONFLICT (name) DO NOTHING;

WITH ic AS (SELECT id FROM public.countries WHERE iso2='IN')
INSERT INTO public.states (country_id, name, code)
SELECT ic.id, s.name, s.code FROM ic, (VALUES
  ('Andhra Pradesh','AP'),('Arunachal Pradesh','AR'),('Assam','AS'),('Bihar','BR'),
  ('Chhattisgarh','CG'),('Goa','GA'),('Gujarat','GJ'),('Haryana','HR'),
  ('Himachal Pradesh','HP'),('Jharkhand','JH'),('Karnataka','KA'),('Kerala','KL'),
  ('Madhya Pradesh','MP'),('Maharashtra','MH'),('Manipur','MN'),('Meghalaya','ML'),
  ('Mizoram','MZ'),('Nagaland','NL'),('Odisha','OD'),('Punjab','PB'),
  ('Rajasthan','RJ'),('Sikkim','SK'),('Tamil Nadu','TN'),('Telangana','TS'),
  ('Tripura','TR'),('Uttar Pradesh','UP'),('Uttarakhand','UK'),('West Bengal','WB'),
  ('Delhi','DL'),('Jammu and Kashmir','JK'),('Ladakh','LA'),('Puducherry','PY'),
  ('Chandigarh','CH'),('Andaman and Nicobar','AN'),('Dadra and Nagar Haveli and Daman and Diu','DN'),
  ('Lakshadweep','LD')
) AS s(name, code)
ON CONFLICT (country_id, name) DO NOTHING;

INSERT INTO public.districts (state_id, name)
SELECT s.id, s.name FROM public.states s
ON CONFLICT (state_id, name) DO NOTHING;

INSERT INTO public.cities (district_id, name)
SELECT d.id, d.name FROM public.districts d
ON CONFLICT (district_id, name) DO NOTHING;

-- Boards ---------------------------------------------------------------
INSERT INTO public.boards (key, label, is_state) VALUES
  ('CBSE','CBSE',false),('ICSE','ICSE / CISCE',false),('IB','International Baccalaureate',false),
  ('CAMBRIDGE','Cambridge (CIE)',false),('NIOS','NIOS',false),('STATE','State Board',true)
ON CONFLICT (key) DO NOTHING;

-- Institution types ---------------------------------------------------
INSERT INTO public.institution_types (key, label, category) VALUES
  ('school','School','school'),
  ('engineering','Engineering College','higher_education'),
  ('medical','Medical College','higher_education'),
  ('mba','MBA / Business School','higher_education'),
  ('law','Law College','higher_education'),
  ('arts','Arts & Science College','higher_education'),
  ('polytechnic','Polytechnic / ITI','higher_education'),
  ('university','University','higher_education'),
  ('research','Research Institute','research'),
  ('international','International University','higher_education')
ON CONFLICT (key) DO NOTHING;

-- Institutions seed ---------------------------------------------------
WITH t_eng AS (SELECT id FROM public.institution_types WHERE key='engineering'),
     t_med AS (SELECT id FROM public.institution_types WHERE key='medical'),
     t_mba AS (SELECT id FROM public.institution_types WHERE key='mba'),
     t_univ AS (SELECT id FROM public.institution_types WHERE key='university'),
     t_intl AS (SELECT id FROM public.institution_types WHERE key='international'),
     india AS (SELECT id FROM public.countries WHERE iso2='IN')
INSERT INTO public.institutions (type_id, name, short_name, aliases, country_id, popularity, source)
SELECT * FROM (VALUES
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Bombay','IIT Bombay',ARRAY['IITB','IIT Mumbai','iit-b'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Delhi','IIT Delhi',ARRAY['IITD','iit-d'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Madras','IIT Madras',ARRAY['IITM','IIT Chennai'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Kanpur','IIT Kanpur',ARRAY['IITK'],(SELECT id FROM india),95,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Kharagpur','IIT Kharagpur',ARRAY['IITKGP','IIT KGP'],(SELECT id FROM india),95,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Roorkee','IIT Roorkee',ARRAY['IITR'],(SELECT id FROM india),90,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Guwahati','IIT Guwahati',ARRAY['IITG'],(SELECT id FROM india),90,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology Hyderabad','IIT Hyderabad',ARRAY['IITH'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_eng), 'Indian Institute of Technology BHU Varanasi','IIT BHU',ARRAY['IIT-BHU'],(SELECT id FROM india),85,'seed'),
  ((SELECT id FROM t_eng), 'National Institute of Technology Tiruchirappalli','NIT Trichy',ARRAY['NITT','NIT-T'],(SELECT id FROM india),85,'seed'),
  ((SELECT id FROM t_eng), 'National Institute of Technology Karnataka','NITK Surathkal',ARRAY['NITK'],(SELECT id FROM india),83,'seed'),
  ((SELECT id FROM t_eng), 'National Institute of Technology Warangal','NIT Warangal',ARRAY['NITW'],(SELECT id FROM india),83,'seed'),
  ((SELECT id FROM t_eng), 'National Institute of Technology Rourkela','NIT Rourkela',ARRAY['NITR'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_eng), 'National Institute of Technology Calicut','NIT Calicut',ARRAY['NITC'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_eng), 'Birla Institute of Technology and Science Pilani','BITS Pilani',ARRAY['BITS','BITSP'],(SELECT id FROM india),95,'seed'),
  ((SELECT id FROM t_eng), 'Vellore Institute of Technology','VIT Vellore',ARRAY['VIT'],(SELECT id FROM india),85,'seed'),
  ((SELECT id FROM t_eng), 'Amrita Vishwa Vidyapeetham','Amrita University',ARRAY['Amrita','Amr','Amrita School of Engineering'],(SELECT id FROM india),82,'seed'),
  ((SELECT id FROM t_eng), 'PSG College of Technology','PSG Tech',ARRAY['PSG','PSGCT'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_univ),'Anna University','Anna University',ARRAY['Anna','AU Chennai'],(SELECT id FROM india),85,'seed'),
  ((SELECT id FROM t_eng), 'SRM Institute of Science and Technology','SRM',ARRAY['SRMIST','SRM University'],(SELECT id FROM india),78,'seed'),
  ((SELECT id FROM t_eng), 'Manipal Institute of Technology','MIT Manipal',ARRAY['MIT-Manipal'],(SELECT id FROM india),78,'seed'),
  ((SELECT id FROM t_eng), 'Delhi Technological University','DTU',ARRAY['Delhi College of Engineering','DCE'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_eng), 'Netaji Subhas University of Technology','NSUT',ARRAY['NSIT'],(SELECT id FROM india),75,'seed'),
  ((SELECT id FROM t_eng), 'International Institute of Information Technology Hyderabad','IIIT Hyderabad',ARRAY['IIIT-H','IIITH'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_eng), 'International Institute of Information Technology Bangalore','IIIT Bangalore',ARRAY['IIIT-B','IIITB'],(SELECT id FROM india),82,'seed'),
  ((SELECT id FROM t_univ),'Indian Institute of Science','IISc Bangalore',ARRAY['IISc','IIS'],(SELECT id FROM india),98,'seed'),
  ((SELECT id FROM t_univ),'Jawaharlal Nehru University','JNU',ARRAY['JNU Delhi'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_univ),'University of Delhi','Delhi University',ARRAY['DU'],(SELECT id FROM india),92,'seed'),
  ((SELECT id FROM t_univ),'Banaras Hindu University','BHU',ARRAY['Banaras'],(SELECT id FROM india),85,'seed'),
  ((SELECT id FROM t_univ),'Aligarh Muslim University','AMU',ARRAY['Aligarh'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_univ),'University of Hyderabad','UoH',ARRAY['HCU'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_univ),'Jamia Millia Islamia','Jamia',ARRAY['JMI'],(SELECT id FROM india),80,'seed'),
  ((SELECT id FROM t_med),'All India Institute of Medical Sciences Delhi','AIIMS Delhi',ARRAY['AIIMS'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_med),'Christian Medical College Vellore','CMC Vellore',ARRAY['CMC'],(SELECT id FROM india),92,'seed'),
  ((SELECT id FROM t_med),'Armed Forces Medical College','AFMC Pune',ARRAY['AFMC'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_med),'JIPMER Puducherry','JIPMER',ARRAY['Jawaharlal Institute'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_med),'Kasturba Medical College Manipal','KMC Manipal',ARRAY['KMC'],(SELECT id FROM india),82,'seed'),
  ((SELECT id FROM t_mba),'Indian Institute of Management Ahmedabad','IIM Ahmedabad',ARRAY['IIMA'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_mba),'Indian Institute of Management Bangalore','IIM Bangalore',ARRAY['IIMB'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_mba),'Indian Institute of Management Calcutta','IIM Calcutta',ARRAY['IIMC'],(SELECT id FROM india),100,'seed'),
  ((SELECT id FROM t_mba),'Indian Institute of Management Lucknow','IIM Lucknow',ARRAY['IIML'],(SELECT id FROM india),92,'seed'),
  ((SELECT id FROM t_mba),'Indian School of Business','ISB Hyderabad',ARRAY['ISB'],(SELECT id FROM india),95,'seed'),
  ((SELECT id FROM t_mba),'Xavier Labour Relations Institute','XLRI Jamshedpur',ARRAY['XLRI'],(SELECT id FROM india),90,'seed'),
  ((SELECT id FROM t_mba),'Faculty of Management Studies Delhi','FMS Delhi',ARRAY['FMS'],(SELECT id FROM india),88,'seed'),
  ((SELECT id FROM t_intl),'Massachusetts Institute of Technology','MIT',ARRAY['MIT USA'],NULL,100,'seed'),
  ((SELECT id FROM t_intl),'Stanford University','Stanford',ARRAY['Stanford Univ'],NULL,100,'seed'),
  ((SELECT id FROM t_intl),'Harvard University','Harvard',ARRAY[]::text[],NULL,100,'seed'),
  ((SELECT id FROM t_intl),'University of California Berkeley','UC Berkeley',ARRAY['Berkeley','UCB'],NULL,95,'seed'),
  ((SELECT id FROM t_intl),'Carnegie Mellon University','CMU',ARRAY['Carnegie Mellon'],NULL,95,'seed'),
  ((SELECT id FROM t_intl),'University of Cambridge','Cambridge',ARRAY['Cambridge Univ'],NULL,98,'seed'),
  ((SELECT id FROM t_intl),'University of Oxford','Oxford',ARRAY['Oxford Univ'],NULL,98,'seed'),
  ((SELECT id FROM t_intl),'National University of Singapore','NUS',ARRAY['NUS Singapore'],NULL,90,'seed'),
  ((SELECT id FROM t_intl),'Nanyang Technological University','NTU',ARRAY['NTU Singapore'],NULL,88,'seed'),
  ((SELECT id FROM t_intl),'ETH Zurich','ETH',ARRAY['ETH Zurich'],NULL,92,'seed'),
  ((SELECT id FROM t_intl),'University of Toronto','U of T',ARRAY['UofT','Toronto'],NULL,88,'seed')
) AS v(type_id, name, short_name, aliases, country_id, popularity, source);

-- Companies seed -------------------------------------------------------
INSERT INTO public.companies (name, aliases, industry, size, website, email_domains, popularity) VALUES
  ('Google', ARRAY['Alphabet','Google Inc'], 'Technology','10000+','https://google.com',ARRAY['google.com'],100),
  ('Microsoft', ARRAY['MSFT'], 'Technology','10000+','https://microsoft.com',ARRAY['microsoft.com'],100),
  ('Amazon', ARRAY['AWS','Amazon Web Services'], 'Technology','10000+','https://amazon.com',ARRAY['amazon.com'],100),
  ('Meta', ARRAY['Facebook','Meta Platforms'], 'Technology','10000+','https://meta.com',ARRAY['meta.com','facebook.com'],98),
  ('Apple', ARRAY['Apple Inc'], 'Technology','10000+','https://apple.com',ARRAY['apple.com'],100),
  ('Netflix', ARRAY[]::text[], 'Media & Entertainment','10000+','https://netflix.com',ARRAY['netflix.com'],90),
  ('Tesla', ARRAY[]::text[], 'Automotive','10000+','https://tesla.com',ARRAY['tesla.com'],92),
  ('NVIDIA', ARRAY[]::text[], 'Semiconductors','10000+','https://nvidia.com',ARRAY['nvidia.com'],95),
  ('OpenAI', ARRAY[]::text[], 'AI Research','1000-5000','https://openai.com',ARRAY['openai.com'],95),
  ('Anthropic', ARRAY[]::text[], 'AI Research','500-1000','https://anthropic.com',ARRAY['anthropic.com'],90),
  ('Tata Consultancy Services', ARRAY['TCS'], 'IT Services','10000+','https://tcs.com',ARRAY['tcs.com'],95),
  ('Infosys', ARRAY['Infosys Ltd'], 'IT Services','10000+','https://infosys.com',ARRAY['infosys.com'],92),
  ('Wipro', ARRAY[]::text[], 'IT Services','10000+','https://wipro.com',ARRAY['wipro.com'],88),
  ('HCL Technologies', ARRAY['HCL'], 'IT Services','10000+','https://hcltech.com',ARRAY['hcl.com','hcltech.com'],85),
  ('Tech Mahindra', ARRAY[]::text[], 'IT Services','10000+','https://techmahindra.com',ARRAY['techmahindra.com'],82),
  ('Accenture', ARRAY[]::text[], 'Consulting','10000+','https://accenture.com',ARRAY['accenture.com'],92),
  ('Deloitte', ARRAY[]::text[], 'Consulting','10000+','https://deloitte.com',ARRAY['deloitte.com'],92),
  ('IBM', ARRAY[]::text[], 'Technology','10000+','https://ibm.com',ARRAY['ibm.com'],90),
  ('Oracle', ARRAY[]::text[], 'Technology','10000+','https://oracle.com',ARRAY['oracle.com'],88),
  ('SAP', ARRAY[]::text[], 'Enterprise Software','10000+','https://sap.com',ARRAY['sap.com'],85),
  ('Salesforce', ARRAY[]::text[], 'SaaS','10000+','https://salesforce.com',ARRAY['salesforce.com'],90),
  ('Adobe', ARRAY[]::text[], 'Software','10000+','https://adobe.com',ARRAY['adobe.com'],88),
  ('Flipkart', ARRAY[]::text[], 'E-commerce','10000+','https://flipkart.com',ARRAY['flipkart.com'],90),
  ('Zomato', ARRAY[]::text[], 'Food Tech','5000-10000','https://zomato.com',ARRAY['zomato.com'],85),
  ('Swiggy', ARRAY[]::text[], 'Food Tech','5000-10000','https://swiggy.com',ARRAY['swiggy.com'],85),
  ('Ola', ARRAY['ANI Technologies'], 'Mobility','5000-10000','https://olacabs.com',ARRAY['olacabs.com'],82),
  ('Paytm', ARRAY['One97'], 'Fintech','5000-10000','https://paytm.com',ARRAY['paytm.com'],85),
  ('Razorpay', ARRAY[]::text[], 'Fintech','1000-5000','https://razorpay.com',ARRAY['razorpay.com'],82),
  ('Freshworks', ARRAY[]::text[], 'SaaS','5000-10000','https://freshworks.com',ARRAY['freshworks.com'],80),
  ('Zoho Corporation', ARRAY['Zoho'], 'SaaS','5000-10000','https://zoho.com',ARRAY['zoho.com'],85),
  ('Reliance Industries', ARRAY['Reliance','Jio'], 'Conglomerate','10000+','https://ril.com',ARRAY['ril.com','jio.com'],95),
  ('HDFC Bank', ARRAY[]::text[], 'Banking','10000+','https://hdfcbank.com',ARRAY['hdfcbank.com'],90),
  ('ICICI Bank', ARRAY[]::text[], 'Banking','10000+','https://icicibank.com',ARRAY['icicibank.com'],90),
  ('State Bank of India', ARRAY['SBI'], 'Banking','10000+','https://sbi.co.in',ARRAY['sbi.co.in'],92);
