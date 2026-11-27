
-- Restrict SELECT on sensitive tables to owner only
DROP POLICY IF EXISTS "prof_profile public read" ON public.professional_profile;
CREATE POLICY "prof_profile owner read" ON public.professional_profile
  FOR SELECT TO authenticated USING (user_id = clerk_user_id());
REVOKE SELECT ON public.professional_profile FROM anon;

DROP POLICY IF EXISTS "user_education public read" ON public.user_education;
CREATE POLICY "user_education owner read" ON public.user_education
  FOR SELECT TO authenticated USING (user_id = clerk_user_id());
REVOKE SELECT ON public.user_education FROM anon;

DROP POLICY IF EXISTS "user_verif public read" ON public.user_verifications;
CREATE POLICY "user_verif owner read" ON public.user_verifications
  FOR SELECT TO authenticated USING (user_id = clerk_user_id());
REVOKE SELECT ON public.user_verifications FROM anon;

-- Restrict profiles SELECT to owner only, and revoke anon access
DROP POLICY IF EXISTS "profiles public read" ON public.profiles;
CREATE POLICY "profiles owner read" ON public.profiles
  FOR SELECT TO authenticated USING (user_id = clerk_user_id());
REVOKE SELECT ON public.profiles FROM anon;

-- Atomic daily reward ledger to prevent double-claim race
CREATE TABLE IF NOT EXISTS public.daily_rewards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  claimed_date date NOT NULL,
  coins_earned numeric NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, claimed_date)
);
GRANT SELECT ON public.daily_rewards TO authenticated;
GRANT ALL ON public.daily_rewards TO service_role;
ALTER TABLE public.daily_rewards ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "daily_rewards owner read" ON public.daily_rewards;
CREATE POLICY "daily_rewards owner read" ON public.daily_rewards
  FOR SELECT TO authenticated USING (user_id = clerk_user_id());

-- Move foreign tables out of API-exposed public schema
CREATE SCHEMA IF NOT EXISTS private;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.foreign_tables WHERE foreign_table_schema='public' AND foreign_table_name='idea-hub-plus-v2') THEN
    EXECUTE 'ALTER FOREIGN TABLE public."idea-hub-plus-v2" SET SCHEMA private';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.foreign_tables WHERE foreign_table_schema='public' AND foreign_table_name='idea-hub-plus-v2-1') THEN
    EXECUTE 'ALTER FOREIGN TABLE public."idea-hub-plus-v2-1" SET SCHEMA private';
  END IF;
END$$;
