-- Add community guidelines and settings to communities table
ALTER TABLE public.communities 
ADD COLUMN IF NOT EXISTS guidelines TEXT,
ADD COLUMN IF NOT EXISTS contributor_settings JSONB DEFAULT '{"can_post": true, "can_comment": true, "requires_approval": false}'::jsonb,
ADD COLUMN IF NOT EXISTS moderator_settings JSONB DEFAULT '{"can_delete_posts": true, "can_ban_users": true, "can_edit_guidelines": false}'::jsonb,
ADD COLUMN IF NOT EXISTS theme_color TEXT DEFAULT '#3B82F6';

-- Create enum for community roles
CREATE TYPE public.community_role AS ENUM ('admin', 'moderator', 'contributor', 'member');

-- Add role column to community_members table (migrate existing data)
ALTER TABLE public.community_members 
DROP COLUMN IF EXISTS role,
ADD COLUMN role community_role DEFAULT 'member';

-- Update admin users to have admin role
UPDATE public.community_members cm
SET role = 'admin'
FROM public.communities c
WHERE cm.community_id = c.id 
AND cm.user_id = c.admin_user_id;

-- Create index for better query performance
CREATE INDEX IF NOT EXISTS idx_community_members_role ON public.community_members(community_id, role);

-- Update RLS policies for community_members to allow role updates by admins
DROP POLICY IF EXISTS "Allow updating community members" ON public.community_members;
CREATE POLICY "Allow updating community members"
ON public.community_members
FOR UPDATE
USING (
  EXISTS (
    SELECT 1 FROM public.communities c
    WHERE c.id = community_members.community_id
    AND c.admin_user_id = auth.uid()::text
  )
);

-- Allow admins to delete communities
DROP POLICY IF EXISTS "Allow deleting communities" ON public.communities;
CREATE POLICY "Allow deleting communities"
ON public.communities
FOR DELETE
USING (admin_user_id = auth.uid()::text);