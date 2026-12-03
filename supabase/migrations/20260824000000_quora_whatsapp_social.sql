-- =========================================================================
-- Quora-style Q&A + WhatsApp-style Direct Messaging + Follow Social Graph
-- Idempotent migration, safe to run twice. RLS enabled on every new table.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. User Follow Graph (follower -> following)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_follows (
  follower_id text NOT NULL,
  following_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (follower_id, following_id),
  CHECK (follower_id <> following_id)
);

CREATE INDEX IF NOT EXISTS user_follows_following_idx
  ON public.user_follows (following_id, created_at DESC);
CREATE INDEX IF NOT EXISTS user_follows_follower_idx
  ON public.user_follows (follower_id, created_at DESC);

GRANT SELECT, INSERT, DELETE ON public.user_follows TO authenticated;
GRANT ALL ON public.user_follows TO service_role;
REVOKE ALL ON public.user_follows FROM anon;

ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_follows authenticated read" ON public.user_follows;
CREATE POLICY "user_follows authenticated read"
  ON public.user_follows FOR SELECT TO authenticated
  USING (
    NOT public.is_blocked_between(public.clerk_user_id(), follower_id)
    AND NOT public.is_blocked_between(public.clerk_user_id(), following_id)
  );

DROP POLICY IF EXISTS "user_follows owner insert" ON public.user_follows;
CREATE POLICY "user_follows owner insert"
  ON public.user_follows FOR INSERT TO authenticated
  WITH CHECK (
    follower_id = public.clerk_user_id()
    AND following_id <> public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(follower_id, following_id)
  );

DROP POLICY IF EXISTS "user_follows owner delete" ON public.user_follows;
CREATE POLICY "user_follows owner delete"
  ON public.user_follows FOR DELETE TO authenticated
  USING (follower_id = public.clerk_user_id());

-- Auto-remove follows if a user blocks another user
CREATE OR REPLACE FUNCTION public.cleanup_follows_on_block()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.user_follows
  WHERE (follower_id = NEW.blocker_user_id AND following_id = NEW.blocked_user_id)
     OR (follower_id = NEW.blocked_user_id AND following_id = NEW.blocker_user_id);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_blocks_cleanup_follows ON public.user_blocks;
CREATE TRIGGER user_blocks_cleanup_follows
  AFTER INSERT ON public.user_blocks
  FOR EACH ROW EXECUTE FUNCTION public.cleanup_follows_on_block();

-- Notify followed user
CREATE OR REPLACE FUNCTION public.notify_on_user_follow()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
BEGIN
  IF public.is_blocked_between(NEW.follower_id, NEW.following_id) THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
    INTO v_name
    FROM public.profiles
   WHERE user_id = NEW.follower_id
   LIMIT 1;

  INSERT INTO public.notifications (user_id, module, kind, title, body, link)
  VALUES (
    NEW.following_id,
    'connect',
    'follow',
    COALESCE(v_name, 'A member') || ' started following you',
    'View their profile or message them directly.',
    '/user/' || NEW.follower_id
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS user_follows_notify ON public.user_follows;
CREATE TRIGGER user_follows_notify
  AFTER INSERT ON public.user_follows
  FOR EACH ROW EXECUTE FUNCTION public.notify_on_user_follow();

-- -------------------------------------------------------------------------
-- 2. Quora-style Q&A Questions & Answers
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.qa_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id text NOT NULL,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 8 AND 240),
  body text NOT NULL DEFAULT '' CHECK (char_length(body) <= 5000),
  topic text NOT NULL DEFAULT 'General' CHECK (char_length(btrim(topic)) BETWEEN 1 AND 60),
  tags text[] NOT NULL DEFAULT '{}',
  upvotes_count integer NOT NULL DEFAULT 0,
  answers_count integer NOT NULL DEFAULT 0,
  accepted_answer_id uuid NULL,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_questions_created_idx
  ON public.qa_questions (created_at DESC);
