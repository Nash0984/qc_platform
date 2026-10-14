-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Marks a risk-screen settings row as an emergency switch-off: made active at once by one QC Director with a reason, instead of the usual proposal and approval by two people.
-- @module db/038_screen_emergency_off
-- @see docs/RISK_SCREEN_DESIGN.md; gate HG-10
-- @remarks
-- Data handled: one true/false flag per settings row; no case or personal data.
-- Access: set only by ScreenSettingsService.emergencyOff (QC Director, fresh second factor); the append-only trigger from 032 still refuses edits and deletes.
ALTER TABLE screen_settings ADD COLUMN IF NOT EXISTS emergency BOOLEAN NOT NULL DEFAULT false;
-- An emergency row can only ever turn the screen off.
ALTER TABLE screen_settings DROP CONSTRAINT IF EXISTS screen_settings_emergency_off_only;
ALTER TABLE screen_settings ADD CONSTRAINT screen_settings_emergency_off_only CHECK (NOT emergency OR enabled = false);
