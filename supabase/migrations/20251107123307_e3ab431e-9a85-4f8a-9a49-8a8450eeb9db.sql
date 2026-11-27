-- Create goal_completions table to track completed goals with timer
CREATE TABLE IF NOT EXISTS public.goal_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  completed_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
  completed_with_timer BOOLEAN NOT NULL DEFAULT false,
  coins_earned NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.goal_completions ENABLE ROW LEVEL SECURITY;

-- Create policies
CREATE POLICY "Users can view their own goal completions"
  ON public.goal_completions
  FOR SELECT
  USING (true);

CREATE POLICY "Users can insert their own goal completions"
  ON public.goal_completions
  FOR INSERT
  WITH CHECK (true);

-- Add indexes for better performance
CREATE INDEX idx_goal_completions_user_id ON public.goal_completions(user_id);
CREATE INDEX idx_goal_completions_completed_at ON public.goal_completions(completed_at DESC);
CREATE INDEX idx_goal_completions_goal_id ON public.goal_completions(goal_id);