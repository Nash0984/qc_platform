-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Adds a short lease per background job, so only one server runs a job at a time when the service runs on more than one server.
-- @module db/038_background_job_leases
-- @remarks Data handled: job names, a server run id and an expiry time; no personal data.
-- Access: qcp_app only, limited to the agency bound to its database login.

CREATE TABLE background_job_leases (
  agency_id text NOT NULL,
  job text NOT NULL CHECK (length(btrim(job)) BETWEEN 1 AND 100),
  held_by text NOT NULL,
  held_until timestamptz NOT NULL,
  PRIMARY KEY (agency_id, job)
);

ALTER TABLE background_job_leases ENABLE ROW LEVEL SECURITY;
ALTER TABLE background_job_leases FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON background_job_leases
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE, DELETE ON background_job_leases TO qcp_app;
REVOKE ALL ON background_job_leases FROM qcp_reporting, qcp_audit_read;
