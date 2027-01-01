-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Records when an account last had a wrong sign-in attempt, so the lock counts only attempts inside a time window (IRS Publication 1075 AC-7).
-- @module db/036_sign_in_failure_window
-- @remarks Data handled: one timestamp per account; no personal data is added.
-- Access: trusted database migration; the app role keeps its existing rights on users.

ALTER TABLE users ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ;
