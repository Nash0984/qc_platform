-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Makes the one-open-proposal rule apply within an agency, so one agency or practice visitor cannot block another's rule change.
-- @module db/046_rule_changes_one_open_per_agency
-- @remarks
-- Data handled: none - replaces an index on proposed rule edits.
-- Access: qcp_owner at migration time.

DROP INDEX IF EXISTS rule_changes_one_open;
CREATE UNIQUE INDEX rule_changes_one_open
  ON rule_changes (agency_id, rule_key)
  WHERE status = 'proposed';
