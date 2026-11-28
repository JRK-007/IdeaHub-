-- =========================================================================
-- Safety, Terms/Community Guidelines Acceptance, Reporting,
-- Bidirectional User Blocking, Suspensions, Post Comments & Moderation
-- =========================================================================

-- 1. Policy versions & user acceptances
CREATE TABLE IF NOT EXISTS public.user_policy_acceptances (
  user_id text NOT NULL,
  policy_key text NOT NULL CHECK (policy_key IN ('terms', 'community_guidelines')),
  version text NOT NULL,
  accepted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, policy_key)
);

GRANT SELECT, INSERT, UPDATE ON public.user_policy_acceptances TO authenticated;
GRANT ALL ON public.user_policy_acceptances TO service_role;
REVOKE DELETE ON public.user_policy_acceptances FROM anon, authenticated;

ALTER TABLE public.user_policy_acceptances ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_policy_acceptances owner read" ON public.user_policy_acceptances;
DROP POLICY IF EXISTS "user_policy_acceptances owner insert" ON public.user_policy_acceptances;
DROP POLICY IF EXISTS "user_policy_acceptances owner update" ON public.user_policy_acceptances;

-- 2. User suspensions (written only by service_role via admin-moderation)
CREATE TABLE IF NOT EXISTS public.user_suspensions (
  user_id text PRIMARY KEY,
  reason text NOT NULL,
  suspended_by text NOT NULL,
  suspended_until timestamptz NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.user_suspensions TO authenticated;
GRANT ALL ON public.user_suspensions TO service_role;
REVOKE INSERT, UPDATE, DELETE ON public.user_suspensions FROM anon, authenticated;

ALTER TABLE public.user_suspensions ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS user_suspensions_set_updated_at ON public.user_suspensions;
CREATE TRIGGER user_suspensions_set_updated_at
  BEFORE UPDATE ON public.user_suspensions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Bidirectional user blocks
CREATE TABLE IF NOT EXISTS public.user_blocks (
  blocker_user_id text NOT NULL,
  blocked_user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_user_id, blocked_user_id),
  CHECK (blocker_user_id <> blocked_user_id)
);

CREATE INDEX IF NOT EXISTS user_blocks_blocked_idx ON public.user_blocks (blocked_user_id);

GRANT SELECT, INSERT, DELETE ON public.user_blocks TO authenticated;
GRANT ALL ON public.user_blocks TO service_role;
REVOKE UPDATE ON public.user_blocks FROM anon, authenticated;

ALTER TABLE public.user_blocks ENABLE ROW LEVEL SECURITY;

-- 4. Security-definer helper functions for RLS & edge functions
CREATE OR REPLACE FUNCTION public.current_terms_version()
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT '2026-11-26'::text;
$$;

CREATE OR REPLACE FUNCTION public.current_guidelines_version()
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = public
AS $$
  SELECT '2026-11-26'::text;
$$;

