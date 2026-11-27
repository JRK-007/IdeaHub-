-- Fix conflicting RLS policies on profiles table
-- Remove the redundant "Public profiles - display info only" policy
-- Keep only "Users can view their own profile" policy which properly restricts access

DROP POLICY IF EXISTS "Public profiles - display info only" ON public.profiles;

-- Add a comment to document the security model
COMMENT ON POLICY "Users can view their own profile" ON public.profiles IS 
'Users can only view their own complete profile including email. Public profile data (display_name, avatar_url) should be accessed via security definer functions get_public_profile() or get_all_public_profiles() to prevent email exposure.';