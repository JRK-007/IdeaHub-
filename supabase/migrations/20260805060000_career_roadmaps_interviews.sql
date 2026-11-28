-- =========================================================================
-- Career Roadmaps, Step Progress, and Curated Interview Question Lists
-- Zero job scraping; strictly admin-curated roadmaps & interview banks.
-- =========================================================================

-- 1. Admin-curated Career Roadmaps
CREATE TABLE IF NOT EXISTS public.career_roadmaps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  summary text NOT NULL CHECK (char_length(trim(summary)) BETWEEN 10 AND 800),
  track text NOT NULL CHECK (
    track IN (
      'Software Engineering',
      'Data & AI',
      'Product & Design',
      'Cloud & DevOps',
      'Core Engineering',
      'Business & Finance',
      'Research & Academia'
    )
  ),
  level text NOT NULL CHECK (level IN ('Beginner', 'Intermediate', 'Advanced')),
  estimated_weeks integer NULL CHECK (
    estimated_weeks IS NULL OR (estimated_weeks >= 1 AND estimated_weeks <= 104)
  ),
  is_published boolean NOT NULL DEFAULT true,
  created_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS career_roadmaps_pub_track_idx
  ON public.career_roadmaps (is_published, track, level, created_at DESC);

DROP TRIGGER IF EXISTS career_roadmaps_set_updated_at ON public.career_roadmaps;
CREATE TRIGGER career_roadmaps_set_updated_at
  BEFORE UPDATE ON public.career_roadmaps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.career_roadmaps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.career_roadmaps TO anon, authenticated;
GRANT ALL ON public.career_roadmaps TO service_role;

ALTER TABLE public.career_roadmaps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "career_roadmaps public read" ON public.career_roadmaps;
CREATE POLICY "career_roadmaps public read" ON public.career_roadmaps
  FOR SELECT TO anon, authenticated
  USING (
    is_published = true
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 2. Ordered Steps within a Career Roadmap
CREATE TABLE IF NOT EXISTS public.career_roadmap_steps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  roadmap_id uuid NOT NULL REFERENCES public.career_roadmaps(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 1200),
  estimated_hours integer NULL CHECK (
    estimated_hours IS NULL OR (estimated_hours >= 1 AND estimated_hours <= 500)
  ),
  resource_label text NULL CHECK (
    resource_label IS NULL OR char_length(trim(resource_label)) <= 120
  ),
  resource_url text NULL CHECK (
    resource_url IS NULL OR resource_url ~* '^https?://'
  ),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (roadmap_id, position)
);

CREATE INDEX IF NOT EXISTS career_roadmap_steps_roadmap_pos_idx
  ON public.career_roadmap_steps (roadmap_id, position ASC);

DROP TRIGGER IF EXISTS career_roadmap_steps_set_updated_at ON public.career_roadmap_steps;
CREATE TRIGGER career_roadmap_steps_set_updated_at
  BEFORE UPDATE ON public.career_roadmap_steps
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.career_roadmap_steps FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.career_roadmap_steps TO anon, authenticated;
GRANT ALL ON public.career_roadmap_steps TO service_role;

ALTER TABLE public.career_roadmap_steps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "career_roadmap_steps public read" ON public.career_roadmap_steps;
CREATE POLICY "career_roadmap_steps public read" ON public.career_roadmap_steps
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.career_roadmaps r
      WHERE r.id = roadmap_id
        AND (r.is_published = true OR public.has_role(public.clerk_user_id(), 'admin'))
    )
  );

-- 3. Per-user Roadmap Step Completion Progress (written strictly server-side)
CREATE TABLE IF NOT EXISTS public.career_roadmap_progress (
  user_id text NOT NULL,
  step_id uuid NOT NULL REFERENCES public.career_roadmap_steps(id) ON DELETE CASCADE,
  roadmap_id uuid NOT NULL REFERENCES public.career_roadmaps(id) ON DELETE CASCADE,
  completed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, step_id)
);

CREATE INDEX IF NOT EXISTS career_roadmap_progress_user_roadmap_idx
  ON public.career_roadmap_progress (user_id, roadmap_id);

