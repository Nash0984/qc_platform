-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds users.supervisor_id so each QC reviewer reports to exactly one supervisor, and blocks a user from supervising themselves.
-- @module db/009_reviewer_supervisor
-- @remarks
-- Data handled: user ids only (reporting line); no personal data beyond what users already holds.
-- Access: enforced by caller; supervisors manage only their own unit.
ALTER TABLE users ADD COLUMN IF NOT EXISTS supervisor_id TEXT REFERENCES users(id);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_not_own_supervisor;
ALTER TABLE users ADD CONSTRAINT users_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id);
CREATE INDEX IF NOT EXISTS users_supervisor_idx ON users (tenant_id, supervisor_id);
