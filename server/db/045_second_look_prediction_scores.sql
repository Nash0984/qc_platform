-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: MIT
--
-- @file Adds conformal error-probability bounds and expected-error-dollar vote scores to second-look predictions.
-- @module db/045_second_look_prediction_scores
-- @remarks
-- Data handled: aggregate case-level probability estimates, uncertainty bands, rule vote counts, and expected error dollars; no direct household identifiers.
-- Access: qcp_owner at migration time; second_look service writes and reads within agency scope.

ALTER TABLE second_look_predictions
  ADD COLUMN error_probability DOUBLE PRECISION
    CHECK (
      error_probability IS NULL
      OR (error_probability >= 0 AND error_probability <= 1)
    ),
  ADD COLUMN conformal_uncertainty TEXT
    CHECK (
      conformal_uncertainty IS NULL
      OR conformal_uncertainty IN (
        'confident_error',
        'confident_clean',
        'uncertain',
        'unavailable'
      )
    ),
  ADD COLUMN vote_count INTEGER
    CHECK (vote_count IS NULL OR vote_count >= 0),
  ADD COLUMN expected_error_dollars DOUBLE PRECISION
    CHECK (expected_error_dollars IS NULL OR expected_error_dollars >= 0);
