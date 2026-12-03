-- =========================================================================
-- Delete Chat + Strict Admin Follow-Only + Community-Scoped Meetings & Calls
-- + Per-User WhatsApp Chat Settings + Official Admin Guidelines/Safety Group
-- Idempotent migration, safe to run twice. RLS enabled on every new table.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. Strict Admin Follow-Only Lock on direct_conversations & direct_messages
-- -------------------------------------------------------------------------
ALTER TABLE public.direct_conversations
  ADD COLUMN IF NOT EXISTS deleted_for_a_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS deleted_for_b_at timestamptz NULL;

DROP POLICY IF EXISTS "direct_conversations participant read" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant read"
  ON public.direct_conversations FOR SELECT TO authenticated
  USING (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
    AND (
      (
        public.clerk_user_id() = participant_a
        AND (deleted_for_a_at IS NULL OR last_message_at > deleted_for_a_at)
      )
      OR (
        public.clerk_user_id() = participant_b
        AND (deleted_for_b_at IS NULL OR last_message_at > deleted_for_b_at)
      )
    )
  );

DROP POLICY IF EXISTS "direct_conversations participant insert" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant insert"
  ON public.direct_conversations FOR INSERT TO authenticated
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND participant_a <> participant_b
    AND NOT public.is_account_admin(participant_a)
    AND NOT public.is_account_admin(participant_b)
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(participant_a, participant_b)
  );

