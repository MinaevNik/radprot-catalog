CREATE TABLE IF NOT EXISTS users (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'USER'
);

CREATE TABLE IF NOT EXISTS substances (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  class_id BIGINT,
  description TEXT
);

CREATE TABLE IF NOT EXISTS organisms (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS radiation_types (
  id BIGSERIAL PRIMARY KEY,
  radiation_name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS citations (
  id BIGSERIAL PRIMARY KEY,
  citation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS experiments (
  id BIGSERIAL PRIMARY KEY,
  substance_id BIGINT REFERENCES substances(id),
  organism_id BIGINT REFERENCES organisms(id),
  radiation_type_id BIGINT REFERENCES radiation_types(id),
  reference_id BIGINT REFERENCES citations(id),
  fid NUMERIC,
  ld50_mgkg NUMERIC,
  half_life_hours NUMERIC,
  clearance TEXT,
  protector_dose TEXT,
  composite_score NUMERIC,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS raw_radioprotectors (
  id BIGSERIAL PRIMARY KEY,
  substance TEXT,
  fid NUMERIC,
  ld50 NUMERIC,
  half_life NUMERIC,
  clearance TEXT,
  class TEXT,
  citation TEXT,
  organism TEXT,
  protector_dose TEXT,
  radiation TEXT
);

CREATE TABLE IF NOT EXISTS experiment_requests (
  id BIGSERIAL PRIMARY KEY,
  substance_name TEXT NOT NULL,
  organism_name TEXT NOT NULL,
  radiation_type TEXT NOT NULL,
  reference TEXT NOT NULL,
  fid NUMERIC,
  ld50_mgkg NUMERIC,
  half_life_hours NUMERIC,
  clearance TEXT,
  protector_dose TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id BIGINT,
  rejection_reason TEXT
);

CREATE TABLE IF NOT EXISTS ai_reviews (
  id BIGSERIAL PRIMARY KEY,
  experiment_request_id BIGINT NOT NULL REFERENCES experiment_requests(id) ON DELETE CASCADE,
  decision TEXT NOT NULL,
  confidence NUMERIC,
  summary TEXT,
  issues JSONB NOT NULL DEFAULT '[]'::jsonb,
  evidence JSONB NOT NULL DEFAULT '[]'::jsonb,
  model TEXT,
  raw_response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS experiments_substance_id_idx ON experiments(substance_id);
CREATE INDEX IF NOT EXISTS experiments_reference_id_idx ON experiments(reference_id);
CREATE INDEX IF NOT EXISTS experiment_requests_status_idx ON experiment_requests(status);
CREATE INDEX IF NOT EXISTS ai_reviews_request_id_idx ON ai_reviews(experiment_request_id);
