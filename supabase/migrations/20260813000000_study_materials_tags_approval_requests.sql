-- =========================================================================
-- Study Materials: Academic Tags, Official Book Links, Admin Approval Queue,
-- Anti-Piracy Guards, and Student Subject Material Requests
-- =========================================================================

-- 1. Extend study_materials with academic tags, licensing, official links & approval workflow
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'audience'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN audience text NOT NULL DEFAULT 'all';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'board'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN board text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'class_level'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN class_level text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'branch'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN branch text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'semester'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN semester text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'subject'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN subject text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'licence'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN licence text NOT NULL DEFAULT 'Original / Own Work';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'source_url'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN source_url text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'official_provider'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN official_provider text NULL;
  END IF;

  -- Existing materials before this migration remain approved; afterwards default is 'pending'
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'approval_status'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN approval_status text NOT NULL DEFAULT 'approved';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'reviewed_by'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN reviewed_by text NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'reviewed_at'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN reviewed_at timestamptz NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'study_materials' AND column_name = 'rejection_reason'
  ) THEN
    ALTER TABLE public.study_materials ADD COLUMN rejection_reason text NULL;
  END IF;
END $$;

-- All new uploads / submissions wait for admin approval
ALTER TABLE public.study_materials
  ALTER COLUMN approval_status SET DEFAULT 'pending';

-- Allow NULL on PDF-specific columns when an official external book link is stored instead of re-hosting
ALTER TABLE public.study_materials
  ALTER COLUMN storage_path DROP NOT NULL,
  ALTER COLUMN file_name DROP NOT NULL,
  ALTER COLUMN file_size_bytes DROP NOT NULL,
  ALTER COLUMN mime_type DROP NOT NULL,
  ALTER COLUMN confirmed_rights_at DROP NOT NULL;

-- Cleanly replace legacy single-mode check constraints so PDF uploads and official book links coexist safely
DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname, pg_get_constraintdef(oid) AS def
    FROM pg_constraint
    WHERE conrelid = 'public.study_materials'::regclass
      AND contype = 'c'
  LOOP
    IF v_con.conname IN (
      'study_materials_material_type_check',
      'study_materials_audience_check',
      'study_materials_board_len_check',
      'study_materials_class_len_check',
      'study_materials_branch_len_check',
      'study_materials_semester_len_check',
      'study_materials_subject_len_check',
      'study_materials_licence_check',
      'study_materials_official_provider_check',
      'study_materials_source_url_check',
      'study_materials_approval_status_check',
      'study_materials_rejection_reason_check',
      'study_materials_payload_mode_check',
      'study_materials_file_name_check',
      'study_materials_file_size_bytes_check',
      'study_materials_mime_type_check',
      'study_materials_confirmed_rights_check'
    )
    OR v_con.def LIKE '%material_type%'
    OR v_con.def LIKE '%file_name%'
    OR v_con.def LIKE '%file_size_bytes%'
    OR v_con.def LIKE '%mime_type%'
    OR v_con.def LIKE '%confirmed_rights%'
    THEN
      EXECUTE format('ALTER TABLE public.study_materials DROP CONSTRAINT IF EXISTS %I', v_con.conname);
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.study_materials
  ADD CONSTRAINT study_materials_material_type_check
    CHECK (material_type IN (
      'Notes',
      'Test Papers',
      'Previous Year Papers',
      'Books',
      'Cheat Sheets',
      'Lab Manuals',
      'Syllabus',
      'Question Banks',
      'Other'
    )),
  ADD CONSTRAINT study_materials_audience_check
    CHECK (audience IN ('school', 'college', 'all')),
  ADD CONSTRAINT study_materials_board_len_check
    CHECK (board IS NULL OR char_length(trim(board)) BETWEEN 1 AND 80),
  ADD CONSTRAINT study_materials_class_len_check
    CHECK (class_level IS NULL OR char_length(trim(class_level)) BETWEEN 1 AND 60),
  ADD CONSTRAINT study_materials_branch_len_check
    CHECK (branch IS NULL OR char_length(trim(branch)) BETWEEN 1 AND 100),
  ADD CONSTRAINT study_materials_semester_len_check
    CHECK (semester IS NULL OR char_length(trim(semester)) BETWEEN 1 AND 40),
  ADD CONSTRAINT study_materials_subject_len_check
    CHECK (subject IS NULL OR char_length(trim(subject)) BETWEEN 1 AND 120),
  ADD CONSTRAINT study_materials_licence_check
    CHECK (licence IN (
      'Original / Own Work',
      'Permission Granted',
      'CC BY',
      'CC BY-SA',
      'Public Domain',
      'Official Source Link'
    )),
  ADD CONSTRAINT study_materials_official_provider_check
    CHECK (official_provider IS NULL OR official_provider IN (
      'NCERT',
      'OpenStax',
      'NPTEL',
      'National Digital Library'
    )),
  ADD CONSTRAINT study_materials_source_url_check
    CHECK (
      source_url IS NULL
      OR (
        source_url ~ '^https://[A-Za-z0-9.-]+\.[A-Za-z]{2,}(/.*)?$'
        AND char_length(source_url) <= 500
      )
    ),
  ADD CONSTRAINT study_materials_approval_status_check
    CHECK (approval_status IN ('pending', 'approved', 'rejected')),
  ADD CONSTRAINT study_materials_rejection_reason_check
    CHECK (rejection_reason IS NULL OR char_length(trim(rejection_reason)) <= 400),
  ADD CONSTRAINT study_materials_payload_mode_check
    CHECK (
      (
        storage_path IS NOT NULL
        AND file_name IS NOT NULL
        AND char_length(trim(file_name)) BETWEEN 1 AND 255
        AND file_size_bytes IS NOT NULL
        AND file_size_bytes > 0
        AND file_size_bytes <= 10485760
        AND mime_type = 'application/pdf'
        AND confirmed_rights = true
        AND confirmed_rights_at IS NOT NULL
        AND licence IN ('Original / Own Work', 'Permission Granted', 'CC BY', 'CC BY-SA', 'Public Domain')
        AND official_provider IS NULL
      )
      OR
      (
        storage_path IS NULL
        AND file_name IS NULL
        AND file_size_bytes IS NULL
        AND mime_type IS NULL
        AND source_url IS NOT NULL
        AND official_provider IS NOT NULL
        AND licence = 'Official Source Link'
        AND material_type = 'Books'
      )
    );

