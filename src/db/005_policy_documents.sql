-- Federal and State policy documents (notices, memos, handbook changes) that may change a rule. A named reviewer decides whether each applies,
-- and can link it to the rule changes it led to. Nothing here changes a rule by itself: rules change only through an approved rule change (HG-7).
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
