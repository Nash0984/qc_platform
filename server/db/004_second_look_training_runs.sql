-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Records agency-local Extra check list training requests and aggregate outcomes.
-- @module db/004_second_look_training_runs
-- @remarks
-- Data handled: aggregate counts, split years, model card and evidence references only; never case identifiers or feature rows.
-- Access: the training service checks agency-scoped read/train permissions.

CREATE TABLE second_look_training_runs (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL CHECK (status IN ('candidate', 'no_result', 'evidence_failed')),
  candidate_file TEXT,
  candidate_sha256 TEXT CHECK (
    candidate_sha256 IS NULL OR candidate_sha256 ~ '^[0-9a-f]{64}$'
  ),
  evidence_id TEXT REFERENCES second_look_evidence(id),
  evidence_passed BOOLEAN,
  training JSONB NOT NULL,
  validation JSONB NOT NULL,
  evaluation JSONB NOT NULL,
  skipped JSONB NOT NULL,
  no_result_reason TEXT,
  model_card JSONB,
  evidence_failure TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (status = 'no_result' AND candidate_file IS NULL AND candidate_sha256 IS NULL)
    OR
    (status IN ('candidate', 'evidence_failed')
      AND candidate_file ~ '^learned_[a-z0-9_]+\.csv$'
      AND candidate_sha256 IS NOT NULL)
  )
);
CREATE INDEX second_look_training_runs_agency
  ON second_look_training_runs (agency_id, created_at DESC);
CREATE INDEX second_look_training_runs_candidate
  ON second_look_training_runs (agency_id, candidate_file)
  WHERE candidate_file IS NOT NULL;

CREATE TRIGGER second_look_training_runs_no_change
  BEFORE UPDATE OR DELETE ON second_look_training_runs
  FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
CREATE TRIGGER second_look_training_runs_no_truncate
  BEFORE TRUNCATE ON second_look_training_runs
  FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();
