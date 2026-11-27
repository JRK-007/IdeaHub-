-- Add foreign key constraints to enable proper joins with profiles table
ALTER TABLE public.community_posts 
ADD CONSTRAINT community_posts_user_id_fkey 
FOREIGN KEY (user_id) REFERENCES public.profiles(user_id);

ALTER TABLE public.community_members 
ADD CONSTRAINT community_members_user_id_fkey 
FOREIGN KEY (user_id) REFERENCES public.profiles(user_id);

ALTER TABLE public.communities 
ADD CONSTRAINT communities_admin_user_id_fkey 
FOREIGN KEY (admin_user_id) REFERENCES public.profiles(user_id);

ALTER TABLE public.communities 
ADD CONSTRAINT communities_interest_category_id_fkey 
FOREIGN KEY (interest_category_id) REFERENCES public.interest_categories(id);