REVOKE ALL ON public.career_roadmap_progress FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.career_roadmap_progress TO authenticated;
GRANT ALL ON public.career_roadmap_progress TO service_role;

ALTER TABLE public.career_roadmap_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "career_roadmap_progress owner read" ON public.career_roadmap_progress;
CREATE POLICY "career_roadmap_progress owner read" ON public.career_roadmap_progress
  FOR SELECT TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 4. Admin-curated Interview Question Lists
CREATE TABLE IF NOT EXISTS public.interview_question_lists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 3 AND 160),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 10 AND 800),
  role_track text NOT NULL CHECK (
    role_track IN (
      'Software Engineering',
      'Data & AI',
      'Product & Design',
      'Cloud & DevOps',
      'Core Engineering',
      'Business & Finance',
      'Research & Academia'
    )
  ),
  difficulty text NOT NULL CHECK (difficulty IN ('Beginner', 'Intermediate', 'Advanced')),
  is_published boolean NOT NULL DEFAULT true,
  created_by text NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS interview_question_lists_pub_idx
  ON public.interview_question_lists (is_published, role_track, difficulty, created_at DESC);

DROP TRIGGER IF EXISTS interview_question_lists_set_updated_at ON public.interview_question_lists;
CREATE TRIGGER interview_question_lists_set_updated_at
  BEFORE UPDATE ON public.interview_question_lists
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.interview_question_lists FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.interview_question_lists TO anon, authenticated;
GRANT ALL ON public.interview_question_lists TO service_role;

ALTER TABLE public.interview_question_lists ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "interview_question_lists public read" ON public.interview_question_lists;
CREATE POLICY "interview_question_lists public read" ON public.interview_question_lists
  FOR SELECT TO anon, authenticated
  USING (
    is_published = true
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

-- 5. Ordered Questions within an Interview Question List
CREATE TABLE IF NOT EXISTS public.interview_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id uuid NOT NULL REFERENCES public.interview_question_lists(id) ON DELETE CASCADE,
  position integer NOT NULL CHECK (position >= 0),
  prompt text NOT NULL CHECK (char_length(trim(prompt)) BETWEEN 5 AND 1000),
  question_type text NOT NULL CHECK (
    question_type IN ('Technical', 'System Design', 'Behavioral', 'Case Study', 'Problem Solving')
  ),
  sample_answer text NOT NULL CHECK (char_length(trim(sample_answer)) BETWEEN 5 AND 2500),
  key_points text NULL CHECK (key_points IS NULL OR char_length(key_points) <= 1000),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (list_id, position)
);

CREATE INDEX IF NOT EXISTS interview_questions_list_pos_idx
  ON public.interview_questions (list_id, position ASC);

DROP TRIGGER IF EXISTS interview_questions_set_updated_at ON public.interview_questions;
CREATE TRIGGER interview_questions_set_updated_at
  BEFORE UPDATE ON public.interview_questions
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.interview_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.interview_questions TO anon, authenticated;
GRANT ALL ON public.interview_questions TO service_role;

ALTER TABLE public.interview_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "interview_questions public read" ON public.interview_questions;
CREATE POLICY "interview_questions public read" ON public.interview_questions
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.interview_question_lists l
      WHERE l.id = list_id
        AND (l.is_published = true OR public.has_role(public.clerk_user_id(), 'admin'))
    )
  );

