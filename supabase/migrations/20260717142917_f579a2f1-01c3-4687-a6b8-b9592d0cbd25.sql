
CREATE TABLE public.resume_import_history (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id TEXT NOT NULL,
  resume_url TEXT,
  file_name TEXT,
  parsed_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  applied_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  choices JSONB NOT NULL DEFAULT '{}'::jsonb,
  changes JSONB NOT NULL DEFAULT '{}'::jsonb,
  snapshot_before JSONB NOT NULL DEFAULT '{}'::jsonb,
  validation_warnings JSONB NOT NULL DEFAULT '[]'::jsonb,
  coins_awarded INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'applied',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_import_history TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.resume_import_history TO anon;
GRANT ALL ON public.resume_import_history TO service_role;

ALTER TABLE public.resume_import_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read resume history"
  ON public.resume_import_history FOR SELECT USING (true);
CREATE POLICY "Anyone can insert resume history"
  ON public.resume_import_history FOR INSERT WITH CHECK (true);
CREATE POLICY "Anyone can update resume history"
  ON public.resume_import_history FOR UPDATE USING (true);
CREATE POLICY "Anyone can delete resume history"
  ON public.resume_import_history FOR DELETE USING (true);

CREATE INDEX resume_import_history_user_created_idx
  ON public.resume_import_history (user_id, created_at DESC);
