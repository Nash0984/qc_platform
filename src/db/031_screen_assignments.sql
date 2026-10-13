-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates screen_assignments: who a supervisor gave each case on a risk-screen work list to. Append-only; the newest row for a case is the current assignment.
-- @module db/031_screen_assignments
-- @see docs/RISK_SCREEN_DESIGN.md (Human control)
-- @remarks
-- Data handled: run and prediction ids and two user ids (the assignee and the supervisor who assigned); no case details.
-- Access: enforced by the service (screen:work plus case:assign to assign; the assignee must report to the assigning supervisor); triggers block edits, deletes and TRUNCATE.
CREATE TABLE IF NOT EXISTS screen_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  assigned_to TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, prediction_id) REFERENCES screen_worklist (run_id, prediction_id)
);
CREATE INDEX IF NOT EXISTS screen_assignments_item ON screen_assignments (run_id, prediction_id, assigned_at);
CREATE INDEX IF NOT EXISTS screen_assignments_person ON screen_assignments (assigned_to, run_id);
DROP TRIGGER IF EXISTS screen_assignments_no_change ON screen_assignments;
CREATE TRIGGER screen_assignments_no_change BEFORE UPDATE OR DELETE ON screen_assignments FOR EACH ROW EXECUTE FUNCTION screen_runs_immutable();
DROP TRIGGER IF EXISTS screen_assignments_no_truncate ON screen_assignments;
CREATE TRIGGER screen_assignments_no_truncate BEFORE TRUNCATE ON screen_assignments FOR EACH STATEMENT EXECUTE FUNCTION screen_runs_immutable();
