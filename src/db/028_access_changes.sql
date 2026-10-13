-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates access_changes: State-made changes to what a role may do, each versioned, effective-dated, with a reason, a legal or operational basis, and three sign-offs.
-- @module db/028_access_changes
-- @see docs/ROLE_MODEL.md (Changing who sees what)
-- @remarks
-- Data handled: user ids, role names, permission names and free-text reasons. No case or personal data.
-- Access: enforced by caller (access:propose, access:approve, policy:concur); the legal floor is checked in code before any row is written.
CREATE TABLE IF NOT EXISTS access_changes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Assigned when the change becomes active; a rollback is a new change with a later version.
  version INTEGER,
  changes TEXT NOT NULL,
  reason TEXT NOT NULL,
  basis_kind TEXT NOT NULL CHECK (basis_kind IN ('legal','operational')),
  basis_text TEXT NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','scheduled','active','rejected','withdrawn','superseded')),
  rollback_of TEXT REFERENCES access_changes(id),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by TEXT REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  concurred_by TEXT REFERENCES users(id),
  concurred_at TIMESTAMPTZ,
  rejected_by TEXT REFERENCES users(id),
  rejected_at TIMESTAMPTZ,
  decision_note TEXT,
  activated_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS access_changes_version ON access_changes (tenant_id, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_status ON access_changes (tenant_id, status);
CREATE INDEX IF NOT EXISTS access_changes_proposed_by ON access_changes (proposed_by);
CREATE INDEX IF NOT EXISTS access_changes_approved_by ON access_changes (approved_by) WHERE approved_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_concurred_by ON access_changes (concurred_by) WHERE concurred_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rejected_by ON access_changes (rejected_by) WHERE rejected_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rollback_of ON access_changes (rollback_of) WHERE rollback_of IS NOT NULL;
