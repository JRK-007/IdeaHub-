-- =========================================================================
-- Full Quora Q&A Suite + Authentic WhatsApp Messaging Features
-- Idempotent migration, safe to run twice. RLS enabled on every new table.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. Extend Quora Questions & Answers (post_type, credentials, counters)
-- -------------------------------------------------------------------------
ALTER TABLE public.qa_questions
  ADD COLUMN IF NOT EXISTS post_type text NOT NULL DEFAULT 'question',
  ADD COLUMN IF NOT EXISTS downvotes_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS followers_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  ALTER TABLE public.qa_questions
    ADD CONSTRAINT qa_questions_post_type_check
    CHECK (post_type IN ('question', 'post'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE public.qa_answers
  ADD COLUMN IF NOT EXISTS author_credential text NULL,
  ADD COLUMN IF NOT EXISTS downvotes_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS comments_count integer NOT NULL DEFAULT 0;

DO $$
BEGIN
  ALTER TABLE public.qa_answers
    ADD CONSTRAINT qa_answers_credential_len_check
    CHECK (author_credential IS NULL OR char_length(author_credential) <= 120);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Update field guard functions so server-maintained counters remain tamper-proof
CREATE OR REPLACE FUNCTION public.guard_qa_question_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.upvotes_count := 0;
    NEW.downvotes_count := 0;
    NEW.answers_count := 0;
    NEW.followers_count := 0;
    NEW.is_hidden := false;
    NEW.accepted_answer_id := NULL;
    RETURN NEW;
  END IF;

  IF pg_trigger_depth() = 1 AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.author_id := OLD.author_id;
    NEW.upvotes_count := OLD.upvotes_count;
    NEW.downvotes_count := OLD.downvotes_count;
    NEW.answers_count := OLD.answers_count;
    NEW.followers_count := OLD.followers_count;
    IF NOT public.has_role(public.clerk_user_id(), 'admin')
       AND NOT public.has_role(public.clerk_user_id(), 'moderator') THEN
      NEW.is_hidden := OLD.is_hidden;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_qa_answer_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.upvotes_count := 0;
    NEW.downvotes_count := 0;
    NEW.comments_count := 0;
    NEW.is_accepted := false;
    NEW.is_hidden := false;
    RETURN NEW;
  END IF;

  IF pg_trigger_depth() = 1 AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.author_id := OLD.author_id;
    NEW.question_id := OLD.question_id;
    NEW.upvotes_count := OLD.upvotes_count;
    NEW.downvotes_count := OLD.downvotes_count;
    NEW.comments_count := OLD.comments_count;
    NEW.is_accepted := OLD.is_accepted;
    IF NOT public.has_role(public.clerk_user_id(), 'admin')
       AND NOT public.has_role(public.clerk_user_id(), 'moderator') THEN
      NEW.is_hidden := OLD.is_hidden;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- -------------------------------------------------------------------------
-- 2. Quora Downvotes (Questions & Answers)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa_question_downvotes (
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, user_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_question_downvotes TO authenticated;
GRANT ALL ON public.qa_question_downvotes TO service_role;
REVOKE ALL ON public.qa_question_downvotes FROM anon;

ALTER TABLE public.qa_question_downvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_question_downvotes owner read" ON public.qa_question_downvotes;
CREATE POLICY "qa_question_downvotes owner read"
  ON public.qa_question_downvotes FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "qa_question_downvotes owner insert" ON public.qa_question_downvotes;
CREATE POLICY "qa_question_downvotes owner insert"
  ON public.qa_question_downvotes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_question_downvotes owner delete" ON public.qa_question_downvotes;
CREATE POLICY "qa_question_downvotes owner delete"
  ON public.qa_question_downvotes FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.sync_qa_question_downvotes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qid uuid;
BEGIN
  v_qid := COALESCE(NEW.question_id, OLD.question_id);
  UPDATE public.qa_questions
     SET downvotes_count = (
       SELECT COUNT(*)::integer FROM public.qa_question_downvotes WHERE question_id = v_qid
     )
   WHERE id = v_qid;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_question_downvotes_sync ON public.qa_question_downvotes;
CREATE TRIGGER qa_question_downvotes_sync
  AFTER INSERT OR DELETE ON public.qa_question_downvotes
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_question_downvotes();

CREATE TABLE IF NOT EXISTS public.qa_answer_downvotes (
  answer_id uuid NOT NULL REFERENCES public.qa_answers(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (answer_id, user_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_answer_downvotes TO authenticated;
GRANT ALL ON public.qa_answer_downvotes TO service_role;
REVOKE ALL ON public.qa_answer_downvotes FROM anon;

ALTER TABLE public.qa_answer_downvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_answer_downvotes owner read" ON public.qa_answer_downvotes;
CREATE POLICY "qa_answer_downvotes owner read"
  ON public.qa_answer_downvotes FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "qa_answer_downvotes owner insert" ON public.qa_answer_downvotes;
CREATE POLICY "qa_answer_downvotes owner insert"
  ON public.qa_answer_downvotes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_answer_downvotes owner delete" ON public.qa_answer_downvotes;
CREATE POLICY "qa_answer_downvotes owner delete"
  ON public.qa_answer_downvotes FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.sync_qa_answer_downvotes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aid uuid;
BEGIN
  v_aid := COALESCE(NEW.answer_id, OLD.answer_id);
  UPDATE public.qa_answers
     SET downvotes_count = (
       SELECT COUNT(*)::integer FROM public.qa_answer_downvotes WHERE answer_id = v_aid
     )
   WHERE id = v_aid;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_answer_downvotes_sync ON public.qa_answer_downvotes;
CREATE TRIGGER qa_answer_downvotes_sync
  AFTER INSERT OR DELETE ON public.qa_answer_downvotes
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_answer_downvotes();

-- -------------------------------------------------------------------------
-- 3. Quora Answer Comments (Threaded comments underneath each answer)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa_answer_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id uuid NOT NULL REFERENCES public.qa_answers(id) ON DELETE CASCADE,
  author_id text NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 2000),
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_answer_comments_answer_idx
  ON public.qa_answer_comments (answer_id, created_at ASC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa_answer_comments TO authenticated;
GRANT ALL ON public.qa_answer_comments TO service_role;
REVOKE ALL ON public.qa_answer_comments FROM anon;

ALTER TABLE public.qa_answer_comments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_answer_comments authenticated read" ON public.qa_answer_comments;
CREATE POLICY "qa_answer_comments authenticated read"
  ON public.qa_answer_comments FOR SELECT TO authenticated
  USING (
    (
      is_hidden = false
      OR author_id = public.clerk_user_id()
      OR public.has_role(public.clerk_user_id(), 'admin')
      OR public.has_role(public.clerk_user_id(), 'moderator')
    )
    AND NOT public.is_blocked_between(public.clerk_user_id(), author_id)
  );

DROP POLICY IF EXISTS "qa_answer_comments owner insert" ON public.qa_answer_comments;
CREATE POLICY "qa_answer_comments owner insert"
  ON public.qa_answer_comments FOR INSERT TO authenticated
  WITH CHECK (
    author_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (
      SELECT 1 FROM public.qa_answers a
      WHERE a.id = answer_id
        AND a.is_hidden = false
        AND NOT public.is_blocked_between(public.clerk_user_id(), a.author_id)
    )
  );

DROP POLICY IF EXISTS "qa_answer_comments owner update" ON public.qa_answer_comments;
CREATE POLICY "qa_answer_comments owner update"
  ON public.qa_answer_comments FOR UPDATE TO authenticated
  USING (
    author_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
    OR public.has_role(public.clerk_user_id(), 'moderator')
  )
  WITH CHECK (
    author_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
    OR public.has_role(public.clerk_user_id(), 'moderator')
  );

DROP POLICY IF EXISTS "qa_answer_comments owner delete" ON public.qa_answer_comments;
CREATE POLICY "qa_answer_comments owner delete"
  ON public.qa_answer_comments FOR DELETE TO authenticated
  USING (
    author_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
    OR public.has_role(public.clerk_user_id(), 'moderator')
  );

DROP TRIGGER IF EXISTS qa_answer_comments_set_updated_at ON public.qa_answer_comments;
CREATE TRIGGER qa_answer_comments_set_updated_at
  BEFORE UPDATE ON public.qa_answer_comments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.sync_qa_answer_comments_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_aid uuid;
  v_qid uuid;
  v_ans_author text;
  v_commenter_name text;
BEGIN
  v_aid := COALESCE(NEW.answer_id, OLD.answer_id);

  UPDATE public.qa_answers a
     SET comments_count = (
       SELECT COUNT(*)::integer
         FROM public.qa_answer_comments c
        WHERE c.answer_id = v_aid
          AND c.is_hidden = false
     )
   WHERE a.id = v_aid
   RETURNING a.question_id, a.author_id INTO v_qid, v_ans_author;

  IF TG_OP = 'INSERT' AND v_ans_author IS NOT NULL AND v_ans_author <> NEW.author_id THEN
    IF NOT public.is_blocked_between(v_ans_author, NEW.author_id) THEN
      SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
        INTO v_commenter_name
        FROM public.profiles
       WHERE user_id = NEW.author_id
       LIMIT 1;

      INSERT INTO public.notifications (user_id, module, kind, title, body, link)
      VALUES (
        v_ans_author,
        'qa',
        'qa_comment',
        COALESCE(v_commenter_name, 'A member') || ' commented on your answer',
        LEFT(NEW.body, 140),
        '/messages?tab=qa&q=' || v_qid::text
      );
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_answer_comments_sync ON public.qa_answer_comments;
CREATE TRIGGER qa_answer_comments_sync
  AFTER INSERT OR UPDATE OF is_hidden OR DELETE ON public.qa_answer_comments
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_answer_comments_count();

-- -------------------------------------------------------------------------
-- 4. Quora Bookmarks, Question Follows, Topic Follows & Answer Requests
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa_bookmarks (
  user_id text NOT NULL,
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_bookmarks TO authenticated;
GRANT ALL ON public.qa_bookmarks TO service_role;
REVOKE ALL ON public.qa_bookmarks FROM anon;

ALTER TABLE public.qa_bookmarks ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_bookmarks owner all" ON public.qa_bookmarks;
CREATE POLICY "qa_bookmarks owner all"
  ON public.qa_bookmarks FOR ALL TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

-- Question Follows
CREATE TABLE IF NOT EXISTS public.qa_question_follows (
  user_id text NOT NULL,
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, question_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_question_follows TO authenticated;
GRANT ALL ON public.qa_question_follows TO service_role;
REVOKE ALL ON public.qa_question_follows FROM anon;

ALTER TABLE public.qa_question_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_question_follows authenticated read" ON public.qa_question_follows;
CREATE POLICY "qa_question_follows authenticated read"
  ON public.qa_question_follows FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "qa_question_follows owner insert" ON public.qa_question_follows;
CREATE POLICY "qa_question_follows owner insert"
  ON public.qa_question_follows FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_question_follows owner delete" ON public.qa_question_follows;
CREATE POLICY "qa_question_follows owner delete"
  ON public.qa_question_follows FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.sync_qa_question_follows_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qid uuid;
BEGIN
  v_qid := COALESCE(NEW.question_id, OLD.question_id);
  UPDATE public.qa_questions
     SET followers_count = (
       SELECT COUNT(*)::integer FROM public.qa_question_follows WHERE question_id = v_qid
     )
   WHERE id = v_qid;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_question_follows_sync ON public.qa_question_follows;
CREATE TRIGGER qa_question_follows_sync
  AFTER INSERT OR DELETE ON public.qa_question_follows
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_question_follows_count();

-- Topic / Space Follows
CREATE TABLE IF NOT EXISTS public.qa_topic_follows (
  user_id text NOT NULL,
  topic text NOT NULL CHECK (char_length(btrim(topic)) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, topic)
);

GRANT SELECT, INSERT, DELETE ON public.qa_topic_follows TO authenticated;
GRANT ALL ON public.qa_topic_follows TO service_role;
REVOKE ALL ON public.qa_topic_follows FROM anon;

ALTER TABLE public.qa_topic_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_topic_follows authenticated read" ON public.qa_topic_follows;
CREATE POLICY "qa_topic_follows authenticated read"
  ON public.qa_topic_follows FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "qa_topic_follows owner insert" ON public.qa_topic_follows;
CREATE POLICY "qa_topic_follows owner insert"
  ON public.qa_topic_follows FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "qa_topic_follows owner delete" ON public.qa_topic_follows;
CREATE POLICY "qa_topic_follows owner delete"
  ON public.qa_topic_follows FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

-- Request Answer (Ask to Answer / A2A)
CREATE TABLE IF NOT EXISTS public.qa_answer_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  requester_id text NOT NULL,
  requested_user_id text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'answered', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, requested_user_id),
  CHECK (requester_id <> requested_user_id)
);

CREATE INDEX IF NOT EXISTS qa_answer_requests_target_idx
  ON public.qa_answer_requests (requested_user_id, status, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa_answer_requests TO authenticated;
GRANT ALL ON public.qa_answer_requests TO service_role;
REVOKE ALL ON public.qa_answer_requests FROM anon;

ALTER TABLE public.qa_answer_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_answer_requests participant read" ON public.qa_answer_requests;
CREATE POLICY "qa_answer_requests participant read"
  ON public.qa_answer_requests FOR SELECT TO authenticated
  USING (
    public.clerk_user_id() IN (requester_id, requested_user_id)
    OR EXISTS (
      SELECT 1 FROM public.qa_questions q
      WHERE q.id = question_id AND q.author_id = public.clerk_user_id()
    )
  );

DROP POLICY IF EXISTS "qa_answer_requests requester insert" ON public.qa_answer_requests;
CREATE POLICY "qa_answer_requests requester insert"
  ON public.qa_answer_requests FOR INSERT TO authenticated
  WITH CHECK (
    requester_id = public.clerk_user_id()
    AND requested_user_id <> public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(requester_id, requested_user_id)
  );

DROP POLICY IF EXISTS "qa_answer_requests target update" ON public.qa_answer_requests;
CREATE POLICY "qa_answer_requests target update"
  ON public.qa_answer_requests FOR UPDATE TO authenticated
  USING (requested_user_id = public.clerk_user_id())
  WITH CHECK (requested_user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "qa_answer_requests requester delete" ON public.qa_answer_requests;
CREATE POLICY "qa_answer_requests requester delete"
  ON public.qa_answer_requests FOR DELETE TO authenticated
  USING (requester_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.on_qa_answer_request_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_req_name text;
  v_q_title text;
BEGIN
  IF public.is_blocked_between(NEW.requester_id, NEW.requested_user_id) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
    INTO v_req_name
    FROM public.profiles
   WHERE user_id = NEW.requester_id
   LIMIT 1;

  SELECT title INTO v_q_title
    FROM public.qa_questions
   WHERE id = NEW.question_id
   LIMIT 1;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link)
  VALUES (
    NEW.requested_user_id,
    'qa',
    'qa_request',
    COALESCE(v_req_name, 'A member') || ' requested your answer',
    LEFT(COALESCE(v_q_title, 'View question in Q&A Feed'), 140),
    '/messages?tab=qa&q=' || NEW.question_id::text
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS qa_answer_requests_notify ON public.qa_answer_requests;
CREATE TRIGGER qa_answer_requests_notify
  AFTER INSERT ON public.qa_answer_requests
  FOR EACH ROW EXECUTE FUNCTION public.on_qa_answer_request_insert();

-- Mark A2A requests answered + notify question followers when a new answer arrives
CREATE OR REPLACE FUNCTION public.on_qa_answer_extra_sync()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_ans_name text;
  v_q_title text;
  v_q_author text;
BEGIN
  UPDATE public.qa_answer_requests
     SET status = 'answered'
   WHERE question_id = NEW.question_id
     AND requested_user_id = NEW.author_id
     AND status = 'pending';

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
    INTO v_ans_name
    FROM public.profiles
   WHERE user_id = NEW.author_id
   LIMIT 1;

  SELECT title, author_id
    INTO v_q_title, v_q_author
    FROM public.qa_questions
   WHERE id = NEW.question_id
   LIMIT 1;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link)
  SELECT f.user_id,
         'qa',
         'qa_follow_answer',
         'New answer on a question you follow',
         COALESCE(v_ans_name, 'A member') || ': ' || LEFT(COALESCE(v_q_title, ''), 100),
         '/messages?tab=qa&q=' || NEW.question_id::text
    FROM public.qa_question_follows f
   WHERE f.question_id = NEW.question_id
     AND f.user_id <> NEW.author_id
     AND f.user_id IS DISTINCT FROM v_q_author
     AND NOT public.is_blocked_between(f.user_id, NEW.author_id);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS qa_answers_extra_sync ON public.qa_answers;
CREATE TRIGGER qa_answers_extra_sync
  AFTER INSERT ON public.qa_answers
  FOR EACH ROW EXECUTE FUNCTION public.on_qa_answer_extra_sync();

-- -------------------------------------------------------------------------
-- 5. WhatsApp Replies, Emoji Reactions & Starred Messages on direct_messages
-- -------------------------------------------------------------------------
ALTER TABLE public.direct_messages
  ADD COLUMN IF NOT EXISTS reply_to_message_id uuid NULL REFERENCES public.direct_messages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reactions jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS starred_by text[] NOT NULL DEFAULT '{}'::text[];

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

-- Toggle WhatsApp emoji reaction safely (only participants in accepted chat)
CREATE OR REPLACE FUNCTION public.toggle_dm_reaction(
  p_message_id uuid,
  p_emoji text
)
RETURNS public.direct_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_msg public.direct_messages;
  v_emoji text := btrim(COALESCE(p_emoji, ''));
  v_reactions jsonb;
  v_arr jsonb;
  v_new_arr jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;
  IF char_length(v_emoji) = 0 OR char_length(v_emoji) > 16 THEN
    RAISE EXCEPTION 'Invalid reaction emoji';
  END IF;

  SELECT * INTO v_msg
    FROM public.direct_messages
   WHERE id = p_message_id;

  IF v_msg.id IS NULL THEN
    RAISE EXCEPTION 'Message not found';
  END IF;
  IF v_uid NOT IN (v_msg.sender_id, v_msg.recipient_id) THEN
    RAISE EXCEPTION 'Not authorized to react to this message';
  END IF;

  v_reactions := COALESCE(v_msg.reactions, '{}'::jsonb);
  v_arr := COALESCE(v_reactions->v_emoji, '[]'::jsonb);

  IF v_arr ? v_uid THEN
    SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
      INTO v_new_arr
      FROM jsonb_array_elements_text(v_arr) AS t(elem)
     WHERE elem <> v_uid;
  ELSE
    v_new_arr := v_arr || to_jsonb(v_uid);
  END IF;

  IF jsonb_array_length(v_new_arr) = 0 THEN
    v_reactions := v_reactions - v_emoji;
  ELSE
    v_reactions := jsonb_set(v_reactions, ARRAY[v_emoji], v_new_arr, true);
  END IF;

  UPDATE public.direct_messages
     SET reactions = v_reactions
   WHERE id = p_message_id
   RETURNING * INTO v_msg;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_dm_reaction(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_dm_reaction(uuid, text) TO authenticated, service_role;

-- Toggle WhatsApp Starred Message safely for current participant
CREATE OR REPLACE FUNCTION public.toggle_dm_star(
  p_message_id uuid
)
RETURNS public.direct_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_msg public.direct_messages;
  v_starred text[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT * INTO v_msg
    FROM public.direct_messages
   WHERE id = p_message_id;

  IF v_msg.id IS NULL THEN
    RAISE EXCEPTION 'Message not found';
  END IF;
  IF v_uid NOT IN (v_msg.sender_id, v_msg.recipient_id) THEN
    RAISE EXCEPTION 'Not authorized to star this message';
  END IF;

  v_starred := COALESCE(v_msg.starred_by, '{}'::text[]);
  IF v_uid = ANY(v_starred) THEN
    v_starred := array_remove(v_starred, v_uid);
  ELSE
    v_starred := array_append(v_starred, v_uid);
  END IF;

  UPDATE public.direct_messages
     SET starred_by = v_starred
   WHERE id = p_message_id
   RETURNING * INTO v_msg;

  RETURN v_msg;
END;
$$;

REVOKE ALL ON FUNCTION public.toggle_dm_star(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.toggle_dm_star(uuid) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 6. Realtime Publication for new Q&A tables
-- -------------------------------------------------------------------------
ALTER TABLE public.qa_answer_comments REPLICA IDENTITY FULL;
ALTER TABLE public.qa_answer_requests REPLICA IDENTITY FULL;
ALTER TABLE public.qa_question_follows REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_answer_comments;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_answer_requests;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_question_follows;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
