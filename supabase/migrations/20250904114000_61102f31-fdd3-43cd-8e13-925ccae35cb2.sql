-- Create profiles table for user information
CREATE TABLE public.profiles (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id text NOT NULL UNIQUE,
  display_name text,
  email text,
  avatar_url text,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Create interest categories table
CREATE TABLE public.interest_categories (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  icon text,
  color text DEFAULT '#3B82F6',
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Create communities table
CREATE TABLE public.communities (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name text NOT NULL,
  description text,
  banner_url text,
  interest_category_id uuid REFERENCES public.interest_categories(id),
  admin_user_id text NOT NULL,
  member_count integer DEFAULT 1,
  is_private boolean DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Create community members table
CREATE TABLE public.community_members (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  role text DEFAULT 'member' CHECK (role IN ('admin', 'moderator', 'member')),
  joined_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(community_id, user_id)
);

-- Create community posts table
CREATE TABLE public.community_posts (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  title text,
  content text NOT NULL,
  post_type text DEFAULT 'text' CHECK (post_type IN ('text', 'image', 'video', 'link')),
  likes_count integer DEFAULT 0,
  comments_count integer DEFAULT 0,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interest_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.communities ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;

-- Create RLS policies
-- Profiles policies
CREATE POLICY "Users can view all profiles" ON public.profiles FOR SELECT USING (true);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE USING (user_id = auth.jwt() ->> 'sub');
CREATE POLICY "Users can insert their own profile" ON public.profiles FOR INSERT WITH CHECK (user_id = auth.jwt() ->> 'sub');

-- Interest categories policies (public read-only)
CREATE POLICY "Anyone can view interest categories" ON public.interest_categories FOR SELECT USING (true);

-- Communities policies
CREATE POLICY "Anyone can view public communities" ON public.communities FOR SELECT USING (NOT is_private OR admin_user_id = auth.jwt() ->> 'sub');
CREATE POLICY "Authenticated users can create communities" ON public.communities FOR INSERT TO authenticated WITH CHECK (admin_user_id = auth.jwt() ->> 'sub');
CREATE POLICY "Community admins can update their communities" ON public.communities FOR UPDATE USING (admin_user_id = auth.jwt() ->> 'sub');

-- Community members policies
CREATE POLICY "Members can view community membership" ON public.community_members FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.communities c 
    WHERE c.id = community_id AND (NOT c.is_private OR user_id = auth.jwt() ->> 'sub')
  )
);
CREATE POLICY "Users can join communities" ON public.community_members FOR INSERT TO authenticated WITH CHECK (user_id = auth.jwt() ->> 'sub');
CREATE POLICY "Users can leave communities" ON public.community_members FOR DELETE USING (user_id = auth.jwt() ->> 'sub');

-- Community posts policies
CREATE POLICY "Members can view posts in their communities" ON public.community_posts FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM public.community_members cm 
    WHERE cm.community_id = community_posts.community_id AND cm.user_id = auth.jwt() ->> 'sub'
  )
);
CREATE POLICY "Members can create posts in their communities" ON public.community_posts FOR INSERT TO authenticated WITH CHECK (
  user_id = auth.jwt() ->> 'sub' AND
  EXISTS (
    SELECT 1 FROM public.community_members cm 
    WHERE cm.community_id = community_posts.community_id AND cm.user_id = auth.jwt() ->> 'sub'
  )
);
CREATE POLICY "Users can update their own posts" ON public.community_posts FOR UPDATE USING (user_id = auth.jwt() ->> 'sub');
CREATE POLICY "Users can delete their own posts" ON public.community_posts FOR DELETE USING (user_id = auth.jwt() ->> 'sub');

-- Create function to update timestamps
CREATE OR REPLACE FUNCTION public.update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create triggers for automatic timestamp updates
CREATE TRIGGER update_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_communities_updated_at BEFORE UPDATE ON public.communities FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_community_posts_updated_at BEFORE UPDATE ON public.community_posts FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Insert default interest categories
INSERT INTO public.interest_categories (name, description, icon, color) VALUES
  ('Technology', 'Programming, AI, Web Development, Software Engineering', 'Laptop', '#3B82F6'),
  ('Science', 'Physics, Chemistry, Biology, Research', 'Microscope', '#10B981'),
  ('Arts & Creativity', 'Design, Music, Writing, Visual Arts', 'Palette', '#F59E0B'),
  ('Business', 'Entrepreneurship, Marketing, Finance, Management', 'TrendingUp', '#8B5CF6'),
  ('Health & Fitness', 'Nutrition, Exercise, Mental Health, Wellness', 'Heart', '#EF4444'),
  ('Languages', 'English, Spanish, French, Programming Languages', 'Languages', '#06B6D4'),
  ('Mathematics', 'Calculus, Statistics, Data Science, Problem Solving', 'Calculator', '#EC4899'),
  ('Social Sciences', 'Psychology, Sociology, History, Philosophy', 'Users', '#84CC16');

-- Function to handle member count updates
CREATE OR REPLACE FUNCTION public.update_community_member_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.communities 
    SET member_count = member_count + 1 
    WHERE id = NEW.community_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.communities 
    SET member_count = member_count - 1 
    WHERE id = OLD.community_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger to update member count
CREATE TRIGGER update_member_count_trigger
  AFTER INSERT OR DELETE ON public.community_members
  FOR EACH ROW EXECUTE FUNCTION public.update_community_member_count();