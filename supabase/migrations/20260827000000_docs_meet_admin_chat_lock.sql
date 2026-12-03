-- =========================================================================
-- Document Sharing in DMs + Admin Follow-Only Chat Restriction
-- Idempotent migration, safe to run twice.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. Safe Helper to Detect Admin Accounts + Expose Flag on public_profiles
-- -------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_account_admin(p_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = p_user_id
      AND role = 'admin'
  );
$$;

REVOKE ALL ON FUNCTION public.is_account_admin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_account_admin(text) TO authenticated, service_role;

CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  p.user_id,
  p.display_name,
  p.avatar_url,
  CASE WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.about_me END AS about_me,
  CASE WHEN COALESCE(p.visibility->'expertise', 'true') = 'true' THEN p.expertise END AS expertise,
  CASE WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.background END AS background,
  CASE WHEN COALESCE(p.visibility->'education', 'true') = 'true' THEN p.education END AS education,
  CASE WHEN COALESCE(p.visibility->'experience', 'true') = 'true' THEN p.experience END AS experience,
  CASE WHEN COALESCE(p.visibility->'professional_links', 'true') = 'true'
       THEN p.professional_links END AS professional_links,
  CASE WHEN COALESCE(p.visibility->'social_links', 'true') = 'true'
       THEN p.social_links END AS social_links,
  CASE WHEN p.visibility->'location' = 'true' THEN (
    SELECT concat_ws(', ', ci.name, d.name, s.name, co.name)
    FROM (SELECT 1) one
    LEFT JOIN public.cities ci ON ci.id = p.city_id
    LEFT JOIN public.districts d ON d.id = p.district_id
    LEFT JOIN public.states s ON s.id = p.state_id
    LEFT JOIN public.countries co ON co.id = p.country_id
  ) END AS location,
  public.is_account_admin(p.user_id) AS is_admin
FROM public.profiles p
WHERE NOT public.is_blocked_between(public.clerk_user_id(), p.user_id);

REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 2. Block 1-on-1 Chatting with Admin Accounts (Follow-Only for Admins)
-- -------------------------------------------------------------------------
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

  IF public.is_account_admin(v_row.participant_a) OR public.is_account_admin(v_row.participant_b) THEN
    RAISE EXCEPTION 'Admin accounts are follow-only and cannot be messaged';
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
      'You can now exchange messages, documents, images, voice notes, and meeting invites.',
      '/messages?chat=' || v_uid
    );
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_chat_request(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_chat_request(uuid, boolean) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 3. Document Attachments on direct_messages + Admin DM Insert Block
-- -------------------------------------------------------------------------
ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS media_name text NULL,
  ADD COLUMN IF NOT EXISTS media_size_bytes integer NULL;

ALTER TABLE public.direct_messages
  DROP CONSTRAINT IF EXISTS direct_messages_message_type_check;

ALTER TABLE public.direct_messages
  ADD CONSTRAINT direct_messages_message_type_check
  CHECK (message_type IN ('text', 'image', 'voice', 'meeting', 'document'));

DO $$
BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_media_name_check
    CHECK (media_name IS NULL OR char_length(media_name) <= 255);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER TABLE public.direct_messages
    ADD CONSTRAINT direct_messages_media_size_check
    CHECK (media_size_bytes IS NULL OR (media_size_bytes BETWEEN 0 AND 26214400));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DROP POLICY IF EXISTS "direct_messages sender insert" ON public.direct_messages;
CREATE POLICY "direct_messages sender insert"
  ON public.direct_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = public.clerk_user_id()
    AND sender_id <> recipient_id
    AND NOT public.is_account_admin(sender_id)
    AND NOT public.is_account_admin(recipient_id)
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

CREATE OR REPLACE FUNCTION public.guard_direct_message_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF pg_trigger_depth() = 1 AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.conversation_id := OLD.conversation_id;
    NEW.sender_id := OLD.sender_id;
    NEW.recipient_id := OLD.recipient_id;
    NEW.body := OLD.body;
    NEW.shared_question_id := OLD.shared_question_id;
    NEW.message_type := OLD.message_type;
    NEW.media_path := OLD.media_path;
    NEW.media_mime := OLD.media_mime;
    NEW.media_duration_sec := OLD.media_duration_sec;
    NEW.media_name := OLD.media_name;
    NEW.media_size_bytes := OLD.media_size_bytes;
    NEW.meeting_data := OLD.meeting_data;
    NEW.reply_to_message_id := OLD.reply_to_message_id;
    NEW.reactions := OLD.reactions;
    NEW.starred_by := OLD.starred_by;
    NEW.created_at := OLD.created_at;
    IF NEW.read_at IS NULL THEN
      NEW.read_at := OLD.read_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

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
    WHEN 'document' THEN 'Document: ' || COALESCE(NULLIF(btrim(NEW.media_name), ''), 'File')
    WHEN 'meeting' THEN COALESCE(NULLIF(btrim(NEW.body), ''), 'IdeaHub Meet invite')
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
        WHEN NEW.message_type = 'meeting' THEN COALESCE(v_sender_name, 'A member') || ' sent an IdeaHub Meet invite'
        ELSE 'New message from ' || COALESCE(v_sender_name, 'a member')
      END,
      LEFT(v_preview, 140),
      '/messages?chat=' || NEW.sender_id
    );
  END IF;

  RETURN NEW;
END;
$$;

-- -------------------------------------------------------------------------
-- 4. Expand Private Bucket 'dm-media' to Allow Safe Document Attachments (<=25 MB)
-- -------------------------------------------------------------------------
UPDATE storage.buckets
   SET public = false,
       file_size_limit = 26214400,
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
         'audio/x-m4a',
         'application/pdf',
         'application/msword',
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/vnd.ms-excel',
         'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'application/vnd.ms-powerpoint',
         'application/vnd.openxmlformats-officedocument.presentationml.presentation',
         'text/plain',
         'text/csv',
         'application/rtf',
         'application/zip'
       ]
 WHERE id = 'dm-media';

NOTIFY pgrst, 'reload schema';

COMMIT;
