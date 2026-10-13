-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds users.grade, the reviewer grade chosen from the list each state sets in configuration.
-- @module db/015_grades
-- @see DE-1.2 (docs/TEST_MAP.md)
-- @remarks
-- Data handled: a staff grade label only.
-- Access: enforced by caller; the supervisor sets grades for their own unit.
ALTER TABLE users ADD COLUMN IF NOT EXISTS grade TEXT;
