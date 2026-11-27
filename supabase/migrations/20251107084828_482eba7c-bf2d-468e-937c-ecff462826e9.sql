-- Add foreign key constraint with CASCADE delete to community_members
-- This ensures when a community is deleted, all member records are automatically removed

ALTER TABLE public.community_members
DROP CONSTRAINT IF EXISTS community_members_community_id_fkey;

ALTER TABLE public.community_members
ADD CONSTRAINT community_members_community_id_fkey
FOREIGN KEY (community_id)
REFERENCES public.communities(id)
ON DELETE CASCADE;

-- Also add foreign key constraints for other related tables to ensure data integrity

ALTER TABLE public.community_posts
DROP CONSTRAINT IF EXISTS community_posts_community_id_fkey;

ALTER TABLE public.community_posts
ADD CONSTRAINT community_posts_community_id_fkey
FOREIGN KEY (community_id)
REFERENCES public.communities(id)
ON DELETE CASCADE;

ALTER TABLE public.post_comments
DROP CONSTRAINT IF EXISTS post_comments_post_id_fkey;

ALTER TABLE public.post_comments
ADD CONSTRAINT post_comments_post_id_fkey
FOREIGN KEY (post_id)
REFERENCES public.community_posts(id)
ON DELETE CASCADE;

ALTER TABLE public.post_votes
DROP CONSTRAINT IF EXISTS post_votes_post_id_fkey;

ALTER TABLE public.post_votes
ADD CONSTRAINT post_votes_post_id_fkey
FOREIGN KEY (post_id)
REFERENCES public.community_posts(id)
ON DELETE CASCADE;