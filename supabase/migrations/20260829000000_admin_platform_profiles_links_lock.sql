-- =========================================================================
-- Official IdeaHub+ Admin Platform Profiles + Asymmetric Messaging
-- (Admins can message anyone; regular users can only follow admins)
-- + Default-Locked External Links + Multi-Domain Explore Communities Seed
-- Idempotent migration, safe to run twice.
-- =========================================================================
BEGIN;

-- -------------------------------------------------------------------------
-- 1. Scrub Personal Test Data on Admin Accounts & Set Official IdeaHub+ Info
-- -------------------------------------------------------------------------
UPDATE public.profiles p
   SET display_name = 'IdeaHub+ Official',
       avatar_url = '/ideahub-admin-avatar.svg',
       background = 'Official IdeaHub+ Platform Team',
       about_me = 'Official IdeaHub+ platform account. Follow for verified platform announcements, community guidelines, safety updates, curated resources, and mentorship news. Official support: ideahubplus@zohomail.in.',
       expertise = ARRAY[
         'IdeaHub+ Platform',
         'Community Safety',
         'Student Mentorship',
         'Official Updates'
       ]::text[],
       education = '[]'::jsonb,
       experience = '[]'::jsonb,
       social_links = '[]'::jsonb,
       professional_links = '[{"label":"IdeaHub+ Support","url":"mailto:ideahubplus@zohomail.in"}]'::jsonb,
       city_id = NULL,
       district_id = NULL,
       state_id = NULL,
       country_id = NULL
 WHERE EXISTS (
   SELECT 1
     FROM public.user_roles ur
    WHERE ur.user_id = p.user_id
      AND ur.role = 'admin'
 );

CREATE OR REPLACE VIEW public.public_profiles AS
SELECT
  p.user_id,
  CASE
    WHEN public.is_account_admin(p.user_id)
      THEN COALESCE(NULLIF(btrim(p.display_name), ''), 'IdeaHub+ Official')
    ELSE p.display_name
  END AS display_name,
  CASE
    WHEN public.is_account_admin(p.user_id)
      THEN COALESCE(NULLIF(btrim(p.avatar_url), ''), '/ideahub-admin-avatar.svg')
    ELSE p.avatar_url
  END AS avatar_url,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN p.about_me
    WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.about_me
  END AS about_me,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN p.expertise
    WHEN COALESCE(p.visibility->'expertise', 'true') = 'true' THEN p.expertise
  END AS expertise,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN p.background
    WHEN COALESCE(p.visibility->'about', 'true') = 'true' THEN p.background
  END AS background,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN '[]'::jsonb
    WHEN COALESCE(p.visibility->'education', 'true') = 'true' THEN p.education
  END AS education,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN '[]'::jsonb
    WHEN COALESCE(p.visibility->'experience', 'true') = 'true' THEN p.experience
  END AS experience,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN p.professional_links
    WHEN COALESCE(p.visibility->'professional_links', 'true') = 'true' THEN p.professional_links
  END AS professional_links,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN '[]'::jsonb
    WHEN COALESCE(p.visibility->'social_links', 'true') = 'true' THEN p.social_links
  END AS social_links,
  CASE
    WHEN public.is_account_admin(p.user_id) THEN NULL
    WHEN p.visibility->'location' = 'true' THEN (
      SELECT concat_ws(', ', ci.name, d.name, s.name, co.name)
      FROM (SELECT 1) one
      LEFT JOIN public.cities ci ON ci.id = p.city_id
      LEFT JOIN public.districts d ON d.id = p.district_id
      LEFT JOIN public.states s ON s.id = p.state_id
      LEFT JOIN public.countries co ON co.id = p.country_id
    )
  END AS location,
  public.is_account_admin(p.user_id) AS is_admin
FROM public.profiles p
WHERE NOT public.is_blocked_between(public.clerk_user_id(), p.user_id);

