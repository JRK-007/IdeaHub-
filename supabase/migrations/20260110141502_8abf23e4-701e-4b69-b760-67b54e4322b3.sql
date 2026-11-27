-- Drop the security definer view as it's not needed
-- Direct table access with the new policy is sufficient
-- and avoids the security definer view warning
DROP VIEW IF EXISTS public.public_profiles;