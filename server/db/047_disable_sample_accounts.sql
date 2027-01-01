-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Turns off the old sample accounts, whose password was once public.
-- @module db/047_disable_sample_accounts
-- @remarks
-- Data handled: sample accounts with an @example.invalid address: status, password hash and open sessions. No row is deleted.
-- Access: qcp_owner at migration time.

UPDATE sessions SET revoked_at = now()
  WHERE revoked_at IS NULL AND user_id IN (
    SELECT id FROM users WHERE lower(email) LIKE '%@example.invalid'
  );
UPDATE users SET status = 'disabled', password_hash = NULL
  WHERE lower(email) LIKE '%@example.invalid';