CREATE OR REPLACE FUNCTION public.is_user_suspended(p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL AND EXISTS (
    SELECT 1
    FROM public.user_suspensions s
    WHERE s.user_id = p_user_id
      AND s.active = true
      AND (s.suspended_until IS NULL OR s.suspended_until > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.has_accepted_current_policies(p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_id IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.user_policy_acceptances a
      WHERE a.user_id = p_user_id
        AND a.policy_key = 'terms'
        AND a.version = public.current_terms_version()
    )
    AND EXISTS (
      SELECT 1
      FROM public.user_policy_acceptances a
      WHERE a.user_id = p_user_id
        AND a.policy_key = 'community_guidelines'
        AND a.version = public.current_guidelines_version()
    );
$$;

CREATE OR REPLACE FUNCTION public.is_blocked_between(p_user_a text, p_user_b text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p_user_a IS NOT NULL
    AND p_user_b IS NOT NULL
    AND p_user_a <> p_user_b
    AND EXISTS (
      SELECT 1
      FROM public.user_blocks b
      WHERE (b.blocker_user_id = p_user_a AND b.blocked_user_id = p_user_b)
         OR (b.blocker_user_id = p_user_b AND b.blocked_user_id = p_user_a)
    );
$$;

REVOKE ALL ON FUNCTION public.is_user_suspended(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_user_suspended(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.has_accepted_current_policies(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_accepted_current_policies(text) TO anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_blocked_between(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_blocked_between(text, text) TO anon, authenticated, service_role;

-- Policies for user_policy_acceptances
CREATE POLICY "user_policy_acceptances owner read" ON public.user_policy_acceptances
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE POLICY "user_policy_acceptances owner insert" ON public.user_policy_acceptances
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "user_policy_acceptances owner update" ON public.user_policy_acceptances
  FOR UPDATE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

-- Policies for user_suspensions
DROP POLICY IF EXISTS "user_suspensions owner or admin read" ON public.user_suspensions;
CREATE POLICY "user_suspensions owner or admin read" ON public.user_suspensions
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- Policies for user_blocks
DROP POLICY IF EXISTS "user_blocks owner read" ON public.user_blocks;
DROP POLICY IF EXISTS "user_blocks owner insert" ON public.user_blocks;
DROP POLICY IF EXISTS "user_blocks owner delete" ON public.user_blocks;

CREATE POLICY "user_blocks owner read" ON public.user_blocks
  FOR SELECT TO authenticated
  USING (
    blocker_user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "user_blocks owner insert" ON public.user_blocks
  FOR INSERT TO authenticated
  WITH CHECK (
    blocker_user_id = public.clerk_user_id()
    AND blocked_user_id <> public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "user_blocks owner delete" ON public.user_blocks
  FOR DELETE TO authenticated
  USING (blocker_user_id = public.clerk_user_id());

-- 5. Hidden flags on content tables
ALTER TABLE public.communities ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.community_posts ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;
ALTER TABLE public.feed_items ADD COLUMN IF NOT EXISTS is_hidden boolean NOT NULL DEFAULT false;

-- 6. Post comments table
CREATE TABLE IF NOT EXISTS public.post_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  user_id text NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 2000),
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS post_comments_post_created_idx ON public.post_comments (post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS post_comments_community_idx ON public.post_comments (community_id, created_at DESC);
CREATE INDEX IF NOT EXISTS post_comments_user_idx ON public.post_comments (user_id);

GRANT SELECT ON public.post_comments TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_comments TO authenticated;
GRANT ALL ON public.post_comments TO service_role;

ALTER TABLE public.post_comments ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS post_comments_set_updated_at ON public.post_comments;
CREATE TRIGGER post_comments_set_updated_at
  BEFORE UPDATE ON public.post_comments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.sync_post_comments_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_post_id uuid;
BEGIN
  v_post_id := COALESCE(NEW.post_id, OLD.post_id);
  IF v_post_id IS NULL THEN
    RETURN NULL;
  END IF;

  UPDATE public.community_posts p
  SET comments_count = (
    SELECT COUNT(*)::integer
    FROM public.post_comments c
    WHERE c.post_id = v_post_id
      AND COALESCE(c.is_hidden, false) = false
  )
  WHERE p.id = v_post_id;

  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS post_comments_sync_count ON public.post_comments;
CREATE TRIGGER post_comments_sync_count
  AFTER INSERT OR DELETE OR UPDATE OF is_hidden ON public.post_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_post_comments_count();

-- 7. Content reports table
CREATE TABLE IF NOT EXISTS public.content_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_user_id text NOT NULL,
  target_type text NOT NULL CHECK (target_type IN ('post', 'comment', 'user', 'community')),
  target_id text NOT NULL,
  target_user_id text NULL,
  community_id uuid NULL REFERENCES public.communities(id) ON DELETE SET NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 120),
  details text NULL CHECK (details IS NULL OR char_length(details) <= 1000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'dismissed', 'action_taken')),
  resolution_action text NULL CHECK (resolution_action IS NULL OR resolution_action IN ('dismiss', 'hide', 'delete', 'suspend')),
  resolution_note text NULL,
  resolved_by text NULL,
  resolved_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS content_reports_open_unique_idx
  ON public.content_reports (reporter_user_id, target_type, target_id)
  WHERE status = 'open';
CREATE INDEX IF NOT EXISTS content_reports_status_created_idx
  ON public.content_reports (status, created_at DESC);

GRANT SELECT, INSERT ON public.content_reports TO authenticated;
GRANT ALL ON public.content_reports TO service_role;
REVOKE UPDATE, DELETE ON public.content_reports FROM anon, authenticated;

ALTER TABLE public.content_reports ENABLE ROW LEVEL SECURITY;

DROP TRIGGER IF EXISTS content_reports_set_updated_at ON public.content_reports;
CREATE TRIGGER content_reports_set_updated_at
  BEFORE UPDATE ON public.content_reports
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

DROP POLICY IF EXISTS "content_reports owner or admin read" ON public.content_reports;
DROP POLICY IF EXISTS "content_reports authenticated insert" ON public.content_reports;

CREATE POLICY "content_reports owner or admin read" ON public.content_reports
  FOR SELECT TO authenticated
  USING (
    reporter_user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "content_reports authenticated insert" ON public.content_reports
  FOR INSERT TO authenticated
  WITH CHECK (
    reporter_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

-- =========================================================================
-- 8. Update RLS on Communities, Members, Posts, Comments, Feed, Goals, Profiles
-- =========================================================================

-- PROFILES: hide blocked users bidirectionally; block suspended updates
DROP POLICY IF EXISTS "profiles public read" ON public.profiles;
DROP POLICY IF EXISTS "profiles owner insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles owner update" ON public.profiles;

CREATE POLICY "profiles public read" ON public.profiles
  FOR SELECT TO anon, authenticated
  USING (
    NOT public.is_blocked_between(public.clerk_user_id(), user_id)
    OR user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "profiles owner insert" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "profiles owner update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

-- COMMUNITIES: hide hidden communities & communities administered by blocked users;
-- enforce policy acceptance & non-suspended status on INSERT
DROP POLICY IF EXISTS "communities public read" ON public.communities;
DROP POLICY IF EXISTS "communities creator insert" ON public.communities;
DROP POLICY IF EXISTS "communities admin update" ON public.communities;
DROP POLICY IF EXISTS "communities admin delete" ON public.communities;

CREATE POLICY "communities public read" ON public.communities
  FOR SELECT TO anon, authenticated
  USING (
    (
      COALESCE(is_hidden, false) = false
      AND NOT public.is_blocked_between(public.clerk_user_id(), admin_user_id)
    )
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "communities creator insert" ON public.communities
  FOR INSERT TO authenticated
  WITH CHECK (
    admin_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "communities admin update" ON public.communities
  FOR UPDATE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), id, 'moderator')
  )
  WITH CHECK (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), id, 'moderator')
  );

CREATE POLICY "communities admin delete" ON public.communities
  FOR DELETE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND admin_user_id = public.clerk_user_id()
  );

-- COMMUNITY MEMBERS: hide blocked members; prevent suspended users from joining
DROP POLICY IF EXISTS "cm public read" ON public.community_members;
DROP POLICY IF EXISTS "cm self insert" ON public.community_members;
DROP POLICY IF EXISTS "cm admin update" ON public.community_members;
DROP POLICY IF EXISTS "cm self or admin delete" ON public.community_members;

CREATE POLICY "cm public read" ON public.community_members
  FOR SELECT TO anon, authenticated
  USING (
    NOT public.is_blocked_between(public.clerk_user_id(), user_id)
    OR user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "cm self insert" ON public.community_members
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND role IN ('follower', 'member', 'contributor')
    AND EXISTS (
      SELECT 1
      FROM public.communities c
      WHERE c.id = community_id
        AND COALESCE(c.is_hidden, false) = false
        AND NOT public.is_blocked_between(public.clerk_user_id(), c.admin_user_id)
    )
  );

CREATE POLICY "cm admin update" ON public.community_members
  FOR UPDATE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
  )
  WITH CHECK (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
  );

CREATE POLICY "cm self or admin delete" ON public.community_members
  FOR DELETE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR (
      NOT public.is_user_suspended(public.clerk_user_id())
      AND public.has_community_role(public.clerk_user_id(), community_id, 'admin')
    )
  );

-- COMMUNITY POSTS: hide hidden posts & posts across blocked pairs;
-- require accepted policies & non-suspended on INSERT; block suspended UPDATE/DELETE
DROP POLICY IF EXISTS "cp public read" ON public.community_posts;
DROP POLICY IF EXISTS "cp member insert" ON public.community_posts;
DROP POLICY IF EXISTS "cp author or mod update" ON public.community_posts;
DROP POLICY IF EXISTS "cp author or mod delete" ON public.community_posts;

CREATE POLICY "cp public read" ON public.community_posts
  FOR SELECT TO anon, authenticated
  USING (
    (
      COALESCE(is_hidden, false) = false
      AND NOT public.is_blocked_between(public.clerk_user_id(), user_id)
      AND EXISTS (
        SELECT 1
        FROM public.communities c
        WHERE c.id = community_id
          AND COALESCE(c.is_hidden, false) = false
      )
    )
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "cp member insert" ON public.community_posts
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'contributor')
    AND EXISTS (
      SELECT 1
      FROM public.communities c
      WHERE c.id = community_id
        AND COALESCE(c.is_hidden, false) = false
    )
  );

CREATE POLICY "cp author or mod update" ON public.community_posts
  FOR UPDATE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  )
  WITH CHECK (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  );

CREATE POLICY "cp author or mod delete" ON public.community_posts
  FOR DELETE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  );

-- POST COMMENTS: hide hidden comments & comments across blocked pairs;
-- require accepted policies & non-suspended on INSERT
DROP POLICY IF EXISTS "post_comments public read" ON public.post_comments;
DROP POLICY IF EXISTS "post_comments member insert" ON public.post_comments;
DROP POLICY IF EXISTS "post_comments author or mod update" ON public.post_comments;
DROP POLICY IF EXISTS "post_comments author or mod delete" ON public.post_comments;

CREATE POLICY "post_comments public read" ON public.post_comments
  FOR SELECT TO anon, authenticated
  USING (
    (
      COALESCE(is_hidden, false) = false
      AND NOT public.is_blocked_between(public.clerk_user_id(), user_id)
      AND EXISTS (
        SELECT 1
        FROM public.community_posts p
        WHERE p.id = post_id
          AND COALESCE(p.is_hidden, false) = false
          AND NOT public.is_blocked_between(public.clerk_user_id(), p.user_id)
      )
    )
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "post_comments member insert" ON public.post_comments
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
    AND public.has_community_role(public.clerk_user_id(), community_id, 'member')
    AND EXISTS (
      SELECT 1
      FROM public.community_posts p
      JOIN public.communities c ON c.id = p.community_id
      WHERE p.id = post_id
        AND p.community_id = community_id
        AND COALESCE(p.is_hidden, false) = false
        AND COALESCE(c.is_hidden, false) = false
        AND NOT public.is_blocked_between(public.clerk_user_id(), p.user_id)
    )
  );

CREATE POLICY "post_comments author or mod update" ON public.post_comments
  FOR UPDATE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  )
  WITH CHECK (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  );

CREATE POLICY "post_comments author or mod delete" ON public.post_comments
  FOR DELETE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_community_role(public.clerk_user_id(), community_id, 'moderator')
    )
  );