REVOKE ALL ON public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.public_profiles TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_official_group_owners()
RETURNS TABLE(
  user_id text,
  display_name text,
  avatar_url text,
  background text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ur.user_id,
    COALESCE(NULLIF(btrim(p.display_name), ''), 'IdeaHub+ Official') AS display_name,
    COALESCE(NULLIF(btrim(p.avatar_url), ''), '/ideahub-admin-avatar.svg') AS avatar_url,
    COALESCE(NULLIF(btrim(p.background), ''), 'Official IdeaHub+ Platform Team') AS background
  FROM public.user_roles ur
  LEFT JOIN public.profiles p ON p.user_id = ur.user_id
  WHERE ur.role = 'admin'
  ORDER BY ur.created_at ASC;
$$;

REVOKE ALL ON FUNCTION public.get_official_group_owners() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_official_group_owners() TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 2. Asymmetric Messaging: Admins CAN Message Anyone; Reverse Is Blocked
-- -------------------------------------------------------------------------
DROP POLICY IF EXISTS "direct_conversations participant insert" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant insert"
  ON public.direct_conversations FOR INSERT TO authenticated
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND participant_a <> participant_b
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND NOT public.is_blocked_between(participant_a, participant_b)
    AND NOT (public.is_account_admin(participant_a) AND public.is_account_admin(participant_b))
    AND (
      public.is_account_admin(public.clerk_user_id())
      OR (
        NOT public.is_account_admin(participant_a)
        AND NOT public.is_account_admin(participant_b)
      )
    )
  );

DROP POLICY IF EXISTS "direct_conversations participant update" ON public.direct_conversations;
CREATE POLICY "direct_conversations participant update"
  ON public.direct_conversations FOR UPDATE TO authenticated
  USING (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
    AND (
      public.is_account_admin(public.clerk_user_id())
      OR (
        NOT public.is_account_admin(participant_a)
        AND NOT public.is_account_admin(participant_b)
      )
    )
  )
  WITH CHECK (
    public.clerk_user_id() IN (participant_a, participant_b)
    AND NOT public.is_blocked_between(participant_a, participant_b)
    AND (
      public.is_account_admin(public.clerk_user_id())
      OR (
        NOT public.is_account_admin(participant_a)
        AND NOT public.is_account_admin(participant_b)
      )
    )
  );