CREATE INDEX IF NOT EXISTS study_materials_approval_visible_idx
  ON public.study_materials (approval_status, is_hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS study_materials_audience_board_class_idx
  ON public.study_materials (audience, board, class_level);
CREATE INDEX IF NOT EXISTS study_materials_branch_sem_subject_idx
  ON public.study_materials (branch, semester, subject);

-- 2. Harden study_materials grants & RLS:
--    - Uploads & official links must go through the study-materials edge function (magic-byte, anti-piracy, domain, and pending-queue enforcement)
--    - Non-admins only see approved, non-hidden materials (owners also see their own pending/rejected non-hidden items)
REVOKE INSERT, UPDATE ON public.study_materials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.study_materials TO anon, authenticated;
GRANT DELETE ON public.study_materials TO authenticated;
GRANT ALL ON public.study_materials TO service_role;

DROP POLICY IF EXISTS "study_materials public read" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials owner insert" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials owner or admin delete" ON public.study_materials;

CREATE POLICY "study_materials public read" ON public.study_materials
  FOR SELECT TO anon, authenticated
  USING (
    public.has_role(public.clerk_user_id(), 'admin')
    OR (
      user_id = public.clerk_user_id()
      AND COALESCE(is_hidden, false) = false
    )
    OR (
      approval_status = 'approved'
      AND COALESCE(is_hidden, false) = false
      AND NOT public.is_blocked_between(public.clerk_user_id(), user_id)
      AND NOT EXISTS (
        SELECT 1
        FROM public.content_reports r
        WHERE r.target_type = 'study_material'
          AND r.target_id = id::text
          AND r.status = 'action_taken'
          AND r.resolution_action IN ('hide', 'delete')
      )
    )
  );

CREATE POLICY "study_materials owner or admin delete" ON public.study_materials
  FOR DELETE TO authenticated
  USING (
    NOT public.is_user_suspended(public.clerk_user_id())
    AND (
      user_id = public.clerk_user_id()
      OR public.has_role(public.clerk_user_id(), 'admin')
    )
  );

-- 3. Student Material Requests (when a subject has no material yet)
CREATE TABLE IF NOT EXISTS public.study_material_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 2 AND 120),
  audience text NOT NULL DEFAULT 'all' CHECK (audience IN ('school', 'college', 'all')),
  board text NULL CHECK (board IS NULL OR char_length(trim(board)) <= 80),
  class_level text NULL CHECK (class_level IS NULL OR char_length(trim(class_level)) <= 60),
  branch text NULL CHECK (branch IS NULL OR char_length(trim(branch)) <= 100),
  semester text NULL CHECK (semester IS NULL OR char_length(trim(semester)) <= 40),
  material_type text NULL CHECK (
    material_type IS NULL OR material_type IN (
      'Notes',
      'Test Papers',
      'Previous Year Papers',
      'Books',
      'Cheat Sheets',
      'Lab Manuals',
      'Syllabus',
      'Question Banks',
      'Other'
    )
  ),
  details text NULL CHECK (details IS NULL OR char_length(trim(details)) <= 500),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'fulfilled', 'closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_material_requests_status_created_idx
  ON public.study_material_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS study_material_requests_user_idx
  ON public.study_material_requests (user_id);

DROP TRIGGER IF EXISTS study_material_requests_set_updated_at ON public.study_material_requests;
CREATE TRIGGER study_material_requests_set_updated_at
  BEFORE UPDATE ON public.study_material_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.study_material_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.study_material_requests TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.study_material_requests TO authenticated;
GRANT ALL ON public.study_material_requests TO service_role;

ALTER TABLE public.study_material_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_material_requests read" ON public.study_material_requests;
DROP POLICY IF EXISTS "study_material_requests owner insert" ON public.study_material_requests;
DROP POLICY IF EXISTS "study_material_requests owner or admin update" ON public.study_material_requests;
DROP POLICY IF EXISTS "study_material_requests owner or admin delete" ON public.study_material_requests;

CREATE POLICY "study_material_requests read" ON public.study_material_requests
  FOR SELECT TO anon, authenticated
  USING (
    status = 'open'
    OR user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "study_material_requests owner insert" ON public.study_material_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND status = 'open'
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "study_material_requests owner or admin update" ON public.study_material_requests
  FOR UPDATE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  )
  WITH CHECK (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "study_material_requests owner or admin delete" ON public.study_material_requests
  FOR DELETE TO authenticated
  USING (
    user_id = public.clerk_user_id()
    OR public.has_role(public.clerk_user_id(), 'admin')
  );
