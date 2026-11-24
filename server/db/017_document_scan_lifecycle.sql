-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

ALTER TABLE case_document_versions
  ADD COLUMN scan_status text NOT NULL DEFAULT 'quarantined'
    CHECK (scan_status IN ('quarantined','pending','clean','infected','unavailable','failed')),
  ADD COLUMN scan_provider text,
  ADD COLUMN scan_reference text,
  ADD COLUMN scan_completed_at timestamptz,
  ADD CONSTRAINT case_document_scan_clean_evidence CHECK (
    (scan_status = 'clean' AND scan_provider IS NOT NULL
      AND scan_completed_at IS NOT NULL AND malware_scanned_at IS NOT NULL)
    OR
    (scan_status <> 'clean' AND malware_scanned_at IS NULL)
  );

-- The former upload path wrote malware_scanned_at only after the configured
-- ClamAV scan returned an explicit clean result.
UPDATE case_document_versions
   SET scan_status='clean',
       scan_provider='clamav',
       scan_completed_at=malware_scanned_at
 WHERE malware_scanned_at IS NOT NULL;

ALTER TABLE mailroom_originals DISABLE TRIGGER mailroom_original_guard;
ALTER TABLE mailroom_originals
  ADD COLUMN malware_scan_status text NOT NULL DEFAULT 'quarantined'
    CHECK (malware_scan_status IN ('quarantined','clean','infected','unavailable','failed')),
  ADD COLUMN malware_scan_provider text,
  ADD COLUMN malware_scan_completed_at timestamptz,
  ADD CONSTRAINT mailroom_original_clean_evidence CHECK (
    malware_scan_status <> 'clean'
    OR (malware_scan_provider IS NOT NULL AND malware_scan_completed_at IS NOT NULL)
  );
UPDATE mailroom_originals
   SET malware_scan_status='clean',
       malware_scan_provider='clamav',
       malware_scan_completed_at=received_at;
ALTER TABLE mailroom_originals ENABLE TRIGGER mailroom_original_guard;

CREATE TABLE document_scan_jobs (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  document_id uuid NOT NULL,
  version integer NOT NULL,
  provider_id text NOT NULL,
  provider_reference text NOT NULL,
  requirement_code text NOT NULL DEFAULT '',
  status text NOT NULL CHECK (status IN ('pending','clean','infected','failed')) DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  UNIQUE (agency_id, document_id, version),
  UNIQUE (agency_id, provider_id, provider_reference)
);
CREATE INDEX document_scan_jobs_due_idx
  ON document_scan_jobs (agency_id, next_attempt_at, submitted_at)
  WHERE status='pending';

ALTER TABLE document_scan_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_scan_jobs FORCE ROW LEVEL SECURITY;
CREATE POLICY qcp_tenant_isolation ON document_scan_jobs
  FOR ALL TO qcp_app, qcp_reporting, qcp_audit_read
  USING (agency_id = qcp_current_agency())
  WITH CHECK (agency_id = qcp_current_agency());
GRANT SELECT, INSERT, UPDATE, DELETE ON document_scan_jobs TO qcp_app;
REVOKE ALL ON document_scan_jobs FROM qcp_reporting, qcp_audit_read;
