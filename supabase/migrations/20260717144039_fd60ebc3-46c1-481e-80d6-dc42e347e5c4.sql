
-- =========================================================================
-- Helper: extract Clerk user id from JWT. Returns NULL if no JWT.
-- =========================================================================
CREATE OR REPLACE FUNCTION public.clerk_user_id()
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT NULLIF(current_setting('request.jwt.claims', true)::jsonb ->> 'sub', '')
$$;

-- Fix mutable search_path on community_role_rank
CREATE OR REPLACE FUNCTION public.community_role_rank(_role text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT CASE _role
    WHEN 'admin' THEN 4
    WHEN 'moderator' THEN 3
    WHEN 'contributor' THEN 2
    WHEN 'follower' THEN 1
    WHEN 'member' THEN 1
    ELSE 0
  END;
$$;

-- =========================================================================
-- Revoke public EXECUTE on SECURITY DEFINER RPCs. Edge functions use
-- service_role which bypasses these grants; browser clients cannot invoke.
-- =========================================================================
REVOKE EXECUTE ON FUNCTION public.award_coins(text, numeric, text, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.spend_coins(text, numeric, text, text, text, text, jsonb) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.claim_one_time_reward(text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.deduct_coins_and_join_community(text, uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.has_role(text, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.has_community_role(text, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.award_coins(text, numeric, text, text, text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.spend_coins(text, numeric, text, text, text, text, jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION public.claim_one_time_reward(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.deduct_coins_and_join_community(text, uuid, integer) TO service_role;

-- =========================================================================
-- PROFILES
-- =========================================================================
DROP POLICY IF EXISTS "profiles read" ON public.profiles;
DROP POLICY IF EXISTS "profiles insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles update" ON public.profiles;
DROP POLICY IF EXISTS "profiles delete" ON public.profiles;

CREATE POLICY "profiles public read" ON public.profiles
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "profiles owner insert" ON public.profiles
  FOR INSERT TO authenticated WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "profiles owner update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "profiles owner delete" ON public.profiles
  FOR DELETE TO authenticated USING (user_id = public.clerk_user_id());

-- =========================================================================
-- GOALS + progress + completions
-- =========================================================================
DROP POLICY IF EXISTS "goals read" ON public.goals;
DROP POLICY IF EXISTS "goals insert" ON public.goals;
DROP POLICY IF EXISTS "goals update" ON public.goals;
DROP POLICY IF EXISTS "goals delete" ON public.goals;

CREATE POLICY "goals own or public read" ON public.goals
  FOR SELECT TO anon, authenticated
  USING (COALESCE(is_public, false) = true OR user_id = public.clerk_user_id());
CREATE POLICY "goals owner insert" ON public.goals
  FOR INSERT TO authenticated WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "goals owner update" ON public.goals
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "goals owner delete" ON public.goals
  FOR DELETE TO authenticated USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "gp read" ON public.goal_progress;
DROP POLICY IF EXISTS "gp insert" ON public.goal_progress;
DROP POLICY IF EXISTS "gp update" ON public.goal_progress;
DROP POLICY IF EXISTS "gp delete" ON public.goal_progress;

CREATE POLICY "gp owner all" ON public.goal_progress
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id()));

DROP POLICY IF EXISTS "gc read" ON public.goal_completions;
DROP POLICY IF EXISTS "gc insert" ON public.goal_completions;
DROP POLICY IF EXISTS "gc update" ON public.goal_completions;
DROP POLICY IF EXISTS "gc delete" ON public.goal_completions;

CREATE POLICY "gc owner all" ON public.goal_completions
  FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id()));

-- =========================================================================
-- USER COINS + coin transactions + reward claims
-- =========================================================================
DROP POLICY IF EXISTS "uc read" ON public.user_coins;
DROP POLICY IF EXISTS "uc insert" ON public.user_coins;
DROP POLICY IF EXISTS "uc update" ON public.user_coins;
DROP POLICY IF EXISTS "uc delete" ON public.user_coins;

CREATE POLICY "uc owner read" ON public.user_coins
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());
-- Writes only via service_role (edge functions); no anon/authenticated policy.

DROP POLICY IF EXISTS "Users can view coin transactions" ON public.coin_transactions;
CREATE POLICY "coin_tx owner read" ON public.coin_transactions
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "Users can view reward claims" ON public.reward_claims;
CREATE POLICY "reward_claims owner read" ON public.reward_claims
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());

-- Reduce grants so anon cannot INSERT/UPDATE/DELETE at all
REVOKE INSERT, UPDATE, DELETE ON public.user_coins FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.coin_transactions FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.reward_claims FROM anon, authenticated;

-- =========================================================================
-- COMMUNITIES + members + posts
-- =========================================================================
DROP POLICY IF EXISTS "communities read" ON public.communities;
DROP POLICY IF EXISTS "communities insert" ON public.communities;
DROP POLICY IF EXISTS "communities update" ON public.communities;
DROP POLICY IF EXISTS "communities delete" ON public.communities;

CREATE POLICY "communities public read" ON public.communities
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "communities creator insert" ON public.communities
  FOR INSERT TO authenticated
  WITH CHECK (admin_user_id = public.clerk_user_id());
CREATE POLICY "communities admin update" ON public.communities
  FOR UPDATE TO authenticated
  USING (public.has_community_role(public.clerk_user_id(), id, 'moderator'))
  WITH CHECK (public.has_community_role(public.clerk_user_id(), id, 'moderator'));
CREATE POLICY "communities admin delete" ON public.communities
  FOR DELETE TO authenticated
  USING (admin_user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "cm read" ON public.community_members;
DROP POLICY IF EXISTS "cm insert" ON public.community_members;
DROP POLICY IF EXISTS "cm update" ON public.community_members;
DROP POLICY IF EXISTS "cm delete" ON public.community_members;

CREATE POLICY "cm public read" ON public.community_members
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "cm self insert" ON public.community_members
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id() AND role IN ('follower','member','contributor'));
CREATE POLICY "cm admin update" ON public.community_members
  FOR UPDATE TO authenticated
  USING (public.has_community_role(public.clerk_user_id(), community_id, 'admin'))
  WITH CHECK (public.has_community_role(public.clerk_user_id(), community_id, 'admin'));
CREATE POLICY "cm self or admin delete" ON public.community_members
  FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id()
         OR public.has_community_role(public.clerk_user_id(), community_id, 'admin'));

DROP POLICY IF EXISTS "cp read" ON public.community_posts;
DROP POLICY IF EXISTS "cp insert" ON public.community_posts;
DROP POLICY IF EXISTS "cp update" ON public.community_posts;
DROP POLICY IF EXISTS "cp delete" ON public.community_posts;

CREATE POLICY "cp public read" ON public.community_posts
  FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "cp member insert" ON public.community_posts
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND public.has_community_role(public.clerk_user_id(), community_id, 'contributor')
  );
CREATE POLICY "cp author or mod update" ON public.community_posts
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id()
         OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator'))
  WITH CHECK (user_id = public.clerk_user_id()
              OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator'));
CREATE POLICY "cp author or mod delete" ON public.community_posts
  FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id()
         OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator'));

-- =========================================================================
-- USER RESUME/SKILL SUBTABLES
-- =========================================================================
DROP POLICY IF EXISTS "user_skills all" ON public.user_skills;
DROP POLICY IF EXISTS "user_projects all" ON public.user_projects;
DROP POLICY IF EXISTS "user_certifications all" ON public.user_certifications;
DROP POLICY IF EXISTS "user_languages all" ON public.user_languages;
DROP POLICY IF EXISTS "resume_parsing_logs all" ON public.resume_parsing_logs;
DROP POLICY IF EXISTS "Anyone can read resume history" ON public.resume_import_history;
DROP POLICY IF EXISTS "Anyone can insert resume history" ON public.resume_import_history;
DROP POLICY IF EXISTS "Anyone can update resume history" ON public.resume_import_history;
DROP POLICY IF EXISTS "Anyone can delete resume history" ON public.resume_import_history;

CREATE POLICY "user_skills owner" ON public.user_skills
  FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "user_projects owner" ON public.user_projects
  FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "user_certifications owner" ON public.user_certifications
  FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "user_languages owner" ON public.user_languages
  FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "resume_parsing_logs owner" ON public.resume_parsing_logs
  FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
CREATE POLICY "resume_import_history owner read" ON public.resume_import_history
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());
CREATE POLICY "resume_import_history owner update" ON public.resume_import_history
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());
-- Inserts happen from the apply-resume edge function via service_role.

