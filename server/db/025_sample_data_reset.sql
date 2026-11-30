-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Adds the two tables behind the nightly reset of sample data: the rows the sample case loader made, kept as the state to restore, and the time and result of the last reset.
-- @module db/025_sample_data_reset
-- @see docs/TRAINING_ENVIRONMENT.md
-- @remarks
-- Data handled: copies of the invented sample users, cases and related rows in a training or test database, including the sample sign-ins' password hashes. No real data. The tables stay empty in any deployment that never runs the sample case loader.
-- Access: qcp_app reads and adds rows for its bound agency. It cannot change or delete a recorded row, and it can change the reset state. The reporting and audit roles get no access.

CREATE TABLE sample_reset_rows (
  agency_id text NOT NULL,
  table_name text NOT NULL,
  row_key text NOT NULL,
  row_data jsonb NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, table_name, row_key)
);

CREATE TABLE sample_reset_state (
  agency_id text PRIMARY KEY,
  recorded_at timestamptz NOT NULL,
  last_reset_at timestamptz NOT NULL,
  resets integer NOT NULL DEFAULT 0 CHECK (resets >= 0),
  last_result jsonb NOT NULL DEFAULT '{}'::jsonb
);

ALTER TABLE sample_reset_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE sample_reset_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON sample_reset_rows
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT ON sample_reset_rows TO qcp_app;
REVOKE UPDATE, DELETE ON sample_reset_rows FROM qcp_app;
REVOKE ALL ON sample_reset_rows FROM qcp_reporting, qcp_audit_read;

ALTER TABLE sample_reset_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE sample_reset_state FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON sample_reset_state
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE ON sample_reset_state TO qcp_app;
REVOKE DELETE ON sample_reset_state FROM qcp_app;
REVOKE ALL ON sample_reset_state FROM qcp_reporting, qcp_audit_read;
