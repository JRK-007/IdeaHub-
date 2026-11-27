-- Fix function search path security issue by recreating with proper search path
DROP TRIGGER IF EXISTS update_goals_updated_at ON public.goals;
DROP FUNCTION IF EXISTS public.update_goals_updated_at() CASCADE;

CREATE OR REPLACE FUNCTION public.update_goals_updated_at()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- Recreate the trigger
CREATE TRIGGER update_goals_updated_at
  BEFORE UPDATE ON public.goals
  FOR EACH ROW
  EXECUTE FUNCTION public.update_goals_updated_at();