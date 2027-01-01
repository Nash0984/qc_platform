-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

CREATE TABLE agency_design_system (
  agency_id text PRIMARY KEY,
  design_system_id text NOT NULL
);

ALTER TABLE agency_design_system ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_agency ON agency_design_system TO qcp_app
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());

GRANT SELECT, INSERT, UPDATE ON agency_design_system TO qcp_app;
REVOKE ALL ON agency_design_system FROM qcp_reporting;
