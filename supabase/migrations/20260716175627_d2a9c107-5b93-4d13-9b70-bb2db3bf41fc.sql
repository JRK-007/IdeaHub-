
-- Shared updated_at trigger function
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- =========================================================
-- profiles
-- =========================================================
CREATE TABLE public.profiles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  display_name TEXT,
  email TEXT,
  avatar_url TEXT,
  background TEXT,
  expertise TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_profiles_user_id ON public.profiles(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO anon, authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "profiles read" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "profiles insert" ON public.profiles FOR INSERT WITH CHECK (true);
CREATE POLICY "profiles update" ON public.profiles FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "profiles delete" ON public.profiles FOR DELETE USING (true);
CREATE TRIGGER trg_profiles_updated BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =========================================================
-- interest_categories
-- =========================================================
CREATE TABLE public.interest_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT '#6366f1',
  icon TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT ON public.interest_categories TO anon, authenticated;
GRANT ALL ON public.interest_categories TO service_role;
ALTER TABLE public.interest_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY "interest_categories read" ON public.interest_categories FOR SELECT USING (true);

INSERT INTO public.interest_categories (name, color, icon) VALUES
  ('Technology', '#3b82f6', '💻'),
  ('Science', '#10b981', '🔬'),
  ('Mathematics', '#f59e0b', '➗'),
  ('Literature', '#ec4899', '📚'),
  ('Arts', '#a855f7', '🎨'),
  ('Music', '#ef4444', '🎵'),
  ('Business', '#0ea5e9', '💼'),
  ('Health & Fitness', '#22c55e', '💪'),
  ('Languages', '#f97316', '🗣️'),
  ('Philosophy', '#64748b', '🧠');

-- =========================================================
-- communities
-- =========================================================
CREATE TABLE public.communities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  purpose TEXT,
  interest_category_id UUID REFERENCES public.interest_categories(id) ON DELETE SET NULL,
  admin_user_id TEXT NOT NULL,
  join_cost_coins INTEGER NOT NULL DEFAULT 0,
  theme_color TEXT DEFAULT '#6366f1',
  guidelines TEXT,
  contributor_settings JSONB NOT NULL DEFAULT '{"can_post":true,"can_comment":true,"requires_approval":false}'::jsonb,
  moderator_settings JSONB NOT NULL DEFAULT '{"can_delete_posts":true,"can_ban_users":false,"can_edit_guidelines":false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_communities_admin ON public.communities(admin_user_id);
CREATE INDEX idx_communities_category ON public.communities(interest_category_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.communities TO anon, authenticated;
GRANT ALL ON public.communities TO service_role;
ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;
CREATE POLICY "communities read" ON public.communities FOR SELECT USING (true);
CREATE POLICY "communities insert" ON public.communities FOR INSERT WITH CHECK (true);
CREATE POLICY "communities update" ON public.communities FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "communities delete" ON public.communities FOR DELETE USING (true);
CREATE TRIGGER trg_communities_updated BEFORE UPDATE ON public.communities
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =========================================================
-- community_members
-- =========================================================
CREATE TABLE public.community_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id UUID NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'member',
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (community_id, user_id)
);
CREATE INDEX idx_cm_community ON public.community_members(community_id);
CREATE INDEX idx_cm_user ON public.community_members(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_members TO anon, authenticated;
GRANT ALL ON public.community_members TO service_role;
ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cm read" ON public.community_members FOR SELECT USING (true);
CREATE POLICY "cm insert" ON public.community_members FOR INSERT WITH CHECK (true);
CREATE POLICY "cm update" ON public.community_members FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "cm delete" ON public.community_members FOR DELETE USING (true);

-- =========================================================
-- community_posts
-- =========================================================
CREATE TABLE public.community_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  community_id UUID NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  post_type TEXT NOT NULL DEFAULT 'text',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_cp_community ON public.community_posts(community_id);
CREATE INDEX idx_cp_user ON public.community_posts(user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.community_posts TO anon, authenticated;
GRANT ALL ON public.community_posts TO service_role;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "cp read" ON public.community_posts FOR SELECT USING (true);
CREATE POLICY "cp insert" ON public.community_posts FOR INSERT WITH CHECK (true);
CREATE POLICY "cp update" ON public.community_posts FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "cp delete" ON public.community_posts FOR DELETE USING (true);
CREATE TRIGGER trg_cp_updated BEFORE UPDATE ON public.community_posts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =========================================================
-- goals
-- =========================================================
CREATE TABLE public.goals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  goal_type TEXT NOT NULL DEFAULT 'academic',
  category TEXT,
  target_value NUMERIC NOT NULL DEFAULT 100,
  current_value NUMERIC NOT NULL DEFAULT 0,
  unit TEXT NOT NULL DEFAULT 'percentage',
  target_date DATE,
  status TEXT NOT NULL DEFAULT 'active',
  priority TEXT NOT NULL DEFAULT 'medium',
  is_public BOOLEAN NOT NULL DEFAULT false,
  tags TEXT[] NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_goals_user ON public.goals(user_id);
CREATE INDEX idx_goals_status ON public.goals(status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goals TO anon, authenticated;
GRANT ALL ON public.goals TO service_role;
ALTER TABLE public.goals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "goals read" ON public.goals FOR SELECT USING (true);
CREATE POLICY "goals insert" ON public.goals FOR INSERT WITH CHECK (true);
CREATE POLICY "goals update" ON public.goals FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "goals delete" ON public.goals FOR DELETE USING (true);
CREATE TRIGGER trg_goals_updated BEFORE UPDATE ON public.goals
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- =========================================================
-- goal_progress
-- =========================================================
CREATE TABLE public.goal_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  value NUMERIC NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_gp_goal ON public.goal_progress(goal_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goal_progress TO anon, authenticated;
GRANT ALL ON public.goal_progress TO service_role;
ALTER TABLE public.goal_progress ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gp read" ON public.goal_progress FOR SELECT USING (true);
CREATE POLICY "gp insert" ON public.goal_progress FOR INSERT WITH CHECK (true);
CREATE POLICY "gp update" ON public.goal_progress FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "gp delete" ON public.goal_progress FOR DELETE USING (true);

-- =========================================================
-- goal_completions
-- =========================================================
CREATE TABLE public.goal_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  goal_id UUID NOT NULL REFERENCES public.goals(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_with_timer BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX idx_gc_user ON public.goal_completions(user_id);
CREATE INDEX idx_gc_goal ON public.goal_completions(goal_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.goal_completions TO anon, authenticated;
GRANT ALL ON public.goal_completions TO service_role;
ALTER TABLE public.goal_completions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "gc read" ON public.goal_completions FOR SELECT USING (true);
CREATE POLICY "gc insert" ON public.goal_completions FOR INSERT WITH CHECK (true);
CREATE POLICY "gc update" ON public.goal_completions FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "gc delete" ON public.goal_completions FOR DELETE USING (true);

-- =========================================================
-- user_coins
-- =========================================================
CREATE TABLE public.user_coins (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id TEXT NOT NULL UNIQUE,
  total_coins NUMERIC NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_coins TO anon, authenticated;
GRANT ALL ON public.user_coins TO service_role;
ALTER TABLE public.user_coins ENABLE ROW LEVEL SECURITY;
CREATE POLICY "uc read" ON public.user_coins FOR SELECT USING (true);
CREATE POLICY "uc insert" ON public.user_coins FOR INSERT WITH CHECK (true);
CREATE POLICY "uc update" ON public.user_coins FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "uc delete" ON public.user_coins FOR DELETE USING (true);
CREATE TRIGGER trg_uc_updated BEFORE UPDATE ON public.user_coins
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
