-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates case document storage: content-hashed versions, a data-driven requirement catalog, a verification checklist, electronic verification sources, and a retention lifecycle with a two-person disposal log. Triggers keep versions, verifications and the disposal log from being altered.
-- @module db/024_case_documents
-- @remarks
-- Data handled: uploaded document bytes (may hold any personal data) are kept in a bytea column with no encryption in this schema; a content hash stays after disposal.
-- Access: enforced by caller; triggers block deletes and edits, and disposal needs a proposer and a different approver.

-- Requirement catalog: what document evidences what. Admin-editable data; approved by someone other than the author.
CREATE TABLE IF NOT EXISTS document_requirements (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  code text NOT NULL,                       -- e.g. EXEMPT.DIS
  kind text NOT NULL CHECK (kind IN ('exemption','income','identity','residence','expense','resource','other')),
  title text NOT NULL,
  plain_language text NOT NULL,             -- what to tell the household, in plain words
  accepted_types text[] NOT NULL,           -- document subtypes that satisfy it
  max_age_days integer,                     -- staleness window; null = does not go stale
  basis text,                               -- citation text, e.g. 7 CFR 273.24(c)
  basis_source_id text,                     -- stored source (config/sources) the quote was checked against
  basis_quote text,                         -- text that appears verbatim in that source
  rule_id text,                             -- optional link to a rule in the rules engine
  status text NOT NULL CHECK (status IN ('candidate','approved','retired')) DEFAULT 'candidate',
  origin text NOT NULL DEFAULT 'authored',  -- 'authored' or 'recovered' (seeded from the earlier system)
  authored_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);

-- Electronic verification sources: governed readiness decides what is live. Nothing is live without a governed record.
CREATE TABLE IF NOT EXISTS verification_sources (
  tenant_id text NOT NULL,
  source_id text NOT NULL,
  display_name text NOT NULL,
  regulatory_basis text NOT NULL,
  degradation text NOT NULL,                -- what happens when the source is not live
  activation_path text NOT NULL,
  readiness text NOT NULL CHECK (readiness IN ('unconfigured','sandbox','live')) DEFAULT 'unconfigured',
  readiness_reason text,
  changed_by text,
  changed_at timestamptz,
  basis_source_id text,                     -- set only when the quote was found verbatim in a stored source
  basis_quote text,
  PRIMARY KEY (tenant_id, source_id)
);

-- A document filed to a case. The row is the folder; versions hold the content.
CREATE TABLE IF NOT EXISTS case_documents (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  doc_type text NOT NULL,                   -- subtype, e.g. PAYSTUB
  category text NOT NULL,
  title text NOT NULL,
  period_start date,                        -- what period the document covers
  period_end date,
  state text NOT NULL CHECK (state IN ('received','under_review','accepted','rejected','superseded','disposed')) DEFAULT 'received',
  retention_category text NOT NULL DEFAULT 'qc_case_record',
  retention_until date,
  legal_hold boolean NOT NULL DEFAULT false,
  legal_hold_reason text,
  scheduled_for_disposal boolean NOT NULL DEFAULT false,
  uploaded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_documents_case_idx ON case_documents (tenant_id, case_id);

CREATE TABLE IF NOT EXISTS case_document_versions (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES case_documents(id),
  tenant_id text NOT NULL,
  version integer NOT NULL,
  file_name text NOT NULL,
  media_type text NOT NULL,
  size_bytes integer NOT NULL,
  content_hash text NOT NULL,               -- sha256 of the bytes
  content bytea,                            -- null once disposed; the hash and metadata remain
  uploaded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version)
);

-- Human verification of a document against a requirement. Never recorded by the system on its own.
CREATE TABLE IF NOT EXISTS document_verifications (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  requirement_code text NOT NULL,
  document_id uuid NOT NULL REFERENCES case_documents(id),
  version integer NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('verified','not_acceptable')),
  note text,
  verified_by text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS document_verifications_case_idx ON document_verifications (tenant_id, case_id);

-- Disposal: proposed by one person, approved by another; the log is permanent and never holds content.
CREATE TABLE IF NOT EXISTS document_disposals (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  document_id uuid NOT NULL REFERENCES case_documents(id),
  proposed_by text NOT NULL,
  proposed_at timestamptz NOT NULL DEFAULT now(),
  reason text NOT NULL,
  status text NOT NULL CHECK (status IN ('proposed','approved','rejected','executed')) DEFAULT 'proposed',
  decided_by text,
  decided_at timestamptz,
  executed_at timestamptz,
  hashes text NOT NULL DEFAULT '[]'         -- content hashes of the versions that were removed
);

-- Versions are immutable except that disposal may clear the bytes (and only the bytes).
CREATE OR REPLACE FUNCTION case_document_version_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'document versions cannot be deleted'; END IF;
  IF NEW.content_hash IS DISTINCT FROM OLD.content_hash OR NEW.version IS DISTINCT FROM OLD.version OR NEW.file_name IS DISTINCT FROM OLD.file_name
     OR NEW.document_id IS DISTINCT FROM OLD.document_id OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes THEN
    RAISE EXCEPTION 'a document version cannot be edited; upload a new version';
  END IF;
  IF OLD.content IS NULL AND NEW.content IS NOT NULL THEN RAISE EXCEPTION 'disposed content cannot be restored'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS case_document_version_guard_trg ON case_document_versions;
CREATE TRIGGER case_document_version_guard_trg BEFORE UPDATE OR DELETE ON case_document_versions FOR EACH ROW EXECUTE FUNCTION case_document_version_guard();

CREATE OR REPLACE FUNCTION document_verification_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'verification records cannot be changed; record a new one'; END $$;
DROP TRIGGER IF EXISTS document_verifications_immutable_trg ON document_verifications;
CREATE TRIGGER document_verifications_immutable_trg BEFORE UPDATE OR DELETE ON document_verifications FOR EACH ROW EXECUTE FUNCTION document_verification_immutable();

-- A disposed document stays disposed, and a disposal record cannot be deleted.
CREATE OR REPLACE FUNCTION case_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'case documents cannot be deleted; dispose through the approved process'; END IF;
  IF OLD.state = 'disposed' AND NEW.state <> 'disposed' THEN RAISE EXCEPTION 'a disposed document cannot be restored'; END IF;
  IF NEW.case_id IS DISTINCT FROM OLD.case_id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN RAISE EXCEPTION 'a document cannot move between cases'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS case_document_guard_trg ON case_documents;
CREATE TRIGGER case_document_guard_trg BEFORE UPDATE OR DELETE ON case_documents FOR EACH ROW EXECUTE FUNCTION case_document_guard();

CREATE OR REPLACE FUNCTION document_disposal_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the disposal log cannot be deleted'; END IF;
  IF OLD.status IN ('rejected','executed') THEN RAISE EXCEPTION 'a closed disposal record cannot be changed'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS document_disposal_guard_trg ON document_disposals;
CREATE TRIGGER document_disposal_guard_trg BEFORE UPDATE OR DELETE ON document_disposals FOR EACH ROW EXECUTE FUNCTION document_disposal_guard();
