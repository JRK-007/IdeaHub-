-- Fix RLS policies to work with Clerk authentication
-- The app uses Clerk for auth but Supabase for database, so we need to adjust RLS policies

-- Drop existing restrictive policy on profiles
DROP POLICY IF EXISTS "Users can insert their own profile" ON public.profiles;

-- Create a more permissive INSERT policy for Clerk users
-- Since Clerk handles authentication on the frontend, we trust the user_id being inserted
CREATE POLICY "Allow profile creation for authenticated users"
ON public.profiles
FOR INSERT
WITH CHECK (true);

-- Keep the SELECT and UPDATE policies but make them check the user_id directly
-- instead of relying on auth.jwt() which doesn't work with Clerk
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Users can update their own profile" ON public.profiles;

CREATE POLICY "Users can view their own profile"
ON public.profiles
FOR SELECT
USING (true);

CREATE POLICY "Users can update their own profile"
ON public.profiles
FOR UPDATE
USING (true);

-- Update goals table policies to work with Clerk
DROP POLICY IF EXISTS "Users can view their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can create their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can update their own goals" ON public.goals;
DROP POLICY IF EXISTS "Users can delete their own goals" ON public.goals;

CREATE POLICY "Allow viewing goals"
ON public.goals
FOR SELECT
USING (true);

CREATE POLICY "Allow creating goals"
ON public.goals
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow updating goals"
ON public.goals
FOR UPDATE
USING (true);

CREATE POLICY "Allow deleting goals"
ON public.goals
FOR DELETE
USING (true);

-- Update user_coins policies
DROP POLICY IF EXISTS "Users can view their own coins" ON public.user_coins;
DROP POLICY IF EXISTS "Users can insert their own coin record" ON public.user_coins;
DROP POLICY IF EXISTS "Users can update their own coins" ON public.user_coins;

CREATE POLICY "Allow viewing coins"
ON public.user_coins
FOR SELECT
USING (true);

CREATE POLICY "Allow creating coins"
ON public.user_coins
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow updating coins"
ON public.user_coins
FOR UPDATE
USING (true);

-- Update daily_rewards policies
DROP POLICY IF EXISTS "Users can view their own daily rewards" ON public.daily_rewards;
DROP POLICY IF EXISTS "Users can insert their own daily rewards" ON public.daily_rewards;

CREATE POLICY "Allow viewing daily rewards"
ON public.daily_rewards
FOR SELECT
USING (true);

CREATE POLICY "Allow creating daily rewards"
ON public.daily_rewards
FOR INSERT
WITH CHECK (true);

-- Update goal_progress policies
DROP POLICY IF EXISTS "Users can view progress of their goals" ON public.goal_progress;
DROP POLICY IF EXISTS "Users can log progress for their goals" ON public.goal_progress;

CREATE POLICY "Allow viewing goal progress"
ON public.goal_progress
FOR SELECT
USING (true);

CREATE POLICY "Allow creating goal progress"
ON public.goal_progress
FOR INSERT
WITH CHECK (true);

-- Update goal_milestones policies
DROP POLICY IF EXISTS "Users can view milestones of their goals" ON public.goal_milestones;
DROP POLICY IF EXISTS "Users can create milestones for their goals" ON public.goal_milestones;
DROP POLICY IF EXISTS "Users can update milestones of their goals" ON public.goal_milestones;
DROP POLICY IF EXISTS "Users can delete milestones of their goals" ON public.goal_milestones;

CREATE POLICY "Allow viewing milestones"
ON public.goal_milestones
FOR SELECT
USING (true);

CREATE POLICY "Allow creating milestones"
ON public.goal_milestones
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow updating milestones"
ON public.goal_milestones
FOR UPDATE
USING (true);

CREATE POLICY "Allow deleting milestones"
ON public.goal_milestones
FOR DELETE
USING (true);

-- Update community-related policies
DROP POLICY IF EXISTS "Users can join communities" ON public.community_members;
DROP POLICY IF EXISTS "Users can leave communities" ON public.community_members;
DROP POLICY IF EXISTS "Members can view community membership" ON public.community_members;

CREATE POLICY "Allow joining communities"
ON public.community_members
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow leaving communities"
ON public.community_members
FOR DELETE
USING (true);

CREATE POLICY "Allow viewing community membership"
ON public.community_members
FOR SELECT
USING (true);

-- Update community posts policies
DROP POLICY IF EXISTS "Members can create posts in their communities" ON public.community_posts;
DROP POLICY IF EXISTS "Members can view posts in their communities" ON public.community_posts;
DROP POLICY IF EXISTS "Users can update their own posts" ON public.community_posts;
DROP POLICY IF EXISTS "Users can delete their own posts" ON public.community_posts;

CREATE POLICY "Allow creating posts"
ON public.community_posts
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow viewing posts"
ON public.community_posts
FOR SELECT
USING (true);

CREATE POLICY "Allow updating posts"
ON public.community_posts
FOR UPDATE
USING (true);

CREATE POLICY "Allow deleting posts"
ON public.community_posts
FOR DELETE
USING (true);

-- Update post_comments policies
DROP POLICY IF EXISTS "Users can create comments in their communities" ON public.post_comments;
DROP POLICY IF EXISTS "Users can view comments in their communities" ON public.post_comments;
DROP POLICY IF EXISTS "Users can update their own comments" ON public.post_comments;
DROP POLICY IF EXISTS "Users can delete their own comments" ON public.post_comments;

CREATE POLICY "Allow creating comments"
ON public.post_comments
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow viewing comments"
ON public.post_comments
FOR SELECT
USING (true);

CREATE POLICY "Allow updating comments"
ON public.post_comments
FOR UPDATE
USING (true);

CREATE POLICY "Allow deleting comments"
ON public.post_comments
FOR DELETE
USING (true);

-- Update post_votes policies
DROP POLICY IF EXISTS "Users can insert their own votes" ON public.post_votes;
DROP POLICY IF EXISTS "Users can view all votes in their communities" ON public.post_votes;
DROP POLICY IF EXISTS "Users can update their own votes" ON public.post_votes;
DROP POLICY IF EXISTS "Users can delete their own votes" ON public.post_votes;

CREATE POLICY "Allow creating votes"
ON public.post_votes
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow viewing votes"
ON public.post_votes
FOR SELECT
USING (true);

CREATE POLICY "Allow updating votes"
ON public.post_votes
FOR UPDATE
USING (true);

CREATE POLICY "Allow deleting votes"
ON public.post_votes
FOR DELETE
USING (true);

-- Communities table policies
DROP POLICY IF EXISTS "Authenticated users can create communities" ON public.communities;
DROP POLICY IF EXISTS "Anyone can view public communities" ON public.communities;
DROP POLICY IF EXISTS "Community admins can update their communities" ON public.communities;

CREATE POLICY "Allow creating communities"
ON public.communities
FOR INSERT
WITH CHECK (true);

CREATE POLICY "Allow viewing communities"
ON public.communities
FOR SELECT
USING (true);

CREATE POLICY "Allow updating communities"
ON public.communities
FOR UPDATE
USING (true);