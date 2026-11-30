-- Persist the immutable model taxonomy identifiers with each diagnosis.
ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS canonical_class_id TEXT;
ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS plant_taxonomy_id TEXT;
ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS disease_id TEXT;
ALTER TABLE diagnoses ADD COLUMN IF NOT EXISTS registry_version TEXT;

CREATE INDEX IF NOT EXISTS idx_diagnoses_user_canonical_class
  ON diagnoses (user_id, canonical_class_id, created_at DESC);
