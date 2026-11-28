-- =========================================================================
-- Interactive Multiple-Choice Quizzes, Private Answer Keys,
-- Server-Scored Attempts, Once-Per-Quiz Coin Awards & Leaderboard
-- =========================================================================

-- 1. Quizzes catalog
CREATE TABLE IF NOT EXISTS public.quizzes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NULL CHECK (description IS NULL OR char_length(description) <= 600),
  category text NOT NULL CHECK (
    category IN (
      'Programming',
      'Engineering',
      'Science',
      'Mathematics',
      'Business & Finance',
      'Competitive Exams',
      'Career & Interviews',
      'General Knowledge'
    )
  ),
  difficulty text NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  reward_coins integer NOT NULL DEFAULT 25 CHECK (reward_coins >= 0 AND reward_coins <= 500),
  time_limit_seconds integer NULL CHECK (
    time_limit_seconds IS NULL OR (time_limit_seconds >= 30 AND time_limit_seconds <= 7200)
  ),
  is_published boolean NOT NULL DEFAULT true,
  created_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quizzes_published_cat_diff_idx
  ON public.quizzes (is_published, category, difficulty, created_at DESC);

DROP TRIGGER IF EXISTS quizzes_set_updated_at ON public.quizzes;
CREATE TRIGGER quizzes_set_updated_at
  BEFORE UPDATE ON public.quizzes
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.quizzes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quizzes TO anon, authenticated;
GRANT ALL ON public.quizzes TO service_role;

ALTER TABLE public.quizzes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quizzes public read" ON public.quizzes;
CREATE POLICY "quizzes public read" ON public.quizzes
  FOR SELECT TO anon, authenticated
  USING (
    is_published = true
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 2. Quiz questions (client-safe: NEVER contains correct answer or explanation)
CREATE TABLE IF NOT EXISTS public.quiz_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  prompt text NOT NULL CHECK (char_length(trim(prompt)) BETWEEN 3 AND 1000),
  options jsonb NOT NULL CHECK (
    jsonb_typeof(options) = 'array'
    AND jsonb_array_length(options) BETWEEN 2 AND 6
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (quiz_id, position)
);

CREATE INDEX IF NOT EXISTS quiz_questions_quiz_pos_idx
  ON public.quiz_questions (quiz_id, position ASC);

DROP TRIGGER IF EXISTS quiz_questions_set_updated_at ON public.quiz_questions;
CREATE TRIGGER quiz_questions_set_updated_at
  BEFORE UPDATE ON public.quiz_questions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.quiz_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_questions TO anon, authenticated;
GRANT ALL ON public.quiz_questions TO service_role;

ALTER TABLE public.quiz_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_questions public read" ON public.quiz_questions;
CREATE POLICY "quiz_questions public read" ON public.quiz_questions
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.quizzes q
      WHERE q.id = quiz_id
        AND (q.is_published = true OR public.has_role(public.clerk_user_id(), 'admin'))
    )
  );

