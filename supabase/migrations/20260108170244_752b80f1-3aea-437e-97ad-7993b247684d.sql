-- Create helper function for Clerk user ID extraction from JWT in public schema
CREATE OR REPLACE FUNCTION public.clerk_user_id() 
RETURNS TEXT AS $$
  SELECT COALESCE(
    current_setting('request.jwt.claims', true)::json->>'sub',
    current_setting('request.jwt.claims', true)::json->>'user_id'
  )::text;
$$ LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public;

-- =====================================================
-- GOALS TABLE - Users can only manage their own goals
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing goals" ON public.goals;
DROP POLICY IF EXISTS "Allow creating goals" ON public.goals;
DROP POLICY IF EXISTS "Allow updating goals" ON public.goals;
DROP POLICY IF EXISTS "Allow deleting goals" ON public.goals;

CREATE POLICY "Users view own goals" ON public.goals 
  FOR SELECT USING (user_id = public.clerk_user_id() OR is_public = true);

CREATE POLICY "Users create own goals" ON public.goals 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own goals" ON public.goals 
  FOR UPDATE USING (user_id = public.clerk_user_id());

CREATE POLICY "Users delete own goals" ON public.goals 
  FOR DELETE USING (user_id = public.clerk_user_id());

-- =====================================================
-- USER_COINS TABLE - Users can only manage their own coins
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing coins" ON public.user_coins;
DROP POLICY IF EXISTS "Allow creating coins" ON public.user_coins;
DROP POLICY IF EXISTS "Allow updating coins" ON public.user_coins;

CREATE POLICY "Users view own coins" ON public.user_coins 
  FOR SELECT USING (user_id = public.clerk_user_id());

CREATE POLICY "Users create own coins" ON public.user_coins 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own coins" ON public.user_coins 
  FOR UPDATE USING (user_id = public.clerk_user_id());

-- =====================================================
-- DAILY_REWARDS TABLE - Users can only manage their own rewards
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing daily rewards" ON public.daily_rewards;
DROP POLICY IF EXISTS "Allow creating daily rewards" ON public.daily_rewards;

CREATE POLICY "Users view own daily rewards" ON public.daily_rewards 
  FOR SELECT USING (user_id = public.clerk_user_id());

CREATE POLICY "Users create own daily rewards" ON public.daily_rewards 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

-- =====================================================
-- PROFILES TABLE - Users can only manage their own profile
-- =====================================================
DROP POLICY IF EXISTS "Allow profile creation for authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;

CREATE POLICY "Users view own profile" ON public.profiles 
  FOR SELECT USING (user_id = public.clerk_user_id());

CREATE POLICY "Users create own profile" ON public.profiles 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own profile" ON public.profiles 
  FOR UPDATE USING (user_id = public.clerk_user_id());

-- =====================================================
-- GOAL_PROGRESS TABLE - Users can manage progress for their own goals
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing goal progress" ON public.goal_progress;
DROP POLICY IF EXISTS "Allow creating goal progress" ON public.goal_progress;

CREATE POLICY "Users view own goal progress" ON public.goal_progress 
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

CREATE POLICY "Users create own goal progress" ON public.goal_progress 
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

-- =====================================================
-- GOAL_MILESTONES TABLE - Users can manage milestones for their own goals
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing milestones" ON public.goal_milestones;
DROP POLICY IF EXISTS "Allow creating milestones" ON public.goal_milestones;
DROP POLICY IF EXISTS "Allow updating milestones" ON public.goal_milestones;
DROP POLICY IF EXISTS "Allow deleting milestones" ON public.goal_milestones;

CREATE POLICY "Users view own goal milestones" ON public.goal_milestones 
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