DROP POLICY IF EXISTS "direct_messages sender insert" ON public.direct_messages;
CREATE POLICY "direct_messages sender insert"
  ON public.direct_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = public.clerk_user_id()
    AND sender_id <> recipient_id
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
  v_viewer_is_admin boolean;
  v_other_is_admin boolean;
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

  v_viewer_is_admin := public.is_account_admin(v_uid);
  v_other_is_admin := public.is_account_admin(p_other_user_id);

  IF v_other_is_admin THEN
    RAISE EXCEPTION 'IdeaHub+ Admin accounts are follow-only and cannot be messaged';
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
      accepted_at,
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
      CASE WHEN v_viewer_is_admin THEN 'accepted' ELSE 'pending' END,
      CASE WHEN v_viewer_is_admin THEN now() ELSE NULL END,
      v_uid,
      v_note,
      CASE
        WHEN v_viewer_is_admin THEN COALESCE(v_note, 'Official IdeaHub+ thread started')
        ELSE COALESCE(v_note, 'Chat request sent')
      END,
      v_uid,
      now()
    )
    ON CONFLICT (participant_pair) DO NOTHING;

    SELECT * INTO v_row
      FROM public.direct_conversations
     WHERE participant_pair = v_pair
     LIMIT 1;

    IF v_row.id IS NOT NULL AND v_row.requested_by = v_uid THEN
      SELECT COALESCE(NULLIF(btrim(display_name), ''), CASE WHEN v_viewer_is_admin THEN 'IdeaHub+ Official' ELSE 'A member' END)
        INTO v_sender_name
        FROM public.profiles
       WHERE user_id = v_uid
       LIMIT 1;

      INSERT INTO public.notifications (user_id, module, kind, title, body, link)
      VALUES (
        p_other_user_id,
        'messages',
        CASE WHEN v_viewer_is_admin THEN 'dm' ELSE 'chat_request' END,
        CASE
          WHEN v_viewer_is_admin THEN COALESCE(v_sender_name, 'IdeaHub+ Official') || ' opened a message thread with you'
          ELSE COALESCE(v_sender_name, 'A member') || ' wants to chat with you'
        END,
        COALESCE(
          v_note,
          CASE
            WHEN v_viewer_is_admin THEN 'Open Messages to read official updates from IdeaHub+.'
            ELSE 'Open Messages to accept or decline this chat request.'
          END
        ),
        '/messages?chat=' || v_uid
      );
    END IF;
  ELSIF v_viewer_is_admin AND v_row.status <> 'accepted' THEN
    UPDATE public.direct_conversations
       SET status = 'accepted',
           accepted_at = now(),
           declined_at = NULL,
           deleted_for_a_at = CASE WHEN v_uid = participant_a THEN NULL ELSE deleted_for_a_at END,
           deleted_for_b_at = CASE WHEN v_uid = participant_b THEN NULL ELSE deleted_for_b_at END,
           last_message_text = COALESCE(v_note, 'Official IdeaHub+ thread opened'),
           last_message_at = now()
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  ELSIF v_row.status = 'declined' AND v_row.requested_by IS DISTINCT FROM v_uid THEN
    UPDATE public.direct_conversations
       SET status = 'accepted',
           accepted_at = now(),
           declined_at = NULL,
           deleted_for_a_at = CASE WHEN v_uid = participant_a THEN NULL ELSE deleted_for_a_at END,
           deleted_for_b_at = CASE WHEN v_uid = participant_b THEN NULL ELSE deleted_for_b_at END,
           last_message_text = COALESCE(v_note, 'Chat accepted'),
           last_message_at = now()
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  ELSE
    UPDATE public.direct_conversations
       SET last_message_at = CASE
             WHEN (v_uid = participant_a AND deleted_for_a_at IS NOT NULL AND last_message_at <= deleted_for_a_at)
               OR (v_uid = participant_b AND deleted_for_b_at IS NOT NULL AND last_message_at <= deleted_for_b_at)
             THEN now()
             ELSE last_message_at
           END,
           last_message_text = CASE
             WHEN (v_uid = participant_a AND deleted_for_a_at IS NOT NULL AND last_message_at <= deleted_for_a_at)
               OR (v_uid = participant_b AND deleted_for_b_at IS NOT NULL AND last_message_at <= deleted_for_b_at)
             THEN 'Chat reopened'
             ELSE last_message_text
           END,
           request_note = CASE
             WHEN status = 'pending' AND requested_by = v_uid AND v_note IS NOT NULL THEN v_note
             ELSE request_note
           END
     WHERE id = v_row.id
     RETURNING * INTO v_row;
  END IF;

  RETURN v_row;
END;
$$;

