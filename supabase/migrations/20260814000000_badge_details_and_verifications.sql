-- =========================================================================
-- Badge Details Metadata & Public Revocable Verification Links
-- =========================================================================

-- 1. Enrich badge_definitions with structured detail fields (read-only to clients)
ALTER TABLE public.badge_definitions
  ADD COLUMN IF NOT EXISTS recognises text NULL,
  ADD COLUMN IF NOT EXISTS why_it_matters text NULL,
  ADD COLUMN IF NOT EXISTS skill_shown text NULL,
  ADD COLUMN IF NOT EXISTS how_to_earn text NULL;

UPDATE public.badge_definitions
SET
  recognises = CASE key
    WHEN 'first_goal_done' THEN 'Completing your first tracked learning or project milestone on IdeaHub+.'
    WHEN 'goal_crusher_5' THEN 'Following through on five distinct goals recorded in your Goal Planner.'
    WHEN 'streak_7' THEN 'Checking in consistently across seven consecutive days on IdeaHub+.'
    WHEN 'quiz_starter_1' THEN 'Attempting and finishing your first server-scored knowledge quiz.'
    WHEN 'quiz_ace_80' THEN 'Scoring 80% or higher on a published quiz evaluated by the server.'
    WHEN 'quiz_master_3' THEN 'Completing three different published quizzes across IdeaHub+.'
    WHEN 'material_contributor_1' THEN 'Sharing at least one original or openly licensed study resource for peers.'
    WHEN 'community_voice_5' THEN 'Contributing five helpful posts or comments inside IdeaHub+ communities.'
    WHEN 'community_builder_1' THEN 'Creating and setting up a community space for fellow learners.'
    WHEN 'verified_member' THEN 'Completing email or resume verification on your IdeaHub+ member profile.'
    ELSE recognises
  END,
  why_it_matters = CASE key
    WHEN 'first_goal_done' THEN 'Turning an intention into a finished task builds early momentum and a habit of finishing.'
    WHEN 'goal_crusher_5' THEN 'Repeated completion shows follow-through across multiple study or project objectives.'
    WHEN 'streak_7' THEN 'Steady daily practice compounds learning far better than occasional cramming.'
    WHEN 'quiz_starter_1' THEN 'Testing what you study helps uncover gaps early and reinforces recall.'
    WHEN 'quiz_ace_80' THEN 'High accuracy shows strong command of the concepts covered in that quiz.'
    WHEN 'quiz_master_3' THEN 'Practising across multiple quizzes reflects breadth and sustained self-assessment.'
    WHEN 'material_contributor_1' THEN 'Organised notes and study guides help other students learn faster while keeping quality high.'
    WHEN 'community_voice_5' THEN 'Thoughtful questions, answers, and feedback keep peer learning communities active and welcoming.'
    WHEN 'community_builder_1' THEN 'Creating a dedicated space gives learners with shared interests a place to collaborate.'
    WHEN 'verified_member' THEN 'Verified member details improve trust and accountability in peer discussions and collaborations.'
    ELSE why_it_matters
  END,
  skill_shown = CASE key
    WHEN 'first_goal_done' THEN 'Goal setting and initial execution on IdeaHub+'
    WHEN 'goal_crusher_5' THEN 'Task planning, persistence, and milestone delivery'
    WHEN 'streak_7' THEN 'Consistent daily study habit and self-discipline'
    WHEN 'quiz_starter_1' THEN 'Active recall and self-assessment'
    WHEN 'quiz_ace_80' THEN 'Subject comprehension and exam readiness'
    WHEN 'quiz_master_3' THEN 'Broad topic revision and analytical practice'
    WHEN 'material_contributor_1' THEN 'Knowledge synthesis and clear academic documentation'
    WHEN 'community_voice_5' THEN 'Written communication and peer collaboration'
    WHEN 'community_builder_1' THEN 'Community organisation and peer leadership'
    WHEN 'verified_member' THEN 'Profile authenticity and account stewardship'
    ELSE skill_shown
  END,
  how_to_earn = CASE key
    WHEN 'first_goal_done' THEN 'Open Goals, create a personal goal, and mark it completed once you finish.'
    WHEN 'goal_crusher_5' THEN 'Record and complete 5 separate goals in your Goal Planner.'
    WHEN 'streak_7' THEN 'Sign in and claim your daily check-in reward for 7 days in a row without breaking the streak.'
    WHEN 'quiz_starter_1' THEN 'Open Quizzes, pick any published quiz, and submit your answers.'
    WHEN 'quiz_ace_80' THEN 'Complete any published quiz with a server-calculated score of 80% or more.'
    WHEN 'quiz_master_3' THEN 'Submit attempts on 3 distinct published quizzes in the Quizzes section.'
    WHEN 'material_contributor_1' THEN 'Share an original, permitted, or openly licensed study PDF on Study Materials.'
    WHEN 'community_voice_5' THEN 'Join a community and publish a total of 5 posts or comments.'
    WHEN 'community_builder_1' THEN 'Create a new community around a study topic, branch, or interest.'
    WHEN 'verified_member' THEN 'Verify your primary email address or upload and verify your resume on your Profile.'
    ELSE how_to_earn
  END
