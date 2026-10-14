-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Marks a second-look settings row as an emergency switch-off: made active at once by one QC Director with a reason, instead of the usual proposal and approval by two people.
-- @module db/038_second_look_emergency_off
-- @see docs/SECOND_LOOK_DESIGN.md; gate HG-10
-- @remarks
-- Data handled: one true/false flag per settings row; no case or personal data.
-- Access: set only by SecondLookSettingsService.emergencyOff (QC Director, fresh second factor); the append-only trigger from 032 still refuses edits and deletes.
ALTER TABLE second_look_settings ADD COLUMN IF NOT EXISTS emergency BOOLEAN NOT NULL DEFAULT false;
-- An emergency row can only ever turn the screen off.
ALTER TABLE second_look_settings DROP CONSTRAINT IF EXISTS second_look_settings_emergency_off_only;
ALTER TABLE second_look_settings ADD CONSTRAINT second_look_settings_emergency_off_only CHECK (NOT emergency OR enabled = false);