-- 3. Private answer keys (STRICTLY service_role only — zero anon/authenticated access)
CREATE TABLE IF NOT EXISTS public.quiz_question_keys (
  question_id uuid PRIMARY KEY REFERENCES public.quiz_questions(id) ON DELETE CASCADE,
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  correct_option_index integer NOT NULL CHECK (correct_option_index >= 0 AND correct_option_index <= 5),
  explanation text NULL CHECK (explanation IS NULL OR char_length(explanation) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quiz_question_keys_quiz_idx
  ON public.quiz_question_keys (quiz_id);

DROP TRIGGER IF EXISTS quiz_question_keys_set_updated_at ON public.quiz_question_keys;
CREATE TRIGGER quiz_question_keys_set_updated_at
  BEFORE UPDATE ON public.quiz_question_keys
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.quiz_question_keys FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.quiz_question_keys TO service_role;

ALTER TABLE public.quiz_question_keys ENABLE ROW LEVEL SECURITY;

-- 4. Server-scored attempt history (client can only read own rows; only service_role inserts)
CREATE TABLE IF NOT EXISTS public.quiz_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  answers jsonb NOT NULL DEFAULT '[]'::jsonb,
  correct_count integer NOT NULL CHECK (correct_count >= 0),
  total_questions integer NOT NULL CHECK (total_questions > 0),
  score_percent integer NOT NULL CHECK (score_percent >= 0 AND score_percent <= 100),
  coins_awarded integer NOT NULL DEFAULT 0 CHECK (coins_awarded >= 0),
  duration_seconds integer NULL CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS quiz_attempts_user_created_idx
  ON public.quiz_attempts (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS quiz_attempts_quiz_score_idx
  ON public.quiz_attempts (quiz_id, score_percent DESC, duration_seconds ASC NULLS LAST, created_at ASC);

REVOKE ALL ON public.quiz_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_attempts TO authenticated;
GRANT ALL ON public.quiz_attempts TO service_role;

ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_attempts owner or admin read" ON public.quiz_attempts;
CREATE POLICY "quiz_attempts owner or admin read" ON public.quiz_attempts
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 5. Atomic one-time coin award ledger (once per quiz per user)
CREATE TABLE IF NOT EXISTS public.quiz_coin_awards (
  quiz_id uuid NOT NULL REFERENCES public.quizzes(id) ON DELETE CASCADE,
  user_id text NOT NULL,
  attempt_id uuid NULL REFERENCES public.quiz_attempts(id) ON DELETE SET NULL,
  coins_awarded integer NOT NULL CHECK (coins_awarded > 0),
  awarded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (quiz_id, user_id)
);

CREATE INDEX IF NOT EXISTS quiz_coin_awards_user_idx
  ON public.quiz_coin_awards (user_id, awarded_at DESC);

REVOKE ALL ON public.quiz_coin_awards FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.quiz_coin_awards TO authenticated;
GRANT ALL ON public.quiz_coin_awards TO service_role;

ALTER TABLE public.quiz_coin_awards ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "quiz_coin_awards owner or admin read" ON public.quiz_coin_awards;
CREATE POLICY "quiz_coin_awards owner or admin read" ON public.quiz_coin_awards
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 6. Server-aggregated Quiz Leaderboard RPC (respects blocks & suspensions; hides private answers)
CREATE OR REPLACE FUNCTION public.get_quiz_leaderboard(
  p_quiz_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 50
)
RETURNS TABLE (
  rank integer,
  user_id text,
  display_name text,
  avatar_url text,
  quizzes_completed integer,
  avg_score_percent integer,
  best_score_percent integer,
  total_points integer,
  best_duration_seconds integer,
  coins_earned integer,
  last_attempt_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH best_per_quiz AS (
    SELECT DISTINCT ON (a.user_id, a.quiz_id)
      a.user_id,
      a.quiz_id,
      a.score_percent,
      a.correct_count,
      a.total_questions,
      a.duration_seconds,
      a.created_at
    FROM public.quiz_attempts a
    INNER JOIN public.quizzes q ON q.id = a.quiz_id
    WHERE q.is_published = true
      AND (p_quiz_id IS NULL OR a.quiz_id = p_quiz_id)
      AND NOT public.is_user_suspended(a.user_id)
      AND NOT public.is_blocked_between(public.clerk_user_id(), a.user_id)
    ORDER BY a.user_id, a.quiz_id, a.score_percent DESC, a.duration_seconds ASC NULLS LAST, a.created_at ASC
  ),
  user_coins_from_quizzes AS (
    SELECT
      w.user_id,
      COALESCE(SUM(w.coins_awarded), 0)::integer AS coins_earned
    FROM public.quiz_coin_awards w
    WHERE p_quiz_id IS NULL OR w.quiz_id = p_quiz_id
    GROUP BY w.user_id
  ),
  aggregated AS (
    SELECT
      b.user_id,
      COUNT(*)::integer AS quizzes_completed,
      ROUND(AVG(b.score_percent))::integer AS avg_score_percent,
      MAX(b.score_percent)::integer AS best_score_percent,
      SUM(b.score_percent + (b.correct_count * 10))::integer AS total_points,
      MIN(b.duration_seconds)::integer AS best_duration_seconds,
      COALESCE(c.coins_earned, 0)::integer AS coins_earned,
      MAX(b.created_at) AS last_attempt_at
    FROM best_per_quiz b
    LEFT JOIN user_coins_from_quizzes c ON c.user_id = b.user_id
    GROUP BY b.user_id, c.coins_earned
  )
  SELECT
    ROW_NUMBER() OVER (
      ORDER BY ag.total_points DESC, ag.avg_score_percent DESC, ag.best_duration_seconds ASC NULLS LAST, ag.last_attempt_at ASC
    )::integer AS rank,
    ag.user_id,
    COALESCE(p.display_name, 'Learner') AS display_name,
    p.avatar_url,
    ag.quizzes_completed,
    ag.avg_score_percent,
    ag.best_score_percent,
    ag.total_points,
    ag.best_duration_seconds,
    ag.coins_earned,
    ag.last_attempt_at
  FROM aggregated ag
  LEFT JOIN public.profiles p ON p.user_id = ag.user_id
  ORDER BY rank ASC
  LIMIT GREATEST(1, LEAST(COALESCE(p_limit, 50), 100));
$$;

REVOKE ALL ON FUNCTION public.get_quiz_leaderboard(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_quiz_leaderboard(uuid, integer) TO anon, authenticated, service_role;

-- 7. Seed starter admin-curated quizzes (only if table is empty)
DO $$
DECLARE
  v_count integer;
  v_quiz_id uuid;
  v_q_id uuid;
BEGIN
  SELECT COUNT(*) INTO v_count FROM public.quizzes;
  IF v_count > 0 THEN
    RETURN;
  END IF;

  -- Quiz 1: Programming / Beginner / 25 coins
  INSERT INTO public.quizzes (title, description, category, difficulty, reward_coins, time_limit_seconds, is_published, created_by)
  VALUES (
    'Data Structures & Complexity Foundations',
    'Core time complexity, arrays, stacks, queues, and hash map lookups.',
    'Programming',
    'Beginner',
    25,
    300,
    true,
    'system'
  ) RETURNING id INTO v_quiz_id;

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 0,
    'What is the average-case time complexity of looking up a key in a well-sized hash table?',
    '["O(1)", "O(log n)", "O(n)", "O(n log n)"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 0, 'With a good hash function and low load factor, hash table lookups resolve in constant O(1) expected time.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 1,
    'Which data structure strictly follows Last-In, First-Out (LIFO) ordering?',
    '["Queue", "Stack", "Min-Heap", "Circular Buffer"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'A stack pushes and pops from the same top end, enforcing LIFO order.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 2,
    'Binary search requires the input array to be:',
    '["Stored in a linked list", "Sorted in monotonic order", "Containing only unique integers", "Sized as a power of two"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'Binary search relies on monotonic ordering so half of the remaining search space can be discarded on every comparison.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 3,
    'Which traversal visits nodes of a Binary Search Tree in ascending sorted order?',
    '["Pre-order", "In-order", "Post-order", "Level-order"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'In-order traversal visits Left subtree, Root, then Right subtree, yielding sorted keys in a BST.');

  -- Quiz 2: Programming / Intermediate / 50 coins
  INSERT INTO public.quizzes (title, description, category, difficulty, reward_coins, time_limit_seconds, is_published, created_by)
  VALUES (
    'Web Security & API Architecture',
    'Practical knowledge on JWT validation, CORS boundaries, SQL parameterization, and RLS.',
    'Programming',
    'Intermediate',
    50,
    420,
    true,
    'system'
  ) RETURNING id INTO v_quiz_id;

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 0,
    'Why must a backend never trust a client-supplied user ID header like x-user-id without token verification?',
    '["Headers are encrypted by browsers automatically", "Any HTTP client can forge arbitrary request headers", "x-user-id headers expire after 60 seconds", "HTTP GET requests drop custom headers"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'Request headers are completely attacker-controlled; identity must come from a cryptographically verified token.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 1,
    'What is the primary security risk of returning Access-Control-Allow-Origin: * alongside credentialed endpoints?',
    '["It disables HTTPS encryption", "It allows arbitrary third-party websites to read responses when paired improperly", "It prevents browser caching of static fonts", "It exposes database indexes in DNS"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'Authenticated endpoints should restrict CORS origins strictly to trusted application domains.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 2,
    'Where should quiz answer keys and grading logic live in an online assessment system?',
    '["Inside React component state", "In localStorage for offline speed", "On the server/database inaccessible to clients before submission", "Encoded in Base64 inside URL query parameters"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 2, 'Client memory, localStorage, and Base64 URLs are inspectable by the user; grading must run server-side.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 3,
    'How do you prevent double-crediting a one-time coin reward under concurrent requests?',
    '["Use a 500ms setTimeout on the button", "Enforce a database PRIMARY KEY or UNIQUE constraint on (quiz_id, user_id) before crediting", "Check a boolean variable in React state", "Log a console warning after updating coins"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'Database uniqueness guarantees atomically that only one concurrent request can claim the reward.');

  -- Quiz 3: Engineering / Intermediate / 50 coins
  INSERT INTO public.quizzes (title, description, category, difficulty, reward_coins, time_limit_seconds, is_published, created_by)
  VALUES (
    'Engineering Mathematics & Signals',
    'Linear algebra eigenvalues, Fourier transforms, and control stability checks.',
    'Engineering',
    'Intermediate',
    50,
    420,
    true,
    'system'
  ) RETURNING id INTO v_quiz_id;

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 0,
    'If a 2x2 matrix has eigenvalues 3 and -2, what is its determinant?',
    '["1", "5", "-6", "6"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 2, 'The determinant of a square matrix equals the product of its eigenvalues: 3 × (-2) = -6.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 1,
    'According to the Nyquist-Shannon sampling theorem, to avoid aliasing a band-limited signal with max frequency f_max must be sampled at least at:',
    '["f_max / 2", "f_max", "2 × f_max", "4 × f_max"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 2, 'The sampling rate must exceed twice the highest frequency component (the Nyquist rate, 2 × f_max).');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 2,
    'For a continuous-time LTI system to be BIBO stable, all poles of its transfer function must lie in the:',
    '["Open left-half s-plane", "Open right-half s-plane", "Imaginary axis only", "Unit circle exterior"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 0, 'Poles with strictly negative real parts produce decaying exponentials and bounded impulse responses.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 3,
    'The gradient vector ∇f(x, y) at a point always points in the direction of:',
    '["Zero change", "Steepest ascent of f", "Steepest descent of f", "Perpendicular to itself"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'The gradient points in the direction of greatest rate of increase; -∇f points in steepest descent.');

  -- Quiz 4: Competitive Exams / Advanced / 75 coins
  INSERT INTO public.quizzes (title, description, category, difficulty, reward_coins, time_limit_seconds, is_published, created_by)
  VALUES (
    'Quantitative Aptitude & Probability Sprint',
    'Timed combinatorics, conditional probability, and number theory problems.',
    'Competitive Exams',
    'Advanced',
    75,
    480,
    true,
    'system'
  ) RETURNING id INTO v_quiz_id;

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 0,
    'Two fair six-sided dice are rolled. What is the probability that their sum is 9?',
    '["1/12", "1/9", "5/36", "1/6"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'The pairs summing to 9 are (3,6), (4,5), (5,4), and (6,3): 4 out of 36 outcomes = 1/9.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 1,
    'What is the remainder when 2^100 is divided by 7?',
    '["1", "2", "4", "6"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'Since 2^3 = 8 ≡ 1 (mod 7), 2^100 = (2^3)^33 × 2 ≡ 1 × 2 = 2 (mod 7).');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 2,
    'In how many distinct ways can a committee of 3 people be chosen from 8 candidates?',
    '["24", "56", "112", "336"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 1, 'C(8, 3) = (8 × 7 × 6) / (3 × 2 × 1) = 56.');

  INSERT INTO public.quiz_questions (quiz_id, position, prompt, options)
  VALUES (
    v_quiz_id, 3,
    'A train travels 120 km at 60 km/h and returns the same 120 km at 40 km/h. What is its average speed for the round trip?',
    '["48 km/h", "50 km/h", "52 km/h", "45 km/h"]'::jsonb
  ) RETURNING id INTO v_q_id;
  INSERT INTO public.quiz_question_keys (question_id, quiz_id, correct_option_index, explanation)
  VALUES (v_q_id, v_quiz_id, 0, 'Total distance is 240 km and total time is 2h + 3h = 5h, so average speed = 240 / 5 = 48 km/h.');
END $$;