-- FEED ITEMS: hide hidden items & blocked authors; block suspended writes
DROP POLICY IF EXISTS "Anyone can read published feed items" ON public.feed_items;
DROP POLICY IF EXISTS "Authors can insert their feed items" ON public.feed_items;
DROP POLICY IF EXISTS "Authors can update their feed items" ON public.feed_items;
DROP POLICY IF EXISTS "Authors can delete their feed items" ON public.feed_items;

CREATE POLICY "Anyone can read published feed items" ON public.feed_items
  FOR SELECT TO anon, authenticated
  USING (
    (
      is_published = true
      AND COALESCE(is_hidden, false) = false
      AND NOT public.is_blocked_between(public.clerk_user_id(), author_user_id)
    )
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "Authors can insert their feed items" ON public.feed_items
  FOR INSERT TO authenticated
  WITH CHECK (
    author_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "Authors can update their feed items" ON public.feed_items
  FOR UPDATE TO authenticated
  USING (
    author_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    author_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "Authors can delete their feed items" ON public.feed_items
  FOR DELETE TO authenticated
  USING (
    author_user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

-- GOALS: bidirectional block on public goals; block suspended writes
DROP POLICY IF EXISTS "goals own or public read" ON public.goals;
DROP POLICY IF EXISTS "goals owner insert" ON public.goals;
DROP POLICY IF EXISTS "goals owner update" ON public.goals;

CREATE POLICY "goals own or public read" ON public.goals
  FOR SELECT TO anon, authenticated
  USING (
    (COALESCE(is_public, false) = true AND NOT public.is_blocked_between(public.clerk_user_id(), user_id))
    OR user_id = public.clerk_user_id()
  );

CREATE POLICY "goals owner insert" ON public.goals
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "goals owner update" ON public.goals
  FOR UPDATE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

-- Do not notify blocked users in feed fanout
CREATE OR REPLACE FUNCTION public.fanout_feed_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_published IS NOT TRUE OR COALESCE(NEW.is_hidden, false) = true THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link, feed_item_id)
  SELECT p.user_id, NEW.module, 'feed', NEW.title, left(coalesce(NEW.body, ''), 200), NEW.link, NEW.id
  FROM public.feed_preferences p
  WHERE NEW.module = ANY(p.notify_modules)
    AND p.user_id IS DISTINCT FROM NEW.author_user_id
    AND NOT public.is_blocked_between(p.user_id, NEW.author_user_id)
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

-- =========================================================================
-- 9. Storage RLS: enforce policy acceptance & non-suspended status on uploads
-- =========================================================================

DROP POLICY IF EXISTS "avatars owner insert" ON storage.objects;
DROP POLICY IF EXISTS "avatars owner update" ON storage.objects;
DROP POLICY IF EXISTS "resumes owner insert" ON storage.objects;
DROP POLICY IF EXISTS "resumes owner update" ON storage.objects;
DROP POLICY IF EXISTS "post-media owner read" ON storage.objects;
DROP POLICY IF EXISTS "post-media owner insert" ON storage.objects;
DROP POLICY IF EXISTS "post-media owner update" ON storage.objects;
DROP POLICY IF EXISTS "post-media owner delete" ON storage.objects;

CREATE POLICY "avatars owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "avatars owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "resumes owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'resumes'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "resumes owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'resumes'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    bucket_id = 'resumes'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

-- post-media supports "<user_id>/..." or "<community_id>/<user_id>/..." (used by Community.tsx)
CREATE POLICY "post-media owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'post-media'
    AND (
      (storage.foldername(name))[1] = public.clerk_user_id()
      OR (storage.foldername(name))[2] = public.clerk_user_id()
    )
  );

CREATE POLICY "post-media owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'post-media'
    AND (
      (storage.foldername(name))[1] = public.clerk_user_id()
      OR (storage.foldername(name))[2] = public.clerk_user_id()
    )
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "post-media owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'post-media'
    AND (
      (storage.foldername(name))[1] = public.clerk_user_id()
      OR (storage.foldername(name))[2] = public.clerk_user_id()
    )
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    bucket_id = 'post-media'
    AND (
      (storage.foldername(name))[1] = public.clerk_user_id()
      OR (storage.foldername(name))[2] = public.clerk_user_id()
    )
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "post-media owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'post-media'
    AND (
      (storage.foldername(name))[1] = public.clerk_user_id()
      OR (storage.foldername(name))[2] = public.clerk_user_id()
    )
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );
