-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates policy_documents, the register of Federal and State notices, memos and handbook changes with a reviewer's decision on whether each applies. Registering a document never changes a rule by itself.
-- @module db/005_policy_documents
-- @see HG-7 (docs/CHANGELOG.md, 2026-10-10)
-- @remarks
-- Data handled: none - public policy document references only; reviewer and registrant are user ids.
-- Access: enforced by caller; rules change only through an approved rule change (HG-7).
CREATE TABLE IF NOT EXISTS policy_documents (
  id           TEXT PRIMARY KEY,
  tenant_id    TEXT NOT NULL,
  doc_type     TEXT NOT NULL CHECK (doc_type IN ('action_transmittal','information_memo','fns_memo','qc_policy_memo','regulation','handbook','other')),
  identifier   TEXT NOT NULL,                 -- the issuer's own number, such as "AT 26-05" or "QC PM 25-04"
  title        TEXT NOT NULL,
  issuer       TEXT NOT NULL,
  program      TEXT NOT NULL,
  url          TEXT NOT NULL CHECK (url ~ '^https://[^/@[:space:]]+'),
  sha256       TEXT NOT NULL CHECK (sha256 ~* '^sha256:[0-9a-f]{64}$'),
  effective_on DATE,
  status       TEXT NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','applies','not_applicable')),
  registered_by TEXT NOT NULL,
  registered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_by  TEXT,
  reviewed_at  TIMESTAMPTZ,
  review_note  TEXT,
  linked_changes JSONB NOT NULL DEFAULT '[]', -- rule_changes.id values this document led to
  UNIQUE (tenant_id, identifier)
);
CREATE INDEX IF NOT EXISTS policy_documents_status ON policy_documents (tenant_id, status, registered_at DESC);
