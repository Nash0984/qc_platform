-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

ALTER TABLE public_glossary_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON public_glossary_versions
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());

ALTER TABLE public_glossary_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON public_glossary_events
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
