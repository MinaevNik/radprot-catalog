ALTER TABLE experiment_requests
  ADD COLUMN revision INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN moderated_by TEXT,
  ADD COLUMN moderated_at TIMESTAMPTZ,
  ADD CONSTRAINT experiment_requests_status_check
    CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')) NOT VALID;

ALTER TABLE experiments
  ADD COLUMN request_id BIGINT REFERENCES experiment_requests(id),
  ADD CONSTRAINT experiments_request_id_key UNIQUE (request_id);

ALTER TABLE ai_reviews ADD COLUMN submission_revision INTEGER;
CREATE INDEX ai_reviews_request_revision_idx
  ON ai_reviews (experiment_request_id, submission_revision);
