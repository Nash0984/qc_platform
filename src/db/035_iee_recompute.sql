-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the append-only record of the platform's independent recompute of every case in a loaded extract: one run row per run and one result row per case (match, variance, unavailable or error), so a run can be resumed and history is kept.
-- @module db/035_iee_recompute
-- @see docs/IEE_ADAPTERS_DESIGN.md (Independent recompute)
-- @remarks
-- Data handled: the keyed digest of the case number, whole-cent amounts (recomputed and agency-certified), and the names of facts that were unavailable; no names, case numbers or addresses.
-- Access: enforced by the service (iee:load to run, iee:read to read); triggers make both tables append-only.
CREATE TABLE IF NOT EXISTS iee_recompute_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  state_code TEXT NOT NULL CHECK (state_code ~ '^[A-Z]{2,10}$'),
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^[0-9]{4}-[0-9]{2}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases >= 0),
  run_by TEXT NOT NULL REFERENCES users(id),
  run_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS iee_recompute_runs_extract ON iee_recompute_runs (extract_id);

CREATE TABLE IF NOT EXISTS iee_recompute_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES iee_recompute_runs(id),
  case_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('match','variance','unavailable','error')),
  recomputed_cents INTEGER,
  agency_cents INTEGER,
  difference_cents INTEGER,
  -- Facts that were unavailable, or the reason the recompute failed.
  detail TEXT,
  UNIQUE (run_id, case_key)
);

DROP TRIGGER IF EXISTS iee_recompute_runs_no_change ON iee_recompute_runs;
CREATE TRIGGER iee_recompute_runs_no_change BEFORE UPDATE OR DELETE ON iee_recompute_runs FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_runs_no_truncate ON iee_recompute_runs;
CREATE TRIGGER iee_recompute_runs_no_truncate BEFORE TRUNCATE ON iee_recompute_runs FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_results_no_change ON iee_recompute_results;
CREATE TRIGGER iee_recompute_results_no_change BEFORE UPDATE OR DELETE ON iee_recompute_results FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_results_no_truncate ON iee_recompute_results;
CREATE TRIGGER iee_recompute_results_no_truncate BEFORE TRUNCATE ON iee_recompute_results FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