CREATE INDEX IF NOT EXISTS qa_questions_author_idx
  ON public.qa_questions (author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS qa_questions_topic_idx
  ON public.qa_questions (topic, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa_questions TO authenticated;
GRANT ALL ON public.qa_questions TO service_role;
REVOKE ALL ON public.qa_questions FROM anon;

ALTER TABLE public.qa_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_questions authenticated read" ON public.qa_questions;
CREATE POLICY "qa_questions authenticated read"
  ON public.qa_questions FOR SELECT TO authenticated
  USING (
    (
      is_hidden = false
      OR author_id = public.clerk_user_id()
      OR public.has_role(public.clerk_user_id(), 'admin')
      OR public.has_role(public.clerk_user_id(), 'moderator')
    )
    AND NOT public.is_blocked_between(public.clerk_user_id(), author_id)
  );

DROP POLICY IF EXISTS "qa_questions owner insert" ON public.qa_questions;
CREATE POLICY "qa_questions owner insert"
  ON public.qa_questions FOR INSERT TO authenticated
  WITH CHECK (
    author_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_questions owner or mod update" ON public.qa_questions;
CREATE POLICY "qa_questions owner or mod update"
  ON public.qa_questions FOR UPDATE TO authenticated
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

DROP POLICY IF EXISTS "qa_questions owner or mod delete" ON public.qa_questions;
CREATE POLICY "qa_questions owner or mod delete"
  ON public.qa_questions FOR DELETE TO authenticated
  USING (
    author_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
    OR public.has_role(public.clerk_user_id(), 'moderator')
  );

DROP TRIGGER IF EXISTS qa_questions_set_updated_at ON public.qa_questions;
CREATE TRIGGER qa_questions_set_updated_at
  BEFORE UPDATE ON public.qa_questions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.guard_qa_question_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.upvotes_count := 0;
    NEW.answers_count := 0;
    NEW.is_hidden := false;
    NEW.accepted_answer_id := NULL;
    RETURN NEW;
  END IF;

  -- Preserve server-maintained counters unless updated via trusted trigger depth > 0
  IF pg_trigger_depth() = 1 AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.author_id := OLD.author_id;
    NEW.upvotes_count := OLD.upvotes_count;
    NEW.answers_count := OLD.answers_count;
    IF NOT public.has_role(public.clerk_user_id(), 'admin')
       AND NOT public.has_role(public.clerk_user_id(), 'moderator') THEN
      NEW.is_hidden := OLD.is_hidden;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS qa_questions_guard_fields ON public.qa_questions;
CREATE TRIGGER qa_questions_guard_fields
  BEFORE INSERT OR UPDATE ON public.qa_questions
  FOR EACH ROW EXECUTE FUNCTION public.guard_qa_question_fields();

-- Answers table
CREATE TABLE IF NOT EXISTS public.qa_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  author_id text NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 2 AND 8000),
  upvotes_count integer NOT NULL DEFAULT 0,
  is_accepted boolean NOT NULL DEFAULT false,
  is_hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS qa_answers_question_idx
  ON public.qa_answers (question_id, is_accepted DESC, upvotes_count DESC, created_at ASC);
CREATE INDEX IF NOT EXISTS qa_answers_author_idx
  ON public.qa_answers (author_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.qa_answers TO authenticated;
GRANT ALL ON public.qa_answers TO service_role;
REVOKE ALL ON public.qa_answers FROM anon;

ALTER TABLE public.qa_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_answers authenticated read" ON public.qa_answers;
CREATE POLICY "qa_answers authenticated read"
  ON public.qa_answers FOR SELECT TO authenticated
  USING (
    (
      is_hidden = false
      OR author_id = public.clerk_user_id()
      OR public.has_role(public.clerk_user_id(), 'admin')
      OR public.has_role(public.clerk_user_id(), 'moderator')
    )
    AND NOT public.is_blocked_between(public.clerk_user_id(), author_id)
  );

DROP POLICY IF EXISTS "qa_answers owner insert" ON public.qa_answers;
CREATE POLICY "qa_answers owner insert"
  ON public.qa_answers FOR INSERT TO authenticated
  WITH CHECK (
    author_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND EXISTS (
      SELECT 1 FROM public.qa_questions q
      WHERE q.id = question_id
        AND q.is_hidden = false
        AND NOT public.is_blocked_between(public.clerk_user_id(), q.author_id)
    )
  );

DROP POLICY IF EXISTS "qa_answers owner or mod update" ON public.qa_answers;
CREATE POLICY "qa_answers owner or mod update"
  ON public.qa_answers FOR UPDATE TO authenticated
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

DROP POLICY IF EXISTS "qa_answers owner or mod delete" ON public.qa_answers;
CREATE POLICY "qa_answers owner or mod delete"
  ON public.qa_answers FOR DELETE TO authenticated
  USING (
    author_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
    OR public.has_role(public.clerk_user_id(), 'moderator')
  );

DROP TRIGGER IF EXISTS qa_answers_set_updated_at ON public.qa_answers;
CREATE TRIGGER qa_answers_set_updated_at
  BEFORE UPDATE ON public.qa_answers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE OR REPLACE FUNCTION public.guard_qa_answer_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.upvotes_count := 0;
    NEW.is_accepted := false;
    NEW.is_hidden := false;
    RETURN NEW;
  END IF;

  IF pg_trigger_depth() = 1 AND current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    NEW.author_id := OLD.author_id;
    NEW.question_id := OLD.question_id;
    NEW.upvotes_count := OLD.upvotes_count;
    NEW.is_accepted := OLD.is_accepted;
    IF NOT public.has_role(public.clerk_user_id(), 'admin')
       AND NOT public.has_role(public.clerk_user_id(), 'moderator') THEN
      NEW.is_hidden := OLD.is_hidden;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS qa_answers_guard_fields ON public.qa_answers;
CREATE TRIGGER qa_answers_guard_fields
  BEFORE INSERT OR UPDATE ON public.qa_answers
  FOR EACH ROW EXECUTE FUNCTION public.guard_qa_answer_fields();

-- Sync question answers_count + notify question author
CREATE OR REPLACE FUNCTION public.sync_qa_question_answers_count()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_qid uuid;
  v_q_author text;
  v_q_title text;
  v_ans_author_name text;
BEGIN
  v_qid := COALESCE(NEW.question_id, OLD.question_id);

  UPDATE public.qa_questions q
     SET answers_count = (
       SELECT COUNT(*)::integer
         FROM public.qa_answers a
        WHERE a.question_id = v_qid
          AND a.is_hidden = false
     ),
         accepted_answer_id = CASE
           WHEN TG_OP = 'DELETE' AND q.accepted_answer_id = OLD.id THEN NULL
           ELSE q.accepted_answer_id
         END
   WHERE q.id = v_qid
   RETURNING q.author_id, q.title INTO v_q_author, v_q_title;

  IF TG_OP = 'INSERT' AND v_q_author IS NOT NULL AND v_q_author <> NEW.author_id THEN
    IF NOT public.is_blocked_between(v_q_author, NEW.author_id) THEN
      SELECT COALESCE(NULLIF(btrim(display_name), ''), 'A member')
        INTO v_ans_author_name
        FROM public.profiles
       WHERE user_id = NEW.author_id
       LIMIT 1;

      INSERT INTO public.notifications (user_id, module, kind, title, body, link)
      VALUES (
        v_q_author,
        'qa',
        'qa_answer',
        COALESCE(v_ans_author_name, 'A member') || ' answered your question',
        LEFT(COALESCE(v_q_title, ''), 140),
        '/messages?tab=qa&q=' || v_qid::text
      );
    END IF;
  END IF;

  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_answers_sync_count ON public.qa_answers;
CREATE TRIGGER qa_answers_sync_count
  AFTER INSERT OR UPDATE OF is_hidden OR DELETE ON public.qa_answers
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_question_answers_count();

-- Accept/unaccept answer RPC (only question author)
CREATE OR REPLACE FUNCTION public.accept_qa_answer(p_question_id uuid, p_answer_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid text := public.clerk_user_id();
  v_q_author text;
  v_current_accepted uuid;
  v_new_accepted uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT author_id, accepted_answer_id
    INTO v_q_author, v_current_accepted
    FROM public.qa_questions
   WHERE id = p_question_id;

  IF v_q_author IS NULL OR v_q_author <> v_uid THEN
    RAISE EXCEPTION 'Only the question author can choose the best answer';
  END IF;

  IF p_answer_id IS NULL OR v_current_accepted = p_answer_id THEN
    v_new_accepted := NULL;
  ELSE
    IF NOT EXISTS (
      SELECT 1 FROM public.qa_answers
      WHERE id = p_answer_id AND question_id = p_question_id AND is_hidden = false
    ) THEN
      RAISE EXCEPTION 'Answer not found for this question';
    END IF;
    v_new_accepted := p_answer_id;
  END IF;

  UPDATE public.qa_answers
     SET is_accepted = (id = v_new_accepted)
   WHERE question_id = p_question_id;

  UPDATE public.qa_questions
     SET accepted_answer_id = v_new_accepted
   WHERE id = p_question_id;

  RETURN v_new_accepted IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.accept_qa_answer(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.accept_qa_answer(uuid, uuid) TO authenticated, service_role;

-- Question & answer upvotes
CREATE TABLE IF NOT EXISTS public.qa_question_upvotes (
  question_id uuid NOT NULL REFERENCES public.qa_questions(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (question_id, user_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_question_upvotes TO authenticated;
GRANT ALL ON public.qa_question_upvotes TO service_role;
REVOKE ALL ON public.qa_question_upvotes FROM anon;

ALTER TABLE public.qa_question_upvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_question_upvotes authenticated read" ON public.qa_question_upvotes;
CREATE POLICY "qa_question_upvotes authenticated read"
  ON public.qa_question_upvotes FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "qa_question_upvotes owner insert" ON public.qa_question_upvotes;
CREATE POLICY "qa_question_upvotes owner insert"
  ON public.qa_question_upvotes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_question_upvotes owner delete" ON public.qa_question_upvotes;
CREATE POLICY "qa_question_upvotes owner delete"
  ON public.qa_question_upvotes FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.sync_qa_question_upvotes()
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
     SET upvotes_count = (
       SELECT COUNT(*)::integer FROM public.qa_question_upvotes WHERE question_id = v_qid
     )
   WHERE id = v_qid;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_question_upvotes_sync ON public.qa_question_upvotes;
CREATE TRIGGER qa_question_upvotes_sync
  AFTER INSERT OR DELETE ON public.qa_question_upvotes
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_question_upvotes();

CREATE TABLE IF NOT EXISTS public.qa_answer_upvotes (
  answer_id uuid NOT NULL REFERENCES public.qa_answers(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (answer_id, user_id)
);

GRANT SELECT, INSERT, DELETE ON public.qa_answer_upvotes TO authenticated;
GRANT ALL ON public.qa_answer_upvotes TO service_role;
REVOKE ALL ON public.qa_answer_upvotes FROM anon;

ALTER TABLE public.qa_answer_upvotes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "qa_answer_upvotes authenticated read" ON public.qa_answer_upvotes;
CREATE POLICY "qa_answer_upvotes authenticated read"
  ON public.qa_answer_upvotes FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS "qa_answer_upvotes owner insert" ON public.qa_answer_upvotes;
CREATE POLICY "qa_answer_upvotes owner insert"
  ON public.qa_answer_upvotes FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

DROP POLICY IF EXISTS "qa_answer_upvotes owner delete" ON public.qa_answer_upvotes;
CREATE POLICY "qa_answer_upvotes owner delete"
  ON public.qa_answer_upvotes FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE OR REPLACE FUNCTION public.sync_qa_answer_upvotes()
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
     SET upvotes_count = (
       SELECT COUNT(*)::integer FROM public.qa_answer_upvotes WHERE answer_id = v_aid
     )
   WHERE id = v_aid;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS qa_answer_upvotes_sync ON public.qa_answer_upvotes;
CREATE TRIGGER qa_answer_upvotes_sync
  AFTER INSERT OR DELETE ON public.qa_answer_upvotes
  FOR EACH ROW EXECUTE FUNCTION public.sync_qa_answer_upvotes();

-- -------------------------------------------------------------------------
-- 3. WhatsApp-style Direct Conversations & Real-time Messages
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.direct_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_a text NOT NULL,
  participant_b text NOT NULL,
  participant_pair text NOT NULL UNIQUE,
  last_message_text text NULL,
  last_message_at timestamptz NOT NULL DEFAULT now(),
  last_message_sender_id text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (participant_a <> participant_b)
);

CREATE INDEX IF NOT EXISTS direct_conversations_a_idx
  ON public.direct_conversations (participant_a, last_message_at DESC);
CREATE INDEX IF NOT EXISTS direct_conversations_b_idx
  ON public.direct_conversations (participant_b, last_message_at DESC);

GRANT SELECT, INSERT, UPDATE ON public.direct_conversations TO authenticated;
GRANT ALL ON public.direct_conversations TO service_role;
REVOKE ALL ON public.direct_conversations FROM anon;

ALTER TABLE public.direct_conversations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "direct_conversations participant read" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant read"
  ON public.direct_conversations FOR SELECT TO authenticated
  USING (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
  );

DROP POLICY IF EXISTS "direct_conversations participant insert" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant insert"
  ON public.direct_conversations FOR INSERT TO authenticated
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND participant_a <> participant_b
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(participant_a, participant_b)
  );

DROP POLICY IF EXISTS "direct_conversations participant update" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant update"
  ON public.direct_conversations FOR UPDATE TO authenticated
  USING (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
  )
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
  );

CREATE OR REPLACE FUNCTION public.normalize_direct_conversation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_min text;
  v_max text;
BEGIN
  v_min := LEAST(NEW.participant_a, NEW.participant_b);
  v_max := GREATEST(NEW.participant_a, NEW.participant_b);
  NEW.participant_a := v_min;
  NEW.participant_b := v_max;
  NEW.participant_pair := v_min || ':' || v_max;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS direct_conversations_normalize ON public.direct_conversations;
CREATE TRIGGER direct_conversations_normalize
  BEFORE INSERT ON public.direct_conversations
  FOR EACH ROW EXECUTE FUNCTION public.normalize_direct_conversation();

-- Atomic RPC to open or create a 1:1 conversation safely
CREATE OR REPLACE FUNCTION public.get_or_create_direct_conversation(p_other_user_id text)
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

  INSERT INTO public.direct_conversations (participant_a, participant_b, participant_pair)
  VALUES (v_min, v_max, v_pair)
  ON CONFLICT (participant_pair) DO NOTHING;

  SELECT * INTO v_row
    FROM public.direct_conversations
   WHERE participant_pair = v_pair
   LIMIT 1;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(text) TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.direct_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.direct_conversations(id) ON DELETE CASCADE,
  sender_id text NOT NULL,
  recipient_id text NOT NULL,
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4000),
  shared_question_id uuid NULL REFERENCES public.qa_questions(id) ON DELETE SET NULL,
  read_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (sender_id <> recipient_id)
);

CREATE INDEX IF NOT EXISTS direct_messages_convo_created_idx
  ON public.direct_messages (conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS direct_messages_recipient_unread_idx
  ON public.direct_messages (recipient_id, read_at, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.direct_messages TO authenticated;
GRANT ALL ON public.direct_messages TO service_role;
REVOKE ALL ON public.direct_messages FROM anon;

ALTER TABLE public.direct_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "direct_messages participant read" ON public.direct_messages;
CREATE POLICY "direct_messages participant read"
  ON public.direct_messages FOR SELECT TO authenticated
  USING (
    public.clerk_user_id() IN (sender_id, recipient_id)
    AND NOT public.is_blocked_between(sender_id, recipient_id)
  );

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
        AND (
          (c.participant_a = sender_id AND c.participant_b = recipient_id)
          OR (c.participant_b = sender_id AND c.participant_a = recipient_id)
        )
    )
  );

DROP POLICY IF EXISTS "direct_messages recipient mark read" ON public.direct_messages;
CREATE POLICY "direct_messages recipient mark read"
  ON public.direct_messages FOR UPDATE TO authenticated
  USING (recipient_id = public.clerk_user_id())
  WITH CHECK (recipient_id = public.clerk_user_id());

DROP POLICY IF EXISTS "direct_messages sender delete" ON public.direct_messages;
CREATE POLICY "direct_messages sender delete"
  ON public.direct_messages FOR DELETE TO authenticated
  USING (sender_id = public.clerk_user_id());

-- Lock immutable columns when recipient marks a message read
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
    NEW.created_at := OLD.created_at;
    IF NEW.read_at IS NULL THEN
      NEW.read_at := OLD.read_at;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS direct_messages_guard_update ON public.direct_messages;
CREATE TRIGGER direct_messages_guard_update
  BEFORE UPDATE ON public.direct_messages
  FOR EACH ROW EXECUTE FUNCTION public.guard_direct_message_update();

-- Update conversation preview & emit in-app notification on new DM
CREATE OR REPLACE FUNCTION public.on_direct_message_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_name text;
BEGIN
  UPDATE public.direct_conversations
     SET last_message_text = LEFT(NEW.body, 180),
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
      'dm',
      'New message from ' || COALESCE(v_sender_name, 'a member'),
      LEFT(NEW.body, 140),
      '/messages?chat=' || NEW.sender_id
    );
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS direct_messages_after_insert ON public.direct_messages;
CREATE TRIGGER direct_messages_after_insert
  AFTER INSERT ON public.direct_messages
  FOR EACH ROW EXECUTE FUNCTION public.on_direct_message_insert();

-- -------------------------------------------------------------------------
-- 4. Enable Supabase Realtime replication & full row payloads
-- -------------------------------------------------------------------------
ALTER TABLE public.user_follows REPLICA IDENTITY FULL;
ALTER TABLE public.qa_questions REPLICA IDENTITY FULL;
ALTER TABLE public.qa_answers REPLICA IDENTITY FULL;
ALTER TABLE public.direct_conversations REPLICA IDENTITY FULL;
ALTER TABLE public.direct_messages REPLICA IDENTITY FULL;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.user_follows;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_questions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.qa_answers;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_conversations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.direct_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
