-- =========================================================================
-- External learning sites & outside communities matched to member interests
-- =========================================================================
BEGIN;

-- Helper: identify school-student accounts safely from profile or portal_access
CREATE OR REPLACE FUNCTION public.is_school_student(_user_id text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT _user_id IS NOT NULL AND (
    COALESCE((
      SELECT p.user_type = 'school_student'
      FROM public.profiles p
      WHERE p.user_id = _user_id
    ), false)
    OR COALESCE((
      SELECT pa.portal = 'school'
      FROM public.portal_access pa
      WHERE pa.user_id = _user_id
    ), false)
  );
$$;

REVOKE ALL ON FUNCTION public.is_school_student(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_school_student(text) TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS public.external_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 140),
  url text NOT NULL CHECK (
    url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/.*)?$'
    AND char_length(url) <= 500
  ),
  kind text NOT NULL CHECK (kind IN ('forum', 'community', 'course', 'website', 'social')),
  topic_keywords text[] NOT NULL DEFAULT '{}' CHECK (cardinality(topic_keywords) BETWEEN 1 AND 20),
  description text NOT NULL CHECK (char_length(trim(description)) BETWEEN 5 AND 500),
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('all', 'college_and_above')),
  active boolean NOT NULL DEFAULT true,
  created_by text NULL DEFAULT public.clerk_user_id(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (url)
);

CREATE INDEX IF NOT EXISTS external_resources_active_idx
  ON public.external_resources (active, audience, kind);

DROP TRIGGER IF EXISTS external_resources_set_updated_at ON public.external_resources;
CREATE TRIGGER external_resources_set_updated_at
  BEFORE UPDATE ON public.external_resources
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.external_resources FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.external_resources TO authenticated;
GRANT ALL ON public.external_resources TO service_role;

ALTER TABLE public.external_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "external_resources signed_in read" ON public.external_resources;
CREATE POLICY "external_resources signed_in read" ON public.external_resources
  FOR SELECT TO authenticated
  USING (
    public.has_role(public.clerk_user_id(), 'admin')
    OR (
      active = true
      AND (
        NOT public.is_school_student(public.clerk_user_id())
        OR (
          kind IN ('course', 'website')
          AND audience = 'all'
        )
      )
    )
  );

DROP POLICY IF EXISTS "external_resources admin insert" ON public.external_resources;
CREATE POLICY "external_resources admin insert" ON public.external_resources
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

DROP POLICY IF EXISTS "external_resources admin update" ON public.external_resources;
CREATE POLICY "external_resources admin update" ON public.external_resources
  FOR UPDATE TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'))
  WITH CHECK (public.has_role(public.clerk_user_id(), 'admin'));

DROP POLICY IF EXISTS "external_resources admin delete" ON public.external_resources;
CREATE POLICY "external_resources admin delete" ON public.external_resources
  FOR DELETE TO authenticated
  USING (public.has_role(public.clerk_user_id(), 'admin'));

