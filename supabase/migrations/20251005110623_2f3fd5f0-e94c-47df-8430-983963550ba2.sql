-- Add background/expertise field to profiles for eligibility verification
ALTER TABLE public.profiles 
ADD COLUMN background TEXT,
ADD COLUMN expertise TEXT[] DEFAULT '{}';

-- Add join cost and purpose to communities
ALTER TABLE public.communities 
ADD COLUMN purpose TEXT NOT NULL DEFAULT '',
ADD COLUMN join_cost_coins INTEGER NOT NULL DEFAULT 25 CHECK (join_cost_coins >= 25 AND join_cost_coins <= 1000);

-- Add upvotes and downvotes to posts for Quora-like functionality
ALTER TABLE public.community_posts 
ADD COLUMN upvotes_count INTEGER DEFAULT 0,
ADD COLUMN downvotes_count INTEGER DEFAULT 0;

-- Create post_votes table for tracking user votes
CREATE TABLE public.post_votes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  vote_type TEXT NOT NULL CHECK (vote_type IN ('upvote', 'downvote')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(post_id, user_id)
);

ALTER TABLE public.post_votes ENABLE ROW LEVEL SECURITY;

-- RLS policies for post_votes
CREATE POLICY "Users can view all votes in their communities"
ON public.post_votes FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.community_posts cp
    JOIN public.community_members cm ON cp.community_id = cm.community_id
    WHERE cp.id = post_votes.post_id 
    AND cm.user_id = auth.jwt() ->> 'sub'
  )
);

CREATE POLICY "Users can insert their own votes"
ON public.post_votes FOR INSERT
WITH CHECK (user_id = auth.jwt() ->> 'sub');

CREATE POLICY "Users can update their own votes"
ON public.post_votes FOR UPDATE
USING (user_id = auth.jwt() ->> 'sub');

CREATE POLICY "Users can delete their own votes"
ON public.post_votes FOR DELETE
USING (user_id = auth.jwt() ->> 'sub');

-- Create post_comments table for Quora-like commenting
CREATE TABLE public.post_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;

-- RLS policies for post_comments
CREATE POLICY "Users can view comments in their communities"
ON public.post_comments FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.community_posts cp
    JOIN public.community_members cm ON cp.community_id = cm.community_id
    WHERE cp.id = post_comments.post_id 
    AND cm.user_id = auth.jwt() ->> 'sub'
  )
);

CREATE POLICY "Users can create comments in their communities"
ON public.post_comments FOR INSERT
WITH CHECK (
  user_id = auth.jwt() ->> 'sub' AND
  EXISTS (
    SELECT 1 FROM public.community_posts cp
    JOIN public.community_members cm ON cp.community_id = cm.community_id
    WHERE cp.id = post_comments.post_id 
    AND cm.user_id = auth.jwt() ->> 'sub'
  )
);

CREATE POLICY "Users can update their own comments"
ON public.post_comments FOR UPDATE
USING (user_id = auth.jwt() ->> 'sub');

CREATE POLICY "Users can delete their own comments"
ON public.post_comments FOR DELETE
USING (user_id = auth.jwt() ->> 'sub');

-- Trigger to update post comments_count
CREATE OR REPLACE FUNCTION update_post_comments_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE public.community_posts 
    SET comments_count = comments_count + 1 
    WHERE id = NEW.post_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE public.community_posts 
    SET comments_count = comments_count - 1 
    WHERE id = OLD.post_id;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER post_comments_count_trigger
AFTER INSERT OR DELETE ON public.post_comments
FOR EACH ROW EXECUTE FUNCTION update_post_comments_count();

-- Trigger to update post votes count
CREATE OR REPLACE FUNCTION update_post_votes_count()
RETURNS TRIGGER AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.vote_type = 'upvote' THEN
      UPDATE public.community_posts 
      SET upvotes_count = upvotes_count + 1 
      WHERE id = NEW.post_id;
    ELSE
      UPDATE public.community_posts 
      SET downvotes_count = downvotes_count + 1 
      WHERE id = NEW.post_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.vote_type = 'upvote' AND NEW.vote_type = 'downvote' THEN
      UPDATE public.community_posts 
      SET upvotes_count = upvotes_count - 1, downvotes_count = downvotes_count + 1 
      WHERE id = NEW.post_id;
    ELSIF OLD.vote_type = 'downvote' AND NEW.vote_type = 'upvote' THEN
      UPDATE public.community_posts 
      SET upvotes_count = upvotes_count + 1, downvotes_count = downvotes_count - 1 
      WHERE id = NEW.post_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.vote_type = 'upvote' THEN
      UPDATE public.community_posts 
      SET upvotes_count = upvotes_count - 1 
      WHERE id = OLD.post_id;
    ELSE
      UPDATE public.community_posts 
      SET downvotes_count = downvotes_count - 1 
      WHERE id = OLD.post_id;
    END IF;
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql SET search_path = public;

CREATE TRIGGER post_votes_count_trigger
AFTER INSERT OR UPDATE OR DELETE ON public.post_votes
FOR EACH ROW EXECUTE FUNCTION update_post_votes_count();