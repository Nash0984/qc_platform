-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the unchangeable log of policy-chat exchanges tied to the audit chain and optionally to a case, and the per-tenant feature switches, including the administrator's off switch.
-- @module db/023_policy_chat
-- @see X-19, X-9, X-10 (X-10.5 off switch)
-- @remarks
-- Data handled: questions and answers are stored as text and may mention a case; no encryption in this schema.
-- Access: enforced by caller; a trigger refuses UPDATE and DELETE; the off switch is controlled by the tenant administrator.
CREATE TABLE IF NOT EXISTS feature_switches (
  tenant_id TEXT NOT NULL,
  key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL,
  reason TEXT,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, key)
);
CREATE TABLE IF NOT EXISTS policy_chat_exchanges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  asked_by TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  as_of TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('retrieval_only','model')),
  provider TEXT NOT NULL,
  model_rejected_reason TEXT,
  passages TEXT NOT NULL,
  computed TEXT NOT NULL,
  computed_hash TEXT NOT NULL,
  audit_head TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS policy_chat_case ON policy_chat_exchanges (case_id, created_at);
CREATE INDEX IF NOT EXISTS policy_chat_user ON policy_chat_exchanges (tenant_id, asked_by, created_at);
CREATE OR REPLACE FUNCTION policy_chat_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'policy chat exchanges cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS policy_chat_no_change ON policy_chat_exchanges;
CREATE TRIGGER policy_chat_no_change BEFORE UPDATE OR DELETE ON policy_chat_exchanges FOR EACH ROW EXECUTE FUNCTION policy_chat_immutable();
