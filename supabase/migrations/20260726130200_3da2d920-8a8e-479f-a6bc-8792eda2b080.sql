-- Feed modules, items, per-user preferences and notifications

CREATE TABLE IF NOT EXISTS public.feed_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  module text NOT NULL,
  kind text NOT NULL DEFAULT 'post',
  title text NOT NULL,
  body text,
  link text,
  image_url text,
  author_user_id text,
  author_name text,
  community_id uuid REFERENCES public.communities(id) ON DELETE CASCADE,
  tags text[] NOT NULL DEFAULT '{}',
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_published boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.feed_items TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.feed_items TO authenticated;
GRANT ALL ON public.feed_items TO service_role;

ALTER TABLE public.feed_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read published feed items"
  ON public.feed_items FOR SELECT
  USING (is_published = true);

CREATE POLICY "Authors can insert their feed items"
  ON public.feed_items FOR INSERT TO authenticated
  WITH CHECK (author_user_id = public.clerk_user_id());

CREATE POLICY "Authors can update their feed items"
  ON public.feed_items FOR UPDATE TO authenticated
  USING (author_user_id = public.clerk_user_id())
  WITH CHECK (author_user_id = public.clerk_user_id());

CREATE POLICY "Authors can delete their feed items"
  ON public.feed_items FOR DELETE TO authenticated
  USING (author_user_id = public.clerk_user_id());

CREATE INDEX IF NOT EXISTS feed_items_module_created_idx ON public.feed_items (module, created_at DESC);
CREATE INDEX IF NOT EXISTS feed_items_created_idx ON public.feed_items (created_at DESC);

CREATE TRIGGER feed_items_set_updated_at
  BEFORE UPDATE ON public.feed_items
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Per-user feed module preferences
CREATE TABLE IF NOT EXISTS public.feed_preferences (
  user_id text PRIMARY KEY,
  enabled_modules text[] NOT NULL DEFAULT ARRAY['academic','community','professional','research','projects','internships','hackathon','announcements'],
  notify_modules text[] NOT NULL DEFAULT ARRAY['academic','community','professional','research','projects','internships','hackathon','announcements'],
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.feed_preferences TO authenticated;
GRANT ALL ON public.feed_preferences TO service_role;

ALTER TABLE public.feed_preferences ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage their feed preferences"
  ON public.feed_preferences FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

CREATE TRIGGER feed_preferences_set_updated_at
  BEFORE UPDATE ON public.feed_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- In-app notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  module text,
  kind text NOT NULL DEFAULT 'feed',
  title text NOT NULL,
  body text,
  link text,
  feed_item_id uuid REFERENCES public.feed_items(id) ON DELETE CASCADE,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, UPDATE, DELETE ON public.notifications TO authenticated;
GRANT ALL ON public.notifications TO service_role;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users read their notifications"
  ON public.notifications FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE POLICY "Users update their notifications"
  ON public.notifications FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "Users delete their notifications"
  ON public.notifications FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE INDEX IF NOT EXISTS notifications_user_unread_idx ON public.notifications (user_id, read_at, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS notifications_user_feed_item_idx ON public.notifications (user_id, feed_item_id) WHERE feed_item_id IS NOT NULL;

-- Fan out new feed items to subscribers of that module
CREATE OR REPLACE FUNCTION public.fanout_feed_notifications()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_published IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link, feed_item_id)
  SELECT p.user_id, NEW.module, 'feed', NEW.title, left(coalesce(NEW.body, ''), 200), NEW.link, NEW.id
  FROM public.feed_preferences p
  WHERE NEW.module = ANY(p.notify_modules)
    AND p.user_id IS DISTINCT FROM NEW.author_user_id
  ON CONFLICT DO NOTHING;

  RETURN NEW;
END;
$$;

CREATE TRIGGER feed_items_fanout_notifications
  AFTER INSERT ON public.feed_items
  FOR EACH ROW EXECUTE FUNCTION public.fanout_feed_notifications();

-- Mark notifications read (single or all)
CREATE OR REPLACE FUNCTION public.mark_notifications_read(p_ids uuid[] DEFAULT NULL)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_count integer;
BEGIN
  UPDATE public.notifications
    SET read_at = now()
    WHERE user_id = public.clerk_user_id()
      AND read_at IS NULL
      AND (p_ids IS NULL OR id = ANY(p_ids));
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_read(uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.mark_notifications_read(uuid[]) TO authenticated;