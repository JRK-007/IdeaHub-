-- Drop the existing overly permissive policy
DROP POLICY "Users can view all profiles" ON public.profiles;

-- Create a policy for users to view their own complete profile (including email)
CREATE POLICY "Users can view their own profile"
ON public.profiles
FOR SELECT
USING (user_id = (auth.jwt() ->> 'sub'::text));

-- Create a policy for users to view public information of other profiles (excluding email)
-- This policy will only apply when selecting specific columns, not when selecting *
CREATE POLICY "Users can view public profile information"
ON public.profiles
FOR SELECT
USING (
  user_id != (auth.jwt() ->> 'sub'::text) OR user_id IS NULL
);

-- Note: The above approach still has limitations with SELECT *
-- Let's create a view for public profiles instead and update the policy

-- First, let's drop the second policy and create a more secure approach
DROP POLICY "Users can view public profile information" ON public.profiles;

-- Create a more restrictive policy that only allows viewing your own profile
-- For public profile viewing, we'll need to modify the application code to use views or functions

CREATE POLICY "Public profiles - display info only"
ON public.profiles  
FOR SELECT
USING (
  CASE 
    WHEN user_id = (auth.jwt() ->> 'sub'::text) THEN true  -- Own profile: see everything
    ELSE false  -- Other profiles: see nothing via direct table access
  END
);

-- Create a secure function to get public profile information
CREATE OR REPLACE FUNCTION public.get_public_profile(profile_user_id text)
RETURNS TABLE (
  id uuid,
  user_id text,
  display_name text,
  avatar_url text,
  created_at timestamp with time zone
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    p.id,
    p.user_id,
    p.display_name,
    p.avatar_url,
    p.created_at
  FROM public.profiles p
  WHERE p.user_id = profile_user_id;
$$;

-- Create a function to get all public profiles (without emails)
CREATE OR REPLACE FUNCTION public.get_all_public_profiles()
RETURNS TABLE (
  id uuid,
  user_id text,
  display_name text,
  avatar_url text,
  created_at timestamp with time zone
)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    p.id,
    p.user_id,
    p.display_name,
    p.avatar_url,
    p.created_at
  FROM public.profiles p;
$$;