REVOKE INSERT, DELETE ON public.resume_import_history FROM anon, authenticated;

-- =========================================================================
-- USER ROLES
-- =========================================================================
DROP POLICY IF EXISTS "Users can view their own roles" ON public.user_roles;
CREATE POLICY "user_roles owner read" ON public.user_roles
  FOR SELECT TO authenticated USING (user_id = public.clerk_user_id());
REVOKE INSERT, UPDATE, DELETE ON public.user_roles FROM anon, authenticated;

-- =========================================================================
-- STORAGE POLICIES
-- Path convention: files stored under "<user_id>/..." (matches existing app).
-- =========================================================================
DROP POLICY IF EXISTS "avatars public read" ON storage.objects;
DROP POLICY IF EXISTS "avatars insert" ON storage.objects;
DROP POLICY IF EXISTS "avatars update" ON storage.objects;
DROP POLICY IF EXISTS "avatars delete" ON storage.objects;
DROP POLICY IF EXISTS "post-media authenticated read" ON storage.objects;
DROP POLICY IF EXISTS "post-media authenticated insert" ON storage.objects;
DROP POLICY IF EXISTS "post-media authenticated update" ON storage.objects;
DROP POLICY IF EXISTS "post-media authenticated delete" ON storage.objects;
DROP POLICY IF EXISTS "resumes authenticated read" ON storage.objects;
DROP POLICY IF EXISTS "resumes authenticated insert" ON storage.objects;
DROP POLICY IF EXISTS "resumes authenticated update" ON storage.objects;
DROP POLICY IF EXISTS "resumes authenticated delete" ON storage.objects;

-- Avatars: public read, owner-only writes
CREATE POLICY "avatars public read" ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'avatars');
CREATE POLICY "avatars owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "avatars owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars'
         AND (storage.foldername(name))[1] = public.clerk_user_id())
  WITH CHECK (bucket_id = 'avatars'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "avatars owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'avatars'
         AND (storage.foldername(name))[1] = public.clerk_user_id());

-- Resumes: fully private, owner-only
CREATE POLICY "resumes owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'resumes'
         AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "resumes owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'resumes'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "resumes owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'resumes'
         AND (storage.foldername(name))[1] = public.clerk_user_id())
  WITH CHECK (bucket_id = 'resumes'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "resumes owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'resumes'
         AND (storage.foldername(name))[1] = public.clerk_user_id());

-- Post-media: owner-only direct access; public consumption via signed URLs
CREATE POLICY "post-media owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'post-media'
         AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "post-media owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'post-media'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "post-media owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'post-media'
         AND (storage.foldername(name))[1] = public.clerk_user_id())
  WITH CHECK (bucket_id = 'post-media'
              AND (storage.foldername(name))[1] = public.clerk_user_id());
CREATE POLICY "post-media owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'post-media'
         AND (storage.foldername(name))[1] = public.clerk_user_id());
