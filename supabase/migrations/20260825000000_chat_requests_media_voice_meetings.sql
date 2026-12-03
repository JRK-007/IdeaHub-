-- =========================================================================
-- Chat Request Acceptance + Images, Voice Notes & Calendar Meetings in DMs
-- Idempotent migration, safe to run twice. RLS enabled on all storage/tables.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. Chat Request Approval Workflow on direct_conversations
-- -------------------------------------------------------------------------
ALTER TABLE public.direct_conversations
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS requested_by text NULL,
  ADD COLUMN IF NOT EXISTS request_note text NULL,
  ADD COLUMN IF NOT EXISTS accepted_at timestamptz NULL,
  ADD COLUMN IF NOT EXISTS declined_at timestamptz NULL;

DO $$
BEGIN
  ALTER TABLE public.direct_conversations
    ADD CONSTRAINT direct_conversations_status_check
    CHECK (status IN ('pending', 'accepted', 'declined'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.direct_conversations
    ADD CONSTRAINT direct_conversations_request_note_check
    CHECK (request_note IS NULL OR char_length(request_note) <= 280);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS direct_conversations_status_idx
  ON public.direct_conversations (status, last_message_at DESC);

-- Legacy conversations that already exchanged messages stay accepted
UPDATE public.direct_conversations
   SET status = 'accepted',
       accepted_at = COALESCE(accepted_at, last_message_at)
 WHERE requested_by IS NULL
   AND last_message_sender_id IS NOT NULL
   AND status = 'pending';

-- Protect conversation status & pair metadata from direct client tampering
CREATE OR REPLACE FUNCTION public.guard_direct_conversation_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.participant_a := OLD.participant_a;
    NEW.participant_b := OLD.participant_b;
    NEW.participant_pair := OLD.participant_pair;
    NEW.requested_by := OLD.requested_by;
    NEW.status := OLD.status;
    NEW.accepted_at := OLD.accepted_at;
    NEW.declined_at := OLD.declined_at;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS direct_conversations_guard_update ON public.direct_conversations;
CREATE TRIGGER direct_conversations_guard_update
  BEFORE UPDATE ON public.direct_conversations
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_conversation_update();

-- Replace 1-arg RPC cleanly with optional p_request_note
DROP FUNCTION IF EXISTS public.get_or_create_direct_conversation(text);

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
    -- Recipient who previously declined is now reaching out: accept conversation
    UPDATE public.direct_conversations
       SET status = 'accepted',
           accepted_at = now(),
           declined_at = NULL,
           last_message_text = COALESCE(v_note, 'Chat accepted'),
           last_message_at = now()
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  ELSIF v_row.status = 'pending' AND v_row.requested_by = v_uid AND v_note IS NOT NULL AND v_note IS DISTINCT FROM v_row.request_note THEN
    UPDATE public.direct_conversations
       SET request_note = v_note,
           last_message_text = v_note
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(text, text) TO authenticated, service_role;

-- Accept or decline incoming chat request (only recipient can respond)
CREATE OR REPLACE FUNCTION public.respond_to_chat_request(
  p_conversation_id uuid,
  p_accept boolean
)
RETURNS public.direct_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_row public.direct_conversations;
  v_responder_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF public.is_user_suspended(v_uid) THEN
    RAISE EXCEPTION 'Your account is currently suspended';
  END IF;

  SELECT * INTO v_row
    FROM public.direct_conversations
   WHERE id = p_conversation_id;

  IF v_row.id IS NULL THEN
    RAISE EXCEPTION 'Conversation not found';
  END IF;

  IF v_uid NOT IN (v_row.participant_a, v_row.participant_b) THEN
    RAISE EXCEPTION 'Not authorized to respond to this chat request';
  END IF;

  IF public.is_blocked_between(v_row.participant_a, v_row.participant_b) THEN
    RAISE EXCEPTION 'Messaging is unavailable because one user has blocked the other';
  END IF;

  IF v_row.requested_by = v_uid THEN
    RAISE EXCEPTION 'Only the recipient can accept or decline a chat request';
  END IF;

  UPDATE public.direct_conversations
     SET status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
         accepted_at = CASE WHEN p_accept THEN now() ELSE NULL END,
         declined_at = CASE WHEN p_accept THEN NULL ELSE now() END,
         last_message_text = CASE
           WHEN p_accept THEN 'Chat request accepted'
           ELSE 'Chat request declined'
         END,
         last_message_at = now()
   WHERE id = p_conversation_id
   RETURNING * INTO v_row;

  IF p_accept AND v_row.requested_by IS NOT NULL THEN
    SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
      INTO v_responder_name
      FROM public.profiles
     WHERE user_id = v_uid
     LIMIT 1;

    INSERT INTO public.notifications (user_id, module, kind, title, body, link)
    VALUES (
      v_row.requested_by,
      'messages',
      'chat_accepted',
      COALESCE(v_responder_name, 'A member') || ' accepted your chat request',
      'You can now exchange messages, images, voice notes, and meeting invites.',
      '/messages?chat=' || v_uid
    );
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_chat_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_chat_request(uuid, boolean) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 2. Rich Direct Messages (Text, Image, Voice Note, Meeting/Calendar)
-- -------------------------------------------------------------------------
ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS message_type text NOT NULL DEFAULT 'text',
  ADD COLUMN IF NOT EXISTS media_path text NULL,
  ADD COLUMN IF NOT EXISTS media_mime text NULL,
  ADD COLUMN IF NOT EXISTS media_duration_sec integer NULL,
  ADD COLUMN IF NOT EXISTS meeting_data jsonb NULL;

DO $$
BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_message_type_check
    CHECK (message_type IN ('text', 'image', 'voice', 'meeting'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_media_path_check
    CHECK (media_path IS NULL OR char_length(media_path) <= 500);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_media_duration_check
    CHECK (media_duration_sec IS NULL OR (media_duration_sec BETWEEN 0 AND 1800));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Strictly enforce chat acceptance before any message, photo, voice note, or meeting invite can be sent
DROP POLICY IF EXISTS "direct_messages sender insert" ON public.direct_messages;
CREATE POLICY "direct_messages sender insert"
  ON public.direct_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = public.clerk_user_id()
    AND sender_id <> recipient_id
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(sender_id, recipient_id)
    AND EXISTS (
      SELECT 1 FROM public.direct_conversations c
      WHERE c.id = conversation_id
        AND c.status = 'accepted'
        AND (
          (c.participant_a = sender_id AND c.participant_b = recipient_id)
          OR (c.participant_b = sender_id AND c.participant_a = recipient_id)
        )
    )
  );

-- Lock immutable rich-message columns on recipient update
CREATE OR REPLACE FUNCTION public.guard_direct_message_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.conversation_id := OLD.conversation_id;
    NEW.sender_id := OLD.sender_id;
    NEW.recipient_id := OLD.recipient_id;
    NEW.body := OLD.body;
    NEW.shared_question_id := OLD.shared_question_id;
    NEW.message_type := OLD.message_type;
    NEW.media_path := OLD.media_path;
    NEW.media_mime := OLD.media_mime;
    NEW.media_duration_sec := OLD.media_duration_sec;
    NEW.meeting_data := OLD.meeting_data;
    NEW.created_at := OLD.created_at;
    IF NEW.read_at IS NULL THEN
      NEW.read_at := OLD.read_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- Rich conversation preview & notification wording
CREATE OR REPLACE FUNCTION public.on_direct_message_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_name text;
  v_preview text;
BEGIN
  v_preview := CASE NEW.message_type
    WHEN 'image' THEN COALESCE(NULLIF(btrim(NEW.body), ''), 'Photo')
    WHEN 'voice' THEN 'Voice note'
    WHEN 'meeting' THEN COALESCE(NULLIF(btrim(NEW.body), ''), 'Meeting invite')
    ELSE LEFT(NEW.body, 180)
  END;

  UPDATE public.direct_conversations
     SET last_message_text = LEFT(v_preview, 180),
         last_message_at = NEW.created_at,
         last_message_sender_id = NEW.sender_id
   WHERE id = NEW.conversation_id;

  IF NOT public.is_blocked_between(NEW.sender_id, NEW.recipient_id) THEN
    SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
      INTO v_sender_name
      FROM public.profiles
     WHERE user_id = NEW.sender_id
     LIMIT 1;

    INSERT INTO public.notifications (user_id, module, kind, title, body, link)
    VALUES (
      NEW.recipient_id,
      'messages',
      CASE WHEN NEW.message_type = 'meeting' THEN 'meeting_invite' ELSE 'dm' END,
      CASE
        WHEN NEW.message_type = 'meeting' THEN COALESCE(v_sender_name, 'A member') || ' sent a meeting invite'
        ELSE 'New message from ' || COALESCE(v_sender_name, 'a member')
      END,
      LEFT(v_preview, 140),
      '/messages?chat=' || NEW.sender_id
    );
  END IF;

  RETURN NEW;
END;
$$;

-- RSVP to a meeting invite inside an accepted chat
CREATE OR REPLACE FUNCTION public.respond_to_meeting_invite(
  p_message_id uuid,
  p_response text
)
RETURNS public.direct_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_msg public.direct_messages;
  v_other_id text;
  v_responder_name text;
  v_title text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF p_response NOT IN ('accepted', 'declined', 'tentative') THEN
    RAISE EXCEPTION 'Invalid meeting RSVP response';
  END IF;

  SELECT * INTO v_msg
    FROM public.direct_messages
   WHERE id = p_message_id;

  IF v_msg.id IS NULL OR v_msg.message_type <> 'meeting' THEN
    RAISE EXCEPTION 'Meeting invite not found';
  END IF;

  IF v_uid NOT IN (v_msg.sender_id, v_msg.recipient_id) THEN
    RAISE EXCEPTION 'Not authorized to RSVP to this meeting';
  END IF;

  UPDATE public.direct_messages
     SET meeting_data = jsonb_set(
           COALESCE(meeting_data, '{}'::jsonb),
           ARRAY['rsvps', v_uid],
           to_jsonb(p_response),
           true
         )
   WHERE id = p_message_id
   RETURNING * INTO v_msg;

  v_other_id := CASE WHEN v_msg.sender_id = v_uid THEN v_msg.recipient_id ELSE v_msg.sender_id END;
  IF v_other_id IS NOT NULL AND NOT public.is_blocked_between(v_uid, v_other_id) THEN
    SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
      INTO v_responder_name
      FROM public.profiles
     WHERE user_id = v_uid
     LIMIT 1;

    v_title := COALESCE(v_msg.meeting_data->>'title', 'Scheduled call');

    INSERT INTO public.notifications (user_id, module, kind, title, body, link)
    VALUES (
      v_other_id,
      'messages',
      'meeting_rsvp',
      COALESCE(v_responder_name, 'A member') || ' responded (' || p_response || ')',
      LEFT(v_title, 140),
      '/messages?chat=' || v_uid
    );
  END IF;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_meeting_invite(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_meeting_invite(uuid, text) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 3. Private Storage Bucket 'dm-media' for Chat Photos & Voice Notes
--    Path convention: <conversation_id>/<sender_user_id>/<filename>
-- -------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'dm-media',
  'dm-media',
  false,
  10485760,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/x-m4a'
  ]
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/wav',
    'audio/x-m4a'
  ];

DROP POLICY IF EXISTS "dm-media participant read" ON storage.objects;
CREATE POLICY "dm-media participant read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'dm-media'
    AND EXISTS (
      SELECT 1 FROM public.direct_conversations c
      WHERE c.id::text = (storage.foldername(name))[1]
        AND c.status = 'accepted'
        AND public.clerk_user_id() IN (c.participant_a, c.participant_b)
        AND NOT public.is_blocked_between(c.participant_a, c.participant_b)
    )
  );

DROP POLICY IF EXISTS "dm-media participant insert" ON storage.objects;
CREATE POLICY "dm-media participant insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'dm-media'
    AND (storage.foldername(name))[2] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (
      SELECT 1 FROM public.direct_conversations c
      WHERE c.id::text = (storage.foldername(name))[1]
        AND c.status = 'accepted'
        AND public.clerk_user_id() IN (c.participant_a, c.participant_b)
        AND NOT public.is_blocked_between(c.participant_a, c.participant_b)
    )
  );

DROP POLICY IF EXISTS "dm-media owner delete" ON storage.objects;
CREATE POLICY "dm-media owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'dm-media'
    AND (storage.foldername(name))[2] = public.clerk_user_id()
  );

NOTIFY pgrst, 'reload schema';

COMMIT;
