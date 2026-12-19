-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds the agency's saved minimum password length, which only the platform owner changes.
-- @module db/043_password_minimum_length
-- @remarks Data handled: one whole number per agency (6 to 64) and the id of the account that saved it; no password or personal data.
-- Access: agency-isolated; the application role reads and writes it, and the server lets only the software owner write.

CREATE TABLE agency_security_settings (
  agency_id text PRIMARY KEY,
  password_minimum_length integer NOT NULL
    CHECK (password_minimum_length BETWEEN 6 AND 64),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE agency_security_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_security_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON agency_security_settings
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE ON agency_security_settings TO qcp_app;
REVOKE ALL ON agency_security_settings FROM qcp_reporting, qcp_audit_read;
