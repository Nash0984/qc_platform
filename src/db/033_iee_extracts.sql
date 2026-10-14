-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the append-only store for extracts read from a State's eligibility system (IEE): one row per loaded extract with file digests and mapping version, the reasons rows were rejected (never the row contents), and one canonical case per row set.
-- @module db/033_iee_extracts
-- @see docs/IEE_ADAPTERS_DESIGN.md (Extract store and reproducibility)
-- @remarks
-- Data handled: canonical case facts (household size, amounts in whole cents, yes/no facts, member age in years) keyed by a keyed digest of the case number; no names, case numbers, addresses, dates of birth or identifiers; rejects keep a reason and a line number only.
-- Access: enforced by the service (iee:load to record an extract, iee:read to read one); triggers make every table append-only.
CREATE TABLE IF NOT EXISTS iee_extracts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  source_label TEXT NOT NULL CHECK (length(btrim(source_label)) > 0),
  mapping_id TEXT NOT NULL,
  mapping_version INTEGER NOT NULL CHECK (mapping_version > 0),
  -- One digest over every input file, so loading the same bytes twice is recognised and not repeated.
  files_sha256 TEXT NOT NULL CHECK (files_sha256 ~ '^[0-9a-f]{64}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases >= 0),
  n_rejects INTEGER NOT NULL CHECK (n_rejects >= 0),
  loaded_by TEXT NOT NULL REFERENCES users(id),
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, source_label, files_sha256)
);
CREATE INDEX IF NOT EXISTS iee_extracts_loaded_by ON iee_extracts (loaded_by);

CREATE TABLE IF NOT EXISTS iee_rejects (
  id TEXT PRIMARY KEY,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  source TEXT NOT NULL,
  line_no INTEGER,
  reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS iee_rejects_extract ON iee_rejects (extract_id);

CREATE TABLE IF NOT EXISTS iee_cases (
  id TEXT PRIMARY KEY,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  tenant_id TEXT NOT NULL,
  case_key TEXT NOT NULL,
  canonical TEXT NOT NULL,
  UNIQUE (extract_id, case_key)
);
CREATE INDEX IF NOT EXISTS iee_cases_key ON iee_cases (tenant_id, case_key);

CREATE OR REPLACE FUNCTION iee_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: load the extract again to record a new one', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS iee_extracts_no_change ON iee_extracts;
CREATE TRIGGER iee_extracts_no_change BEFORE UPDATE OR DELETE ON iee_extracts FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_extracts_no_truncate ON iee_extracts;
CREATE TRIGGER iee_extracts_no_truncate BEFORE TRUNCATE ON iee_extracts FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_rejects_no_change ON iee_rejects;
CREATE TRIGGER iee_rejects_no_change BEFORE UPDATE OR DELETE ON iee_rejects FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_rejects_no_truncate ON iee_rejects;
CREATE TRIGGER iee_rejects_no_truncate BEFORE TRUNCATE ON iee_rejects FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_cases_no_change ON iee_cases;
CREATE TRIGGER iee_cases_no_change BEFORE UPDATE OR DELETE ON iee_cases FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_cases_no_truncate ON iee_cases;
CREATE TRIGGER iee_cases_no_truncate BEFORE TRUNCATE ON iee_cases FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
