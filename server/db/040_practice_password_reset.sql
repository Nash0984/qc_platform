-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds one-time email recovery challenges for practice-account passwords.
-- @module db/040_practice_password_reset
-- @remarks Data handled: keyed email identifiers, user references and hashed reset tokens; no plaintext email is added.
-- Access: agency-isolated recovery state; challenges are single-use and expire.

CREATE TABLE practice_password_reset_challenges (
  agency_id text NOT NULL,
  email_key text NOT NULL CHECK (email_key ~ '^[0-9a-f]{64}$'),
  user_id text REFERENCES users(id) ON DELETE SET NULL,
  token_hash text NOT NULL UNIQUE CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  PRIMARY KEY (agency_id, email_key)
);

ALTER TABLE practice_password_reset_challenges ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON practice_password_reset_challenges
  FOR ALL TO qcp_app
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE ON practice_password_reset_challenges TO qcp_app;
