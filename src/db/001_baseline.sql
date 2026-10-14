-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the whole database schema in one file: users and sign-in, the hash-chained audit log, cases and their results, rules and rule changes, notifications and letters, alerts, documents, sampling, identity, the second-look list, eligibility-system extracts, and operations records. Every statement is safe to run again.
-- @module db/001_baseline
-- @see DE-6.2; DE-6.5; DE-6.7; DE-6.8; DE-10.1
-- @remarks
-- Data handled: the structures that hold case, household, staff and audit data; the file itself holds none and inserts no rows.
-- Access: database constraints and triggers that apply to every writer; append-only tables refuse UPDATE and DELETE.
-- History: replaces the first 38 migration files, which were joined before anything shipped. New changes after the first release go in new numbered files.
-- ===== Creates the base schema: users and their sign-in factors, sessions, the hash-chained audit log, cases, clearances, review tasks, transmittal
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
  supervisor_id TEXT REFERENCES users(id),   -- the supervisor a QC reviewer reports to
  grade         TEXT,                        -- reviewer grade, from the list each State sets in configuration
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, email),
  CONSTRAINT users_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id)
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
  UNIQUE (tenant_id, review_no),
  stage_entered_at TIMESTAMPTZ NOT NULL DEFAULT now()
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
  kind TEXT NOT NULL CONSTRAINT contacts_kind_check CHECK (kind IN ('Phone call','Letter drafted','Letter sent','Letter returned','Email','Interview','Collateral contact','Data match')),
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