DROP POLICY IF EXISTS "direct_conversations participant update" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant update"
  ON public.direct_conversations FOR UPDATE TO authenticated
  USING (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_account_admin(participant_a)
    AND NOT public.is_account_admin(participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
  )
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_account_admin(participant_a)
    AND NOT public.is_account_admin(participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
  );

DROP POLICY IF EXISTS "direct_messages participant read" ON public.direct_messages;
CREATE POLICY "direct_messages participant read"
  ON public.direct_messages FOR SELECT TO authenticated
  USING (
    public.clerk_user_id() IN (sender_id, recipient_id)
    AND NOT public.is_blocked_between(sender_id, recipient_id)
    AND EXISTS (
      SELECT 1
      FROM public.direct_conversations c
      WHERE c.id = conversation_id
        AND (
          (public.clerk_user_id() = c.participant_a AND (c.deleted_for_a_at IS NULL OR direct_messages.created_at > c.deleted_for_a_at))
          OR (public.clerk_user_id() = c.participant_b AND (c.deleted_for_b_at IS NULL OR direct_messages.created_at > c.deleted_for_b_at))
        )
    )
  );

-- Reset deletion timestamp when reopening or responding to a previously deleted chat
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(
  p_other_user_id text,
  p_request_note text DEFAULT NULL
)
RETURNS public.direct_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_min text;
  v_max text;
  v_pair text;
  v_note text;
  v_sender_name text;
  v_row public.direct_conversations;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_other_user_id IS NULL OR btrim(p_other_user_id) = '' OR p_other_user_id = v_uid THEN
    RAISE EXCEPTION 'Invalid chat recipient';
  END IF;
  IF public.is_account_admin(p_other_user_id) OR public.is_account_admin(v_uid) THEN
    RAISE EXCEPTION 'Admin accounts are follow-only and cannot be messaged';
  END IF;
  IF public.is_user_suspended(v_uid) THEN
    RAISE EXCEPTION 'Your account is currently suspended';
  END IF;
  IF public.is_blocked_between(v_uid, p_other_user_id) THEN
    RAISE EXCEPTION 'Messaging is unavailable because one user has blocked the other';
  END IF;

  v_min := LEAST(v_uid, p_other_user_id);
  v_max := GREATEST(v_uid, p_other_user_id);
  v_pair := v_min || ':' || v_max;
  v_note := NULLIF(LEFT(btrim(COALESCE(p_request_note, '')), 280), '');

  SELECT * INTO v_row
    FROM public.direct_conversations
   WHERE participant_pair = v_pair
   LIMIT 1;

  IF v_row.id IS NULL THEN
    INSERT INTO public.direct_conversations (
      participant_a,
      participant_b,
      participant_pair,
      status,
      requested_by,
      request_note,
      last_message_text,
      last_message_sender_id,
      last_message_at
    )
    VALUES (
      v_min,
      v_max,
      v_pair,
      'pending',
      v_uid,
      v_note,
      COALESCE(v_note, 'Chat request sent'),
      v_uid,
      now()
    )
    ON CONFLICT (participant_pair) DO NOTHING;

    SELECT * INTO v_row
      FROM public.direct_conversations
     WHERE participant_pair = v_pair
     LIMIT 1;

    IF v_row.id IS NOT NULL AND v_row.requested_by = v_uid THEN
      SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
        INTO v_sender_name
        FROM public.profiles
       WHERE user_id = v_uid
       LIMIT 1;

      INSERT INTO public.notifications (user_id, module, kind, title, body, link)
      VALUES (
        p_other_user_id,
        'messages',
        'chat_request',
        COALESCE(v_sender_name, 'A member') || ' wants to chat with you',
        COALESCE(v_note, 'Open Messages to accept or decline this chat request.'),
        '/messages?chat=' || v_uid
      );
    END IF;
  ELSIF v_row.status = 'declined' AND v_row.requested_by IS DISTINCT FROM v_uid THEN
    UPDATE public.direct_conversations
       SET status = 'accepted',
           accepted_at = now(),
           declined_at = NULL,
           deleted_for_a_at = CASE WHEN v_uid = participant_a THEN NULL ELSE deleted_for_a_at END,
           deleted_for_b_at = CASE WHEN v_uid = participant_b THEN NULL ELSE deleted_for_b_at END,
           last_message_text = COALESCE(v_note, 'Chat accepted'),
           last_message_at = now()
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  ELSE
    -- Re-surface conversation if current user had previously deleted it
    UPDATE public.direct_conversations
       SET last_message_at = CASE
             WHEN (v_uid = participant_a AND deleted_for_a_at IS NOT NULL AND last_message_at <= deleted_for_a_at)
               OR (v_uid = participant_b AND deleted_for_b_at IS NOT NULL AND last_message_at <= deleted_for_b_at)
             THEN now()
             ELSE last_message_at
           END,
           last_message_text = CASE
             WHEN (v_uid = participant_a AND deleted_for_a_at IS NOT NULL AND last_message_at <= deleted_for_a_at)
               OR (v_uid = participant_b AND deleted_for_b_at IS NOT NULL AND last_message_at <= deleted_for_b_at)
             THEN 'Chat reopened'
             ELSE last_message_text
           END,
           request_note = CASE
             WHEN status = 'pending' AND requested_by = v_uid AND v_note IS NOT NULL THEN v_note
             ELSE request_note
           END
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(text, text) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 2. Delete Chat RPC (Deletes chat for caller; purges row if pending/declined or both deleted)
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.delete_direct_conversation(p_conversation_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_row public.direct_conversations;
  v_now timestamptz := now();
  v_a_deleted boolean;
  v_b_deleted boolean;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_row
    FROM public.direct_conversations
   WHERE id = p_conversation_id;

  IF v_row.id IS NULL THEN
    RETURN false;
  END IF;

  IF v_uid NOT IN (v_row.participant_a, v_row.participant_b) THEN
    RAISE EXCEPTION 'Not authorized to delete this chat';
  END IF;

  IF v_row.status IN ('pending', 'declined') THEN
    DELETE FROM public.direct_conversations WHERE id = p_conversation_id;
    RETURN true;
  END IF;

  UPDATE public.direct_conversations
     SET deleted_for_a_at = CASE WHEN participant_a = v_uid THEN v_now ELSE deleted_for_a_at END,
         deleted_for_b_at = CASE WHEN participant_b = v_uid THEN v_now ELSE deleted_for_b_at END
   WHERE id = p_conversation_id
   RETURNING * INTO v_row;

  v_a_deleted := v_row.deleted_for_a_at IS NOT NULL AND v_row.deleted_for_a_at >= v_row.last_message_at;
  v_b_deleted := v_row.deleted_for_b_at IS NOT NULL AND v_row.deleted_for_b_at >= v_row.last_message_at;

  IF v_a_deleted AND v_b_deleted THEN
    DELETE FROM public.direct_conversations WHERE id = p_conversation_id;
  END IF;

  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.delete_direct_conversation(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.delete_direct_conversation(uuid) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 3. Community-Scoped Meetings & Calls + Community Guidelines Enforcement
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_active_community_member(p_community_id uuid, p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_community_id IS NULL OR p_user_id IS NULL OR btrim(p_user_id) = '' THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.communities c
      WHERE c.id = p_community_id
        AND COALESCE(c.is_hidden, false) = false
        AND (
          c.admin_user_id = p_user_id
          OR EXISTS (
            SELECT 1
            FROM public.community_members cm
            WHERE cm.community_id = c.id
              AND cm.user_id = p_user_id
          )
        )
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.is_active_community_member(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_active_community_member(uuid, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.shares_community_with(p_user_a text, p_user_b text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.communities c
    WHERE COALESCE(c.is_hidden, false) = false
      AND public.is_active_community_member(c.id, p_user_a)
      AND public.is_active_community_member(c.id, p_user_b)
  );
$$;

REVOKE ALL ON FUNCTION public.shares_community_with(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shares_community_with(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_shared_communities(p_other_user_id text)
RETURNS TABLE(id uuid, name text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.name
  FROM public.communities c
  WHERE COALESCE(c.is_hidden, false) = false
    AND public.clerk_user_id() IS NOT NULL
    AND public.is_active_community_member(c.id, public.clerk_user_id())
    AND public.is_active_community_member(c.id, p_other_user_id)
  ORDER BY c.name ASC;
$$;

REVOKE ALL ON FUNCTION public.get_shared_communities(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_shared_communities(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.has_accepted_guidelines(p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_policy_acceptances upa
    WHERE upa.user_id = p_user_id
      AND upa.policy_key = 'community_guidelines'
  );
$$;

REVOKE ALL ON FUNCTION public.has_accepted_guidelines(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_accepted_guidelines(text) TO authenticated, service_role;

-- Server-backed Meet Rooms bound strictly to a single community
CREATE TABLE IF NOT EXISTS public.meet_rooms (
  id text PRIMARY KEY CHECK (id ~ '^[a-zA-Z0-9_-]{4,64}$'),
  community_id uuid NOT NULL REFERENCES public.communities(id) ON DELETE CASCADE,
  created_by text NOT NULL,
  title text NOT NULL DEFAULT 'IdeaHub Meet' CHECK (char_length(btrim(title)) BETWEEN 2 AND 140),
  call_type text NOT NULL DEFAULT 'video' CHECK (call_type IN ('video', 'audio')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS meet_rooms_community_idx
  ON public.meet_rooms (community_id, created_at DESC);

GRANT SELECT, INSERT ON public.meet_rooms TO authenticated;
GRANT ALL ON public.meet_rooms TO service_role;
REVOKE ALL ON public.meet_rooms FROM anon;

ALTER TABLE public.meet_rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "meet_rooms community member read" ON public.meet_rooms;
CREATE POLICY "meet_rooms community member read"
  ON public.meet_rooms FOR SELECT TO authenticated
  USING (
    public.is_active_community_member(community_id, public.clerk_user_id())
  );

DROP POLICY IF EXISTS "meet_rooms community member insert" ON public.meet_rooms;
CREATE POLICY "meet_rooms community member insert"
  ON public.meet_rooms FOR INSERT TO authenticated
  WITH CHECK (
    created_by = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.is_active_community_member(community_id, public.clerk_user_id())
    AND public.has_accepted_guidelines(public.clerk_user_id())
  );

CREATE OR REPLACE FUNCTION public.create_community_meet_room(
  p_room_id text,
  p_community_id uuid,
  p_title text DEFAULT 'IdeaHub Meet',
  p_call_type text DEFAULT 'video'
)
RETURNS public.meet_rooms
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_clean_id text := regexp_replace(COALESCE(p_room_id, ''), '[^a-zA-Z0-9_-]', '', 'g');
  v_call_type text := CASE WHEN p_call_type = 'audio' THEN 'audio' ELSE 'video' END;
  v_title text := COALESCE(NULLIF(LEFT(btrim(COALESCE(p_title, '')), 140), ''), 'IdeaHub Meet');
  v_row public.meet_rooms;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF char_length(v_clean_id) < 4 OR char_length(v_clean_id) > 64 THEN
    RAISE EXCEPTION 'Invalid meeting room code';
  END IF;
  IF public.is_user_suspended(v_uid) THEN
    RAISE EXCEPTION 'Your account is currently suspended';
  END IF;
  IF NOT public.is_active_community_member(p_community_id, v_uid) THEN
    RAISE EXCEPTION 'Meetings and voice calls can only be created inside a community you belong to';
  END IF;
  IF NOT public.has_accepted_guidelines(v_uid) THEN
    RAISE EXCEPTION 'Please accept Community Guidelines before starting a meeting or voice call';
  END IF;

  SELECT * INTO v_row
    FROM public.meet_rooms
   WHERE id = v_clean_id
   LIMIT 1;

  IF v_row.id IS NOT NULL THEN
    IF v_row.community_id <> p_community_id THEN
      RAISE EXCEPTION 'This meeting room belongs to another community';
    END IF;
    RETURN v_row;
  END IF;

  INSERT INTO public.meet_rooms (id, community_id, created_by, title, call_type)
  VALUES (v_clean_id, p_community_id, v_uid, v_title, v_call_type)
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.create_community_meet_room(text, uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_community_meet_room(text, uuid, text, text) TO authenticated, service_role;

-- Enforce that DM meeting/call invites require Community Guidelines acceptance AND a shared community
CREATE OR REPLACE FUNCTION public.enforce_community_scoped_dm_meeting()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_comm_raw text;
  v_comm_id uuid;
BEGIN
  IF NEW.message_type = 'meeting' THEN
    IF NOT public.has_accepted_guidelines(NEW.sender_id) THEN
      RAISE EXCEPTION 'Accept Community Guidelines before starting or scheduling a call or meeting';
    END IF;

    v_comm_raw := NULLIF(btrim(COALESCE(NEW.meeting_data->>'community_id', '')), '');
    IF v_comm_raw IS NULL THEN
      RAISE EXCEPTION 'Meetings and voice calls must belong to a shared community';
    END IF;

    BEGIN
      v_comm_id := v_comm_raw::uuid;
    EXCEPTION WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Invalid community for meeting invite';
    END;

    IF NOT public.is_active_community_member(v_comm_id, NEW.sender_id)
       OR NOT public.is_active_community_member(v_comm_id, NEW.recipient_id) THEN
      RAISE EXCEPTION 'Meetings and voice calls are restricted to members of the same community';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS direct_messages_enforce_community_meeting ON public.direct_messages;
CREATE TRIGGER direct_messages_enforce_community_meeting
  BEFORE INSERT ON public.direct_messages
  FOR EACH ROW EXECUTE FUNCTION public.enforce_community_scoped_dm_meeting();

-- -------------------------------------------------------------------------
-- 4. Per-User WhatsApp Chat Preferences (Private to Owner via RLS)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_chat_preferences (
  user_id text PRIMARY KEY,
  chat_wallpaper text NOT NULL DEFAULT 'whatsapp'
    CHECK (chat_wallpaper IN ('whatsapp', 'ocean', 'sage', 'midnight', 'minimal')),
  enter_to_send boolean NOT NULL DEFAULT true,
  show_online_status boolean NOT NULL DEFAULT true,
  read_receipts_enabled boolean NOT NULL DEFAULT true,
  sound_effects_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.user_chat_preferences TO authenticated;
GRANT ALL ON public.user_chat_preferences TO service_role;
REVOKE ALL ON public.user_chat_preferences FROM anon;

ALTER TABLE public.user_chat_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_chat_preferences owner select" ON public.user_chat_preferences;
CREATE POLICY "user_chat_preferences owner select"
  ON public.user_chat_preferences FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "user_chat_preferences owner insert" ON public.user_chat_preferences;
CREATE POLICY "user_chat_preferences owner insert"
  ON public.user_chat_preferences FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "user_chat_preferences owner update" ON public.user_chat_preferences;
CREATE POLICY "user_chat_preferences owner update"
  ON public.user_chat_preferences FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

DROP TRIGGER IF EXISTS user_chat_preferences_set_updated_at ON public.user_chat_preferences;
CREATE TRIGGER user_chat_preferences_set_updated_at
  BEFORE UPDATE ON public.user_chat_preferences
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- -------------------------------------------------------------------------
-- 5. Official Admin-Owned Guidelines, Rules & User Safety Group + Notifications
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.official_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  description text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.official_groups TO authenticated;
GRANT ALL ON public.official_groups TO service_role;
REVOKE ALL ON public.official_groups FROM anon;

ALTER TABLE public.official_groups ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "official_groups authenticated read" ON public.official_groups;
CREATE POLICY "official_groups authenticated read"
  ON public.official_groups FOR SELECT TO authenticated
  USING (true);

CREATE TABLE IF NOT EXISTS public.official_group_followers (
  group_id uuid NOT NULL REFERENCES public.official_groups(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_id, user_id)
);

CREATE INDEX IF NOT EXISTS official_group_followers_group_idx
  ON public.official_group_followers (group_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.official_group_followers TO authenticated;
GRANT ALL ON public.official_group_followers TO service_role;
REVOKE ALL ON public.official_group_followers FROM anon;

ALTER TABLE public.official_group_followers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "official_group_followers read" ON public.official_group_followers;
CREATE POLICY "official_group_followers read"
  ON public.official_group_followers FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "official_group_followers owner insert" ON public.official_group_followers;
CREATE POLICY "official_group_followers owner insert"
  ON public.official_group_followers FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "official_group_followers owner delete" ON public.official_group_followers;
CREATE POLICY "official_group_followers owner delete"
  ON public.official_group_followers FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE TABLE IF NOT EXISTS public.official_group_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.official_groups(id) ON DELETE CASCADE,
  author_id text NOT NULL,
  category text NOT NULL DEFAULT 'update'
    CHECK (category IN ('guidelines', 'rules', 'safety', 'update')),
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 2 AND 180),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 5 AND 6000),
  is_pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS official_group_posts_group_idx
  ON public.official_group_posts (group_id, is_pinned DESC, created_at ASC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.official_group_posts TO authenticated;
GRANT ALL ON public.official_group_posts TO service_role;
REVOKE ALL ON public.official_group_posts FROM anon;

ALTER TABLE public.official_group_posts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "official_group_posts read" ON public.official_group_posts;
CREATE POLICY "official_group_posts read"
  ON public.official_group_posts FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "official_group_posts admin insert" ON public.official_group_posts;
CREATE POLICY "official_group_posts admin insert"
  ON public.official_group_posts FOR INSERT TO authenticated
  WITH CHECK (
    author_id = public.clerk_user_id()
    AND public.is_account_admin(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "official_group_posts admin update" ON public.official_group_posts;
CREATE POLICY "official_group_posts admin update"
  ON public.official_group_posts FOR UPDATE TO authenticated
  USING (public.is_account_admin(public.clerk_user_id()))
  WITH CHECK (public.is_account_admin(public.clerk_user_id()));

DROP POLICY IF EXISTS "official_group_posts admin delete" ON public.official_group_posts;
CREATE POLICY "official_group_posts admin delete"
  ON public.official_group_posts FOR DELETE TO authenticated
  USING (public.is_account_admin(public.clerk_user_id()));

-- Return all Admin accounts as Owners of the Official Group
CREATE OR REPLACE FUNCTION public.get_official_group_owners()
RETURNS TABLE(
  user_id text,
  display_name text,
  avatar_url text,
  background text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ur.user_id,
    COALESCE(NULLIF(btrim(p.display_name), ''), 'Administrator') AS display_name,
    p.avatar_url,
    COALESCE(p.background, 'Platform Administrator') AS background
  FROM public.user_roles ur
  LEFT JOIN public.profiles p ON p.user_id = ur.user_id
  WHERE ur.role = 'admin'
  ORDER BY ur.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_official_group_owners() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_official_group_owners() TO authenticated, service_role;

-- Notify every follower when an admin posts an update in the Official Group
CREATE OR REPLACE FUNCTION public.notify_official_group_followers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_group_name text;
BEGIN
  SELECT name INTO v_group_name
    FROM public.official_groups
   WHERE id = NEW.group_id
   LIMIT 1;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link)
  SELECT
    f.user_id,
    'announcements',
    'official_group_update',
    COALESCE(v_group_name, 'Community Guidelines & Safety') || ': ' || LEFT(NEW.title, 90),
    LEFT(NEW.body, 160),
    '/messages?channel=guidelines'
  FROM public.official_group_followers f
  WHERE f.group_id = NEW.group_id
    AND f.user_id <> NEW.author_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS official_group_posts_notify ON public.official_group_posts;
CREATE TRIGGER official_group_posts_notify
  AFTER INSERT ON public.official_group_posts
  FOR EACH ROW EXECUTE FUNCTION public.notify_official_group_followers();

-- Seed the Official Guidelines, Rules & Safety Group + Starting Safety Posts
INSERT INTO public.official_groups (id, slug, name, description)
VALUES (
  '00000000-0000-0000-0000-000000000001'::uuid,
  'community-guidelines-safety',
  'IdeaHub+ Guidelines, Rules & Safety',
  'Official group owned by all IdeaHub+ administrators. Follow to receive Community Guidelines, Community Rules, safety notices, and platform updates.'
)
ON CONFLICT (id) DO UPDATE
  SET name = EXCLUDED.name,
      description = EXCLUDED.description;

INSERT INTO public.official_group_posts (id, group_id, author_id, category, title, body, is_pinned, created_at)
VALUES
(
  '00000000-0000-0000-0000-000000000101'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  'system_admin',
  'guidelines',
  '1. Welcome & Core Community Guidelines',
  E'All IdeaHub+ Administrators are joint owners of this official group. Follow this group to stay notified whenever Community Guidelines or safety rules are updated.\n\n• Be Respectful & Constructive: Debate ideas, never attack people. Harassment, slurs, threats, ridicule, or intimidation are strictly prohibited.\n• Keep Academic & Career Spaces Honest: No plagiarism, impersonation of faculty/employers/admins, exam answer selling, or fabricated resume claims.\n• Zero Tolerance for Unsafe or Illegal Content: Sexually explicit material, graphic violence, self-harm encouragement, hate speech, and illegal content lead to immediate removal and suspension.\n• Admin Accounts Are Follow-Only: Platform administrator profiles can be followed for updates, and direct 1-on-1 chatting with admin accounts is disabled for all users.',
  true,
  '2026-01-01T00:00:00Z'::timestamptz
),
(
  '00000000-0000-0000-0000-000000000102'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  'system_admin',
  'rules',
  '2. Community Rules: Chats, Calls & File Sharing',
  E'• Consent-First Messaging: Direct chats require recipient acceptance before messages, photos, voice notes, documents, or meeting invites can be exchanged.\n• Community-Only Voice Calls & IdeaHub Meet: Voice calls and video meetings must comply with Community Guidelines and are restricted strictly to members who belong to the same community — calls cannot connect across different communities.\n• Safe File & Document Uploads: Only upload documents (PDF, Office files, TXT/CSV/RTF, ZIP up to 25 MB) and images that you have the right to share and that contain no malware, spam, or private data belonging to others.\n• Deleting Chats: You can delete any direct chat from your WhatsApp chat menu at any time.',
  true,
  '2026-01-01T00:01:00Z'::timestamptz
),
(
  '00000000-0000-0000-0000-000000000103'::uuid,
  '00000000-0000-0000-0000-000000000001'::uuid,
  'system_admin',
  'safety',
  '3. User Safety, Privacy, Reporting & Blocking Guide',
  E'• Protect Your Privacy: Never share phone numbers, passwords, confidential institutional records, or someone else''s private resume or contact details in public threads or chats.\n• Two-Way User Blocking: Blocking an account from a profile, post, or chat immediately hides posts, comments, profiles, and messages in both directions. Manage blocked users in Settings.\n• Confidential Reporting: Use the Report button on any message, post, comment, or profile to alert administrators immediately. Reports are confidential.\n• Moderation & Appeals: Administrators may hide or remove violating content or suspend accounts. For safety escalations or appeals, email ideahubplus@zohomail.in.',
  true,
  '2026-01-01T00:02:00Z'::timestamptz
)
ON CONFLICT (id) DO NOTHING;

-- Enable Realtime replication on new tables
ALTER TABLE public.user_chat_preferences REPLICA IDENTITY FULL;
ALTER TABLE public.official_group_followers REPLICA IDENTITY FULL;
ALTER TABLE public.official_group_posts REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_chat_preferences;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.official_group_followers;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.official_group_posts;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
