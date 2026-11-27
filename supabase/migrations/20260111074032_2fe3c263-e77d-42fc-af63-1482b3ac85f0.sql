-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Anyone views public profile fields" ON public.profiles;

-- Create a policy that only allows users to view their own complete profile
CREATE POLICY "Users view own complete profile" ON public.profiles
  FOR SELECT USING (user_id = clerk_user_id());

-- Create a separate policy for public profile viewing (only non-sensitive fields)
-- Using a security definer function to return only safe fields
CREATE OR REPLACE FUNCTION public.get_public_profile(profile_user_id text)
RETURNS TABLE (
  id uuid,
  user_id text,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, user_id, display_name, avatar_url, created_at
  FROM public.profiles
  WHERE profiles.user_id = profile_user_id;
$$;

-- Create a function to get all public profiles (for community features)
CREATE OR REPLACE FUNCTION public.get_all_public_profiles()
RETURNS TABLE (
  id uuid,
  user_id text,
  display_name text,
  avatar_url text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id, user_id, display_name, avatar_url, created_at
  FROM public.profiles;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_public_profile(text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_all_public_profiles() TO anon, authenticated;