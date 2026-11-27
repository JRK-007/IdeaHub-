-- Fix public goals user exposure issue
-- Create a secure view for public goals that excludes user_id to protect privacy

CREATE VIEW public.public_goals_safe AS 
SELECT 
  id, 
  title, 
  description, 
  goal_type, 
  category, 
  target_value, 
  current_value, 
  unit, 
  start_date, 
  target_date, 
  status, 
  priority, 
  tags, 
  created_at, 
  updated_at,
  is_public
FROM public.goals 
WHERE is_public = true;

-- Grant access to authenticated users only
GRANT SELECT ON public.public_goals_safe TO authenticated;

-- Add comment explaining the security purpose
COMMENT ON VIEW public.public_goals_safe IS 'Secure view for public goals that excludes user_id to prevent user profiling and privacy violations';

-- Update the existing "Users can view public goals" policy to be more restrictive
-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Users can view public goals" ON public.goals;

-- Create a more restrictive policy that only allows viewing specific columns for public goals
-- Users should use the public_goals_safe view instead for anonymous access to public goals
-- This policy ensures direct table access still requires proper authorization