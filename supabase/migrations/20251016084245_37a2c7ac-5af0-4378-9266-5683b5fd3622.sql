-- Create goals table with comprehensive tracking
CREATE TABLE IF NOT EXISTS public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT NOT NULL, -- 'academic', 'career', 'personal', 'fitness', 'skill', 'financial'
  category TEXT, -- Additional categorization
  target_value NUMERIC,
  current_value NUMERIC DEFAULT 0,
  unit TEXT, -- 'hours', 'days', 'count', 'percentage', etc.
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  target_date DATE,
  status TEXT DEFAULT 'active', -- 'active', 'completed', 'paused', 'abandoned'
  priority TEXT DEFAULT 'medium', -- 'low', 'medium', 'high', 'critical'
  is_public BOOLEAN DEFAULT false,
  tags TEXT[],
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create milestones table for goal sub-tasks
CREATE TABLE IF NOT EXISTS public.goal_milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  target_date DATE,
  is_completed BOOLEAN DEFAULT false,
  completed_at TIMESTAMP WITH TIME ZONE,
  order_index INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create goal progress tracking table
CREATE TABLE IF NOT EXISTS public.goal_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  value NUMERIC NOT NULL,
  note TEXT,
  logged_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.goal_progress ENABLE ROW LEVEL SECURITY;

-- RLS Policies for goals
CREATE POLICY "Users can view their own goals"
  ON public.goals FOR SELECT
  USING (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can view public goals"
  ON public.goals FOR SELECT
  USING (is_public = true);

CREATE POLICY "Users can create their own goals"
  ON public.goals FOR INSERT
  WITH CHECK (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can update their own goals"
  ON public.goals FOR UPDATE
  USING (user_id = (auth.jwt() ->> 'sub'::text));

CREATE POLICY "Users can delete their own goals"
  ON public.goals FOR DELETE
  USING (user_id = (auth.jwt() ->> 'sub'::text));

-- RLS Policies for milestones
CREATE POLICY "Users can view milestones of their goals"
  ON public.goal_milestones FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_milestones.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

CREATE POLICY "Users can create milestones for their goals"
  ON public.goal_milestones FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_milestones.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

CREATE POLICY "Users can update milestones of their goals"
  ON public.goal_milestones FOR UPDATE
  USING (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_milestones.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

CREATE POLICY "Users can delete milestones of their goals"
  ON public.goal_milestones FOR DELETE
  USING (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_milestones.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

-- RLS Policies for progress
CREATE POLICY "Users can view progress of their goals"
  ON public.goal_progress FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_progress.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

CREATE POLICY "Users can log progress for their goals"
  ON public.goal_progress FOR INSERT
  WITH CHECK (EXISTS (
    SELECT 1 FROM public.goals 
    WHERE goals.id = goal_progress.goal_id 
    AND goals.user_id = (auth.jwt() ->> 'sub'::text)
  ));

-- Create indexes for better performance
CREATE INDEX idx_goals_user_id ON public.goals(user_id);
CREATE INDEX idx_goals_status ON public.goals(status);
CREATE INDEX idx_goals_target_date ON public.goals(target_date);
CREATE INDEX idx_goal_milestones_goal_id ON public.goal_milestones(goal_id);
CREATE INDEX idx_goal_progress_goal_id ON public.goal_progress(goal_id);

-- Create function to update updated_at timestamp
CREATE OR REPLACE FUNCTION public.update_goals_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_goals_updated_at
  BEFORE UPDATE ON public.goals
  FOR EACH ROW
  EXECUTE FUNCTION public.update_goals_updated_at();