-- ===== Creates rule_records, where rule data lives in the database; config/rules/*.json only seeds rows that do not yet exist
CREATE OR REPLACE FUNCTION rule_governing_valid(sources jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT COALESCE(
    jsonb_typeof(sources) = 'array' AND jsonb_array_length(sources) > 0
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(sources) AS item(v)
      WHERE jsonb_typeof(item.v) <> 'object'
         OR length(btrim(COALESCE(item.v->>'identity',''))) = 0
         OR length(btrim(COALESCE(item.v->>'citation',''))) = 0
         OR length(btrim(COALESCE(item.v->>'documentType',''))) = 0
         OR COALESCE(item.v->>'url','') !~ '^https://[^/@[:space:]]+'
         OR NOT (
              COALESCE(item.v->>'sha256','') ~* '^sha256:[0-9a-f]{64}$'
              OR (item.v->>'readOnline' = 'true' AND COALESCE(item.v->>'sha256','') = '')
            )
         OR COALESCE(item.v->>'retrievedAt','') !~ '^\d{4}-\d{2}-\d{2}$'
         OR length(btrim(COALESCE(item.v->>'reviewedBy',''))) = 0
         OR COALESCE(item.v->>'role','') NOT IN ('establishes_requirement','implements_requirement','adds_or_changes_requirement','defines_procedure','interprets_requirement','authorizes_exception')
         OR length(btrim(COALESCE(item.v->>'roleExplanation',''))) < 12
    )
    AND (SELECT count(*) = count(DISTINCT item.v->>'identity') FROM jsonb_array_elements(sources) AS item(v)),
  false);
$$;
CREATE TABLE IF NOT EXISTS rule_records (
  rule_key     TEXT PRIMARY KEY,            -- id | layer | jurisdiction | office | effective.from
  id           TEXT NOT NULL,
  layer        TEXT NOT NULL CHECK (layer IN ('federal','state','office')),
  jurisdiction TEXT NOT NULL,
  office       TEXT NOT NULL DEFAULT '',
  program      TEXT NOT NULL,
  kind         TEXT NOT NULL,
  status       TEXT NOT NULL,
  tier         INTEGER NOT NULL CHECK (tier BETWEEN 0 AND 3),
  effective_from DATE NOT NULL,
  effective_to   DATE,
  record       JSONB NOT NULL,              -- the full rule record
  seeded_from  TEXT,                        -- file name when created by the seed, NULL when created in the app
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT rule_records_governing_check CHECK (tier > 1 OR rule_governing_valid(record->'source'->'governing'))
);
CREATE INDEX IF NOT EXISTS rule_records_id ON rule_records (id);

-- ===== Creates rule_changes, the queue of proposed rule edits; a rule changes in rule_records only when its proposal is approved (gate HG-7)
CREATE TABLE IF NOT EXISTS rule_changes (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL,
  rule_key      TEXT NOT NULL,                 -- same key as rule_records.rule_key
  kind          TEXT NOT NULL CHECK (kind IN ('new','revise')),
  proposed      JSONB NOT NULL,                -- the full rule record being proposed
  base          JSONB,                         -- the record it replaces, as it was when proposed (NULL for a new version)
  changes       JSONB NOT NULL DEFAULT '[]',   -- [{field, from, to}] computed by the server
  reason        TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','rejected','withdrawn')),
  proposed_by   TEXT NOT NULL,
  proposed_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by    TEXT,
  decided_at    TIMESTAMPTZ,
  decision_note TEXT,
  proposed_digest TEXT
);
CREATE INDEX IF NOT EXISTS rule_changes_status ON rule_changes (tenant_id, status, proposed_at DESC);
-- One open proposal per rule version, so two people cannot queue conflicting edits.
CREATE UNIQUE INDEX IF NOT EXISTS rule_changes_one_open ON rule_changes (rule_key) WHERE status = 'proposed';

-- ===== Adds the governing-source check for rule records: rule_governing_valid() and a constraint requiring complete governing sources on rules writ



-- ===== Creates policy_documents, the register of Federal and State notices, memos and handbook changes with a reviewer's decision on whether each a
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

-- ===== Hardens audit_log: a unique index stops the hash chain from forking, and a statement trigger blocks TRUNCATE
CREATE UNIQUE INDEX IF NOT EXISTS audit_log_one_successor ON audit_log (tenant_id, prev_hash);
-- TRUNCATE does not fire row triggers, so the append-only rule needs its own statement trigger.
DROP TRIGGER IF EXISTS audit_no_truncate ON audit_log;
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();

-- ===== Creates case_results, the frozen result a case was cleared with (item 8, allotment, error amount, input hash, rule trace)
CREATE TABLE IF NOT EXISTS case_results (
  case_id      text NOT NULL REFERENCES cases(id),
  round        integer NOT NULL DEFAULT 1,
  tenant_id    text NOT NULL,
  item8        integer NOT NULL CHECK (item8 BETWEEN 1 AND 4),
  allotment_cents  bigint NOT NULL,
  error_amount_cents bigint NOT NULL CHECK (error_amount_cents >= 0),
  below_tier   boolean NOT NULL,
  input_hash   text NOT NULL CHECK (input_hash ~ '^[0-9a-f]{64}$'),
  rule_trace   text NOT NULL,
  frozen_by    text NOT NULL,
  frozen_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, round)
);
CREATE OR REPLACE FUNCTION case_results_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'a frozen case result cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS case_results_no_change ON case_results;
CREATE TRIGGER case_results_no_change BEFORE UPDATE OR DELETE ON case_results FOR EACH ROW EXECUTE FUNCTION case_results_immutable();
DROP TRIGGER IF EXISTS case_results_no_truncate ON case_results;
CREATE TRIGGER case_results_no_truncate BEFORE TRUNCATE ON case_results FOR EACH STATEMENT EXECUTE FUNCTION case_results_immutable();

-- ===== Adds a trigger on cases that fixes the findings of a cleared case and of a case released to FNS, so only the release step can touch them
CREATE OR REPLACE FUNCTION cases_protect_findings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE released integer := stage_mark('released'); cleared integer := stage_mark('cleared');
BEGIN
  IF current_setting('qcp.regional_return', true) = OLD.id THEN RETURN NEW; END IF;
  IF OLD.stage = released AND (NEW.stage IS DISTINCT FROM OLD.stage OR NEW.data IS DISTINCT FROM OLD.data OR NEW.item8 IS DISTINCT FROM OLD.item8
      OR NEW.error_amount IS DISTINCT FROM OLD.error_amount OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
      OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at) THEN
    RAISE EXCEPTION 'findings of a case released to FNS cannot be changed' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.stage = cleared AND (NEW.item8 IS DISTINCT FROM OLD.item8 OR NEW.error_amount IS DISTINCT FROM OLD.error_amount
      OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at
      OR (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.stage <> released)) THEN
    RAISE EXCEPTION 'a cleared case can only be released to FNS, not changed' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cases_protect_findings ON cases;
CREATE TRIGGER cases_protect_findings BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_protect_findings();

-- ===== Adds users.supervisor_id so each QC reviewer reports to exactly one supervisor, and blocks a user from supervising themselves
CREATE INDEX IF NOT EXISTS users_supervisor_idx ON users (tenant_id, supervisor_id);

-- ===== Replaces rule_governing_valid() so every rule at tier 0 or 1 must name complete governing sources, with no exemption for seeded rules, and e


-- ===== Creates client contact preferences and consent, an append-only consent history, and the delivery log of messages sent to households
CREATE TABLE IF NOT EXISTS contact_preferences (
  tenant_id text NOT NULL,
  case_ref text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('sms','email','voice','mail')),
  address text NOT NULL,
  consent text NOT NULL CHECK (consent IN ('granted','revoked','none')),
  consented_at timestamptz,
  revoked_at timestamptz,
  source text NOT NULL,
  language text NOT NULL,
  timezone text NOT NULL,
  quiet_start text,
  quiet_end text,
  address_hash text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, case_ref, channel)
);

-- Append-only record of every grant and revocation.
CREATE TABLE IF NOT EXISTS consent_events (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_ref text NOT NULL,
  channel text NOT NULL,
  event text NOT NULL CHECK (event IN ('granted','revoked')),
  source text NOT NULL,
  actor_id text,
  at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION consent_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'consent_events is append-only'; END $$;
DROP TRIGGER IF EXISTS consent_events_no_change ON consent_events;
CREATE TRIGGER consent_events_no_change BEFORE UPDATE OR DELETE ON consent_events
  FOR EACH ROW EXECUTE FUNCTION consent_events_immutable();

CREATE TABLE IF NOT EXISTS notification_messages (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_ref text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('sms','email','voice','mail')),
  template text NOT NULL,
  milestone text NOT NULL,
  body text NOT NULL,
  language text NOT NULL,
  status text NOT NULL CHECK (status IN ('scheduled','sent','failed','blocked','cancelled')),
  attempts integer NOT NULL DEFAULT 0,
  send_after timestamptz NOT NULL,
  next_attempt_at timestamptz NOT NULL,
  last_error text,
  provider_ref text,
  block_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (tenant_id, case_ref, channel, template, milestone)
);
CREATE INDEX IF NOT EXISTS notification_messages_due ON notification_messages (tenant_id, status, next_attempt_at);

-- ===== Creates staff alert rules, alerts, snooze and escalate actions, preferences and email records, and records when a case entered its current s
CREATE OR REPLACE FUNCTION cases_stage_entered() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.stage IS DISTINCT FROM OLD.stage THEN NEW.stage_entered_at := now(); END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS cases_stage_entered_trg ON cases;
CREATE TRIGGER cases_stage_entered_trg BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_stage_entered();

CREATE TABLE IF NOT EXISTS alert_rules (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  name text NOT NULL,
  trigger text NOT NULL CHECK (trigger IN ('days_to_deadline','days_in_stage','item_missing','federal_return','returned_mail','plan_due_soon','plan_overdue','office_case_error_rate','office_dollar_error_rate')),
  threshold integer,
  recipients text[] NOT NULL,
  channels text[] NOT NULL,
  cooldown_hours integer NOT NULL DEFAULT 24,
  escalate_after_hours integer,
  drafts_plan boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  is_default boolean NOT NULL DEFAULT false,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS alerts (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  rule_id uuid NOT NULL REFERENCES alert_rules(id),
  case_id text NOT NULL,
  case_ref text NOT NULL,
  subject_kind text NOT NULL DEFAULT 'case' CHECK (subject_kind IN ('case','plan','office')),
  recipient_id text NOT NULL,
  message text NOT NULL,
  status text NOT NULL CHECK (status IN ('open','acknowledged','snoozed','escalated','resolved')),
  snoozed_until timestamptz,
  escalated_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
-- One live alert per rule, case and recipient: this is the cooldown guard against duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS alerts_one_live ON alerts (tenant_id, rule_id, case_id, recipient_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS alerts_recipient ON alerts (tenant_id, recipient_id, status);

CREATE TABLE IF NOT EXISTS alert_actions (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  alert_id uuid NOT NULL REFERENCES alerts(id),
  action text NOT NULL CHECK (action IN ('acknowledge','snooze','escalate','resolve')),
  actor_id text NOT NULL,
  note text,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alert_preferences (
  tenant_id text NOT NULL,
  user_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('individual','digest')) DEFAULT 'individual',
  email_enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (tenant_id, user_id)
);

-- Emails to staff: one row per message, so a digest or a retry is visible.
CREATE TABLE IF NOT EXISTS alert_emails (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('individual','digest')),
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent','failed')),
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Creates versioned letter templates, generated letters, print batches and returned-mail tracking, and widens the contact kinds to cover lette
CREATE TABLE IF NOT EXISTS letter_templates (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('interview_request','verification_request','reminder')),
  language text NOT NULL,
  version integer NOT NULL,
  title text NOT NULL,
  summary text NOT NULL DEFAULT '',
  body text NOT NULL,
  reading_grade numeric,
  status text NOT NULL CHECK (status IN ('draft','approved','retired')) DEFAULT 'draft',
  authored_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, kind, language, version)
);
-- Once approved, wording can never change: a new version is the only way to edit.
CREATE OR REPLACE FUNCTION letter_template_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.status <> 'draft' AND (NEW.body IS DISTINCT FROM OLD.body OR NEW.summary IS DISTINCT FROM OLD.summary OR NEW.title IS DISTINCT FROM OLD.title OR NEW.version IS DISTINCT FROM OLD.version) THEN
    RAISE EXCEPTION 'an approved template cannot be edited; create a new version';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS letter_template_frozen_trg ON letter_templates;
CREATE TRIGGER letter_template_frozen_trg BEFORE UPDATE ON letter_templates FOR EACH ROW EXECUTE FUNCTION letter_template_frozen();

-- The State's languages for letters, each with the language-assistance tagline and fair hearing text the State supplies. Nothing is shipped: required wording comes from the State's approved notices.
CREATE TABLE IF NOT EXISTS letter_languages (
  tenant_id text NOT NULL,
  language text NOT NULL,
  label text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  fair_hearing text NOT NULL DEFAULT '',
  source_note text,
  enabled boolean NOT NULL DEFAULT true,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, language)
);
-- One row per State: the reading grade letters should not go above. A letter above it is flagged, not blocked.
CREATE TABLE IF NOT EXISTS letter_settings (
  tenant_id text PRIMARY KEY,
  max_grade integer NOT NULL DEFAULT 8 CHECK (max_grade BETWEEN 3 AND 16),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS letter_batches (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  created_by text NOT NULL,
  letter_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS letters (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  template_id uuid NOT NULL REFERENCES letter_templates(id),
  kind text NOT NULL,
  template_version integer NOT NULL,
  rendered text NOT NULL,
  address text,
  sent_on date NOT NULL,
  response_due date NOT NULL,
  status text NOT NULL CHECK (status IN ('generated','batched','returned')) DEFAULT 'generated',
  batch_id uuid REFERENCES letter_batches(id),
  returned_on date,
  return_reason text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS letters_case ON letters (tenant_id, case_id);


-- ===== Adds the optional call-center tables: a call log keyed by a caller hash, and a callback queue, plus an address hash on contact preferences f
CREATE INDEX IF NOT EXISTS contact_prefs_hash ON contact_preferences (tenant_id, address_hash);

CREATE TABLE IF NOT EXISTS call_records (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound')),
  caller_hash text NOT NULL,
  case_id text REFERENCES cases(id),
  language text NOT NULL,
  queue text,
  status text NOT NULL CHECK (status IN ('ringing','answered','abandoned','completed')) DEFAULT 'ringing',
  handled_by text,
  recording_consent text CHECK (recording_consent IN ('given','declined','not_asked')) DEFAULT 'not_asked',
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz
);
CREATE INDEX IF NOT EXISTS call_records_case ON call_records (tenant_id, case_id);

CREATE TABLE IF NOT EXISTS callback_requests (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  language text NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','claimed','done','cancelled')) DEFAULT 'pending',
  claimed_by text,
  outcome text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS callbacks_open ON callback_requests (tenant_id, status, due_at);

-- ===== Adds users.grade, the reviewer grade chosen from the list each state sets in configuration

-- ===== Adds workflow_marks and stage_mark() so the cleared and released protections on cases follow each state's own stage names rather than fixed 
CREATE TABLE IF NOT EXISTS workflow_marks (kind text PRIMARY KEY, idx integer NOT NULL);
CREATE OR REPLACE FUNCTION stage_mark(k text) RETURNS integer LANGUAGE plpgsql STABLE AS $$
DECLARE v integer;
BEGIN
  SELECT idx INTO v FROM workflow_marks WHERE kind = k;
  IF v IS NULL THEN RAISE EXCEPTION 'workflow stage "%" is not configured', k USING ERRCODE = 'check_violation'; END IF;
  RETURN v;
END $$;

-- ===== Creates the training library: modules, lessons, completions, assignments and badges
CREATE TABLE IF NOT EXISTS training_modules (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'module' CHECK (kind IN ('module','guide')),
  title TEXT NOT NULL,
  description TEXT,
  element INTEGER,
  program TEXT,
  difficulty TEXT,
  minutes INTEGER,
  prerequisites TEXT NOT NULL DEFAULT '[]',
  objectives TEXT NOT NULL DEFAULT '[]',
  refs TEXT NOT NULL DEFAULT '[]',
  required BOOLEAN NOT NULL DEFAULT false,
  pass_score INTEGER CHECK (pass_score IS NULL OR pass_score BETWEEN 1 AND 100),
  max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_by TEXT NOT NULL,
  published_by TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS training_lessons (
  id TEXT PRIMARY KEY,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  seq INTEGER NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  citations TEXT NOT NULL DEFAULT '[]',
  key_terms TEXT NOT NULL DEFAULT '[]',
  scenarios TEXT NOT NULL DEFAULT '[]',
  common_errors TEXT NOT NULL DEFAULT '[]',
  questions TEXT NOT NULL DEFAULT '[]',
  verification TEXT NOT NULL DEFAULT 'pending' CHECK (verification IN ('pending','verified')),
  verified_by TEXT,
  verified_at TIMESTAMPTZ,
  verified_note TEXT,
  authored_by TEXT NOT NULL,
  UNIQUE (module_id, seq)
);
CREATE TABLE IF NOT EXISTS training_completions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','passed','failed')),
  best_score INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (module_id, user_id)
);
CREATE TABLE IF NOT EXISTS training_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  due DATE,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (module_id, user_id)
);
CREATE TABLE IF NOT EXISTS training_badges (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  module_id TEXT REFERENCES training_modules(id),
  modules_needed INTEGER CHECK (modules_needed IS NULL OR modules_needed >= 1),
  CHECK ((module_id IS NOT NULL) <> (modules_needed IS NOT NULL)),
  UNIQUE (tenant_id, code)
);
CREATE TABLE IF NOT EXISTS training_badge_awards (
  badge_id TEXT NOT NULL REFERENCES training_badges(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (badge_id, user_id)
);
-- A published module's wording is fixed; only retiring it changes it. A lesson cannot change once its module is published.
CREATE OR REPLACE FUNCTION training_lessons_frozen() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st TEXT;
BEGIN
  SELECT status INTO st FROM training_modules WHERE id = COALESCE(NEW.module_id, OLD.module_id);
  IF st <> 'draft' THEN RAISE EXCEPTION 'lessons of a published module cannot be changed' USING ERRCODE = 'check_violation'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
DROP TRIGGER IF EXISTS training_lessons_frozen ON training_lessons;
CREATE TRIGGER training_lessons_frozen BEFORE UPDATE OR DELETE ON training_lessons FOR EACH ROW EXECUTE FUNCTION training_lessons_frozen();

-- ===== Creates operations records: the deployment marker, security and recovery evidence, releases and rollbacks, agreed service targets, and secur
CREATE TABLE IF NOT EXISTS deployment_marker (
  singleton BOOLEAN PRIMARY KEY DEFAULT true CHECK (singleton),
  environment TEXT NOT NULL CHECK (environment IN ('production','test','training')),
  tenant_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('dependency_scan','code_scan','pen_test','restore_test','incident_drill','tls_scan','encryption_check','backup_run')),
  performed_on DATE NOT NULL,
  performed_by TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('pass','fail','findings')),
  findings_open INTEGER CHECK (findings_open IS NULL OR findings_open >= 0),
  findings_by_severity JSONB,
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
  name TEXT NOT NULL CHECK (name IN ('availability_pct','backup_interval_hours','rpo_minutes','rto_minutes','restore_test_interval_days','scan_fix_days_critical','scan_fix_days_high','scan_fix_days_moderate','scan_fix_days_low','pen_test_interval_days','incident_notify_hours','incident_drill_interval_days')),
  value NUMERIC NOT NULL CHECK (value > 0),
  agreement_ref TEXT NOT NULL,
  agreed_on DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_incidents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low','moderate','high','critical')),
  involves_client_data BOOLEAN NOT NULL,
  summary TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_incident_updates (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  incident_id TEXT NOT NULL REFERENCES ops_incidents(id),
  kind TEXT NOT NULL CHECK (kind IN ('state_notified','note','closed')),
  at TIMESTAMPTZ NOT NULL,
  note TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ops_incident_updates_incident_idx ON ops_incident_updates (incident_id);
CREATE OR REPLACE FUNCTION ops_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'operations records cannot be changed or removed; record a new one' USING ERRCODE = 'check_violation'; END $$;
DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['deployment_marker','ops_evidence','ops_releases','ops_targets','ops_incidents','ops_incident_updates'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_append_only ON %I', t, t);
    EXECUTE format('CREATE TRIGGER %I_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ops_append_only()', t, t);
  END LOOP;
END $$;

-- ===== Creates case_events, the permanent history of every stage change and assignment change with who, when and why
CREATE TABLE IF NOT EXISTS case_events (
  id BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  kind TEXT NOT NULL CHECK (kind IN ('stage','assignment')),
  from_value TEXT,
  to_value TEXT NOT NULL,
  how TEXT NOT NULL DEFAULT 'normal' CHECK (how IN ('normal','skip','return','system')),
  reason TEXT,
  by_user TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_events_case ON case_events (case_id, id);
CREATE OR REPLACE FUNCTION case_events_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'case history cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS case_events_no_change ON case_events;
CREATE TRIGGER case_events_no_change BEFORE UPDATE OR DELETE ON case_events FOR EACH ROW EXECUTE FUNCTION case_events_immutable();

-- ===== Records the Regional Office's outcome on a released case, adds a round number to case_results so a return starts a new frozen round, and let
CREATE TABLE IF NOT EXISTS regional_outcomes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('approved','returned','disagreement')),
  letter_date DATE NOT NULL,
  note TEXT NOT NULL,
  dispute_id TEXT,
  reopened_to TEXT,
  prior_item8 INTEGER,
  prior_error_cents BIGINT,
  recorded_by TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS regional_outcomes_append_only ON regional_outcomes;
CREATE TRIGGER regional_outcomes_append_only BEFORE UPDATE OR DELETE ON regional_outcomes FOR EACH ROW EXECUTE FUNCTION ops_append_only();


-- Only a recorded Regional Office return lifts the release lock, for that one case, inside one transaction.

-- ===== Creates break_glass_requests for the local emergency administrator account, which is off by default and enabled only after two approvals fro
CREATE TABLE IF NOT EXISTS break_glass_requests (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  approvals TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','enabled','expired','closed','cancelled')),
  enabled_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Replaces rule_governing_valid() so a governing source marked readOnline needs no stored digest, though a digest that is given must still be 

-- ===== Creates the unchangeable log of policy-chat exchanges tied to the audit chain and optionally to a case, and the per-tenant feature switches,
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

-- ===== Creates case document storage: content-hashed versions, a data-driven requirement catalog, a verification checklist, electronic verification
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

-- ===== Creates the monthly sample frame, the annual sample plan and the list of drawn cases, so intake can refuse a record that was not selected
CREATE TABLE IF NOT EXISTS sample_frames (
  tenant_id text NOT NULL,
  sample_month text NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  universe_size integer NOT NULL CHECK (universe_size >= 0),
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, sample_month, case_type)
);

CREATE TABLE IF NOT EXISTS sample_plans (
  tenant_id text NOT NULL,
  fiscal_year integer NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  avg_monthly_caseload integer NOT NULL CHECK (avg_monthly_caseload >= 0),
  formula text NOT NULL CHECK (formula IN ('standard','reduced')),
  required_annual integer NOT NULL,
  rule_id text NOT NULL,
  rule_tier integer NOT NULL,
  reliability_statement boolean NOT NULL DEFAULT false,   -- the sampling-plan statement 275.11(a)(2)(iii)/(iv) that the reduced formulas require
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, fiscal_year, case_type)
);

CREATE TABLE IF NOT EXISTS sample_list (
  tenant_id text NOT NULL,
  sample_month text NOT NULL,
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  review_no text NOT NULL,
  case_number text NOT NULL,
  loaded_by text NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  case_id text REFERENCES cases(id),
  PRIMARY KEY (tenant_id, review_no)
);
CREATE INDEX IF NOT EXISTS sample_list_month_idx ON sample_list (tenant_id, sample_month, case_type);

-- A frame or plan that has been used is corrected by writing a new value, never by deleting history: changes are kept in the audit chain.
-- The list is append-only apart from linking the case that was created from a row.
CREATE OR REPLACE FUNCTION sample_list_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the sample list cannot be deleted from'; END IF;
  IF NEW.review_no IS DISTINCT FROM OLD.review_no OR NEW.case_number IS DISTINCT FROM OLD.case_number OR NEW.sample_month IS DISTINCT FROM OLD.sample_month OR NEW.case_type IS DISTINCT FROM OLD.case_type THEN
    RAISE EXCEPTION 'a sample list row cannot be edited';
  END IF;
  IF OLD.case_id IS NOT NULL AND NEW.case_id IS DISTINCT FROM OLD.case_id THEN RAISE EXCEPTION 'a sample list row is already linked to a case'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS sample_list_guard_trg ON sample_list;
CREATE TRIGGER sample_list_guard_trg BEFORE UPDATE OR DELETE ON sample_list FOR EACH ROW EXECUTE FUNCTION sample_list_guard();

-- ===== Household members and the person index number: member records, the person-number counter, and the link history
CREATE TABLE IF NOT EXISTS household_members (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  relationship TEXT NOT NULL,
  given_enc TEXT NOT NULL,
  family_enc TEXT NOT NULL,
  family_hash TEXT,
  dob_hash TEXT,
  ssn4_hash TEXT,
  hash_version SMALLINT NOT NULL DEFAULT 1,      -- which derived key made the three hashes, so a key can be replaced and the hashes rebuilt
  facts TEXT NOT NULL DEFAULT '{}',          -- the m.* facts eligibility reads, same shape as the eligibility block
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS household_members_case_idx ON household_members (case_id);
CREATE INDEX IF NOT EXISTS household_members_dob_idx ON household_members (tenant_id, dob_hash) WHERE dob_hash IS NOT NULL;

-- Person numbers are issued once and never reused. One number is one person within one State, never across States.
CREATE TABLE IF NOT EXISTS person_index (
  tenant_id TEXT NOT NULL,
  person_no INTEGER NOT NULL CHECK (person_no > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, person_no)
);

-- One atomic counter per State issues the numbers. A statement that reads the maximum and adds one can hand the same number to two requests at once; this cannot.
CREATE TABLE IF NOT EXISTS person_counters (
  tenant_id TEXT PRIMARY KEY,
  last_no INTEGER NOT NULL CHECK (last_no >= 0)
);
CREATE OR REPLACE FUNCTION person_counter_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'person counters cannot be removed'; END IF;
  IF NEW.last_no <> OLD.last_no + 1 THEN RAISE EXCEPTION 'person counters only move forward by one'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS person_counters_guard_trg ON person_counters;
CREATE TRIGGER person_counters_guard_trg BEFORE UPDATE OR DELETE ON person_counters FOR EACH ROW EXECUTE FUNCTION person_counter_guard();

-- Who each member is. The current link is the latest event for the member.
CREATE TABLE IF NOT EXISTS person_links (
  seq BIGSERIAL PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES household_members(id),
  event TEXT NOT NULL CHECK (event IN ('link','unlink')),
  person_no INTEGER,
  method TEXT NOT NULL CHECK (method IN ('new','exact','confirmed','undone')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, person_no) REFERENCES person_index (tenant_id, person_no),
  CHECK ((event = 'link' AND person_no IS NOT NULL) OR (event = 'unlink' AND person_no IS NULL))
);
CREATE INDEX IF NOT EXISTS person_links_member_idx ON person_links (member_id, seq DESC);
CREATE INDEX IF NOT EXISTS person_links_person_idx ON person_links (tenant_id, person_no);

DO $$ DECLARE t TEXT; BEGIN
  FOREACH t IN ARRAY ARRAY['household_members','person_index','person_links'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_append_only ON %I', t, t);
    EXECUTE format('CREATE TRIGGER %I_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ops_append_only()', t, t);
  END LOOP;
END $$;

-- ===== Indexes on the foreign-key columns the application looks rows up by, so opening a case, a reviewer's queue, or a person's sessions does not 
CREATE INDEX IF NOT EXISTS cases_reviewer ON cases (reviewer_id);
CREATE INDEX IF NOT EXISTS contacts_case ON contacts (case_id);
CREATE INDEX IF NOT EXISTS clearances_case ON clearances (case_id);
CREATE INDEX IF NOT EXISTS hitl_tasks_case ON hitl_tasks (case_id);
CREATE INDEX IF NOT EXISTS disputes_case ON disputes (case_id);
CREATE INDEX IF NOT EXISTS regional_outcomes_case ON regional_outcomes (case_id);
CREATE INDEX IF NOT EXISTS sample_list_case ON sample_list (case_id);
CREATE INDEX IF NOT EXISTS callback_requests_case ON callback_requests (case_id);
CREATE INDEX IF NOT EXISTS document_verifications_document ON document_verifications (document_id);
CREATE INDEX IF NOT EXISTS document_disposals_document ON document_disposals (document_id);
CREATE INDEX IF NOT EXISTS alert_actions_alert ON alert_actions (alert_id);
CREATE INDEX IF NOT EXISTS letters_batch ON letters (batch_id);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions (user_id);
CREATE INDEX IF NOT EXISTS api_keys_user ON api_keys (user_id);
CREATE INDEX IF NOT EXISTS recovery_codes_user ON recovery_codes (user_id);
CREATE INDEX IF NOT EXISTS webauthn_credentials_user ON webauthn_credentials (user_id);

-- ===== Creates access_changes: State-made changes to what a role may do, each versioned, effective-dated, with a reason, a legal or operational bas
CREATE TABLE IF NOT EXISTS access_changes (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Assigned when the change becomes active; a rollback is a new change with a later version.
  version INTEGER,
  changes TEXT NOT NULL,
  reason TEXT NOT NULL,
  basis_kind TEXT NOT NULL CHECK (basis_kind IN ('legal','operational')),
  basis_text TEXT NOT NULL,
  effective_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','scheduled','active','rejected','withdrawn','superseded')),
  rollback_of TEXT REFERENCES access_changes(id),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_by TEXT REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  concurred_by TEXT REFERENCES users(id),
  concurred_at TIMESTAMPTZ,
  rejected_by TEXT REFERENCES users(id),
  rejected_at TIMESTAMPTZ,
  decision_note TEXT,
  activated_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS access_changes_version ON access_changes (tenant_id, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_status ON access_changes (tenant_id, status);
CREATE INDEX IF NOT EXISTS access_changes_proposed_by ON access_changes (proposed_by);
CREATE INDEX IF NOT EXISTS access_changes_approved_by ON access_changes (approved_by) WHERE approved_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_concurred_by ON access_changes (concurred_by) WHERE concurred_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rejected_by ON access_changes (rejected_by) WHERE rejected_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rollback_of ON access_changes (rollback_of) WHERE rollback_of IS NOT NULL;

-- ===== Creates second_look_predictions: one append-only row for every time the second-look list looked at a case, with the model, list digest, resu
CREATE TABLE IF NOT EXISTS second_look_predictions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  -- Which kind of look this was: a case already drawn for the QC sample, or a pass over the whole monthly file.
  run_kind TEXT NOT NULL CHECK (run_kind IN ('sampled_case','file_run')),
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10')),
  roles TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('flagged','not_flagged','unavailable')),
  unavailable_reason TEXT,
  fired_ranks TEXT NOT NULL DEFAULT '[]',
  needs TEXT NOT NULL DEFAULT '[]',
  features TEXT NOT NULL DEFAULT '{}',
  -- Always the public-data prior until a back-test on this State's own cases passes (slice 6).
  provenance TEXT NOT NULL DEFAULT 'unvalidated_prior' CHECK (provenance IN ('unvalidated_prior','validated')),
  run_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((result = 'unavailable') = (unavailable_reason IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS second_look_predictions_case ON second_look_predictions (tenant_id, case_id, created_at);
CREATE INDEX IF NOT EXISTS second_look_predictions_month ON second_look_predictions (tenant_id, sample_month, result);

CREATE OR REPLACE FUNCTION second_look_predictions_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'second_look_predictions is append-only: re-run the screen to record a new result';
END $$;
DROP TRIGGER IF EXISTS second_look_predictions_no_change ON second_look_predictions;
CREATE TRIGGER second_look_predictions_no_change BEFORE UPDATE OR DELETE ON second_look_predictions FOR EACH ROW EXECUTE FUNCTION second_look_predictions_immutable();
DROP TRIGGER IF EXISTS second_look_predictions_no_truncate ON second_look_predictions;
CREATE TRIGGER second_look_predictions_no_truncate BEFORE TRUNCATE ON second_look_predictions FOR EACH STATEMENT EXECUTE FUNCTION second_look_predictions_immutable();

-- ===== Creates the whole-file second-look tables: second_look_runs (one row per pass over a month's file), second_look_worklist (the supervisor's l
CREATE TABLE IF NOT EXISTS second_look_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10')),
  roles TEXT NOT NULL,
  -- The seed that fixed the comparison draw, so the draw can be reproduced and checked.
  comparison_seed TEXT NOT NULL,
  n_cases INT NOT NULL CHECK (n_cases >= 0),
  n_flagged INT NOT NULL CHECK (n_flagged >= 0),
  n_not_flagged INT NOT NULL CHECK (n_not_flagged >= 0),
  n_unavailable INT NOT NULL CHECK (n_unavailable >= 0),
  n_comparison INT NOT NULL CHECK (n_comparison >= 0),
  run_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  settings_version INTEGER,
  CHECK (n_flagged + n_not_flagged + n_unavailable = n_cases)
);
CREATE INDEX IF NOT EXISTS second_look_runs_month ON second_look_runs (tenant_id, sample_month, created_at);

CREATE TABLE IF NOT EXISTS second_look_worklist (
  run_id TEXT NOT NULL REFERENCES second_look_runs(id),
  prediction_id TEXT NOT NULL REFERENCES second_look_predictions(id),
  tenant_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  -- Where the case sits on the supervisor's list. Position says nothing about risk: the list is in a seeded random order.
  position INT NOT NULL CHECK (position >= 1),
  -- Why the case is on the list. Hidden from the person working the list until they record a decision.
  arm TEXT NOT NULL CHECK (arm IN ('flagged','comparison')),
  PRIMARY KEY (run_id, prediction_id),
  UNIQUE (run_id, position)
);
CREATE INDEX IF NOT EXISTS second_look_worklist_case ON second_look_worklist (tenant_id, case_id);
CREATE INDEX IF NOT EXISTS second_look_worklist_prediction ON second_look_worklist (prediction_id);

CREATE TABLE IF NOT EXISTS second_look_dispositions (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  disposition TEXT NOT NULL CHECK (disposition IN ('reviewed_no_issue','reviewed_corrected','not_reviewed')),
  reason TEXT,
  decided_by TEXT NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, prediction_id) REFERENCES second_look_worklist (run_id, prediction_id),
  -- A case that was not reviewed must say why.
  CHECK (disposition <> 'not_reviewed' OR (reason IS NOT NULL AND length(btrim(reason)) >= 10))
);
CREATE INDEX IF NOT EXISTS second_look_dispositions_item ON second_look_dispositions (run_id, prediction_id, decided_at);

CREATE OR REPLACE FUNCTION second_look_runs_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: run the list again or record a new decision instead', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS second_look_runs_no_change ON second_look_runs;
CREATE TRIGGER second_look_runs_no_change BEFORE UPDATE OR DELETE ON second_look_runs FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_runs_no_truncate ON second_look_runs;
CREATE TRIGGER second_look_runs_no_truncate BEFORE TRUNCATE ON second_look_runs FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_worklist_no_change ON second_look_worklist;
CREATE TRIGGER second_look_worklist_no_change BEFORE UPDATE OR DELETE ON second_look_worklist FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_worklist_no_truncate ON second_look_worklist;
CREATE TRIGGER second_look_worklist_no_truncate BEFORE TRUNCATE ON second_look_worklist FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_dispositions_no_change ON second_look_dispositions;
CREATE TRIGGER second_look_dispositions_no_change BEFORE UPDATE OR DELETE ON second_look_dispositions FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_dispositions_no_truncate ON second_look_dispositions;
CREATE TRIGGER second_look_dispositions_no_truncate BEFORE TRUNCATE ON second_look_dispositions FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();

-- ===== Creates second_look_assignments: who a supervisor gave each case on a second-look work list to
CREATE TABLE IF NOT EXISTS second_look_assignments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  run_id TEXT NOT NULL,
  prediction_id TEXT NOT NULL,
  assigned_to TEXT NOT NULL REFERENCES users(id),
  assigned_by TEXT NOT NULL REFERENCES users(id),
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (run_id, prediction_id) REFERENCES second_look_worklist (run_id, prediction_id)
);
CREATE INDEX IF NOT EXISTS second_look_assignments_item ON second_look_assignments (run_id, prediction_id, assigned_at);
CREATE INDEX IF NOT EXISTS second_look_assignments_person ON second_look_assignments (assigned_to, run_id);
DROP TRIGGER IF EXISTS second_look_assignments_no_change ON second_look_assignments;
CREATE TRIGGER second_look_assignments_no_change BEFORE UPDATE OR DELETE ON second_look_assignments FOR EACH ROW EXECUTE FUNCTION second_look_runs_immutable();
DROP TRIGGER IF EXISTS second_look_assignments_no_truncate ON second_look_assignments;
CREATE TRIGGER second_look_assignments_no_truncate BEFORE TRUNCATE ON second_look_assignments FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();

-- ===== Creates second_look_settings (versioned, governed settings for the second-look list: on or off, which delivered rule list, which rule roles)
CREATE TABLE IF NOT EXISTS second_look_evidence (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^[A-Za-z0-9_.-]+budget(05|10)\.csv$'),
  roles TEXT NOT NULL CHECK (roles IN ('core','core,buffer')),
  -- Digest of the labelled cases that were scored, so the same file can be recognised later without keeping it here.
  cases_sha256 TEXT NOT NULL CHECK (cases_sha256 ~ '^[0-9a-f]{64}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases > 0),
  group_name TEXT NOT NULL,
  policy JSONB NOT NULL,
  backtest JSONB NOT NULL,
  holdout JSONB,
  fairness JSONB,
  health JSONB,
  prepared_by TEXT NOT NULL REFERENCES users(id),
  prepared_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS second_look_evidence_list ON second_look_evidence (tenant_id, list_file, prepared_at DESC);
CREATE INDEX IF NOT EXISTS second_look_evidence_prepared_by ON second_look_evidence (prepared_by);

CREATE OR REPLACE FUNCTION second_look_evidence_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'second_look_evidence is append-only: prepare new evidence instead'; END $$;
DROP TRIGGER IF EXISTS second_look_evidence_no_change ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_change BEFORE UPDATE OR DELETE ON second_look_evidence FOR EACH ROW EXECUTE FUNCTION second_look_evidence_immutable();
DROP TRIGGER IF EXISTS second_look_evidence_no_truncate ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_truncate BEFORE TRUNCATE ON second_look_evidence FOR EACH STATEMENT EXECUTE FUNCTION second_look_evidence_immutable();

CREATE TABLE IF NOT EXISTS second_look_settings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Assigned when the change is approved; the active settings are the row with the highest version. Rolling back is a new proposal.
  version INTEGER,
  -- The version that was active when this was proposed (0 when nothing was). Approval is refused if that has moved.
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  enabled BOOLEAN NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^[A-Za-z0-9_.-]+budget(05|10)\.csv$'),
  roles TEXT NOT NULL CHECK (roles IN ('core','core,buffer')),
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected','withdrawn')),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  -- A proposal that turns the screen on names the evidence it relies on; the column is then as fixed as the rest of the proposal.
  evidence_id TEXT REFERENCES second_look_evidence(id),
  -- An emergency row is an immediate switch-off by one QC Director with a reason; it can only ever turn the screen off.
  emergency BOOLEAN NOT NULL DEFAULT false,
  CHECK (status <> 'active' OR version IS NOT NULL),
  CONSTRAINT second_look_settings_emergency_off_only CHECK (NOT emergency OR enabled = false)
);
CREATE UNIQUE INDEX IF NOT EXISTS second_look_settings_version ON second_look_settings (tenant_id, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS second_look_settings_status ON second_look_settings (tenant_id, status);
CREATE INDEX IF NOT EXISTS second_look_settings_proposed_by ON second_look_settings (proposed_by);
CREATE INDEX IF NOT EXISTS second_look_settings_decided_by ON second_look_settings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION second_look_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'second_look_settings is append-only: propose a new change instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.base_version <> OLD.base_version OR NEW.enabled <> OLD.enabled OR NEW.list_file <> OLD.list_file
     OR NEW.roles <> OLD.roles OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at
     OR NEW.evidence_id IS DISTINCT FROM OLD.evidence_id THEN
    RAISE EXCEPTION 'second_look_settings is append-only: the settings of a proposal cannot be edited';
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active','rejected','withdrawn')) OR (OLD.status = 'active' AND NEW.status = 'superseded') OR (OLD.status = NEW.status AND OLD.status IN ('superseded','rejected','withdrawn') AND NEW.version IS NOT DISTINCT FROM OLD.version)) THEN
    RAISE EXCEPTION 'second_look_settings is append-only: a decided change cannot be reopened';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS second_look_settings_no_edit ON second_look_settings;
CREATE TRIGGER second_look_settings_no_edit BEFORE UPDATE OR DELETE ON second_look_settings FOR EACH ROW EXECUTE FUNCTION second_look_settings_guard();
DROP TRIGGER IF EXISTS second_look_settings_no_truncate ON second_look_settings;
CREATE TRIGGER second_look_settings_no_truncate BEFORE TRUNCATE ON second_look_settings FOR EACH STATEMENT EXECUTE FUNCTION second_look_runs_immutable();


-- ===== Creates the append-only store for extracts read from a State's eligibility system (IEE): one row per loaded extract with file digests and ma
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

-- ===== Creates iee_mappings: the governed, versioned mapping from one State's eligibility-system extract layout to the platform's case model
CREATE TABLE IF NOT EXISTS iee_mappings (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  -- Two-letter State code; a test-only mapping uses the code of the composite example.
  state_code TEXT NOT NULL CHECK (state_code ~ '^[A-Z]{2,10}$'),
  -- Assigned when approved; the active mapping for a State is its row with the highest version. Rolling back is a new proposal.
  version INTEGER,
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  mapping TEXT NOT NULL,
  mapping_sha256 TEXT NOT NULL CHECK (mapping_sha256 ~ '^[0-9a-f]{64}$'),
  test_only BOOLEAN NOT NULL DEFAULT false,
  reason TEXT NOT NULL CHECK (length(btrim(reason)) >= 10),
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected','withdrawn')),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  CHECK (status <> 'active' OR version IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS iee_mappings_version ON iee_mappings (tenant_id, state_code, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS iee_mappings_status ON iee_mappings (tenant_id, state_code, status);
CREATE INDEX IF NOT EXISTS iee_mappings_proposed_by ON iee_mappings (proposed_by);
CREATE INDEX IF NOT EXISTS iee_mappings_decided_by ON iee_mappings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION iee_mappings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'iee_mappings is append-only: propose a new mapping instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.tenant_id <> OLD.tenant_id OR NEW.state_code <> OLD.state_code OR NEW.base_version <> OLD.base_version OR NEW.mapping <> OLD.mapping
     OR NEW.mapping_sha256 <> OLD.mapping_sha256 OR NEW.test_only <> OLD.test_only OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at THEN
    RAISE EXCEPTION 'iee_mappings is append-only: a proposed mapping cannot be edited';
  END IF;
  IF NOT ((OLD.status = 'proposed' AND NEW.status IN ('active','rejected','withdrawn')) OR (OLD.status = 'active' AND NEW.status = 'superseded') OR (OLD.status = NEW.status AND OLD.status IN ('superseded','rejected','withdrawn') AND NEW.version IS NOT DISTINCT FROM OLD.version)) THEN
    RAISE EXCEPTION 'iee_mappings is append-only: a decided mapping cannot be reopened';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS iee_mappings_no_edit ON iee_mappings;
CREATE TRIGGER iee_mappings_no_edit BEFORE UPDATE OR DELETE ON iee_mappings FOR EACH ROW EXECUTE FUNCTION iee_mappings_guard();
DROP TRIGGER IF EXISTS iee_mappings_no_truncate ON iee_mappings;
CREATE TRIGGER iee_mappings_no_truncate BEFORE TRUNCATE ON iee_mappings FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();

-- ===== Creates the append-only record of the platform's independent recompute of every case in a loaded extract: one run row per run and one result
CREATE TABLE IF NOT EXISTS iee_recompute_runs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  state_code TEXT NOT NULL CHECK (state_code ~ '^[A-Z]{2,10}$'),
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^[0-9]{4}-[0-9]{2}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases >= 0),
  run_by TEXT NOT NULL REFERENCES users(id),
  run_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS iee_recompute_runs_extract ON iee_recompute_runs (extract_id);

CREATE TABLE IF NOT EXISTS iee_recompute_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES iee_recompute_runs(id),
  case_key TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('match','variance','unavailable','error')),
  recomputed_cents INTEGER,
  agency_cents INTEGER,
  difference_cents INTEGER,
  -- Facts that were unavailable, or the reason the recompute failed.
  detail TEXT,
  UNIQUE (run_id, case_key)
);

DROP TRIGGER IF EXISTS iee_recompute_runs_no_change ON iee_recompute_runs;
CREATE TRIGGER iee_recompute_runs_no_change BEFORE UPDATE OR DELETE ON iee_recompute_runs FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_runs_no_truncate ON iee_recompute_runs;
CREATE TRIGGER iee_recompute_runs_no_truncate BEFORE TRUNCATE ON iee_recompute_runs FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_results_no_change ON iee_recompute_results;
CREATE TRIGGER iee_recompute_results_no_change BEFORE UPDATE OR DELETE ON iee_recompute_results FOR EACH ROW EXECUTE FUNCTION iee_immutable();
DROP TRIGGER IF EXISTS iee_recompute_results_no_truncate ON iee_recompute_results;
CREATE TRIGGER iee_recompute_results_no_truncate BEFORE TRUNCATE ON iee_recompute_results FOR EACH STATEMENT EXECUTE FUNCTION iee_immutable();

-- ===== Creates the append-only record of start-date corrections the seed applied to rules already in the database, so a corrected date in a rule fi
CREATE TABLE IF NOT EXISTS rule_start_corrections (
  id BIGSERIAL PRIMARY KEY,
  rule_id TEXT NOT NULL,
  rule_key_before TEXT NOT NULL,
  rule_key_after TEXT NOT NULL,
  start_before DATE NOT NULL,
  start_after DATE NOT NULL,
  seeded_from TEXT,
  corrected_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS rule_start_corrections_append_only ON rule_start_corrections;
CREATE TRIGGER rule_start_corrections_append_only BEFORE UPDATE OR DELETE ON rule_start_corrections FOR EACH ROW EXECUTE FUNCTION ops_append_only();

-- ===== Creates second_look_evidence (append-only back-test, hold-out and fairness results for one rule list, with the policy they are judged by) an
CREATE INDEX IF NOT EXISTS second_look_settings_evidence ON second_look_settings (evidence_id) WHERE evidence_id IS NOT NULL;


-- ===== Marks a second-look settings row as an emergency switch-off: made active at once by one QC Director with a reason, instead of the usual prop
