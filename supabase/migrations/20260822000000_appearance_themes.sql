-- =========================================================================
-- Appearance Themes & Private Custom Background Storage:
-- 1. Private storage bucket 'user-backgrounds' (max 5 MB, jpg/png/webp)
-- 2. Strict owner-only storage.objects RLS
-- 3. public.user_appearance_settings (strictly private to owner via RLS)
-- Safe to run twice (idempotent).
-- =========================================================================
BEGIN;

-- 1. Create / update private storage bucket (max 5 MB, jpg/png/webp only)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'user-backgrounds',
  'user-backgrounds',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp'];

-- 2. Owner-only storage.objects RLS for user-backgrounds bucket
DROP POLICY IF EXISTS "user-backgrounds owner read" ON storage.objects;
DROP POLICY IF EXISTS "user-backgrounds owner insert" ON storage.objects;
DROP POLICY IF EXISTS "user-backgrounds owner update" ON storage.objects;
DROP POLICY IF EXISTS "user-backgrounds owner delete" ON storage.objects;

CREATE POLICY "user-backgrounds owner read" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'user-backgrounds'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
  );

CREATE POLICY "user-backgrounds owner insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'user-backgrounds'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "user-backgrounds owner update" ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'user-backgrounds'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  )
  WITH CHECK (
    bucket_id = 'user-backgrounds'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
    AND NOT public.is_user_suspended(public.clerk_user_id())
  );

CREATE POLICY "user-backgrounds owner delete" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'user-backgrounds'
    AND (storage.foldername(name))[1] = public.clerk_user_id()
  );

-- 3. Private per-user appearance settings table
CREATE TABLE IF NOT EXISTS public.user_appearance_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id text NOT NULL UNIQUE,
  role_theme text NOT NULL DEFAULT 'auto'
    CHECK (role_theme IN ('auto', 'school', 'college', 'professional')),
  color_mode text NOT NULL DEFAULT 'system'
    CHECK (color_mode IN ('light', 'dark', 'system')),
  bg_source text NOT NULL DEFAULT 'none'
    CHECK (bg_source IN ('none', 'upload', 'url')),
  bg_storage_path text NULL
    CHECK (bg_storage_path IS NULL OR char_length(bg_storage_path) <= 400),
  bg_external_url text NULL
    CHECK (
      bg_external_url IS NULL
      OR (
        bg_external_url ~ '^https://[^\s]{3,1000}$'
        AND char_length(bg_external_url) <= 1000
      )
    ),
  custom_accent_light_hsl text NULL
    CHECK (
      custom_accent_light_hsl IS NULL
      OR custom_accent_light_hsl ~ '^\d{1,3}\s+\d{1,3}%\s+\d{1,3}%$'
    ),
  custom_accent_dark_hsl text NULL
    CHECK (
      custom_accent_dark_hsl IS NULL
      OR custom_accent_dark_hsl ~ '^\d{1,3}\s+\d{1,3}%\s+\d{1,3}%$'
    ),
  custom_overlay_opacity numeric(3,2) NOT NULL DEFAULT 0.82
    CHECK (custom_overlay_opacity BETWEEN 0.45 AND 0.92),
  accent_blocked_by_cors boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS user_appearance_settings_set_updated_at ON public.user_appearance_settings;
CREATE TRIGGER user_appearance_settings_set_updated_at
  BEFORE UPDATE ON public.user_appearance_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

REVOKE ALL ON public.user_appearance_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_appearance_settings TO authenticated;
GRANT ALL ON public.user_appearance_settings TO service_role;

ALTER TABLE public.user_appearance_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "user_appearance_settings owner read" ON public.user_appearance_settings;
DROP POLICY IF EXISTS "user_appearance_settings owner insert" ON public.user_appearance_settings;
DROP POLICY IF EXISTS "user_appearance_settings owner update" ON public.user_appearance_settings;
DROP POLICY IF EXISTS "user_appearance_settings owner delete" ON public.user_appearance_settings;

CREATE POLICY "user_appearance_settings owner read" ON public.user_appearance_settings
  FOR SELECT TO authenticated
  USING (user_id = public.clerk_user_id());

CREATE POLICY "user_appearance_settings owner insert" ON public.user_appearance_settings
  FOR INSERT TO authenticated
  WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "user_appearance_settings owner update" ON public.user_appearance_settings
  FOR UPDATE TO authenticated
  USING (user_id = public.clerk_user_id())
  WITH CHECK (user_id = public.clerk_user_id());

CREATE POLICY "user_appearance_settings owner delete" ON public.user_appearance_settings
  FOR DELETE TO authenticated
  USING (user_id = public.clerk_user_id());

NOTIFY pgrst, 'reload schema';
COMMIT;
