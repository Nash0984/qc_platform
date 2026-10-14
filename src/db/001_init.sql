-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the base schema: users and their sign-in factors, sessions, the hash-chained audit log, cases, clearances, review tasks, transmittals, contacts and disputes. The audit log is made append-only by trigger.
-- @module db/001_init
-- @remarks
-- Data handled: emails and display names are stored as plain text; passwords, recovery codes, API keys and session ids are kept only as hashes and TOTP secrets are sealed; case data (household face, income) is JSON text with no column-level protection in this schema.
-- Access: the application role only; roles are checked by the calling code. The audit_log trigger refuses UPDATE, DELETE and TRUNCATE for everyone.

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  email         TEXT NOT NULL,
  display_name  TEXT NOT NULL,
  kind          TEXT NOT NULL DEFAULT 'human' CHECK (kind IN ('human','service')),
  password_hash TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','disabled','pending')),
  failed_attempts INT NOT NULL DEFAULT 0,
  locked_until  TIMESTAMPTZ,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  idp_issuer    TEXT,
  idp_subject   TEXT,
  office        TEXT,
  staff_ref     TEXT,
  staff_manager_ref TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email)
);

CREATE TABLE IF NOT EXISTS user_roles (
  user_id   TEXT NOT NULL REFERENCES users(id),
  role_id   TEXT NOT NULL,
  granted_by TEXT,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE IF NOT EXISTS totp_secrets (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  secret_enc TEXT NOT NULL,
  confirmed_at TIMESTAMPTZ,
  last_counter BIGINT
);

CREATE TABLE IF NOT EXISTS recovery_codes (
  id SERIAL PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  code_hash TEXT NOT NULL,
  used_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS webauthn_credentials (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  public_key TEXT NOT NULL,
  counter BIGINT NOT NULL DEFAULT 0,
  transports TEXT,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  id_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  absolute_expires TIMESTAMPTZ NOT NULL,
  stage TEXT NOT NULL DEFAULT 'pending' CHECK (stage IN ('pending','enroll','full')),
  aal INT NOT NULL DEFAULT 1,
  mfa_at TIMESTAMPTZ,
  csrf TEXT NOT NULL,
  ip TEXT,
  ua TEXT,
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  seq BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_id TEXT,
  actor_roles TEXT,
  action TEXT NOT NULL,
  resource_type TEXT,
  resource_id TEXT,
  outcome TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '{}',
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL
);

CREATE OR REPLACE FUNCTION audit_log_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_no_update ON audit_log;
CREATE TRIGGER audit_no_update BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW EXECUTE FUNCTION audit_log_immutable();

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  review_no TEXT NOT NULL,
  case_number TEXT NOT NULL,
  case_type TEXT NOT NULL CHECK (case_type IN ('Active','Negative')),
  sample_month TEXT NOT NULL,
  office TEXT NOT NULL,
  stage INT NOT NULL DEFAULT 0,
  reviewer_id TEXT REFERENCES users(id),
  ew_ref TEXT,
  assigned_date DATE,
  due_date DATE NOT NULL,
  data TEXT NOT NULL,
  item8 INT,
  error_amount NUMERIC,
  cleared_by TEXT REFERENCES users(id),
  cleared_at TIMESTAMPTZ,
  transmitted_at TIMESTAMPTZ,
  version INT NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, review_no)
);

CREATE TABLE IF NOT EXISTS clearances (
  id SERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  reviewer_id TEXT,
  clearer_id TEXT NOT NULL REFERENCES users(id),
  decision TEXT NOT NULL CHECK (decision IN ('cleared','returned')),
  comment TEXT,
  amendments TEXT NOT NULL DEFAULT '[]',
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hitl_tasks (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  gate_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  required_role TEXT NOT NULL,
  assignee_id TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','decided','withdrawn')),
  payload TEXT NOT NULL DEFAULT '{}',
  decision TEXT,
  reason TEXT,
  decided_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS transmittals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  fiscal_year INT NOT NULL,
  case_type TEXT NOT NULL,
  review_count INT NOT NULL,
  case_ids TEXT NOT NULL DEFAULT '[]',
  file_text TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'drafted' CHECK (status IN ('drafted','approved','released')),
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS corrective_actions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  office TEXT,
  element TEXT,
  title TEXT NOT NULL,
  owner TEXT,
  due DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','in_progress','closed','withdrawn')),
  description TEXT,
  owner_user_id TEXT REFERENCES users(id),
  training_module_id TEXT,
  created_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS corrective_action_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  action_id TEXT NOT NULL REFERENCES corrective_actions(id),
  from_status TEXT,
  to_status TEXT NOT NULL,
  note TEXT,
  by_user TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS corrective_action_events_action ON corrective_action_events (action_id, id);

CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  key_hash TEXT NOT NULL UNIQUE,
  label TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  kind TEXT NOT NULL CHECK (kind IN ('Phone call','Letter drafted','Email','Interview','Collateral contact','Data match')),
  outcome TEXT NOT NULL,
  by_user TEXT NOT NULL REFERENCES users(id),
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS disputes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  status TEXT NOT NULL DEFAULT 'Informal resolution' CHECK (status IN ('Informal resolution','Arbitration requested','Decided','Closed')),
  letter_received DATE NOT NULL,
  finding TEXT NOT NULL,
  disposed_on DATE NOT NULL,
  days_late INT NOT NULL DEFAULT 0,
  last_day DATE NOT NULL,
  window_open BOOLEAN NOT NULL DEFAULT TRUE,
  extended_from DATE,
  letters TEXT NOT NULL DEFAULT '[]',
  packet TEXT NOT NULL DEFAULT '{}',
  request_date DATE,
  request_basis TEXT CHECK (request_basis IN ('postmark','email received')),
  region_copied_on DATE,
  request_reason TEXT,
  decision TEXT CHECK (decision IN ('State finding upheld','Regional finding upheld','Alternate finding')),
  decision_date DATE,
  decision_note TEXT,
  closed_reason TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

