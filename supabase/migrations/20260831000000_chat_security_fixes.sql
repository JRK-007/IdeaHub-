-- Chat security fixes
-- 1) The "guard" triggers that stop users editing protected columns were SECURITY DEFINER,
--    so current_user was always the owner and the guard never applied. They now run as the caller.
-- 2) Users could insert a conversation that is already 'accepted' and skip the request step.
--    Conversations are now created only through get_or_create_direct_conversation().
-- 3) School students and non-school users cannot start chats with each other.
BEGIN;

ALTER FUNCTION public.guard_direct_conversation_update() SECURITY INVOKER;
ALTER FUNCTION public.guard_direct_message_update() SECURITY INVOKER;
ALTER FUNCTION public.guard_qa_question_fields() SECURITY INVOKER;
ALTER FUNCTION public.guard_qa_answer_fields() SECURITY INVOKER;
ALTER FUNCTION public.guard_external_resources_admin_only() SECURITY INVOKER;

DROP POLICY IF EXISTS "direct_conversations participant insert" ON public.direct_conversations;
REVOKE INSERT ON public.direct_conversations FROM authenticated, anon;

CREATE OR REPLACE FUNCTION public.enforce_school_chat_separation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  a_school boolean;
  b_school boolean;
BEGIN
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = NEW.participant_a AND p.user_type = 'school_student')
      OR EXISTS (SELECT 1 FROM public.portal_access pa WHERE pa.user_id = NEW.participant_a AND pa.portal = 'school')
    INTO a_school;
  SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.user_id = NEW.participant_b AND p.user_type = 'school_student')
      OR EXISTS (SELECT 1 FROM public.portal_access pa WHERE pa.user_id = NEW.participant_b AND pa.portal = 'school')
    INTO b_school;
  IF a_school IS DISTINCT FROM b_school THEN
    RAISE EXCEPTION 'School students can only chat with other school students';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.enforce_school_chat_separation() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS direct_conversations_school_separation ON public.direct_conversations;
CREATE TRIGGER direct_conversations_school_separation
  BEFORE INSERT ON public.direct_conversations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_school_chat_separation();

COMMIT;
