-- =========================================================================
-- Proctored Quiz Sessions & Server-Timestamped Proctor Events
-- Server-authoritative start/end times, autosaved answers, late rejection,
-- 2-warning + 3rd-violation auto-submit audit trail.
-- =========================================================================
BEGIN;

-- 1. Proctored quiz sessions (server-timed, persisted across page refresh)
CREATE TABLE IF NOT EXISTS public.quiz_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  status text NOT NULL DEFAULT 'in_progress'
    CHECK (status IN ('in_progress', 'submitted', 'expired', 'auto_submitted')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  answers jsonb NOT NULL DEFAULT '{}'::jsonb,
  fullscreen_supported boolean NOT NULL DEFAULT true,
  rules_agreed_at timestamptz NOT NULL DEFAULT now(),
  violation_count integer NOT NULL DEFAULT 0 CHECK (violation_count >= 0),
  attempt_id uuid NULL REFERENCES public.quiz_attempts(id) ON DELETE SET NULL,
  submitted_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS quiz_sessions_one_active_idx
  ON public.quiz_sessions (user_id, quiz_id)
  WHERE status = 'in_progress';

CREATE INDEX IF NOT EXISTS quiz_sessions_user_status_idx
  ON public.quiz_sessions (user_id, status, started_at DESC);

DROP TRIGGER IF EXISTS quiz_sessions_set_updated_at ON public.quiz_sessions;
CREATE TRIGGER quiz_sessions_set_updated_at
  BEFORE UPDATE ON public.quiz_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.quiz_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_sessions TO authenticated;
GRANT ALL ON public.quiz_sessions TO service_role;

ALTER TABLE public.quiz_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_sessions owner or admin read" ON public.quiz_sessions;
CREATE POLICY "quiz_sessions owner or admin read" ON public.quiz_sessions
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 2. Immutable server-timestamped proctor events log
CREATE TABLE IF NOT EXISTS public.quiz_proctor_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.quiz_sessions(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  event_type text NOT NULL CHECK (
    event_type IN (
      'fullscreen_exit',
      'tab_switch',
      'window_blur',
      'copy',
      'paste',
      'right_click'
    )
  ),
  warning_number integer NOT NULL CHECK (warning_number >= 1),
  action_taken text NOT NULL CHECK (action_taken IN ('warned', 'auto_submitted')),
  details text NULL CHECK (details IS NULL OR char_length(details) <= 200),
  occurred_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quiz_proctor_events_session_idx
  ON public.quiz_proctor_events (session_id, occurred_at ASC);

REVOKE ALL ON public.quiz_proctor_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_proctor_events TO authenticated;
GRANT ALL ON public.quiz_proctor_events TO service_role;

ALTER TABLE public.quiz_proctor_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_proctor_events owner or admin read" ON public.quiz_proctor_events;
CREATE POLICY "quiz_proctor_events owner or admin read" ON public.quiz_proctor_events
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 3. Extend quiz_attempts with session reference, submission reason, and proctor event log snapshot
ALTER TABLE public.quiz_attempts
  ADD COLUMN IF NOT EXISTS session_id uuid NULL REFERENCES public.quiz_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submission_reason text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS violation_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS proctor_events jsonb NOT NULL DEFAULT '[]'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quiz_attempts'::regclass
      AND conname = 'quiz_attempts_submission_reason_check'
  ) THEN
    ALTER TABLE public.quiz_attempts
      ADD CONSTRAINT quiz_attempts_submission_reason_check
      CHECK (submission_reason IN ('manual', 'auto_violation', 'time_up'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.quiz_attempts'::regclass
      AND conname = 'quiz_attempts_violation_count_check'
  ) THEN
    ALTER TABLE public.quiz_attempts
      ADD CONSTRAINT quiz_attempts_violation_count_check
      CHECK (violation_count >= 0);
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';
COMMIT;
