-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the whole-file risk-screen tables: screen_runs (one row per pass over a month's file), screen_worklist (the supervisor's list: flagged cases plus a blind random comparison group) and screen_dispositions (what the supervisor decided for each case on the list). All three are append-only.
-- @module db/030_screen_runs
-- @see docs/RISK_SCREEN_DESIGN.md (Human control); 7 CFR 275.11 to 275.12
-- @remarks
-- Data handled: case ids, rule numbers, counts, the random seed used to draw the comparison group, and a supervisor's free-text reason when a flagged case was not reviewed; no names, addresses or figures.
-- Access: enforced by the service; triggers block edits, deletes and TRUNCATE. Nothing here refers to the QC sample tables: the comparison group is drawn from the screen's own results and never decides which cases are sampled.
CREATE TABLE IF NOT EXISTS screen_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10')),
  roles TEXT NOT NULL,
  -- The seed that fixed the comparison draw, so the draw can be reproduced and checked.
  comparison_seed TEXT NOT NULL,
  n_cases INT NOT NULL CHECK (n_cases >= 0),
  n_flagged INT NOT NULL CHECK (n_flagged >= 0),
  n_not_flagged INT NOT NULL CHECK (n_not_flagged >= 0),
  n_unavailable INT NOT NULL CHECK (n_unavailable >= 0),
  n_comparison INT NOT NULL CHECK (n_comparison >= 0),
  run_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (n_flagged + n_not_flagged + n_unavailable = n_cases)
);
CREATE INDEX IF NOT EXISTS screen_runs_month ON screen_runs (tenant_id, sample_month, created_at);

CREATE TABLE IF NOT EXISTS screen_worklist (
  run_id TEXT NOT NULL REFERENCES screen_runs(id),
  prediction_id TEXT NOT NULL REFERENCES screen_predictions(id),
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  -- Where the case sits on the supervisor's list. Position says nothing about risk: the list is in a seeded random order.
  position INT NOT NULL CHECK (position >= 1),
  -- Why the case is on the list. Hidden from the person working the list until they record a decision.
  arm TEXT NOT NULL CHECK (arm IN ('flagged','comparison')),
  PRIMARY KEY (run_id, prediction_id),
  UNIQUE (run_id, position)
);
CREATE INDEX IF NOT EXISTS screen_worklist_case ON screen_worklist (tenant_id, case_id);
CREATE INDEX IF NOT EXISTS screen_worklist_prediction ON screen_worklist (prediction_id);

CREATE TABLE IF NOT EXISTS screen_dispositions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  disposition TEXT NOT NULL CHECK (disposition IN ('reviewed_no_issue','reviewed_corrected','not_reviewed')),
  reason TEXT,
  decided_by TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, prediction_id) REFERENCES screen_worklist (run_id, prediction_id),
  -- A case that was not reviewed must say why.
  CHECK (disposition <> 'not_reviewed' OR (reason IS NOT NULL AND length(btrim(reason)) >= 10))
);
CREATE INDEX IF NOT EXISTS screen_dispositions_item ON screen_dispositions (run_id, prediction_id, decided_at);

CREATE OR REPLACE FUNCTION screen_runs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: run the screen again or record a new decision instead', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS screen_runs_no_change ON screen_runs;
CREATE TRIGGER screen_runs_no_change BEFORE UPDATE OR DELETE ON screen_runs FOR EACH ROW EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_runs_no_truncate ON screen_runs;
CREATE TRIGGER screen_runs_no_truncate BEFORE TRUNCATE ON screen_runs FOR EACH STATEMENT EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_worklist_no_change ON screen_worklist;
CREATE TRIGGER screen_worklist_no_change BEFORE UPDATE OR DELETE ON screen_worklist FOR EACH ROW EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_worklist_no_truncate ON screen_worklist;
CREATE TRIGGER screen_worklist_no_truncate BEFORE TRUNCATE ON screen_worklist FOR EACH STATEMENT EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_dispositions_no_change ON screen_dispositions;
CREATE TRIGGER screen_dispositions_no_change BEFORE UPDATE OR DELETE ON screen_dispositions FOR EACH ROW EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_dispositions_no_truncate ON screen_dispositions;
CREATE TRIGGER screen_dispositions_no_truncate BEFORE TRUNCATE ON screen_dispositions FOR EACH STATEMENT EXECUTE FUNCTION screen_runs_immutable();
