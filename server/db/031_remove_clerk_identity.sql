-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Ends Clerk-bound sessions and removes retired provider-specific identity storage.
-- @module db/031_remove_clerk_identity
-- @remarks
-- Data handled: retired provider links and sessions only; user accounts, roles and audit records remain.
-- Access: trusted migration operator.

UPDATE sessions SET revoked_at=now()
WHERE clerk_session_id IS NOT NULL AND revoked_at IS NULL;

ALTER TABLE sessions DROP CONSTRAINT sessions_clerk_pair;
ALTER TABLE sessions
  DROP COLUMN clerk_session_id,
  DROP COLUMN clerk_issuer,
  DROP COLUMN clerk_subject,
  DROP COLUMN clerk_verified_until;
DROP TABLE clerk_identities;
