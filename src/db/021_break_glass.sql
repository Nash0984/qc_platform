-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates break_glass_requests for the local emergency administrator account, which is off by default and enabled only after two approvals from other people.
-- @module db/021_break_glass
-- @see DE-7.7 (docs/TEST_MAP.md)
-- @remarks
-- Data handled: user ids and a free-text reason.
-- Access: enforced by caller; two approvers other than the requester.
CREATE TABLE IF NOT EXISTS break_glass_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  approvals TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','enabled','expired','closed','cancelled')),
  enabled_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
