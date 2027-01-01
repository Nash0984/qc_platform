-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds reproducibility fingerprints to agency-local training runs.
-- @module db/005_second_look_training_fingerprints
-- @remarks
-- Data handled: SHA-256 fingerprints of training inputs and code; legacy runs remain explicitly unfingerprinted.
-- Access: training service reads and writes these fields within its agency scope.

ALTER TABLE second_look_training_runs
  ADD COLUMN input_sha256 TEXT
    CHECK (input_sha256 IS NULL OR input_sha256 ~ '^[0-9a-f]{64}$'),
  ADD COLUMN training_code_sha256 TEXT
    CHECK (
      training_code_sha256 IS NULL OR training_code_sha256 ~ '^[0-9a-f]{64}$'
    ),
  ADD COLUMN scoring_code_sha256 TEXT
    CHECK (
      scoring_code_sha256 IS NULL OR scoring_code_sha256 ~ '^[0-9a-f]{64}$'
    );
