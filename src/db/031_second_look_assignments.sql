-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates second_look_assignments: who a supervisor gave each case on a second-look work list to. Append-only; the newest row for a case is the current assignment.
-- @module db/031_second_look_assignments
-- @see docs/SECOND_LOOK_DESIGN.md (Human control)
-- @remarks
-- Data handled: run and prediction ids and two user ids (the assignee and the supervisor who assigned); no case details.
-- Access: enforced by the service (second_look:work plus case:assign to assign; the assignee must report to the assigning supervisor); triggers block edits, deletes and TRUNCATE.
CREATE TABLE IF NOT EXISTS second_look_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  assigned_to TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, prediction_id) REFERENCES second_look_worklist (run_id, prediction_id)
);
CREATE INDEX IF NOT EXISTS second_look_assignments_item ON second_look_assignments (run_id, prediction_id, assigned_at);
CREATE INDEX IF NOT EXISTS second_look_assignments_person ON second_look_assignments (assigned_to, run_id);
DROP TRIGGER IF EXISTS second_look_assignments_no_change ON second_look_assignments;
CREATE TRIGGER second_look_assignments_no_change BEFORE UPDATE OR DELETE ON second_look_assignments FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_assignments_no_truncate ON second_look_assignments;
CREATE TRIGGER second_look_assignments_no_truncate BEFORE TRUNCATE ON second_look_assignments FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();
