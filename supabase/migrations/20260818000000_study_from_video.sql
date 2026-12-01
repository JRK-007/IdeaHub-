-- =========================================================================
-- Study from Video (YouTube + Pomodoro Focus Blocks, Notepad & Progress)
-- =========================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.video_study_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  goal_id uuid NULL REFERENCES public.goals(id) ON DELETE SET NULL,
  topic text NOT NULL CHECK (char_length(trim(topic)) BETWEEN 2 AND 160),
  youtube_url text NOT NULL CHECK (char_length(trim(youtube_url)) <= 500),
  youtube_video_id text NOT NULL CHECK (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  video_title text NOT NULL CHECK (char_length(trim(video_title)) BETWEEN 1 AND 300),
  channel_title text NULL,
  video_duration_seconds integer NOT NULL CHECK (video_duration_seconds > 0 AND video_duration_seconds <= 86400),
  chapters jsonb NOT NULL DEFAULT '[]'::jsonb,
  chapter_source text NOT NULL DEFAULT 'none'
    CHECK (chapter_source IN ('youtube_description', 'manual_pasted', 'equal_blocks', 'none')),
  completed_chapter_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  focus_blocks jsonb NOT NULL DEFAULT '[]'::jsonb,
  current_block_index integer NOT NULL DEFAULT 0 CHECK (current_block_index >= 0),
  timer_mode text NOT NULL DEFAULT 'focus' CHECK (timer_mode IN ('focus', 'break')),
  timer_remaining_seconds integer NOT NULL DEFAULT 1500
    CHECK (timer_remaining_seconds >= 0 AND timer_remaining_seconds <= 10800),
  sessions_completed integer NOT NULL DEFAULT 0 CHECK (sessions_completed >= 0),
  video_position_seconds integer NOT NULL DEFAULT 0 CHECK (video_position_seconds >= 0),
  notes_text text NOT NULL DEFAULT '' CHECK (char_length(notes_text) <= 50000),
  doubts_text text NOT NULL DEFAULT '' CHECK (char_length(doubts_text) <= 50000),
  interruption_events jsonb NOT NULL DEFAULT '[]'::jsonb,
  interruption_count integer NOT NULL DEFAULT 0 CHECK (interruption_count >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
  last_studied_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT video_study_sessions_user_video_uniq UNIQUE (user_id, youtube_video_id)
);

CREATE INDEX IF NOT EXISTS video_study_sessions_user_last_idx
  ON public.video_study_sessions (user_id, last_studied_at DESC);

DROP TRIGGER IF EXISTS video_study_sessions_set_updated_at ON public.video_study_sessions;
CREATE TRIGGER video_study_sessions_set_updated_at
  BEFORE UPDATE ON public.video_study_sessions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.video_study_sessions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.video_study_sessions TO authenticated;
GRANT ALL ON public.video_study_sessions TO service_role;

ALTER TABLE public.video_study_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "video_study_sessions owner select" ON public.video_study_sessions;
CREATE POLICY "video_study_sessions owner select" ON public.video_study_sessions
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "video_study_sessions owner insert" ON public.video_study_sessions;
CREATE POLICY "video_study_sessions owner insert" ON public.video_study_sessions
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "video_study_sessions owner update" ON public.video_study_sessions;
CREATE POLICY "video_study_sessions owner update" ON public.video_study_sessions
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

DROP POLICY IF EXISTS "video_study_sessions owner delete" ON public.video_study_sessions;
CREATE POLICY "video_study_sessions owner delete" ON public.video_study_sessions
  FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

NOTIFY pgrst, 'reload schema';
COMMIT;
