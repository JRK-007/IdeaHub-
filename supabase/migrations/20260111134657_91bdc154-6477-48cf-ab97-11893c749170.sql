-- Fix profiles RLS to allow JOINs while protecting sensitive data
-- This addresses the issue where community_posts and community_members JOINs fail

-- Drop the overly restrictive policy that blocks all other users' profiles
DROP POLICY IF EXISTS "Users view own complete profile" ON public.profiles;

-- Create a policy that allows viewing public profile fields for all authenticated users
-- This enables JOINs to work properly for community features
CREATE POLICY "Anyone can view public profile fields" ON public.profiles
  FOR SELECT USING (true);

-- Protect sensitive columns at the PostgreSQL permission level
-- Revoke all SELECT permissions first
REVOKE SELECT ON public.profiles FROM anon, authenticated;

-- Grant SELECT only on non-sensitive columns
-- This allows JOINs to work for display_name and avatar_url
-- while blocking access to email, background, and expertise
GRANT SELECT (id, user_id, display_name, avatar_url, created_at, updated_at) 
  ON public.profiles TO anon, authenticated;

-- Keep INSERT/UPDATE/DELETE policies unchanged - users can only modify their own profile
-- The existing policies for INSERT, UPDATE, DELETE should remain as they are owner-scoped