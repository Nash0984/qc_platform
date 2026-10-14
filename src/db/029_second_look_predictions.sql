-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates second_look_predictions: one append-only row for every time the second-look list looked at a case, with the model, list digest, result, matched rules, missing inputs and the feature values used.
-- @module db/029_second_look_predictions
-- @see docs/SECOND_LOOK_DESIGN.md (Prediction record); docs/NORTH_STAR_TECHNICAL.md sections 5 and 7
-- @remarks
-- Data handled: case id, model identity, rule numbers and numeric feature values (dollars and counts); no names, addresses or other identifiers.
-- Access: enforced by caller; triggers block edits, deletes and TRUNCATE, so a score can be re-run but never changed. The screen never writes to the sample tables.
CREATE TABLE IF NOT EXISTS second_look_predictions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  -- Which kind of look this was: a case already drawn for the QC sample, or a pass over the whole monthly file.
  run_kind TEXT NOT NULL CHECK (run_kind IN ('sampled_case','file_run')),
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10')),
  roles TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('flagged','not_flagged','unavailable')),
  unavailable_reason TEXT,
  fired_ranks TEXT NOT NULL DEFAULT '[]',
  needs TEXT NOT NULL DEFAULT '[]',
  features TEXT NOT NULL DEFAULT '{}',
  -- Always the public-data prior until a back-test on this State's own cases passes (slice 6).
  provenance TEXT NOT NULL DEFAULT 'unvalidated_prior' CHECK (provenance IN ('unvalidated_prior','validated')),
  run_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((result = 'unavailable') = (unavailable_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS second_look_predictions_case ON second_look_predictions (tenant_id, case_id, created_at);
CREATE INDEX IF NOT EXISTS second_look_predictions_month ON second_look_predictions (tenant_id, sample_month, result);

CREATE OR REPLACE FUNCTION second_look_predictions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'second_look_predictions is append-only: re-run the screen to record a new result';
END $$;
DROP TRIGGER IF EXISTS second_look_predictions_no_change ON second_look_predictions;
CREATE TRIGGER second_look_predictions_no_change BEFORE UPDATE OR DELETE ON second_look_predictions FOR EACH ROW EXECUTE FUNCTION second_look_predictions_immutable();
DROP TRIGGER IF EXISTS second_look_predictions_no_truncate ON second_look_predictions;
CREATE TRIGGER second_look_predictions_no_truncate BEFORE TRUNCATE ON second_look_predictions FOR EACH STATEMENT EXECUTE FUNCTION second_look_predictions_immutable();
