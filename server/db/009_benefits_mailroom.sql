-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
--
-- @file Benefits mail deliveries, immutable scanned sources, and their staff worklist.
-- @module db/009_benefits_mailroom
-- @remarks
-- Data handled: scan bytes, receipt evidence, and internal staff routing.
-- Access: mailroom service scopes all reads and mutations to the agency.

CREATE TABLE mailroom_batches (
  agency_id text NOT NULL,
  id uuid NOT NULL,
  delivery_key text NOT NULL,
  delivered_by text NOT NULL,
  manifest jsonb NOT NULL,
  manifest_hash text NOT NULL,
  intake_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, id),
  UNIQUE (agency_id, delivery_key)
);

CREATE TABLE mailroom_originals (
  agency_id text NOT NULL,
  batch_id uuid NOT NULL,
  file_key text NOT NULL,
  media_type text NOT NULL,
  scanned_at timestamptz NOT NULL,
  page_count integer NOT NULL CHECK (page_count > 0),
  content_hash text NOT NULL,
  content bytea NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, batch_id, file_key),
  FOREIGN KEY (agency_id, batch_id) REFERENCES mailroom_batches (agency_id, id)
);

CREATE FUNCTION mailroom_original_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Mailroom originals are immutable; save a rescan separately';
END $$;
CREATE TRIGGER mailroom_original_guard BEFORE UPDATE OR DELETE ON mailroom_originals
  FOR EACH ROW EXECUTE FUNCTION mailroom_original_immutable();
CREATE TRIGGER mailroom_manifest_guard BEFORE UPDATE OR DELETE ON mailroom_batches
  FOR EACH ROW EXECUTE FUNCTION mailroom_original_immutable();

CREATE TABLE mailroom_file_exceptions (
  agency_id text NOT NULL,
  batch_id uuid NOT NULL,
  file_key text NOT NULL,
  code text NOT NULL,
  message text NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, batch_id, file_key),
  FOREIGN KEY (agency_id, batch_id) REFERENCES mailroom_batches (agency_id, id)
);

CREATE TABLE mailroom_work (
  agency_id text NOT NULL,
  id uuid NOT NULL,
  batch_id uuid NOT NULL,
  item_key text NOT NULL,
  grouping jsonb NOT NULL,
  initial_urgency boolean NOT NULL,
  initial_urgency_source jsonb,
  urgent boolean NOT NULL,
  uncertain boolean NOT NULL DEFAULT true,
  screening jsonb,
  queue_kind text NOT NULL CHECK (queue_kind IN ('priority', 'matching', 'general', 'escalation')),
  triage_due_at timestamptz NOT NULL,
  triaged_at timestamptz,
  assigned_to text,
  match_case_id text REFERENCES cases(id),
  linked_document_id uuid REFERENCES case_documents(id),
  disposition text,
  resolved_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  PRIMARY KEY (agency_id, id),
  UNIQUE (agency_id, batch_id, item_key),
  CHECK (linked_document_id IS NULL OR (linked_document_id = id AND match_case_id IS NOT NULL)),
  FOREIGN KEY (agency_id, batch_id) REFERENCES mailroom_batches (agency_id, id)
);
CREATE INDEX mailroom_open_work_idx ON mailroom_work
  (agency_id, urgent DESC, triage_due_at, id) WHERE resolved_at IS NULL;
CREATE INDEX mailroom_case_evidence_idx ON mailroom_work (agency_id, match_case_id)
  WHERE linked_document_id IS NOT NULL;

CREATE TABLE mailroom_queue_settings (
  agency_id text PRIMARY KEY,
  settings jsonb NOT NULL,
  revision integer NOT NULL CHECK (revision > 0)
);
