-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

CREATE TABLE agency_branding_overrides (
  agency_id text PRIMARY KEY,
  agency_name text,
  product_name text,
  accent text,
  legal_footer text,
  help_phone text,
  help_email text,
  language_access_notice text,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE agency_branding_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_branding_overrides FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON agency_branding_overrides
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE, DELETE ON agency_branding_overrides TO qcp_app;
REVOKE ALL ON agency_branding_overrides FROM qcp_reporting, qcp_audit_read;

CREATE TABLE agency_module_settings (
  agency_id text NOT NULL,
  module_id text NOT NULL CHECK (module_id IN ('policy-chat', 'call-center')),
  enabled boolean NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, module_id)
);

ALTER TABLE agency_module_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE agency_module_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON agency_module_settings
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE, DELETE ON agency_module_settings TO qcp_app;
REVOKE ALL ON agency_module_settings FROM qcp_reporting, qcp_audit_read;
