-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates operations records: the deployment marker, security and recovery evidence, releases and rollbacks, and agreed service targets. All four tables are append-only.
-- @module db/018_operations
-- @see DE-6.5, DE-6.7, DE-6.8, DE-10.1 to DE-10.5
-- @remarks
-- Data handled: none - operational records and report references only.
-- Access: enforced by caller; triggers refuse UPDATE and DELETE for every writer.
CREATE TABLE IF NOT EXISTS deployment_marker (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  environment TEXT NOT NULL CHECK (environment IN ('production','test','training')),
  tenant_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('dependency_scan','code_scan','pen_test','restore_test','incident_drill','tls_scan','encryption_check')),
  performed_on DATE NOT NULL,
  performed_by TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('pass','fail','findings')),
  findings_open INTEGER CHECK (findings_open IS NULL OR findings_open >= 0),
  oldest_open_finding DATE,
  restore_minutes INTEGER CHECK (restore_minutes IS NULL OR restore_minutes >= 0),
  notify_minutes INTEGER CHECK (notify_minutes IS NULL OR notify_minutes >= 0),
  report_ref TEXT NOT NULL,
  summary TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_releases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('release','rollback')),
  version TEXT NOT NULL,
  from_environment TEXT CHECK (from_environment IN ('test','training')),
  rolled_back_to TEXT,
  approved_by TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  notes TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((action = 'release' AND from_environment IS NOT NULL) OR (action = 'rollback' AND rolled_back_to IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS ops_targets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (name IN ('availability_pct','backup_interval_hours','rpo_minutes','rto_minutes','scan_fix_days','pen_test_interval_days','incident_notify_hours')),
  value NUMERIC NOT NULL CHECK (value > 0),
  agreement_ref TEXT NOT NULL,
  agreed_on DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION ops_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'operations records cannot be changed or removed; record a new one' USING ERRCODE = 'check_violation'; END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['deployment_marker','ops_evidence','ops_releases','ops_targets'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_append_only ON %I', t, t);
    EXECUTE format('CREATE TRIGGER %I_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ops_append_only()', t, t);
  END LOOP;
END $$;
