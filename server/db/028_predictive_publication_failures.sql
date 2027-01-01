-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Keeps failed training publications reviewable without a verified candidate.
-- @module db/028_predictive_publication_failures
-- @remarks Data handled: aggregate training status only. No seed records.
-- Access: existing agency-scoped training service; append-only run protections remain.

-- A failed publication has no verified candidate. Keep the failed attempt
-- reviewable without weakening the filename/digest requirement for candidates.
ALTER TABLE second_look_training_runs DROP CONSTRAINT second_look_training_runs_check;
ALTER TABLE second_look_training_runs ADD CONSTRAINT second_look_training_runs_candidate_result
  CHECK (
    (status = 'no_result' AND candidate_file IS NULL AND candidate_sha256 IS NULL)
    OR
    (status = 'evidence_failed' AND candidate_file IS NULL AND candidate_sha256 IS NULL
      AND evidence_id IS NULL AND evidence_passed IS NULL
      AND no_result_reason IS NOT NULL AND length(btrim(no_result_reason)) > 0)
    OR
    (status IN ('candidate', 'evidence_failed') AND candidate_file IS NOT NULL
      AND candidate_file ~ '^learned_[a-z0-9_]+\.csv$' AND candidate_sha256 IS NOT NULL)
  );
