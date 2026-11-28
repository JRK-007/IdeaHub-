-- =========================================================================
-- Study Materials: Private PDF Bucket, Metadata Table, RLS & Report Support
-- =========================================================================

-- 1. Create / update private storage bucket (max 10 MB, application/pdf only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'study-materials',
  'study-materials',
  false,
  10485760,
  ARRAY['application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['application/pdf'];

-- 2. Create study_materials metadata table
CREATE TABLE IF NOT EXISTS public.study_materials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  description text NULL CHECK (description IS NULL OR char_length(description) <= 500),
  category text NOT NULL CHECK (
    category IN (
      'Engineering',
      'Medical',
      'Commerce',
      'Arts',
      'School',
      'Competitive Exams',
      'Programming',
      'Electronics',
      'Mechanical',
      'Civil',
      'Business',
      'Finance',
      'Other'
    )
  ),
  material_type text NOT NULL CHECK (
    material_type IN (
      'Notes',
      'Previous Year Papers',
      'Books',
      'Cheat Sheets',
      'Lab Manuals',
      'Syllabus',
      'Question Banks',
      'Other'
    )
  ),
  storage_path text NOT NULL UNIQUE,
  file_name text NOT NULL CHECK (char_length(trim(file_name)) BETWEEN 1 AND 255),
  file_size_bytes integer NOT NULL CHECK (file_size_bytes > 0 AND file_size_bytes <= 10485760),
  mime_type text NOT NULL CHECK (mime_type = 'application/pdf'),
  confirmed_rights boolean NOT NULL DEFAULT false CHECK (confirmed_rights = true),
  confirmed_rights_at timestamptz NOT NULL DEFAULT now(),
  is_hidden boolean NOT NULL DEFAULT false,
  download_count integer NOT NULL DEFAULT 0 CHECK (download_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS study_materials_visible_created_idx
  ON public.study_materials (is_hidden, created_at DESC);
CREATE INDEX IF NOT EXISTS study_materials_category_type_idx
  ON public.study_materials (category, material_type);
CREATE INDEX IF NOT EXISTS study_materials_user_idx
  ON public.study_materials (user_id);

DROP TRIGGER IF EXISTS study_materials_set_updated_at ON public.study_materials;
CREATE TRIGGER study_materials_set_updated_at
  BEFORE UPDATE ON public.study_materials
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Grants & RLS on study_materials
REVOKE ALL ON public.study_materials FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.study_materials TO anon, authenticated;
GRANT INSERT, DELETE ON public.study_materials TO authenticated;
GRANT ALL ON public.study_materials TO service_role;

ALTER TABLE public.study_materials ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "study_materials public read" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials owner insert" ON public.study_materials;
DROP POLICY IF EXISTS "study_materials owner or admin delete" ON public.study_materials;

CREATE POLICY "study_materials public read" ON public.study_materials
  FOR SELECT TO anon, authenticated
  USING (
    (
      COALESCE(is_hidden, false) = false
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
    OR public.has_role(public.clerk_user_id(), 'admin')
  );

CREATE POLICY "study_materials owner insert" ON public.study_materials
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id = public.clerk_user_id()
    AND confirmed_rights = true
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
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

-- 4. Private storage.objects RLS for study-materials bucket
-- Non-owners cannot directly createSignedUrl or read objects; downloads are gated via Edge Function.
DROP POLICY IF EXISTS "study-materials private owner read" ON storage.objects;
DROP POLICY IF EXISTS "study-materials owner insert" ON storage.objects;
DROP POLICY IF EXISTS "study-materials owner update" ON storage.objects;
DROP POLICY IF EXISTS "study-materials owner delete" ON storage.objects;

CREATE POLICY "study-materials private owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'study-materials'
    AND (
      public.has_role(public.clerk_user_id(), 'admin')
      OR (
        (storage.foldername(name))[1] = public.clerk_user_id()
        AND EXISTS (
          SELECT 1
          FROM public.study_materials m
          WHERE m.storage_path = name
            AND m.user_id = public.clerk_user_id()
            AND COALESCE(m.is_hidden, false) = false
            AND NOT EXISTS (
              SELECT 1
              FROM public.content_reports r
              WHERE r.target_type = 'study_material'
                AND r.target_id = m.id::text
                AND r.status = 'action_taken'
                AND r.resolution_action IN ('hide', 'delete')
            )
        )
      )
    )
  );

CREATE POLICY "study-materials owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'study-materials'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
    AND public.has_accepted_current_policies(public.clerk_user_id())
  );

CREATE POLICY "study-materials owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'study-materials'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    bucket_id = 'study-materials'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "study-materials owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'study-materials'
    AND (
      (
        (storage.foldername(name))[1] = public.clerk_user_id()
        AND NOT public.is_user_suspended(public.clerk_user_id())
      )
      OR public.has_role(public.clerk_user_id(), 'admin')
    )
  );

-- 5. Allow 'study_material' as a target_type in content_reports
DO $$
DECLARE
  v_constraint record;
BEGIN
  FOR v_constraint IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.content_reports'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%target_type%'
  LOOP
    EXECUTE format('ALTER TABLE public.content_reports DROP CONSTRAINT %I', v_constraint.conname);
  END LOOP;
END $$;

ALTER TABLE public.content_reports
  ADD CONSTRAINT content_reports_target_type_check
  CHECK (target_type IN ('post', 'comment', 'user', 'community', 'study_material'));
