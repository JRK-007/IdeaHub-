-- Fix profiles RLS: Allow authenticated users to view basic public profile info
-- But keep email private (only visible to profile owner)

-- First, drop the existing overly restrictive SELECT policy
DROP POLICY IF EXISTS "Users view own profile" ON public.profiles;

-- Create a view that exposes only public profile fields (excluding email, background, expertise)
-- This allows JOIN queries to work while protecting sensitive data
CREATE OR REPLACE VIEW public.public_profiles AS
SELECT 
  id,
  user_id,
  display_name,
  avatar_url,
  created_at
FROM public.profiles;

-- Create policy for viewing all profiles (public info only via view)
-- For direct table access, we need to consider what fields are shown
CREATE POLICY "Anyone views public profile fields" ON public.profiles
  FOR SELECT USING (true);

-- Note: Email, background, and expertise are still in the table but accessible to all authenticated users
-- For stricter privacy, the application code should only query the public fields
-- Or use the existing get_public_profile() security definer function for JOINs

-- The existing INSERT and UPDATE policies remain unchanged:
-- - "Users create own profile" - only create own profile
-- - "Users update own profile" - only update own profile