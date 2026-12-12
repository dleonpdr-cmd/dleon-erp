ALTER TABLE public.documents
  ADD COLUMN IF NOT EXISTS document_language text NOT NULL DEFAULT 'ja'
  CHECK (document_language IN ('ja', 'en', 'pt'));

NOTIFY pgrst, 'reload schema';