-- =========================================================================
-- 6. Initial Curated Seed Content (admins can edit, publish, or delete)
-- =========================================================================
INSERT INTO public.career_roadmaps (id, title, summary, track, level, estimated_weeks, is_published)
VALUES
  (
    '11111111-1111-4111-8111-111111111001',
    'Full-Stack Web Engineering Foundations',
    'A structured 10-week path covering semantic HTML/CSS, TypeScript, React state architecture, relational databases, REST API security, and deployment.',
    'Software Engineering',
    'Beginner',
    10,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    'Applied Data & Machine Learning Track',
    'Go from clean Python data manipulation and exploratory statistics to supervised modeling, evaluation rigor, and reproducible ML pipelines.',
    'Data & AI',
    'Intermediate',
    12,
    true
  ),
  (
    '11111111-1111-4111-8111-111111111003',
    'Backend Systems & Cloud Readiness',
    'Design resilient APIs, master database indexing and transactions, containerize services, and instrument observability for production workloads.',
    'Cloud & DevOps',
    'Intermediate',
    8,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.career_roadmap_steps (roadmap_id, position, title, description, estimated_hours, resource_label, resource_url)
VALUES
  (
    '11111111-1111-4111-8111-111111111001',
    0,
    'Semantic Web & Responsive Layout',
    'Build accessible layouts using landmark elements, CSS Grid/Flexbox, keyboard navigation, and contrast-safe typography.',
    14,
    'MDN Web Docs: Accessibility',
    'https://developer.mozilla.org/en-US/docs/Web/Accessibility'
  ),
  (
    '11111111-1111-4111-8111-111111111001',
    1,
    'TypeScript & Modern React Patterns',
    'Practice strict typing, component composition, custom hooks, error boundaries, and async data fetching with caching.',
    22,
    'React Official Documentation',
    'https://react.dev/learn'
  ),
  (
    '11111111-1111-4111-8111-111111111001',
    2,
    'Relational Modeling & PostgreSQL Queries',
    'Design normalized schemas, foreign-key constraints, indexes, and row-level authorization rules.',
    18,
    'PostgreSQL Tutorial',
    'https://www.postgresql.org/docs/current/tutorial.html'
  ),
  (
    '11111111-1111-4111-8111-111111111001',
    3,
    'API Authentication, Validation & Deployment',
    'Verify JWTs on the server, validate every request boundary, add rate limits, and ship a full-stack capstone project.',
    16,
    'OWASP API Security Top 10',
    'https://owasp.org/API-Security/'
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    0,
    'Python, NumPy & Tabular Data Cleaning',
    'Handle missing values, time-series joins, vectorized transforms, and exploratory sanity checks without leakage.',
    18,
    'Pandas User Guide',
    'https://pandas.pydata.org/docs/user_guide/index.html'
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    1,
    'Probability, Hypothesis Testing & Regression',
    'Understand bias-variance tradeoffs, confidence intervals, regularization, and feature scaling.',
    20,
    NULL,
    NULL
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    2,
    'Supervised Models & Cross-Validation',
    'Train tree ensembles and linear baselines with scikit-learn pipelines and proper stratified splits.',
    22,
    'scikit-learn User Guide',
    'https://scikit-learn.org/stable/user_guide.html'
  ),
  (
    '11111111-1111-4111-8111-111111111002',
    3,
    'Model Evaluation, Calibration & Packaging',
    'Evaluate precision-recall curves, track experiment metrics, and expose predictions behind an API.',
    16,
    NULL,
    NULL
  ),
  (
    '11111111-1111-4111-8111-111111111003',
    0,
    'HTTP Semantics, Rate Limiting & Idempotency',
    'Implement safe retries, idempotency keys, structured error codes, and bounded payloads.',
    12,
    NULL,
    NULL
  ),
  (
    '11111111-1111-4111-8111-111111111003',
    1,
    'SQL Indexing, Locks & Query Plans',
    'Diagnose slow queries with EXPLAIN ANALYZE, composite indexes, and transaction isolation levels.',
    16,
    'Use The Index, Luke',
    'https://use-the-index-luke.com/'
  ),
  (
    '11111111-1111-4111-8111-111111111003',
    2,
    'Containers, CI Checks & Structured Telemetry',
    'Write reproducible Dockerfiles, automate type/lint/test gates, and emit structured logs without leaking secrets.',
    18,
    NULL,
    NULL
  )
ON CONFLICT (roadmap_id, position) DO NOTHING;

INSERT INTO public.interview_question_lists (id, title, description, role_track, difficulty, is_published)
VALUES
  (
    '22222222-2222-4222-8222-222222222001',
    'Core Software Engineering & Backend Fundamentals',
    'High-frequency technical questions covering data structures, API design, database transactions, and concurrency.',
    'Software Engineering',
    'Intermediate',
    true
  ),
  (
    '22222222-2222-4222-8222-222222222002',
    'Behavioral & Engineering Ownership (STAR Prompts)',
    'Curated behavioral prompts with structured talking points for internships, new-grad, and mid-level engineering loops.',
    'Software Engineering',
    'Beginner',
    true
  ),
  (
    '22222222-2222-4222-8222-222222222003',
    'Applied Data & Machine Learning Interview Set',
    'Essential questions on feature leakage, class imbalance, cross-validation, and model evaluation.',
    'Data & AI',
    'Intermediate',
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.interview_questions (list_id, position, prompt, question_type, key_points, sample_answer)
VALUES
  (
    '22222222-2222-4222-8222-222222222001',
    0,
    'How do you prevent double-charging or duplicate writes when a client retries a timed-out POST request?',
    'System Design',
    'Idempotency keys · Unique DB constraint · Atomic transaction · Cached response replay',
    'Require clients to send an Idempotency-Key header generated per logical action. Store the key alongside a unique constraint (user_id, idempotency_key) in the database inside the same transaction as the state mutation. On retry, look up the existing record and return the stored outcome instead of executing the write a second time.'
  ),
  (
    '22222222-2222-4222-8222-222222222001',
    1,
    'When does adding a B-Tree index slow down a table, and how do you choose column order in a composite index?',
    'Technical',
    'Write amplification · Equality columns before range columns · Selectivity & query coverage',
    'Every insert, update, or delete must maintain each index on the table, increasing write latency and storage. For a composite index (A, B), place equality filter columns first and range/sort columns afterward so PostgreSQL can narrow the scan range before ordering.'
  ),
  (
    '22222222-2222-4222-8222-222222222001',
    2,
    'Compare optimistic concurrency control with pessimistic row locking (`SELECT ... FOR UPDATE`).',
    'Technical',
    'Contention level · Version column vs row lock · Retry semantics · Deadlock avoidance',
    'Pessimistic locking acquires a row lock up front and guarantees no concurrent writer modifies the row until commit, which fits high-contention financial balances or inventory. Optimistic concurrency uses a version or updated_at predicate on UPDATE and retries on zero affected rows, avoiding lock waits when conflicts are rare.'
  ),
  (
    '22222222-2222-4222-8222-222222222002',
    0,
    'Tell me about a time you uncovered a subtle bug or security gap close to a deadline. How did you handle it?',
    'Behavioral',
    'Root cause verification · Clear stakeholder communication · Minimal safe fix · Regression guard',
    'Follow STAR: describe the exact system constraint (Situation) and your responsibility (Task). Explain how you reproduced the issue, isolated a minimal backward-compatible fix, communicated trade-offs clearly to teammates (Action), and added automated checks so the class of bug could not recur (Result).'
  ),
  (
    '22222222-2222-4222-8222-222222222002',
    1,
    'Describe a technical disagreement with a teammate or mentor and how you resolved it.',
    'Behavioral',
    'Shared criteria · Prototype or data over opinion · Commitment after decision',
    'Frame the disagreement around measurable constraints—latency, maintainability, or delivery risk—rather than personal preference. Compare both options against those criteria using a small benchmark or prototype, acknowledge valid concerns, and align cleanly once the team decides.'
  ),
  (
    '22222222-2222-4222-8222-222222222003',
    0,
    'What is target leakage, and why does fitting a scaler on the entire dataset before train/test split invalidate your metrics?',
    'Technical',
    'Test distribution bleed · Pipeline scoping · Realistic generalization estimate',
    'Fitting normalization, imputation, or target encoding on the full dataset leaks summary statistics from the holdout set into training. Always fit preprocessing steps inside each cross-validation training fold (e.g., via a Pipeline) and only transform the validation/test fold.'
  ),
  (
    '22222222-2222-4222-8222-222222222003',
    1,
    'Why is accuracy misleading on a dataset where positives make up 1% of samples, and which metrics do you track instead?',
    'Problem Solving',
    'Majority-class baseline · Precision-Recall AUC · Cost-weighted thresholds · Calibration',
    'Predicting the negative class for every sample achieves 99% accuracy while missing 100% of positives. Track PR-AUC, F1 or F-beta aligned to false-positive vs false-negative costs, and check probability calibration when downstream systems rank or threshold scores.'
  )
ON CONFLICT (list_id, position) DO NOTHING;