-- Seed curated external links only
INSERT INTO public.external_resources (
  title,
  url,
  kind,
  topic_keywords,
  description,
  audience,
  active
)
VALUES
  (
    'r/embedded on Reddit',
    'https://www.reddit.com/r/embedded/',
    'community',
    ARRAY['embedded', 'electronics', 'microcontrollers', 'firmware', 'rtos', 'technology'],
    'Community discussions on embedded software, microcontrollers, PCB bring-up, and firmware careers.',
    'college_and_above',
    true
  ),
  (
    'Arduino Forum',
    'https://forum.arduino.cc',
    'forum',
    ARRAY['arduino', 'embedded', 'electronics', 'microcontrollers', 'iot', 'technology'],
    'Official Arduino forum for troubleshooting circuits, sensors, libraries, and hardware builds.',
    'college_and_above',
    true
  ),
  (
    'ST Community',
    'https://community.st.com',
    'community',
    ARRAY['stm32', 'embedded', 'electronics', 'microcontrollers', 'firmware', 'technology'],
    'STMicroelectronics community for STM32 microcontrollers, CubeMX, sensors, and power electronics.',
    'college_and_above',
    true
  ),
  (
    'TI E2E Design Support Forums',
    'https://e2e.ti.com',
    'forum',
    ARRAY['embedded', 'electronics', 'semiconductor', 'circuits', 'power', 'technology'],
    'Texas Instruments engineering Q&A forums covering analog circuits, DSPs, microcontrollers, and power design.',
    'college_and_above',
    true
  ),
  (
    'NXP Community',
    'https://community.nxp.com',
    'community',
    ARRAY['nxp', 'embedded', 'electronics', 'microcontrollers', 'iot', 'technology'],
    'Developer community for NXP microcontrollers, i.MX processors, automotive, and wireless hardware.',
    'college_and_above',
    true
  ),
  (
    'ESP32 Forum',
    'https://esp32.com',
    'forum',
    ARRAY['esp32', 'embedded', 'electronics', 'iot', 'wifi', 'firmware', 'technology'],
    'Official Espressif forum for ESP32, ESP-IDF, wireless IoT firmware, and hardware design.',
    'college_and_above',
    true
  ),
  (
    'EEVblog Electronics Forum',
    'https://www.eevblog.com/forum/',
    'forum',
    ARRAY['electronics', 'embedded', 'pcb', 'hardware', 'circuits', 'technology'],
    'Long-running electrical engineering forum for hardware design, test equipment, and circuit debugging.',
    'college_and_above',
    true
  ),
  (
    'Electrical Engineering Stack Exchange',
    'https://electronics.stackexchange.com',
    'forum',
    ARRAY['electronics', 'embedded', 'circuits', 'pcb', 'hardware', 'technology'],
    'Focused Q&A forum for electronics, circuit analysis, PCB layout, and embedded hardware.',
    'college_and_above',
    true
  ),
  (
    'ROS Discourse',
    'https://discourse.ros.org',
    'forum',
    ARRAY['robotics', 'ros', 'autonomous', 'embedded', 'mechatronics', 'technology'],
    'Official Robot Operating System (ROS) community forum for robotics packages, releases, and research.',
    'college_and_above',
    true
  ),
  (
    'Robotics Stack Exchange',
    'https://robotics.stackexchange.com',
    'forum',
    ARRAY['robotics', 'control', 'ros', 'autonomous', 'mechatronics', 'technology'],
    'Peer Q&A forum for robotics kinematics, SLAM, control theory, and robot simulation.',
    'college_and_above',
    true
  ),
  (
    'Stack Overflow',
    'https://stackoverflow.com',
    'forum',
    ARRAY['programming', 'coding', 'software', 'web', 'algorithms', 'technology'],
    'Developer Q&A forum for programming languages, debugging, databases, and software engineering.',
    'college_and_above',
    true
  ),
  (
    'freeCodeCamp Forum',
    'https://forum.freecodecamp.org',
    'forum',
    ARRAY['programming', 'coding', 'web', 'javascript', 'python', 'software', 'technology'],
    'Supportive coding forum for learners practicing web development, Python, and computer science.',
    'college_and_above',
    true
  ),
  (
    'DEV Community',
    'https://dev.to',
    'community',
    ARRAY['programming', 'coding', 'software', 'web', 'devops', 'technology'],
    'Software developer community sharing tutorials, engineering write-ups, and project breakdowns.',
    'college_and_above',
    true
  ),
  (
    'Zerodha Varsity',
    'https://zerodha.com/varsity/',
    'course',
    ARRAY['business', 'finance', 'investment', 'stock', 'trading', 'commerce'],
    'Free structured learning modules on personal finance, economics, investing, and financial markets.',
    'all',
    true
  ),
  (
    'Startup India',
    'https://www.startupindia.gov.in',
    'website',
    ARRAY['business', 'startup', 'entrepreneur', 'finance', 'commerce'],
    'Official Government of India portal with startup learning programs, schemes, and founder resources.',
    'all',
    true
  ),
  (
    'Physics Forums',
    'https://www.physicsforums.com',
    'forum',
    ARRAY['science', 'physics', 'astronomy', 'mechanics', 'research'],
    'Moderated science forum for physics, astronomy, and engineering homework and conceptual discussion.',
    'college_and_above',
    true
  ),
  (
    'Mathematics Stack Exchange',
    'https://math.stackexchange.com',
    'forum',
    ARRAY['maths', 'math', 'mathematics', 'algebra', 'calculus', 'statistics'],
    'Q&A forum for mathematics learners and researchers studying algebra, calculus, and proofs.',
    'college_and_above',
    true
  )
ON CONFLICT (url) DO NOTHING;

NOTIFY pgrst, 'reload schema';
COMMIT;
