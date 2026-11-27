-- Fix security definer view warning by explicitly setting security invoker
-- This ensures the view runs with the permissions of the querying user, not the creator

-- Drop the existing view
DROP VIEW IF EXISTS public.public_goals_safe;

-- Recreate with explicit SECURITY INVOKER
CREATE VIEW public.public_goals_safe 
WITH (security_invoker = true) AS 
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
COMMENT ON VIEW public.public_goals_safe IS 'Secure view for public goals that excludes user_id to prevent user profiling and privacy violations. Uses SECURITY INVOKER to run with querying user permissions.';