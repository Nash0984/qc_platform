-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Stores element candidate outcomes with their parent training request and permits immutable element filenames.
-- @module db/027_predictive_model_scopes
-- @remarks Data handled: aggregate model evidence only. No case data or seed records.
-- Access: agency-scoped training and settings services.

ALTER TABLE second_look_training_runs
  ADD COLUMN elements JSONB NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(elements) = 'array');

ALTER TABLE second_look_settings DROP CONSTRAINT second_look_settings_element_file;
ALTER TABLE second_look_settings ADD CONSTRAINT second_look_settings_element_file
  CHECK (element_code IS NULL OR
    (list_file ~ ('^learned_el' || element_code || '(_[a-f0-9]{32})?\.csv$')
      AND roles = 'core,buffer'));