CREATE POLICY "Users create own goal milestones" ON public.goal_milestones 
  FOR INSERT WITH CHECK (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

CREATE POLICY "Users update own goal milestones" ON public.goal_milestones 
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

CREATE POLICY "Users delete own goal milestones" ON public.goal_milestones 
  FOR DELETE USING (
    EXISTS (SELECT 1 FROM public.goals g WHERE g.id = goal_id AND g.user_id = public.clerk_user_id())
  );

-- =====================================================
-- GOAL_COMPLETIONS TABLE - Users can manage their own completions
-- =====================================================
DROP POLICY IF EXISTS "Users can view their own goal completions" ON public.goal_completions;
DROP POLICY IF EXISTS "Users can insert their own goal completions" ON public.goal_completions;

CREATE POLICY "Users view own goal completions" ON public.goal_completions 
  FOR SELECT USING (user_id = public.clerk_user_id());

CREATE POLICY "Users create own goal completions" ON public.goal_completions 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

-- =====================================================
-- COMMUNITIES TABLE - Anyone can view, admin can update/delete
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing communities" ON public.communities;
DROP POLICY IF EXISTS "Allow creating communities" ON public.communities;
DROP POLICY IF EXISTS "Allow updating communities" ON public.communities;
DROP POLICY IF EXISTS "Allow deleting communities" ON public.communities;

CREATE POLICY "Anyone views communities" ON public.communities 
  FOR SELECT USING (true);

CREATE POLICY "Users create communities" ON public.communities 
  FOR INSERT WITH CHECK (admin_user_id = public.clerk_user_id());

CREATE POLICY "Admin updates community" ON public.communities 
  FOR UPDATE USING (admin_user_id = public.clerk_user_id());

CREATE POLICY "Admin deletes community" ON public.communities 
  FOR DELETE USING (admin_user_id = public.clerk_user_id());

-- =====================================================
-- COMMUNITY_MEMBERS TABLE - Users can manage their own membership
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing community membership" ON public.community_members;
DROP POLICY IF EXISTS "Allow joining communities" ON public.community_members;
DROP POLICY IF EXISTS "Allow leaving communities" ON public.community_members;
DROP POLICY IF EXISTS "Allow updating community members" ON public.community_members;

CREATE POLICY "Anyone views community members" ON public.community_members 
  FOR SELECT USING (true);

CREATE POLICY "Users join communities" ON public.community_members 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users leave communities" ON public.community_members 
  FOR DELETE USING (user_id = public.clerk_user_id());

CREATE POLICY "Admin updates community members" ON public.community_members 
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.communities c WHERE c.id = community_id AND c.admin_user_id = public.clerk_user_id())
  );

-- =====================================================
-- COMMUNITY_POSTS TABLE - Users can manage their own posts
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing posts" ON public.community_posts;
DROP POLICY IF EXISTS "Allow creating posts" ON public.community_posts;
DROP POLICY IF EXISTS "Allow updating posts" ON public.community_posts;
DROP POLICY IF EXISTS "Allow deleting posts" ON public.community_posts;

CREATE POLICY "Anyone views posts" ON public.community_posts 
  FOR SELECT USING (true);

CREATE POLICY "Users create own posts" ON public.community_posts 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own posts" ON public.community_posts 
  FOR UPDATE USING (user_id = public.clerk_user_id());

CREATE POLICY "Users delete own posts" ON public.community_posts 
  FOR DELETE USING (user_id = public.clerk_user_id());

-- =====================================================
-- POST_COMMENTS TABLE - Users can manage their own comments
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing comments" ON public.post_comments;
DROP POLICY IF EXISTS "Allow creating comments" ON public.post_comments;
DROP POLICY IF EXISTS "Allow updating comments" ON public.post_comments;
DROP POLICY IF EXISTS "Allow deleting comments" ON public.post_comments;

CREATE POLICY "Anyone views comments" ON public.post_comments 
  FOR SELECT USING (true);

CREATE POLICY "Users create own comments" ON public.post_comments 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own comments" ON public.post_comments 
  FOR UPDATE USING (user_id = public.clerk_user_id());

CREATE POLICY "Users delete own comments" ON public.post_comments 
  FOR DELETE USING (user_id = public.clerk_user_id());

-- =====================================================
-- POST_VOTES TABLE - Users can manage their own votes
-- =====================================================
DROP POLICY IF EXISTS "Allow viewing votes" ON public.post_votes;
DROP POLICY IF EXISTS "Allow creating votes" ON public.post_votes;
DROP POLICY IF EXISTS "Allow updating votes" ON public.post_votes;
DROP POLICY IF EXISTS "Allow deleting votes" ON public.post_votes;

CREATE POLICY "Anyone views votes" ON public.post_votes 
  FOR SELECT USING (true);

CREATE POLICY "Users create own votes" ON public.post_votes 
  FOR INSERT WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users update own votes" ON public.post_votes 
  FOR UPDATE USING (user_id = public.clerk_user_id());

CREATE POLICY "Users delete own votes" ON public.post_votes 
  FOR DELETE USING (user_id = public.clerk_user_id());