WHERE key IN (
  'first_goal_done',
  'goal_crusher_5',
  'streak_7',
  'quiz_starter_1',
  'quiz_ace_80',
  'quiz_master_3',
  'material_contributor_1',
  'community_voice_5',
  'community_builder_1',
  'verified_member'
);

-- 2. Revocable, random unguessable public verification codes for earned badges
CREATE TABLE IF NOT EXISTS public.badge_verifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL,
  badge_key text NOT NULL,
  code text NOT NULL UNIQUE DEFAULT (
    replace(gen_random_uuid()::text, '-', '') ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)
  ),
  revoked_at timestamptz NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT badge_verifications_user_badge_fkey
    FOREIGN KEY (user_id, badge_key)
    REFERENCES public.user_badges(user_id, badge_key)
    ON DELETE CASCADE,
  CONSTRAINT badge_verifications_code_format_check
    CHECK (code ~ '^[A-Za-z0-9_-]{20,64}$')
);

CREATE UNIQUE INDEX IF NOT EXISTS badge_verifications_active_unique_idx
  ON public.badge_verifications (user_id, badge_key)
  WHERE revoked_at IS NULL;

CREATE INDEX IF NOT EXISTS badge_verifications_code_active_idx
  ON public.badge_verifications (code)
  WHERE revoked_at IS NULL;

DROP TRIGGER IF EXISTS badge_verifications_set_updated_at ON public.badge_verifications;
CREATE TRIGGER badge_verifications_set_updated_at
  BEFORE UPDATE ON public.badge_verifications
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.badge_verifications FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.badge_verifications TO authenticated;
GRANT ALL ON public.badge_verifications TO service_role;

ALTER TABLE public.badge_verifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "badge_verifications owner read" ON public.badge_verifications;
CREATE POLICY "badge_verifications owner read" ON public.badge_verifications
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 3. Public verification lookup RPC:
--    Returns ONLY display name, badge, exact rule, and date earned for active, unrevoked codes,
--    and strictly respects the member's visibility->'badges' preference.
CREATE OR REPLACE FUNCTION public.get_public_badge_verification(p_code text)
RETURNS TABLE (
  code text,
  badge_key text,
  badge_title text,
  badge_category text,
  badge_description text,
  action_metric text,
  threshold integer,
  display_name text,
  awarded_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_code text := trim(COALESCE(p_code, ''));
  v_caller text := public.clerk_user_id();
BEGIN
  IF v_code !~ '^[A-Za-z0-9_-]{20,64}$' THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    bv.code,
    ub.badge_key,
    bd.title AS badge_title,
    bd.category AS badge_category,
    bd.description AS badge_description,
    bd.action_metric,
    bd.threshold,
    COALESCE(NULLIF(trim(p.display_name), ''), 'IdeaHub+ Member') AS display_name,
    ub.awarded_at
  FROM public.badge_verifications bv
  INNER JOIN public.user_badges ub
    ON ub.user_id = bv.user_id AND ub.badge_key = bv.badge_key
  INNER JOIN public.badge_definitions bd
    ON bd.key = ub.badge_key AND bd.active = true
  INNER JOIN public.profiles p
    ON p.user_id = ub.user_id
  WHERE bv.code = v_code
    AND bv.revoked_at IS NULL
    AND COALESCE(p.visibility->'badges', 'true') = 'true'
    AND NOT public.is_user_suspended(ub.user_id)
    AND NOT public.is_blocked_between(v_caller, ub.user_id)
  LIMIT 1;
END;
$$;

REVOKE ALL ON FUNCTION public.get_public_badge_verification(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_badge_verification(text) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
