
BEGIN;

CREATE TABLE IF NOT EXISTS project_similarity_checks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  report_storage_key TEXT NOT NULL,
  overall_similarity NUMERIC(5,2)
    CHECK (overall_similarity BETWEEN 0 AND 100),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'completed', 'failed')),
  submission_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS project_similarity_checks_project_idx
  ON project_similarity_checks(project_id, created_at DESC);

CREATE TABLE IF NOT EXISTS project_similarity_matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  check_id UUID NOT NULL REFERENCES project_similarity_checks(id)
    ON DELETE CASCADE,
  source_type TEXT NOT NULL
    CHECK (source_type IN ('college_project', 'online_reference')),
  source_project_id UUID REFERENCES projects(id) ON DELETE SET NULL,
  external_reference_id UUID REFERENCES external_project_references(id)
    ON DELETE SET NULL,
  source_title TEXT NOT NULL,
  source_url TEXT,
  similarity_percentage NUMERIC(5,2) NOT NULL
    CHECK (similarity_percentage BETWEEN 0 AND 100),
  matched_excerpt TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS project_similarity_matches_check_idx
  ON project_similarity_matches(check_id);

COMMIT;
