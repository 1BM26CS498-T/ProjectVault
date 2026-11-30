BEGIN;

ALTER TABLE project_similarity_checks
  ALTER COLUMN report_storage_key DROP NOT NULL;

ALTER TABLE project_similarity_checks
  ADD COLUMN IF NOT EXISTS check_kind TEXT NOT NULL DEFAULT 'report',
  ADD COLUMN IF NOT EXISTS review_band TEXT NOT NULL DEFAULT 'clear_under_85',
  ADD COLUMN IF NOT EXISTS top_match_project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS top_match_title TEXT,
  ADD COLUMN IF NOT EXISTS top_match_url TEXT,
  ADD COLUMN IF NOT EXISTS top_match_scope TEXT,
  ADD COLUMN IF NOT EXISTS code_similarity NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS report_similarity NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS analysis_json JSONB;

ALTER TABLE project_similarity_matches
  DROP CONSTRAINT IF EXISTS project_similarity_matches_source_type_check;

ALTER TABLE project_similarity_matches
  ADD CONSTRAINT project_similarity_matches_source_type_check
    CHECK (source_type IN ('college_project', 'online_reference', 'inside_college', 'outside_college', 'worldwide'));

ALTER TABLE project_similarity_matches
  ADD COLUMN IF NOT EXISTS code_similarity NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS report_similarity NUMERIC(5,2),
  ADD COLUMN IF NOT EXISTS feature_comparison JSONB,
  ADD COLUMN IF NOT EXISTS code_comparison JSONB;

COMMIT;