REVOKE ALL ON FUNCTION public.get_or_create_direct_conversation(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_or_create_direct_conversation(text, text) TO authenticated, service_role;

-- -------------------------------------------------------------------------
-- 3. Default-Lock Existing External Links (Only Admins Can Edit/Manage)
-- -------------------------------------------------------------------------
ALTER TABLE public.external_resources
  ADD COLUMN IF NOT EXISTS is_default_locked boolean NOT NULL DEFAULT false;

UPDATE public.external_resources
   SET is_default_locked = true
 WHERE is_default_locked = false;

CREATE OR REPLACE FUNCTION public.guard_external_resources_admin_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF current_user NOT IN ('postgres', 'supabase_admin', 'service_role') THEN
    IF NOT public.has_role(public.clerk_user_id(), 'admin') THEN
      RAISE EXCEPTION 'Only IdeaHub+ administrators can modify default or external links';
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS external_resources_admin_only_guard ON public.external_resources;
CREATE TRIGGER external_resources_admin_only_guard
  BEFORE INSERT OR UPDATE OR DELETE ON public.external_resources
  FOR EACH ROW EXECUTE FUNCTION public.guard_external_resources_admin_only();

-- Add curated multi-domain default learning links across broad topics (locked as default)
INSERT INTO public.external_resources (
  title,
  url,
  kind,
  topic_keywords,
  description,
  audience,
  active,
  is_default_locked
)
SELECT v.title, v.url, v.kind, v.topic_keywords, v.description, v.audience, true, true
FROM (
  VALUES
    (
      'MIT OpenCourseWare',
      'https://ocw.mit.edu/',
      'course',
      ARRAY['science', 'mathematics', 'engineering', 'computer science', 'physics', 'economics', 'ai', 'machine learning'],
      'Free MIT university lecture notes, problem sets, and full video courses across engineering, science, math, and humanities.',
      'all'
    ),
    (
      'Khan Academy',
      'https://www.khanacademy.org/',
      'website',
      ARRAY['mathematics', 'science', 'physics', 'chemistry', 'biology', 'economics', 'history', 'sat', 'competitive exams'],
      'Interactive mastery practice and clear lessons in mathematics, sciences, computing, finance, and world history.',
      'all'
    ),
    (
      'arXiv Research Archive',
      'https://arxiv.org/',
      'website',
      ARRAY['ai', 'machine learning', 'physics', 'mathematics', 'computer science', 'research', 'quantum', 'data science'],
      'Open-access archive of peer-level preprints in physics, mathematics, computer science, quantitative biology, and finance.',
      'college_and_above'
    ),
    (
      'PubMed Biomedical Library',
      'https://pubmed.ncbi.nlm.nih.gov/',
      'website',
      ARRAY['medicine', 'biology', 'biotech', 'healthcare', 'anatomy', 'genetics', 'medical', 'research'],
      'Official biomedical and life sciences literature index maintained by the U.S. National Library of Medicine.',
      'all'
    ),
    (
      'Investopedia Finance Academy',
      'https://www.investopedia.com/',
      'website',
      ARRAY['finance', 'business', 'economics', 'investing', 'accounting', 'markets', 'startup', 'entrepreneurship'],
      'Comprehensive guides covering corporate finance, macroeconomics, markets, valuation, and financial literacy.',
      'all'
    ),
    (
      'Legal Information Institute (Cornell LII)',
      'https://www.law.cornell.edu/',
      'website',
      ARRAY['law', 'constitutional law', 'policy', 'governance', 'civics', 'ethics', 'public policy'],
      'Open legal reference covering constitutional principles, statutes, judicial opinions, and legal definitions.',
      'all'
    ),
    (
      'Figma Learn & Design Systems',
      'https://help.figma.com/hc/en-us/categories/360002051613',
      'course',
      ARRAY['design', 'ui', 'ux', 'product design', 'creative', 'art', 'typography', 'prototyping'],
      'Official tutorials on interface design, accessibility, design systems, and collaborative prototyping.',
      'all'
    ),
    (
      'Project Gutenberg Library',
      'https://www.gutenberg.org/',
      'website',
      ARRAY['literature', 'writing', 'reading', 'languages', 'philosophy', 'history', 'books', 'creative writing'],
      'Over 70,000 free classic literary works, essays, and historical texts for readers and writers worldwide.',
      'all'
    )
) AS v(title, url, kind, topic_keywords, description, audience)
WHERE NOT EXISTS (
  SELECT 1 FROM public.external_resources er WHERE er.url = v.url
);

-- -------------------------------------------------------------------------
-- 4. Multi-Domain Interest Categories & Diverse Explore Communities Seed
-- -------------------------------------------------------------------------
INSERT INTO public.interest_categories (name, color, icon)
SELECT c.name, c.color, c.icon
FROM (
  VALUES
    ('Technology & AI', '#3b82f6', '🤖'),
    ('Embedded & Robotics', '#0ea5e9', '⚡'),
    ('Science & Research', '#10b981', '🔬'),
    ('Mathematics & Data', '#f59e0b', '📐'),
    ('Business & Finance', '#14b8a6', '📈'),
    ('Medicine & Biotech', '#ec4899', '🧬'),
    ('Law & Public Policy', '#8b5cf6', '⚖️'),
    ('Design & Creative Arts', '#f97316', '🎨'),
    ('Literature & Languages', '#6366f1', '📚'),
    ('Competitive Exams & Careers', '#eab308', '🎯')
) AS c(name, color, icon)
WHERE NOT EXISTS (
  SELECT 1 FROM public.interest_categories ic WHERE lower(ic.name) = lower(c.name)
);

DO $$
DECLARE
  v_owner_id text;
  v_tech_ai uuid;
  v_embedded uuid;
  v_science uuid;
  v_math uuid;
  v_business uuid;
  v_medicine uuid;
  v_law uuid;
  v_design uuid;
  v_lit uuid;
  v_exams uuid;
BEGIN
  SELECT COALESCE(
    (
      SELECT ur.user_id
        FROM public.user_roles ur
        JOIN public.profiles p ON p.user_id = ur.user_id
       WHERE ur.role = 'admin'
       ORDER BY ur.created_at ASC
       LIMIT 1
    ),
    (
      SELECT p.user_id
        FROM public.profiles p
       ORDER BY p.created_at ASC
       LIMIT 1
    )
  ) INTO v_owner_id;

  IF v_owner_id IS NULL THEN
    RETURN;
  END IF;

  SELECT id INTO v_tech_ai FROM public.interest_categories WHERE lower(name) = lower('Technology & AI') LIMIT 1;
  SELECT id INTO v_embedded FROM public.interest_categories WHERE lower(name) = lower('Embedded & Robotics') LIMIT 1;
  SELECT id INTO v_science FROM public.interest_categories WHERE lower(name) = lower('Science & Research') LIMIT 1;
  SELECT id INTO v_math FROM public.interest_categories WHERE lower(name) = lower('Mathematics & Data') LIMIT 1;
  SELECT id INTO v_business FROM public.interest_categories WHERE lower(name) = lower('Business & Finance') LIMIT 1;
  SELECT id INTO v_medicine FROM public.interest_categories WHERE lower(name) = lower('Medicine & Biotech') LIMIT 1;
  SELECT id INTO v_law FROM public.interest_categories WHERE lower(name) = lower('Law & Public Policy') LIMIT 1;
  SELECT id INTO v_design FROM public.interest_categories WHERE lower(name) = lower('Design & Creative Arts') LIMIT 1;
  SELECT id INTO v_lit FROM public.interest_categories WHERE lower(name) = lower('Literature & Languages') LIMIT 1;
  SELECT id INTO v_exams FROM public.interest_categories WHERE lower(name) = lower('Competitive Exams & Careers') LIMIT 1;

  INSERT INTO public.communities (
    name,
    description,
    purpose,
    interest_category_id,
    admin_user_id,
    join_cost_coins,
    theme_color,
    guidelines
  )
  SELECT
    d.name,
    d.description,
    d.purpose,
    d.cat_id,
    v_owner_id,
    0,
    d.theme_color,
    'Respectful, constructive discussion aligned with IdeaHub+ Community Guidelines.'
  FROM (
    VALUES
      (
        'AI & Machine Learning Builders',
        'Explore neural networks, LLM systems, computer vision, and reproducible ML experiments with peers and researchers.',
        'For sharing research paper breakdowns, PyTorch implementations, model evaluations, and AI project mentorship.',
        v_tech_ai,
        '#3b82f6'
      ),
      (
        'Full-Stack & Cloud Engineering',
        'A hub for React, TypeScript, distributed backends, databases, APIs, DevOps, and production system design.',
        'For architecture critiques, debugging tricky deployments, portfolio project reviews, and software engineering prep.',
        v_tech_ai,
        '#2563eb'
      ),
      (
        'Cybersecurity & Systems Architecture',
        'Dive into ethical hacking, cryptography, Linux internals, cloud security, and defensive engineering.',
        'For practicing CTF write-ups, threat modeling, secure coding patterns, and systems-level problem solving.',
        v_tech_ai,
        '#0f766e'
      ),
      (
        'Physics & Pure Mathematics',
        'Tackle classical & quantum physics, real analysis, linear algebra, topology, and mathematical olympiad proofs.',
        'For collaborative proof verification, problem-solving workshops, and intuitive conceptual discussions.',
        v_math,
        '#d97706'
      ),
      (
        'Data Science & Statistics Collective',
        'Master statistical inference, Bayesian modeling, SQL analytics, data visualization, and causal reasoning.',
        'For sharing clean datasets, case studies, statistical methodology Q&A, and analytics portfolio feedback.',
        v_math,
        '#f59e0b'
      ),
      (
        'Quantitative Finance & Investing',
        'Study macroeconomics, financial accounting, corporate valuation, derivatives, and quantitative market strategy.',
        'For dissecting company financial statements, macroeconomic trends, and disciplined financial analysis.',
        v_business,
        '#0d9488'
      ),
      (
        'Startup Founders & Entrepreneurship',
        'Connect with student builders validating product ideas, business models, go-to-market strategy, and pitch decks.',
        'For getting candid feedback on MVPs, customer discovery, unit economics, and early-stage execution.',
        v_business,
        '#14b8a6'
      ),
      (
        'Pre-Med & Biotechnology Circle',
        'Discuss human anatomy, cellular biology, genetics, CRISPR, clinical trials, and medical entrance preparation.',
        'For collaborative lab paper reading, physiology study sessions, and healthcare career guidance.',
        v_medicine,
        '#db2777'
      ),
      (
        'Sustainability & Climate Science Lab',
        'Investigate renewable energy, atmospheric science, ecological engineering, carbon policy, and clean materials.',
        'For discussing peer-reviewed climate research, green technology innovations, and sustainability projects.',
        v_science,
        '#10b981'
      ),
      (
        'Constitutional Law & Public Policy',
        'Analyze constitutional jurisprudence, international law, public economics, ethics, and civic governance.',
        'For moot court prep, structured policy debates, statutory interpretation, and legal research tips.',
        v_law,
        '#7c3aed'
      ),
      (
        'Product, UI/UX & Industrial Design Studio',
        'Sharpen visual hierarchy, human-centered interaction design, accessibility, typography, and 3D prototyping.',
        'For design critiques, usability testing techniques, Figma workflows, and portfolio storytelling.',
        v_design,
        '#ea580c'
      ),
      (
        'Creative Writing & World Literature',
        'Read classic and contemporary literature, analyze narrative craft, practice essay writing, and exchange critiques.',
        'For constructive peer editing, literary analysis discussions, and disciplined daily writing habits.',
        v_lit,
        '#6366f1'
      ),
      (
        'Competitive Exams & Career Readiness',
        'Structured peer accountability for GATE, GRE, UPSC, CAT, coding interviews, and technical placement sprints.',
        'For sharing timed mock strategies, concept clarity threads, resume feedback, and interview preparation.',
        v_exams,
        '#ca8a04'
      ),
      (
        'Embedded Systems & Robotics Lab',
        'Hands-on learning for microcontrollers, RTOS, PCB layout, sensor fusion, and autonomous robotics.',
        'For hardware debugging, firmware architecture discussions, and building real-world robotics prototypes.',
        COALESCE(v_embedded, v_tech_ai),
        '#0284c7'
      )
  ) AS d(name, description, purpose, cat_id, theme_color)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.communities existing WHERE lower(existing.name) = lower(d.name)
  );
END $$;

NOTIFY pgrst, 'reload schema';

COMMIT;
