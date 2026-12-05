-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the whole database schema in one file: users, sign-in and requests for privileged roles, the hash-chained audit log, cases and their results, rules and rule changes, notifications and letters, alerts, documents, sampling, identity, the second-look list, eligibility-system extracts, policy text sections for meaning-based search, and operations records. Every statement is safe to run again.
-- @module db/schema
-- @see DE-2.1; DE-2.4; DE-6.2; DE-6.5; DE-6.7; DE-6.8; DE-10.1; X-19.12; X-19.13; X-19.14; S-11
-- @remarks
-- Data handled: the structures that hold case, household, staff and audit data; the file itself holds none and inserts no rows.
-- Access: database constraints and triggers that apply to every writer; append-only tables refuse UPDATE and DELETE.
-- History: replaces the first 38 migration files, which were joined before anything shipped. The former files 002 (policy chat records and desk aids) and 003 (Regional Office case history), and 004 (rules keyed by jurisdiction), were joined on 2026-10-18, also before anything shipped. New changes after the first release go in new numbered files.
-- ===== Creates the base schema: users and their sign-in factors, sessions, the hash-chained audit log, cases, clearances, review tasks, transmittal
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  agency_id     TEXT NOT NULL,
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
  grade         TEXT,                        -- reviewer grade, from the list each agency sets in configuration
  given_name    TEXT,                        -- SCIM name.givenName (Okta stores and sends it)
  family_name   TEXT,                        -- SCIM name.familyName
  provisioned_by TEXT NOT NULL DEFAULT 'admin' CHECK (provisioned_by IN ('admin','sign_in','scim','seed')),
  scim_external_id TEXT,                     -- the identity provider's own id for the person (RFC 7643 externalId)
  last_active_at TIMESTAMPTZ,                -- last signed-in use, kept to the hour (NIST 800-53 AC-2(3)(d) inactivity)
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, email),
  CONSTRAINT users_not_own_supervisor CHECK (supervisor_id IS NULL OR supervisor_id <> id),
  CONSTRAINT users_idp_pair CHECK ((idp_issuer IS NULL) = (idp_subject IS NULL))
);
-- A federated identifier (issuer plus subject) belongs to one account (NIST SP 800-63C-4 sec. 3.4; OpenID Connect Core sec. 5.7).
CREATE UNIQUE INDEX IF NOT EXISTS users_federated_id ON users (agency_id, idp_issuer, idp_subject) WHERE idp_subject IS NOT NULL;
-- externalId is unique within a agency (RFC 7644 sec. 6.2).
CREATE UNIQUE INDEX IF NOT EXISTS users_scim_external_id ON users (agency_id, scim_external_id) WHERE scim_external_id IS NOT NULL;

-- Groups the agency's identity provider pushes over SCIM (RFC 7643 sec. 4.2). A group gives roles only through auth.idpRoleMapping, the same map sign-in uses.
CREATE TABLE IF NOT EXISTS scim_groups (
  id           TEXT PRIMARY KEY,
  agency_id    TEXT NOT NULL,
  display_name TEXT NOT NULL,
  external_id  TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS scim_groups_name ON scim_groups (agency_id, lower(display_name));
CREATE TABLE IF NOT EXISTS scim_group_members (
  group_id TEXT NOT NULL REFERENCES scim_groups(id) ON DELETE CASCADE,
  user_id  TEXT NOT NULL REFERENCES users(id),
  PRIMARY KEY (group_id, user_id)
);
CREATE INDEX IF NOT EXISTS scim_group_members_user ON scim_group_members (user_id);

-- Notices to staff about their own account, such as a sign-in identity being linked or removed (NIST SP 800-63C-4 sec. 3.8), and to an administrator about the decision on a role request they sent. Shown at the next sign-in.
CREATE TABLE IF NOT EXISTS account_notices (
  id         TEXT PRIMARY KEY,
  agency_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL CHECK (kind IN ('identity_linked','identity_removed','account_disabled','account_enabled','inactivity_warning','sign_in_reset','role_request_decided','sign_in_method_added')),
  message    TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at    TIMESTAMPTZ,
  dedupe_key TEXT                            -- one notice per reason (for example one warning per inactivity period and lead time)
);
CREATE UNIQUE INDEX IF NOT EXISTS account_notices_once ON account_notices (agency_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS account_notices_user ON account_notices (agency_id, user_id) WHERE read_at IS NULL;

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
  revoked_at TIMESTAMPTZ,
  -- Set for a session that came from the agency's identity provider: which provider, and when it last confirmed the person (DE-7.4).
  idp_provider TEXT,
  idp_checked_at TIMESTAMPTZ,
  CONSTRAINT sessions_idp_pair CHECK ((idp_provider IS NULL) = (idp_checked_at IS NULL))
);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  kind TEXT NOT NULL,
  value TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS challenges_expires ON challenges (expires_at);

CREATE TABLE IF NOT EXISTS audit_log (
  seq BIGSERIAL PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
  review_no TEXT NOT NULL,
  case_number TEXT NOT NULL,
  household_id TEXT,   -- as supplied by the agency, never reformatted (X-20.1)
  client_id TEXT,
  case_type TEXT NOT NULL CHECK (case_type IN ('Active','Negative')),
  sample_month TEXT NOT NULL,
  office TEXT NOT NULL,
  local_agency_code TEXT,   -- the 3-digit SNAP-QCS local agency code (FNS-380 item 380.A.LAC), as the agency gives it; null until given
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
  UNIQUE (agency_id, review_no),
  stage_entered_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- 'qa' marks a pre-sample QA review (X-2.1). It never counts in QC totals, exports or transmittals.
  kind TEXT NOT NULL DEFAULT 'qc' CHECK (kind IN ('qc','qa')),
  -- Disposition of the review: FNS-380-1 item 7 for an active case (7 CFR 275.12(g)), FNS-245 item N for a negative case (7 CFR 275.13(e)).
  -- Both forms use the codes in settings/data/fns-380-1-codes.json and settings/data/fns-245-codes.json, which test/findings.test.ts keeps equal to this list. Null until the reviewer records it.
  disposition TEXT CHECK (disposition IN ('1','2','3','4'))
);

CREATE TABLE IF NOT EXISTS clearances (
  id SERIAL PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
  fiscal_year INT NOT NULL,
  case_type TEXT NOT NULL,
  review_count INT NOT NULL,
  case_ids TEXT NOT NULL DEFAULT '[]',
  file_text TEXT NOT NULL,
  file_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'drafted' CHECK (status IN ('drafted','approved','released','withdrawn')),  -- withdrawn: a case in the draft was reopened, so the file is out of date
  created_by TEXT NOT NULL REFERENCES users(id),
  approved_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  approved_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS corrective_actions (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  office TEXT,
  element TEXT,
  title TEXT NOT NULL,
  owner TEXT,
  due DATE,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted','approved','in_progress','closed','withdrawn')),
  description TEXT,
  owner_user_id TEXT REFERENCES users(id),
  training_module_id TEXT,
  case_id TEXT REFERENCES cases(id),
  created_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS corrective_action_events (
  id BIGSERIAL PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  revoked_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ                   -- to the hour; keys unused for 90 days are revoked (AC-2(3)(d))
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  kind TEXT NOT NULL CONSTRAINT contacts_kind_check CHECK (kind IN ('Phone call','Letter drafted','Letter sent','Letter returned','Interpreter request','Email','Interview','Collateral contact','Data match','Household document','State system record')),
  outcome TEXT NOT NULL,
  source TEXT,                             -- where the information came from: a State system, a household document, a person
  info_date DATE,                          -- the day the information is from, which can differ from the day it was logged
  by_user TEXT NOT NULL REFERENCES users(id),
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS disputes (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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

-- ===== Creates rule_records, where rule data lives in the database; settings/rules/*.json only seeds rows that do not yet exist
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
-- ===== Creates jurisdictions, the governing units a rule can be issued by; reference_data/jurisdictions.json only supplies the starting rows, and a row added in the app is never overwritten
CREATE TABLE IF NOT EXISTS jurisdictions (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL CHECK (btrim(name) <> ''),
  type           TEXT NOT NULL CHECK (btrim(type) <> ''),  -- a label for people (federal, state, territory, tribal, county, city); no logic reads it
  parents        TEXT[] NOT NULL DEFAULT '{}',             -- jurisdictions this one sits under; empty for a root, more than one is allowed
  effective_from DATE NOT NULL DEFAULT CURRENT_DATE,       -- the day the platform began using it; each rule carries its own dates
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS rule_records (
  rule_key     TEXT PRIMARY KEY,            -- id | jurisdiction | effective.from
  id           TEXT NOT NULL,
  jurisdiction TEXT NOT NULL,               -- the jurisdiction that issued the rule (reference_data/jurisdictions.json)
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
  agency_id     TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS rule_changes_status ON rule_changes (agency_id, status, proposed_at DESC);
-- One open proposal per rule version, so two people cannot queue conflicting edits.
CREATE UNIQUE INDEX IF NOT EXISTS rule_changes_one_open ON rule_changes (rule_key) WHERE status = 'proposed';

-- ===== Adds the governing-source check for rule records: rule_governing_valid() and a constraint requiring complete governing sources on rules writ



-- ===== Creates policy_documents, the register of Federal and State notices, memos and handbook changes with a reviewer's decision on whether each a
CREATE TABLE IF NOT EXISTS policy_documents (
  id           TEXT PRIMARY KEY,
  agency_id    TEXT NOT NULL,
  doc_type     TEXT NOT NULL CHECK (doc_type IN ('action_transmittal','information_memo','fna_memo','qc_policy_memo','regulation','handbook','other')),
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
  UNIQUE (agency_id, identifier)
);
CREATE INDEX IF NOT EXISTS policy_documents_status ON policy_documents (agency_id, status, registered_at DESC);

-- ===== Hardens audit_log: a unique index stops the hash chain from forking, and a statement trigger blocks TRUNCATE
CREATE UNIQUE INDEX IF NOT EXISTS audit_log_one_successor ON audit_log (agency_id, prev_hash);
-- TRUNCATE does not fire row triggers, so the append-only rule needs its own statement trigger.
DROP TRIGGER IF EXISTS audit_no_truncate ON audit_log;
CREATE TRIGGER audit_no_truncate BEFORE TRUNCATE ON audit_log FOR EACH STATEMENT EXECUTE FUNCTION audit_log_immutable();

-- ===== Creates case_results, the frozen result a case was cleared with (item 8, allotment, error amount, input hash, rule trace)
CREATE TABLE IF NOT EXISTS case_results (
  case_id      text NOT NULL REFERENCES cases(id),
  round        integer NOT NULL DEFAULT 1,
  agency_id    text NOT NULL,
  item8        integer NOT NULL CHECK (item8 BETWEEN 1 AND 4),
  allotment_cents  bigint NOT NULL,
  error_amount_cents bigint NOT NULL CHECK (error_amount_cents >= 0),
  below_tier   boolean NOT NULL,
  item71       integer CHECK (item71 BETWEEN 1 AND 5), -- FNS-380-1 Item 71 allotment test code; empty when it cannot be decided from the inputs (X-22.6)
  input_hash   text NOT NULL CHECK (input_hash ~ '^[0-9a-f]{64}$'),
  rule_trace   text NOT NULL,
  rule_set_hash text NOT NULL CHECK (rule_set_hash ~ '^[0-9a-f]{64}$'), -- SHA-256 of the dated rules used, so the same rules can be proven later (X-10.4)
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

-- ===== The FNS-245 findings a negative case was cleared with (Handbook 310 s.1350.4, s.1370). Frozen like case_results: no change, no removal.
CREATE TABLE IF NOT EXISTS negative_case_results (
  case_id      TEXT NOT NULL REFERENCES cases(id),
  round        INTEGER NOT NULL DEFAULT 1,
  agency_id    TEXT NOT NULL,
  disposition  TEXT NOT NULL CHECK (disposition IN ('1','2','3','4')),  -- FNS-245 item N
  finding      TEXT CHECK (finding IN ('valid','invalid')),             -- set when the review is complete (item N code 1)
  action_type  TEXT,  -- item H
  notice       TEXT,  -- item J
  reason       TEXT,  -- item K
  reason_valid TEXT,  -- item L
  expanded     TEXT,  -- item M
  other_reason TEXT,  -- item M(b)
  save_exclusion TEXT,  -- 7 CFR 275.13(c)(2): the SAVE facts and the test result, JSON, when the reviewer recorded them on a complete review
  variances    TEXT,  -- FNS-245 items O and P: JSON list of {element, nature}, up to 3; null when none
  input_hash   TEXT NOT NULL CHECK (input_hash ~ '^[0-9a-f]{64}$'),
  frozen_by    TEXT NOT NULL,
  frozen_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (case_id, round),
  CHECK ((disposition = '1') = (finding IS NOT NULL))
);
DROP TRIGGER IF EXISTS negative_case_results_no_change ON negative_case_results;
CREATE TRIGGER negative_case_results_no_change BEFORE UPDATE OR DELETE ON negative_case_results FOR EACH ROW EXECUTE FUNCTION case_results_immutable();
DROP TRIGGER IF EXISTS negative_case_results_no_truncate ON negative_case_results;
CREATE TRIGGER negative_case_results_no_truncate BEFORE TRUNCATE ON negative_case_results FOR EACH STATEMENT EXECUTE FUNCTION case_results_immutable();

-- ===== Adds a trigger on cases that fixes the findings and disposition of a cleared case and of a released case (sent to the Federal office, FNA), so only the release step can touch them.
-- Two paths set a session value for one case id: the Regional Office return (qcp.regional_return) and a supervisor's reopen (qcp.case_reopen).
-- The reopen value lets a cleared case go back to supervisory review only: it clears cleared_by and cleared_at and leaves the findings as they are.
CREATE OR REPLACE FUNCTION cases_protect_findings() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE released integer := stage_mark('released'); cleared integer := stage_mark('cleared');
BEGIN
  IF current_setting('qcp.regional_return', true) = OLD.id THEN RETURN NEW; END IF;
  IF current_setting('qcp.case_reopen', true) = OLD.id AND OLD.stage = cleared AND NEW.stage = stage_mark('supervisory_review')
      AND NEW.cleared_by IS NULL AND NEW.cleared_at IS NULL
      AND NEW.item8 IS NOT DISTINCT FROM OLD.item8 AND NEW.disposition IS NOT DISTINCT FROM OLD.disposition
      AND NEW.error_amount IS NOT DISTINCT FROM OLD.error_amount AND NEW.reviewer_id IS NOT DISTINCT FROM OLD.reviewer_id THEN
    RETURN NEW;
  END IF;
  IF OLD.stage = released AND (NEW.stage IS DISTINCT FROM OLD.stage OR NEW.data IS DISTINCT FROM OLD.data OR NEW.item8 IS DISTINCT FROM OLD.item8 OR NEW.disposition IS DISTINCT FROM OLD.disposition
      OR NEW.error_amount IS DISTINCT FROM OLD.error_amount OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id
      OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at) THEN
    RAISE EXCEPTION 'The findings of a case sent to the Federal office cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.stage = cleared AND (NEW.item8 IS DISTINCT FROM OLD.item8 OR NEW.disposition IS DISTINCT FROM OLD.disposition OR NEW.error_amount IS DISTINCT FROM OLD.error_amount
      OR NEW.reviewer_id IS DISTINCT FROM OLD.reviewer_id OR NEW.cleared_by IS DISTINCT FROM OLD.cleared_by OR NEW.cleared_at IS DISTINCT FROM OLD.cleared_at
      OR (NEW.stage IS DISTINCT FROM OLD.stage AND NEW.stage <> released)) THEN
    RAISE EXCEPTION 'A cleared case can only be sent to the Federal office. Its findings cannot be changed.' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cases_protect_findings ON cases;
CREATE TRIGGER cases_protect_findings BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_protect_findings();

-- ===== Adds users.supervisor_id so each QC reviewer reports to exactly one supervisor, and blocks a user from supervising themselves
CREATE INDEX IF NOT EXISTS users_supervisor_idx ON users (agency_id, supervisor_id);

-- ===== Replaces rule_governing_valid() so every rule at tier 0 or 1 must name complete governing sources, with no exemption for seeded rules, and e


-- ===== Creates client contact preferences and consent, an append-only consent history, and the delivery log of messages sent to households
CREATE TABLE IF NOT EXISTS contact_preferences (
  agency_id text NOT NULL,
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
  PRIMARY KEY (agency_id, case_ref, channel)
);

-- Append-only record of every grant and revocation.
CREATE TABLE IF NOT EXISTS consent_events (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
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
  agency_id text NOT NULL,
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
  UNIQUE (agency_id, case_ref, channel, template, milestone)
);
CREATE INDEX IF NOT EXISTS notification_messages_due ON notification_messages (agency_id, status, next_attempt_at);

-- ===== Creates staff alert rules, alerts, snooze and escalate actions, preferences and email records, and records when a case entered its current s
CREATE OR REPLACE FUNCTION cases_stage_entered() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.stage IS DISTINCT FROM OLD.stage THEN NEW.stage_entered_at := now(); END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS cases_stage_entered_trg ON cases;
CREATE TRIGGER cases_stage_entered_trg BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_stage_entered();

CREATE TABLE IF NOT EXISTS alert_rules (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  name text NOT NULL,
  trigger text NOT NULL CHECK (trigger IN ('days_to_deadline','days_in_stage','item_missing','federal_return','returned_mail','plan_due_soon','plan_overdue','office_case_error_rate','office_dollar_error_rate','manual_changed','hearing_decision_due','hearing_compliance_due','qa_correction_due','qa_flag_list','training_refresher','model_accuracy','dispute_arbitration_due')),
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
  UNIQUE (agency_id, name)
);

CREATE TABLE IF NOT EXISTS alerts (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  rule_id uuid NOT NULL REFERENCES alert_rules(id),
  case_id text NOT NULL,
  case_ref text NOT NULL,
  subject_kind text NOT NULL DEFAULT 'case' CHECK (subject_kind IN ('case','plan','office','manual','hearing','qa_error','qa_list','training','model','dispute')),
  recipient_id text NOT NULL,
  message text NOT NULL,
  status text NOT NULL CHECK (status IN ('open','acknowledged','snoozed','escalated','resolved')),
  snoozed_until timestamptz,
  escalated_to text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
-- One live alert per rule, case and recipient: this is the cooldown guard against duplicates.
CREATE UNIQUE INDEX IF NOT EXISTS alerts_one_live ON alerts (agency_id, rule_id, case_id, recipient_id) WHERE resolved_at IS NULL;
CREATE INDEX IF NOT EXISTS alerts_recipient ON alerts (agency_id, recipient_id, status);

CREATE TABLE IF NOT EXISTS alert_actions (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  alert_id uuid NOT NULL REFERENCES alerts(id),
  action text NOT NULL CHECK (action IN ('acknowledge','snooze','escalate','resolve')),
  actor_id text NOT NULL,
  note text,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alert_preferences (
  agency_id text NOT NULL,
  user_id text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('individual','summary')) DEFAULT 'individual',
  email_enabled boolean NOT NULL DEFAULT true,
  PRIMARY KEY (agency_id, user_id)
);

-- Emails to staff: one row per message, so a daily summary or a retry is visible.
CREATE TABLE IF NOT EXISTS alert_emails (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  user_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('individual','summary')),
  body text NOT NULL,
  status text NOT NULL CHECK (status IN ('sent','failed')),
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- ===== Creates versioned letter templates, generated letters, print batches and returned-mail tracking, and widens the contact kinds to cover lette
CREATE TABLE IF NOT EXISTS letter_templates (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('interview_request','verification_request','reminder','adverse_action')),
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
  translation_reviewed_by text,
  translation_reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id, kind, language, version)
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

-- The State's languages for letters, each with the language-assistance tagline the State supplies (fair hearing wording is in letter_legal_sections). Nothing is shipped: required wording comes from the State's approved notices.
CREATE TABLE IF NOT EXISTS letter_languages (
  agency_id text NOT NULL,
  language text NOT NULL,
  label text NOT NULL,
  tagline text NOT NULL DEFAULT '',
  source_note text,
  enabled boolean NOT NULL DEFAULT true,
  rtl boolean NOT NULL DEFAULT false,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, language)
);
-- Titled sections of required wording (such as fair hearing rights), each with the source the State copied it from. Nothing is shipped.
CREATE TABLE IF NOT EXISTS letter_legal_sections (
  agency_id text NOT NULL,
  language text NOT NULL,
  section_key text NOT NULL,
  title text NOT NULL,
  content text NOT NULL,
  source text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  enabled boolean NOT NULL DEFAULT true,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, language, section_key)
);
-- One row per State: the reading grade letters should not go above. A letter above it is flagged, not blocked.
CREATE TABLE IF NOT EXISTS letter_settings (
  agency_id text PRIMARY KEY,
  max_grade integer NOT NULL DEFAULT 8 CHECK (max_grade BETWEEN 3 AND 16),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS letter_batches (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  created_by text NOT NULL,
  letter_count integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS letters (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  template_id uuid NOT NULL REFERENCES letter_templates(id),
  kind text NOT NULL,
  template_version integer NOT NULL,
  rendered text NOT NULL,
  language text NOT NULL DEFAULT 'en',
  address text,
  sent_on date NOT NULL,
  response_due date NOT NULL,
  status text NOT NULL CHECK (status IN ('generated','batched','returned')) DEFAULT 'generated',
  batch_id uuid REFERENCES letter_batches(id),
  returned_on date,
  return_reason text,
  -- X-13.3: what the change-of-address check said. A moved or undeliverable address holds the letter until a person decides; an outage of the check does not.
  address_check text NOT NULL DEFAULT 'not_checked' CHECK (address_check IN ('not_checked','ok','moved','undeliverable','unavailable')),
  address_check_provider text,
  suggested_address text,
  address_reviewed_by text,
  address_reviewed_at timestamptz,
  address_review_note text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS letters_case ON letters (agency_id, case_id);
-- 7 CFR 275.12(g)(1)(ii): only certified mail with a return receipt counts toward a finding that a household refused to cooperate. These two fields hold the proof.
ALTER TABLE letters ADD COLUMN IF NOT EXISTS certified_tracking_number TEXT;
ALTER TABLE letters ADD COLUMN IF NOT EXISTS return_receipt_on DATE;

-- A-62: the PDF of each letter, made once when its batch is made and never changed. The sha256 lets an auditor prove the file is the one that was mailed. The bytes live here, not in letters, so the letters table stays small.
CREATE TABLE IF NOT EXISTS letter_pdfs (
  letter_id uuid PRIMARY KEY REFERENCES letters(id),
  agency_id text NOT NULL,
  pdf bytea NOT NULL,
  sha256 text NOT NULL CHECK (sha256 ~* '^sha256:[0-9a-f]{64}$'),
  created_at timestamptz NOT NULL DEFAULT now()
);


-- ===== Language access: household language choices (with where each came from), interpreter requests, the plain-language word list, and a saved check record for each letter.
CREATE TABLE IF NOT EXISTS language_preferences (
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  spoken_language text,
  written_language text,
  needs_interpreter boolean NOT NULL DEFAULT false,
  source text NOT NULL CHECK (source IN ('self_reported','state_system','worker_entered')),
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, case_id)
);
-- A request for an interpreter. When the State names a booking service, it is called when the request is made; the answer is kept here and the request stays open if the service fails.
CREATE TABLE IF NOT EXISTS interpreter_requests (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text REFERENCES cases(id),
  language text NOT NULL,
  service_type text NOT NULL,
  context text NOT NULL,
  needed_on date,
  status text NOT NULL DEFAULT 'requested',
  note text,
  requested_by text NOT NULL,
  booking text NOT NULL DEFAULT 'not_booked' CHECK (booking IN ('not_booked','booked','declined','unavailable')),
  booking_provider text,
  booking_reference text,
  booked_for date,
  booking_note text,
  booking_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS interpreter_requests_agency ON interpreter_requests (agency_id, status, needed_on);
-- The State's lists for interpreter requests: kinds of help, where the interpreter is used, and the steps a request moves through. The code never changes; the label, order and whether it can be picked are the State's to edit. Built-in choices go in on first use.
CREATE TABLE IF NOT EXISTS interpreter_options (
  agency_id text NOT NULL,
  list_kind text NOT NULL CHECK (list_kind IN ('service_type','context','status')),
  code text NOT NULL,
  label text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, list_kind, code)
);
-- Words and phrases to flag in letters, each with a plainer choice. The State enters and edits this list in the admin screen; nothing is built into the code.
CREATE TABLE IF NOT EXISTS plain_language_terms (
  agency_id text NOT NULL,
  term text NOT NULL,
  plain text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, term)
);
-- What was checked when a letter was made: a fingerprint of the wording, its grade and the limit then, flagged words, and whether the translation was reviewed.
CREATE TABLE IF NOT EXISTS letter_checks (
  letter_id uuid PRIMARY KEY REFERENCES letters(id),
  agency_id text NOT NULL,
  language text NOT NULL,
  text_hash text NOT NULL,
  grade numeric,
  max_grade integer NOT NULL,
  flagged_terms text[] NOT NULL DEFAULT '{}',
  translation_status text NOT NULL,
  checked_at timestamptz NOT NULL DEFAULT now()
);


-- ===== Notice clocks and fair hearings. One set of day counts per State (federal defaults, editable), one anchor row per adverse notice, and the hearing record that hangs off it.
CREATE TABLE IF NOT EXISTS notice_settings (
  agency_id text PRIMARY KEY,
  appeal_window_days integer NOT NULL DEFAULT 90 CHECK (appeal_window_days BETWEEN 1 AND 365),
  aid_pending_days integer NOT NULL DEFAULT 10 CHECK (aid_pending_days BETWEEN 0 AND 90),
  advance_notice_days integer NOT NULL DEFAULT 10 CHECK (advance_notice_days BETWEEN 0 AND 90),
  final_action_days integer NOT NULL DEFAULT 60 CHECK (final_action_days BETWEEN 1 AND 365),
  -- Days to carry out a reversed or remanded decision. 7 CFR 273.15(c)(1): an increase "shall be reflected in the household's EBT account within 10 days of the receipt of the hearing decision". The agency may set more days only to use the household's normal issuance cycle.
  compliance_days integer NOT NULL DEFAULT 10 CHECK (compliance_days BETWEEN 1 AND 365),
  -- Most continuances one hearing may get. An agency choice: 7 CFR 273.15 sets no federal limit on the number of postponements of a fair hearing.
  max_continuances integer NOT NULL DEFAULT 3 CHECK (max_continuances BETWEEN 0 AND 20),
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- The notice a household received that starts the clocks: notice date, when the change takes effect, and the benefit before the change.
CREATE TABLE IF NOT EXISTS notice_anchors (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  kind text NOT NULL,
  notice_date date NOT NULL,
  effective_date date,
  prior_benefit numeric,
  source text NOT NULL CHECK (source IN ('state_system','letter','worker_entered')),
  letter_id uuid REFERENCES letters(id),
  recorded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id, case_id, kind, notice_date)
);
CREATE TABLE IF NOT EXISTS hearings (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  anchor_id uuid NOT NULL REFERENCES notice_anchors(id),
  requested_on date NOT NULL,
  status text NOT NULL CHECK (status IN ('requested','scheduled','held','decision_review','decided','withdrawn')) DEFAULT 'requested',
  scheduled_for date,
  scheduled_by text,
  hearing_officer text,
  final_action_due date NOT NULL,
  aid_pending text NOT NULL CHECK (aid_pending IN ('none','active','resolved','opted_out')) DEFAULT 'none',
  frozen_benefit numeric,
  opt_out_note text,
  interpreter_request_id uuid REFERENCES interpreter_requests(id),
  record_ref text,
  outcome text CHECK (outcome IN ('upheld','reversed','remanded','dismissed')),
  findings text,
  conclusions text,
  order_text text,
  drafted_by text,
  reviewed_by text,
  decided_on date,
  compliance_due date,
  complied_on date,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- Only one open hearing per notice.
CREATE UNIQUE INDEX IF NOT EXISTS hearings_one_open ON hearings (agency_id, anchor_id) WHERE status <> 'withdrawn';
CREATE TABLE IF NOT EXISTS hearing_continuances (
  id uuid PRIMARY KEY,
  hearing_id uuid NOT NULL REFERENCES hearings(id),
  requested_by text NOT NULL,
  asked_by text NOT NULL CHECK (asked_by IN ('household','agency')),
  reason text NOT NULL,
  status text NOT NULL CHECK (status IN ('requested','granted','denied')) DEFAULT 'requested',
  decided_by text,
  new_date date,
  created_at timestamptz NOT NULL DEFAULT now()
);


-- ===== Adds the optional call-center tables: a call log keyed by a caller hash, and a callback queue, plus an address hash on contact preferences f
CREATE INDEX IF NOT EXISTS contact_prefs_hash ON contact_preferences (agency_id, address_hash);

CREATE TABLE IF NOT EXISTS call_records (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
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
CREATE INDEX IF NOT EXISTS call_records_case ON call_records (agency_id, case_id);

CREATE TABLE IF NOT EXISTS callback_requests (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  language text NOT NULL,
  due_at timestamptz NOT NULL,
  status text NOT NULL CHECK (status IN ('pending','claimed','done','cancelled')) DEFAULT 'pending',
  claimed_by text,
  outcome text,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS callbacks_open ON callback_requests (agency_id, status, due_at);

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
  agency_id TEXT NOT NULL,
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
  -- X-17.5: how long a pass is good for, and how many days before it runs out the refresher reminder goes. The State sets both; neither has a default.
  valid_months INTEGER CHECK (valid_months IS NULL OR valid_months BETWEEN 1 AND 120),
  refresher_days INTEGER CHECK (refresher_days IS NULL OR refresher_days BETWEEN 1 AND 365),
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','retired')),
  created_by TEXT NOT NULL,
  published_by TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, code)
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
  agency_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','passed','failed')),
  best_score INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  UNIQUE (module_id, user_id)
);
-- X-17.5: a pass issues a certificate with an expiry date. A newer pass supersedes the older one. The refresher reminder is sent once per certificate.
CREATE TABLE IF NOT EXISTS training_certificates (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  module_id TEXT NOT NULL REFERENCES training_modules(id),
  user_id TEXT NOT NULL REFERENCES users(id),
  serial TEXT NOT NULL,
  module_code TEXT NOT NULL,
  module_title TEXT NOT NULL,
  score INTEGER,
  issued_on DATE NOT NULL,
  expires_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'current' CHECK (status IN ('current','superseded')),
  refresher_sent_on DATE,
  UNIQUE (agency_id, serial)
);
CREATE INDEX IF NOT EXISTS training_certificates_user ON training_certificates (agency_id, user_id, status);
CREATE TABLE IF NOT EXISTS training_assignments (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
  code TEXT NOT NULL,
  title TEXT NOT NULL,
  module_id TEXT REFERENCES training_modules(id),
  modules_needed INTEGER CHECK (modules_needed IS NULL OR modules_needed >= 1),
  CHECK ((module_id IS NOT NULL) <> (modules_needed IS NOT NULL)),
  UNIQUE (agency_id, code)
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
  agency_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_evidence (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (name IN ('availability_pct','backup_interval_hours','rpo_minutes','rto_minutes','restore_test_interval_days','scan_fix_days_critical','scan_fix_days_high','scan_fix_days_moderate','scan_fix_days_low','pen_test_interval_days','incident_notify_hours','incident_drill_interval_days')),
  value NUMERIC NOT NULL CHECK (value > 0),
  agreement_ref TEXT NOT NULL,
  agreed_on DATE NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_incidents (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  detected_at TIMESTAMPTZ NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('low','moderate','high','critical')),
  involves_client_data BOOLEAN NOT NULL,
  summary TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS ops_incident_updates (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  FOREACH t IN ARRAY ARRAY['deployment_marker','ops_evidence','ops_releases','ops_targets','ops_incidents','ops_incident_updates','letter_pdfs'] LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS %I_append_only ON %I', t, t);
    EXECUTE format('CREATE TRIGGER %I_append_only BEFORE UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION ops_append_only()', t, t);
  END LOOP;
END $$;

-- ===== Creates case_events, the permanent history of every stage change and assignment change with who, when and why
CREATE TABLE IF NOT EXISTS case_events (
  id BIGSERIAL PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  kind TEXT NOT NULL CHECK (kind IN ('stage','assignment')),
  from_value TEXT,
  to_value TEXT NOT NULL,
  how TEXT NOT NULL DEFAULT 'normal' CHECK (how IN ('normal','skip','return','system','reopen')),  -- reopen: a supervisor sent a cleared case back to supervisory review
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
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  outcome TEXT NOT NULL CHECK (outcome IN ('approved','returned','disagreement')),
  letter_date DATE NOT NULL,
  note TEXT NOT NULL,
  dispute_id TEXT,
  reopened_to TEXT,
  prior_item8 INTEGER,
  prior_error_cents BIGINT,
  -- Elements (item 12 codes, as a JSON list) the Regional Office found differently from the State. Needed for a return or disagreement (X-15.2).
  elements TEXT NOT NULL DEFAULT '[]',
  recorded_by TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);
DROP TRIGGER IF EXISTS regional_outcomes_append_only ON regional_outcomes;
CREATE TRIGGER regional_outcomes_append_only BEFORE UPDATE OR DELETE ON regional_outcomes FOR EACH ROW EXECUTE FUNCTION ops_append_only();


-- Only a recorded Regional Office return lifts the release lock, for that one case, inside one transaction.

-- ===== Creates break_glass_requests for the local emergency administrator account, which is off by default and enabled only after two approvals fro
CREATE TABLE IF NOT EXISTS break_glass_requests (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  requested_by TEXT NOT NULL REFERENCES users(id),
  reason TEXT NOT NULL,
  approvals TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','enabled','expired','closed','cancelled')),
  enabled_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- One open request per agency: two requests sent at the same moment cannot both be saved.
CREATE UNIQUE INDEX IF NOT EXISTS break_glass_requests_one_open ON break_glass_requests (agency_id) WHERE status IN ('pending','enabled');

-- ===== SEC-101(c): a privileged role an administrator gives by hand waits here until the role of gate HG-14 (security manager), not the requester and not the person, approves or refuses it (NIST 800-53 AC-2, AC-5). A request sent while the account is turned off also turns it back on when approved.
CREATE TABLE IF NOT EXISTS role_grant_requests (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id),
  roles TEXT NOT NULL,                             -- JSON list of the full role set the account gets on approval (at least one privileged role)
  roles_at_request TEXT NOT NULL CHECK (jsonb_typeof(roles_at_request::jsonb) = 'array'),  -- the account's roles when the request was sent, a sorted JSON list; approval is refused when the roles now differ (NIST 800-53 AC-2(7))
  requested_by TEXT NOT NULL REFERENCES users(id),
  requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','refused')),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  reason TEXT,                                     -- why the decider approved or refused
  CHECK ((status = 'pending') = (decided_at IS NULL)),
  -- An approval is always a second person's. A refusal may also be a later role change or a turn-off or turn-on closing the request.
  CHECK (status <> 'approved' OR (decided_by IS NOT NULL AND decided_by <> requested_by AND decided_by <> user_id))
);
CREATE INDEX IF NOT EXISTS role_grant_requests_pending ON role_grant_requests (agency_id, status);
-- One waiting request per account at a time, so two requests sent at once cannot both wait.
CREATE UNIQUE INDEX IF NOT EXISTS role_grant_requests_one_waiting ON role_grant_requests (agency_id, user_id) WHERE status = 'pending';

-- ===== Replaces rule_governing_valid() so a governing source marked readOnline needs no stored digest, though a digest that is given must still be 

-- ===== Creates the unchangeable log of policy-chat exchanges tied to the audit chain and optionally to a case, and the per-agency feature switches,
CREATE TABLE IF NOT EXISTS feature_switches (
  agency_id TEXT NOT NULL,
  key TEXT NOT NULL,
  enabled BOOLEAN NOT NULL,
  reason TEXT,
  changed_by TEXT NOT NULL,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, key)
);
CREATE TABLE IF NOT EXISTS policy_chat_threads (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS policy_chat_thread_user ON policy_chat_threads (agency_id, user_id, created_at);
CREATE TABLE IF NOT EXISTS policy_chat_exchanges (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  asked_by TEXT NOT NULL,
  thread_id TEXT REFERENCES policy_chat_threads(id),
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
CREATE INDEX IF NOT EXISTS policy_chat_user ON policy_chat_exchanges (agency_id, asked_by, created_at);
CREATE OR REPLACE FUNCTION policy_chat_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'policy chat exchanges cannot be changed or removed' USING ERRCODE = 'check_violation'; END $$;
DROP TRIGGER IF EXISTS policy_chat_no_change ON policy_chat_exchanges;
CREATE TRIGGER policy_chat_no_change BEFORE UPDATE OR DELETE ON policy_chat_exchanges FOR EACH ROW EXECUTE FUNCTION policy_chat_immutable();
-- The person's decision on each answer (X-10.1). Rows are added, never changed; the latest row for a person and exchange is the current decision.
CREATE TABLE IF NOT EXISTS policy_chat_feedback (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  exchange_id TEXT NOT NULL REFERENCES policy_chat_exchanges(id),
  user_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('used','not_useful','wrong')),
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS policy_chat_feedback_ex ON policy_chat_feedback (exchange_id, created_at);
DROP TRIGGER IF EXISTS policy_chat_feedback_no_change ON policy_chat_feedback;
CREATE TRIGGER policy_chat_feedback_no_change BEFORE UPDATE OR DELETE ON policy_chat_feedback FOR EACH ROW EXECUTE FUNCTION policy_chat_immutable();
-- Policy text cut into sections for the chat's meaning-based search (policyChat.search). One row per section of a stored source document:
-- the keyword-search passages it covers and the agency's embedding of its text. Rows are rebuilt by npm run chunks:ingest when a source's
-- text or the embedding model changes; the source documents in settings/sources stay the record.
-- The vector type comes from pgvector, which server/db/client.ts creates as the migration login before this file runs.
CREATE TABLE IF NOT EXISTS policy_chunks (
  id              TEXT NOT NULL,                    -- sec:<source id>#<n>, unique within one agency
  agency_id       TEXT NOT NULL,
  source_id       TEXT NOT NULL,                    -- the id in settings/sources/manifest.json
  citation        TEXT NOT NULL,
  section         TEXT,                             -- the heading the section starts at, such as "§ 275.11 sampling"
  jurisdiction    TEXT,                             -- two-letter code for one jurisdiction's document; null for federal material
  passage_ids     TEXT[] NOT NULL,                  -- the keyword-search passages (src:<source id>#<n>) the section covers
  text_sha256     TEXT NOT NULL,
  embedding_model TEXT NOT NULL,
  embedding       vector(1024) NOT NULL,            -- the one place the size is set; npm run chunks:ingest reads it and refuses a model that makes another
  ingested_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, id)
);
CREATE INDEX IF NOT EXISTS policy_chunks_source ON policy_chunks (agency_id, source_id);
-- HNSW needs no training rows, so it can be built on an empty table (pgvector 0.8 README, read 2026-11-06); m and ef_construction stay at pgvector's defaults.
CREATE INDEX IF NOT EXISTS policy_chunks_embedding ON policy_chunks USING hnsw (embedding vector_cosine_ops);

-- ===== Creates case document storage: content-hashed versions, a data-driven requirement catalog, a verification checklist, electronic verification
CREATE TABLE IF NOT EXISTS document_requirements (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  code text NOT NULL,                       -- e.g. EXEMPT.DIS
  kind text NOT NULL CHECK (kind IN ('exemption','income','identity','residence','expense','resource','other')),
  title text NOT NULL,
  plain_language text NOT NULL,             -- what to tell the household, in plain words
  accepted_types text[] NOT NULL,           -- document subtypes that satisfy it
  max_age_days integer,                     -- staleness window; null = does not go stale
  basis text,                               -- citation text, e.g. 7 CFR 273.24(c)
  basis_source_id text,                     -- stored source (settings/sources) the quote was checked against
  basis_quote text,                         -- text that appears verbatim in that source
  rule_id text,                             -- optional link to a rule in the rules engine
  status text NOT NULL CHECK (status IN ('candidate','approved','retired')) DEFAULT 'candidate',
  origin text NOT NULL DEFAULT 'authored',  -- 'authored' or 'recovered' (seeded from the earlier system)
  authored_by text NOT NULL,
  approved_by text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (agency_id, code)
);

-- Electronic verification sources: governed readiness decides what is live. Nothing is live without a governed record.
CREATE TABLE IF NOT EXISTS verification_sources (
  agency_id text NOT NULL,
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
  PRIMARY KEY (agency_id, source_id)
);

-- A document filed to a case. The row is the folder; versions hold the content.
CREATE TABLE IF NOT EXISTS case_documents (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  doc_type text NOT NULL,                   -- subtype, e.g. PAYSTUB
  category text NOT NULL,
  title text NOT NULL,
  period_start date,                        -- what period the document covers
  period_end date,
  state text NOT NULL CHECK (state IN ('received','under_review','accepted','rejected','superseded','disposed')) DEFAULT 'received',
  retention_category text NOT NULL DEFAULT 'qc_case_record',
  keep_until date,
  hold boolean NOT NULL DEFAULT false,
  hold_reason text,
  scheduled_for_disposal boolean NOT NULL DEFAULT false,
  uploaded_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS case_documents_case_idx ON case_documents (agency_id, case_id);

CREATE TABLE IF NOT EXISTS case_document_versions (
  id uuid PRIMARY KEY,
  document_id uuid NOT NULL REFERENCES case_documents(id),
  agency_id text NOT NULL,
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
  agency_id text NOT NULL,
  case_id text NOT NULL REFERENCES cases(id),
  requirement_code text NOT NULL,
  document_id uuid NOT NULL REFERENCES case_documents(id),
  version integer NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('verified','not_acceptable')),
  note text,
  verified_by text NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS document_verifications_case_idx ON document_verifications (agency_id, case_id);

-- Disposal: proposed by one person, approved by another; the log is permanent and never holds content.
CREATE TABLE IF NOT EXISTS document_disposals (
  id uuid PRIMARY KEY,
  agency_id text NOT NULL,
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
  IF NEW.case_id IS DISTINCT FROM OLD.case_id OR NEW.agency_id IS DISTINCT FROM OLD.agency_id THEN RAISE EXCEPTION 'a document cannot move between cases'; END IF;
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
  agency_id text NOT NULL,
  sample_month text NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  universe_size integer NOT NULL CHECK (universe_size >= 0),
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, sample_month, case_type)
);

CREATE TABLE IF NOT EXISTS sample_plans (
  agency_id text NOT NULL,
  fiscal_year integer NOT NULL CHECK (fiscal_year BETWEEN 2000 AND 2100),
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  avg_monthly_caseload integer NOT NULL CHECK (avg_monthly_caseload >= 0),
  formula text NOT NULL CHECK (formula IN ('standard','reduced','alternative')),   -- 'alternative': a design FNA approved under 7 CFR 275.11(b)(4)
  required_annual integer NOT NULL,   -- from the 275.11(b) formula, or for an alternative design the size FNA approved (275.11(b)(4) gives no formula)
  rule_id text NOT NULL,
  rule_tier integer NOT NULL,
  reliability_statement boolean NOT NULL DEFAULT false,   -- the sampling-plan statement 275.11(a)(2)(iii)/(iv) that the reduced formulas require
  fna_approval_ref text CHECK (fna_approval_ref IS NULL OR length(fna_approval_ref) BETWEEN 1 AND 200),   -- reference of the FNA approval of an alternative design (7 CFR 275.11(b)(4))
  set_by text NOT NULL,
  set_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, fiscal_year, case_type)
);

CREATE TABLE IF NOT EXISTS sample_list (
  agency_id text NOT NULL,
  sample_month text NOT NULL,
  case_type text NOT NULL CHECK (case_type IN ('Active','Negative')),
  review_no text NOT NULL,
  case_number text NOT NULL,
  household_id text,   -- the State's household identifier, kept exactly as supplied (X-20.1)
  client_id text,      -- the State's client identifier for the household head, kept exactly as supplied (X-20.1)
  loaded_by text NOT NULL,
  loaded_at timestamptz NOT NULL DEFAULT now(),
  case_id text REFERENCES cases(id),
  PRIMARY KEY (agency_id, review_no)
);
CREATE INDEX IF NOT EXISTS sample_list_month_idx ON sample_list (agency_id, sample_month, case_type);

-- A frame or plan that has been used is corrected by writing a new value, never by deleting history: changes are kept in the audit chain.
-- The list is append-only apart from linking the case that was created from a row.
CREATE OR REPLACE FUNCTION sample_list_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the sample list cannot be deleted from'; END IF;
  IF NEW.review_no IS DISTINCT FROM OLD.review_no OR NEW.case_number IS DISTINCT FROM OLD.case_number OR NEW.sample_month IS DISTINCT FROM OLD.sample_month OR NEW.case_type IS DISTINCT FROM OLD.case_type OR NEW.household_id IS DISTINCT FROM OLD.household_id OR NEW.client_id IS DISTINCT FROM OLD.client_id THEN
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
  agency_id TEXT NOT NULL,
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
CREATE INDEX IF NOT EXISTS household_members_dob_idx ON household_members (agency_id, dob_hash) WHERE dob_hash IS NOT NULL;

-- Person numbers are issued once and never reused. One number is one person within one State, never across States.
CREATE TABLE IF NOT EXISTS person_index (
  agency_id TEXT NOT NULL,
  person_no INTEGER NOT NULL CHECK (person_no > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, person_no)
);

-- One atomic counter per State issues the numbers. A statement that reads the maximum and adds one can hand the same number to two requests at once; this cannot.
CREATE TABLE IF NOT EXISTS person_counters (
  agency_id TEXT PRIMARY KEY,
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
  agency_id TEXT NOT NULL,
  member_id TEXT NOT NULL REFERENCES household_members(id),
  event TEXT NOT NULL CHECK (event IN ('link','unlink')),
  person_no INTEGER,
  method TEXT NOT NULL CHECK (method IN ('new','exact','confirmed','undone')),
  actor_id TEXT NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (agency_id, person_no) REFERENCES person_index (agency_id, person_no),
  CHECK ((event = 'link' AND person_no IS NOT NULL) OR (event = 'unlink' AND person_no IS NULL))
);
CREATE INDEX IF NOT EXISTS person_links_member_idx ON person_links (member_id, seq DESC);
CREATE INDEX IF NOT EXISTS person_links_person_idx ON person_links (agency_id, person_no);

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
CREATE INDEX IF NOT EXISTS webauthn_credentials_user ON webauthn_credentials (user_id);

-- ===== Creates access_changes: State-made changes to what a role may do, each versioned, effective-dated, with a reason, a legal or operational bas
CREATE TABLE IF NOT EXISTS access_changes (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS access_changes_version ON access_changes (agency_id, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_status ON access_changes (agency_id, status);
CREATE INDEX IF NOT EXISTS access_changes_proposed_by ON access_changes (proposed_by);
CREATE INDEX IF NOT EXISTS access_changes_approved_by ON access_changes (approved_by) WHERE approved_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_concurred_by ON access_changes (concurred_by) WHERE concurred_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rejected_by ON access_changes (rejected_by) WHERE rejected_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS access_changes_rollback_of ON access_changes (rollback_of) WHERE rollback_of IS NOT NULL;

-- ===== Creates second_look_predictions: one append-only row for every time the second-look list looked at a case, with the model, list digest, resu
CREATE TABLE IF NOT EXISTS second_look_predictions (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT REFERENCES cases(id),
  -- Which kind of look this was: a case already drawn for the QC sample, or a pass over the whole monthly file.
  run_kind TEXT NOT NULL CHECK (run_kind IN ('sampled_case','file_run')),
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10','learned')),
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
CREATE INDEX IF NOT EXISTS second_look_predictions_case ON second_look_predictions (agency_id, case_id, created_at);
CREATE INDEX IF NOT EXISTS second_look_predictions_month ON second_look_predictions (agency_id, sample_month, result);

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
  agency_id TEXT NOT NULL,
  sample_month TEXT NOT NULL CHECK (sample_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  budget TEXT NOT NULL CHECK (budget IN ('05','10','learned')),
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
CREATE INDEX IF NOT EXISTS second_look_runs_month ON second_look_runs (agency_id, sample_month, created_at);

CREATE TABLE IF NOT EXISTS second_look_worklist (
  run_id TEXT NOT NULL REFERENCES second_look_runs(id),
  prediction_id TEXT NOT NULL REFERENCES second_look_predictions(id),
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  -- Where the case sits on the supervisor's list. Position says nothing about risk: the list is in a seeded random order.
  position INT NOT NULL CHECK (position >= 1),
  -- Why the case is on the list. Hidden from the person working the list until they record a decision.
  arm TEXT NOT NULL CHECK (arm IN ('flagged','comparison')),
  PRIMARY KEY (run_id, prediction_id),
  UNIQUE (run_id, position)
);
CREATE INDEX IF NOT EXISTS second_look_worklist_case ON second_look_worklist (agency_id, case_id);
CREATE INDEX IF NOT EXISTS second_look_worklist_prediction ON second_look_worklist (prediction_id);

CREATE TABLE IF NOT EXISTS second_look_dispositions (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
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
  agency_id TEXT NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^([A-Za-z0-9_.-]+budget(05|10)|learned_[a-z0-9_]+)\.csv$'),
  roles TEXT NOT NULL CHECK (roles IN ('core','core,buffer')),
  -- SHA-256 of the list file's bytes that were scored. Approval refuses when the published list no longer has this digest (GRD-08).
  rules_sha256 TEXT NOT NULL CHECK (rules_sha256 ~ '^[0-9a-f]{64}$'),
  -- SHA-256 of the scoring code that scored it (SCORING_CODE_FILES in server/domain/second_look_rules.ts). Proposal, approval and each run refuse when the running code differs (GRD-08).
  code_sha256 TEXT NOT NULL CHECK (code_sha256 ~ '^[0-9a-f]{64}$'),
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
CREATE INDEX IF NOT EXISTS second_look_evidence_list ON second_look_evidence (agency_id, list_file, prepared_at DESC);
CREATE INDEX IF NOT EXISTS second_look_evidence_prepared_by ON second_look_evidence (prepared_by);

CREATE OR REPLACE FUNCTION second_look_evidence_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'second_look_evidence is append-only: prepare new evidence instead'; END $$;
DROP TRIGGER IF EXISTS second_look_evidence_no_change ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_change BEFORE UPDATE OR DELETE ON second_look_evidence FOR EACH ROW EXECUTE FUNCTION second_look_evidence_immutable();
DROP TRIGGER IF EXISTS second_look_evidence_no_truncate ON second_look_evidence;
CREATE TRIGGER second_look_evidence_no_truncate BEFORE TRUNCATE ON second_look_evidence FOR EACH STATEMENT EXECUTE FUNCTION second_look_evidence_immutable();

CREATE TABLE IF NOT EXISTS second_look_settings (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  -- NULL is the work list (the Extra check list). A code is one FNS 380-1 element whose published list is approved on its own, with its own versions; it names that element's file and rule roles only.
  element_code TEXT CHECK (element_code IS NULL OR element_code ~ '^[0-9a-z]+$'),
  -- Assigned when the change is approved; the active settings are the row with the highest version of the same list (element_code). Rolling back is a new proposal.
  version INTEGER,
  -- The version that was active when this was proposed (0 when nothing was). Approval is refused if that has moved.
  base_version INTEGER NOT NULL CHECK (base_version >= 0),
  enabled BOOLEAN NOT NULL,
  list_file TEXT NOT NULL CHECK (list_file ~ '^([A-Za-z0-9_.-]+budget(05|10)|learned_[a-z0-9_]+)\.csv$'),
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
  CONSTRAINT second_look_settings_emergency_off_only CHECK (NOT emergency OR enabled = false),
  CONSTRAINT second_look_settings_element_file CHECK (element_code IS NULL OR (list_file = 'learned_el' || element_code || '.csv' AND roles = 'core,buffer'))
);
CREATE UNIQUE INDEX IF NOT EXISTS second_look_settings_version ON second_look_settings (agency_id, COALESCE(element_code, ''), version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS second_look_settings_status ON second_look_settings (agency_id, element_code, status);
CREATE INDEX IF NOT EXISTS second_look_settings_proposed_by ON second_look_settings (proposed_by);
CREATE INDEX IF NOT EXISTS second_look_settings_decided_by ON second_look_settings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION second_look_settings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'second_look_settings is append-only: propose a new change instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.agency_id <> OLD.agency_id OR NEW.base_version <> OLD.base_version OR NEW.enabled <> OLD.enabled OR NEW.list_file <> OLD.list_file
     OR NEW.roles <> OLD.roles OR NEW.reason <> OLD.reason OR NEW.proposed_by <> OLD.proposed_by OR NEW.proposed_at <> OLD.proposed_at
     OR NEW.element_code IS DISTINCT FROM OLD.element_code OR NEW.evidence_id IS DISTINCT FROM OLD.evidence_id THEN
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
  agency_id TEXT NOT NULL,
  source_label TEXT NOT NULL CHECK (length(btrim(source_label)) > 0),
  mapping_id TEXT NOT NULL,
  mapping_version INTEGER NOT NULL CHECK (mapping_version > 0),
  -- One digest over every input file, so loading the same bytes twice is recognised and not repeated.
  files_sha256 TEXT NOT NULL CHECK (files_sha256 ~ '^[0-9a-f]{64}$'),
  n_cases INTEGER NOT NULL CHECK (n_cases >= 0),
  n_rejects INTEGER NOT NULL CHECK (n_rejects >= 0),
  loaded_by TEXT NOT NULL REFERENCES users(id),
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, source_label, files_sha256)
);
CREATE INDEX IF NOT EXISTS iee_extracts_loaded_by ON iee_extracts (loaded_by);

-- X-4.4: a scheduled pull of the two extract files from a configured folder or https source. Whoever turns it on is not the person who made it. Failures are retried a few times a day, then wait for the next day or a manual run.
CREATE TABLE IF NOT EXISTS iee_schedules (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  state_code TEXT NOT NULL CHECK (state_code ~ '^[A-Z]{2}$'),
  label TEXT NOT NULL CHECK (length(btrim(label)) > 0),
  kind TEXT NOT NULL CHECK (kind IN ('path','http')),
  cases_source TEXT NOT NULL,
  members_source TEXT NOT NULL,
  run_at TEXT NOT NULL CHECK (run_at ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  enabled BOOLEAN NOT NULL DEFAULT false,
  created_by TEXT NOT NULL REFERENCES users(id),
  enabled_by TEXT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_attempt_on DATE,
  attempts_today INTEGER NOT NULL DEFAULT 0,
  last_status TEXT CHECK (last_status IN ('ok','unchanged','failed')),
  last_message TEXT,
  last_extract_id TEXT,
  last_run_at TIMESTAMPTZ,
  UNIQUE (agency_id, label)
);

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
  agency_id TEXT NOT NULL,
  case_key TEXT NOT NULL,
  canonical TEXT NOT NULL,
  UNIQUE (extract_id, case_key)
);
CREATE INDEX IF NOT EXISTS iee_cases_key ON iee_cases (agency_id, case_key);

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
  agency_id TEXT NOT NULL,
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
CREATE UNIQUE INDEX IF NOT EXISTS iee_mappings_version ON iee_mappings (agency_id, state_code, version) WHERE version IS NOT NULL;
CREATE INDEX IF NOT EXISTS iee_mappings_status ON iee_mappings (agency_id, state_code, status);
CREATE INDEX IF NOT EXISTS iee_mappings_proposed_by ON iee_mappings (proposed_by);
CREATE INDEX IF NOT EXISTS iee_mappings_decided_by ON iee_mappings (decided_by) WHERE decided_by IS NOT NULL;

CREATE OR REPLACE FUNCTION iee_mappings_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'iee_mappings is append-only: propose a new mapping instead'; END IF;
  IF NEW.id <> OLD.id OR NEW.agency_id <> OLD.agency_id OR NEW.state_code <> OLD.state_code OR NEW.base_version <> OLD.base_version OR NEW.mapping <> OLD.mapping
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
  agency_id TEXT NOT NULL,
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

-- ===== Creates the living policy manual: split profiles (how a kind of document is cut into pages), books, pages, retrieval passages and page flags
CREATE TABLE IF NOT EXISTS manual_profiles (
  id          TEXT PRIMARY KEY,
  agency_id   TEXT NOT NULL,
  name        TEXT NOT NULL,
  profile     JSONB NOT NULL,
  updated_by  TEXT NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, name)
);
CREATE TABLE IF NOT EXISTS manual_books (
  id          TEXT PRIMARY KEY,
  agency_id   TEXT NOT NULL,
  title       TEXT NOT NULL,
  family      TEXT NOT NULL,                  -- the manual this is an edition of, such as "SNAP QC Handbook"
  edition     TEXT NOT NULL,
  source_id   TEXT,                           -- stored source document it was cut from, when there is one
  profile_id  TEXT NOT NULL REFERENCES manual_profiles(id),
  text_sha256 TEXT NOT NULL CHECK (text_sha256 ~ '^sha256:[0-9a-f]{64}$'),
  effective_on DATE,
  status      TEXT NOT NULL DEFAULT 'current' CHECK (status IN ('current','superseded')),
  loaded_by   TEXT NOT NULL,
  loaded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, family, edition)
);
CREATE TABLE IF NOT EXISTS manual_pages (
  id        TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  book_id   TEXT NOT NULL REFERENCES manual_books(id),
  section   TEXT NOT NULL,
  title     TEXT NOT NULL,
  ordinal   INTEGER NOT NULL,
  body      TEXT NOT NULL,
  hash      TEXT NOT NULL,
  UNIQUE (book_id, section)
);
CREATE INDEX IF NOT EXISTS manual_pages_book ON manual_pages (book_id, ordinal);
CREATE TABLE IF NOT EXISTS manual_passages (
  id        TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  page_id   TEXT NOT NULL REFERENCES manual_pages(id),
  ordinal   INTEGER NOT NULL,
  body      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS manual_passages_page ON manual_passages (page_id, ordinal);
CREATE TABLE IF NOT EXISTS manual_flags (
  id          TEXT PRIMARY KEY,
  agency_id   TEXT NOT NULL,
  page_id     TEXT NOT NULL REFERENCES manual_pages(id),
  kind        TEXT NOT NULL CHECK (kind IN ('unclear_or_wrong','edition_change')),
  note        TEXT NOT NULL CHECK (length(btrim(note)) >= 5),
  case_id     TEXT REFERENCES cases(id),
  rule_id     TEXT,                           -- set for an edition change: the rule that needs review before use
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','accepted','dismissed')),
  raised_by   TEXT NOT NULL,
  raised_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by  TEXT,
  decided_at  TIMESTAMPTZ,
  decision_note TEXT
);
CREATE INDEX IF NOT EXISTS manual_flags_open ON manual_flags (agency_id, status, raised_at DESC);
CREATE INDEX IF NOT EXISTS manual_flags_page ON manual_flags (page_id);

-- ===== Facts proposed from the case chat and confirmed or rejected by the reviewer who works the case; a decided row cannot change
CREATE TABLE IF NOT EXISTS case_chat_facts (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  exchange_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('note','contact','household','member')),
  fact_key TEXT NOT NULL,                  -- the rule fact name for household and member facts; the contact type for a contact; empty for a note
  member_id TEXT,                          -- the member id inside the case's eligibility block, for member facts
  value TEXT NOT NULL,                     -- JSON for household and member facts; plain words for a note or a contact
  statement TEXT NOT NULL,                 -- what the person said, in their words
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','confirmed','rejected')),
  proposed_by TEXT NOT NULL,
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  decision_note TEXT
);
CREATE INDEX IF NOT EXISTS case_chat_facts_case ON case_chat_facts (case_id, proposed_at);
CREATE OR REPLACE FUNCTION case_chat_facts_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a chat fact cannot be removed' USING ERRCODE = 'check_violation'; END IF;
  IF OLD.status <> 'proposed' THEN RAISE EXCEPTION 'a decided chat fact cannot be changed' USING ERRCODE = 'check_violation'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS case_chat_facts_guard_trg ON case_chat_facts;
CREATE TRIGGER case_chat_facts_guard_trg BEFORE UPDATE OR DELETE ON case_chat_facts FOR EACH ROW EXECUTE FUNCTION case_chat_facts_guard();

-- ===== Tests and screens built from a manual section. Keyed by manual family and section number so a link survives a new edition.
CREATE TABLE IF NOT EXISTS manual_links (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  family TEXT NOT NULL,
  section TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('test','screen')),
  ref TEXT NOT NULL,                       -- a test file path, or a screen address such as #/payment-error-rate
  label TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, family, section, kind, ref)
);

-- ===== Pre-sample QA (X-2.1, X-2.2). QA reviews live in their own tables, so QC counts and exports can never read them.
CREATE TABLE IF NOT EXISTS qa_settings (
  agency_id TEXT PRIMARY KEY,
  per_worker_count INT NOT NULL CHECK (per_worker_count BETWEEN 0 AND 50),   -- QA reviews drawn for each eligibility worker each month
  updated_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS qa_pool_rows (       -- a list a QA lead uploads for one month
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  case_number TEXT NOT NULL,
  worker_ref TEXT,
  office TEXT,
  loaded_by TEXT NOT NULL,
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, period, case_number)
);
CREATE TABLE IF NOT EXISTS qa_draws (           -- one draw for one month and one source; the seed and the count used are kept so it can be repeated
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  period TEXT NOT NULL CHECK (period ~ '^\d{4}-\d{2}$'),
  source TEXT NOT NULL CHECK (source IN ('extract','upload')),
  extract_id TEXT,
  seed TEXT NOT NULL,
  per_worker_count INT NOT NULL,
  pool_size INT NOT NULL,
  excluded_qc INT NOT NULL,
  drawn_by TEXT NOT NULL,
  drawn_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, period, source)
);
CREATE TABLE IF NOT EXISTS qa_reviews (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  draw_id TEXT NOT NULL REFERENCES qa_draws(id),
  period TEXT NOT NULL,
  case_ref TEXT NOT NULL,                       -- the keyed case digest for an extract case, the case number for an uploaded one
  worker_ref TEXT NOT NULL,                     -- 'unassigned' when the record names no worker
  office TEXT,
  status TEXT NOT NULL DEFAULT 'drawn' CHECK (status IN ('drawn','assigned','in_review','done')),
  reviewer_id TEXT REFERENCES users(id),
  case_id TEXT REFERENCES cases(id),            -- set when a supervisor starts the review
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, period, case_ref)
);
CREATE INDEX IF NOT EXISTS qa_reviews_period ON qa_reviews (agency_id, period, worker_ref);

-- A QA review is never sent to the Federal office and never joins the sample list.
CREATE OR REPLACE FUNCTION cases_qa_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.kind = 'qa' AND NEW.transmitted_at IS NOT NULL THEN RAISE EXCEPTION 'A QA review cannot be sent to the Federal office'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS cases_qa_guard_trg ON cases;
CREATE TRIGGER cases_qa_guard_trg BEFORE INSERT OR UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_qa_guard();

-- ===== X-2.3 to X-2.7: what QA finds, who must fix it, and which cases to look at first.
CREATE TABLE IF NOT EXISTS qa_causes (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  active BOOLEAN NOT NULL DEFAULT true,
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE (agency_id, name)
);
CREATE TABLE IF NOT EXISTS qa_errors (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  review_id TEXT NOT NULL REFERENCES qa_reviews(id),
  case_id TEXT NOT NULL REFERENCES cases(id),
  finding_index INTEGER NOT NULL CHECK (finding_index >= 0),
  element INTEGER,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  note TEXT,
  cause_id TEXT NOT NULL REFERENCES qa_causes(id),
  worker_ref TEXT NOT NULL,
  worker_user_id TEXT REFERENCES users(id),
  supervisor_id TEXT REFERENCES users(id),
  office TEXT,
  due DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','corrected')),
  correction TEXT,
  corrected_by TEXT REFERENCES users(id),
  corrected_at TIMESTAMPTZ,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (review_id, finding_index),
  CHECK (status = 'open' OR (correction IS NOT NULL AND corrected_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS qa_errors_open ON qa_errors (agency_id, status, due);
CREATE TABLE IF NOT EXISTS qa_flag_rules (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  name TEXT NOT NULL CHECK (length(btrim(name)) > 0),
  field TEXT NOT NULL CHECK (field IN ('householdSize','earnedCents','unearnedCents','medicalCents','dependentCareCents','childSupportCents','rentCents','utilityCents','monthsSinceCert','recomputeDifferenceCents')),
  op TEXT NOT NULL CHECK (op IN ('gt','lt','eq')),
  value BIGINT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (agency_id, name)
);
CREATE TABLE IF NOT EXISTS qa_flag_lists (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  list_date DATE NOT NULL,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  n_items INTEGER NOT NULL DEFAULT 0,
  UNIQUE (agency_id, list_date)
);
CREATE TABLE IF NOT EXISTS qa_flag_items (
  id TEXT PRIMARY KEY,
  list_id TEXT NOT NULL REFERENCES qa_flag_lists(id) ON DELETE CASCADE,
  case_key TEXT NOT NULL,
  worker_ref TEXT NOT NULL,
  reasons TEXT NOT NULL,
  UNIQUE (list_id, case_key)
);

-- Post-QA audits (X-14.2) and reviewer feedback (X-14.3). A finished QC review is audited after the fact by a State QA lead, an independent vendor, a federal reviewer (entered by a QA lead) or a peer.
CREATE TABLE IF NOT EXISTS qa_audit_settings (
  agency_id TEXT NOT NULL,
  auditor_type TEXT NOT NULL CHECK (auditor_type IN ('state','vendor','federal','peer')),
  percent INT NOT NULL CHECK (percent BETWEEN 0 AND 100),
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, auditor_type)
);
CREATE TABLE IF NOT EXISTS qa_audits (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  period TEXT NOT NULL,
  auditor_type TEXT NOT NULL CHECK (auditor_type IN ('state','vendor','federal','peer')),
  auditor_user_id TEXT REFERENCES users(id),
  auditor_name TEXT,
  seed TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'drawn' CHECK (status IN ('drawn','done')),
  score INT CHECK (score BETWEEN 0 AND 100),
  result TEXT,
  escalate BOOLEAN NOT NULL DEFAULT false,
  escalation_note TEXT,
  drawn_by TEXT,
  drawn_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  recorded_by TEXT,
  done_at TIMESTAMPTZ,
  UNIQUE (agency_id, case_id, auditor_type),
  CHECK (status = 'drawn' OR (score IS NOT NULL AND result IS NOT NULL AND done_at IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS qa_feedback (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  reviewer_id TEXT NOT NULL REFERENCES users(id),
  audit_id TEXT REFERENCES qa_audits(id),
  score INT NOT NULL CHECK (score BETWEEN 0 AND 100),
  escalate BOOLEAN NOT NULL DEFAULT false,
  note TEXT,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Document screening (X-5.1, X-5.2, X-5.4). Flags are advice. A person confirms or dismisses each one, and the choice is kept.
CREATE TABLE IF NOT EXISTS document_screenings (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  document_id uuid NOT NULL REFERENCES case_documents(id),
  version INT NOT NULL,
  requirement_code TEXT NOT NULL DEFAULT '',
  flag_code TEXT NOT NULL,
  reason TEXT NOT NULL,
  measured BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','confirmed','dismissed')),
  decided_by TEXT,
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (document_id, version, requirement_code, flag_code),
  CHECK (status = 'open' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL))
);
CREATE TABLE IF NOT EXISTS screening_measurements (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  run_by TEXT NOT NULL,
  run_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sample_size INT NOT NULL CHECK (sample_size > 0),
  agreement NUMERIC NOT NULL,
  results TEXT NOT NULL
);

-- Income lines on a case and how each was verified (X-6.1, X-6.2). A line is reviewer-entered or read from the eligibility extract.
CREATE TABLE IF NOT EXISTS income_sources (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  label TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('earned','unearned')),
  amount_cents INT NOT NULL CHECK (amount_cents >= 0),
  origin TEXT NOT NULL CHECK (origin IN ('reviewer','extract')),
  data_source TEXT NOT NULL DEFAULT 'case' CHECK (data_source IN ('case','irs','ssa')),
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (case_id, label)
);
CREATE TABLE IF NOT EXISTS income_verifications (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  income_id TEXT NOT NULL REFERENCES income_sources(id),
  method TEXT NOT NULL CHECK (method IN ('document','employer_payroll','data_match','collateral_contact','client_statement')),
  verified_on DATE NOT NULL,
  requirement_code TEXT,
  document_id uuid REFERENCES case_documents(id),
  matched_amount_cents INT CHECK (matched_amount_cents >= 0),
  note TEXT,
  recorded_by TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (method <> 'data_match' OR matched_amount_cents IS NOT NULL),
  CHECK (method <> 'document' OR document_id IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS income_settings (
  agency_id TEXT PRIMARY KEY,
  self_attestation_allowed BOOLEAN NOT NULL DEFAULT true,
  default_window_days INT CHECK (default_window_days IS NULL OR default_window_days > 0),
  conflict_tolerance_cents INT NOT NULL DEFAULT 0 CHECK (conflict_tolerance_cents >= 0),
  -- X-6.3: only where the agency offers consent-based employer or payroll checks; the letter wording is the agency's own and starts empty.
  consent_verification_offered BOOLEAN NOT NULL DEFAULT false,
  consent_letter_wording TEXT NOT NULL DEFAULT '',
  -- The consent wording copied onto each consent to use and consent to disclose. Empty means the IRS mandatory statements of Rev. Proc. 2013-14 section 5.04(1)(c) and (a), read from settings/sources/irs-rev-proc-2013-14.txt.
  consent_use_wording TEXT NOT NULL DEFAULT '',
  consent_disclose_wording TEXT NOT NULL DEFAULT '',
  -- X-6.4: the State's dollar threshold; empty means no threshold has been set, so nothing is flagged.
  wage_threshold_cents INT CHECK (wage_threshold_cents IS NULL OR wage_threshold_cents >= 0),
  -- X-6.5: income from the IRS or SSA is blocked until the State confirms the section S-4 handling rules, with a reason.
  restricted_income_allowed BOOLEAN NOT NULL DEFAULT false,
  restricted_income_reason TEXT,
  restricted_income_changed_by TEXT,
  restricted_income_changed_at TIMESTAMPTZ,
  updated_by TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS income_consents (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  person_name TEXT NOT NULL,
  -- 26 CFR 301.7216-3(c)(1): a use and a disclosure need separate consents.
  kind TEXT NOT NULL CHECK (kind IN ('use','disclose')),
  purpose TEXT NOT NULL,
  recipient TEXT,
  -- The exact consent text the person agreed to, copied in when the consent is recorded.
  wording TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('written','verbal','electronic')),
  given_on DATE NOT NULL,
  -- Set when the consent is recorded: the date staff give, or one year after given_on (Rev. Proc. 2013-14 section 5.04(1); 26 CFR 301.7216-3(b)(5)).
  expires_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','withdrawn')),
  note TEXT,
  recorded_by TEXT NOT NULL,
  withdrawn_on DATE,
  withdrawn_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK ((kind = 'disclose' AND recipient IS NOT NULL AND btrim(recipient) <> '') OR (kind = 'use' AND recipient IS NULL)),
  CHECK (expires_on IS NULL OR expires_on > given_on)
);
CREATE TABLE IF NOT EXISTS employer_requests (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  income_id TEXT NOT NULL REFERENCES income_sources(id),
  consent_id TEXT NOT NULL REFERENCES income_consents(id),
  employer_name TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('mail','email','portal','phone')),
  letter_body TEXT,
  sent_on DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','answered','no_answer')),
  answered_on DATE,
  response_amount_cents INT CHECK (response_amount_cents IS NULL OR response_amount_cents >= 0),
  response_note TEXT,
  recorded_by TEXT NOT NULL,
  answered_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Wage data the State supplies (X-6.4): one row per case, employer and month. A later load for the same month replaces the amount.
CREATE TABLE IF NOT EXISTS wage_records (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  case_id TEXT NOT NULL REFERENCES cases(id),
  employer TEXT NOT NULL,
  period_month TEXT NOT NULL CHECK (period_month ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  amount_cents INT NOT NULL CHECK (amount_cents >= 0),
  data_source TEXT NOT NULL DEFAULT 'case' CHECK (data_source IN ('case','irs','ssa')),
  load_route TEXT NOT NULL CHECK (load_route IN ('file','feed','reviewer')),
  batch_id TEXT,
  loaded_by TEXT NOT NULL,
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (case_id, employer, period_month)
);
CREATE TABLE IF NOT EXISTS wage_batches (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  load_route TEXT NOT NULL,
  rows_received INT NOT NULL,
  rows_loaded INT NOT NULL,
  rejects TEXT NOT NULL,
  loaded_by TEXT NOT NULL,
  loaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Creates the extra-checks-before-approval tables: preapproval_runs (one pass over the extract of cases waiting for approval), preapproval_flags (one row per case and FNS 380-1 element a list flagged), preapproval_responses (what staff did about a flag). All three are append-only. They hold keyed case digests, worker references, offices and element codes, never figures, and nothing here refers to the QC sample, case due dates or document requests.
CREATE TABLE IF NOT EXISTS preapproval_runs (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  extract_id TEXT NOT NULL REFERENCES iee_extracts(id),
  -- One digest over the digests of every element list used, so the same extract checked with the same lists is recognised and not repeated.
  lists_sha256 TEXT NOT NULL CHECK (lists_sha256 ~ '^[0-9a-f]{64}$'),
  n_lists INT NOT NULL CHECK (n_lists >= 0),
  n_cases INT NOT NULL CHECK (n_cases >= 0),
  -- Cases the lists could not be applied to (a fact missing, or the State's rules not in force). They are counted and shown, never read as clear.
  n_unchecked INT NOT NULL CHECK (n_unchecked >= 0 AND n_unchecked <= n_cases),
  n_flagged_cases INT NOT NULL CHECK (n_flagged_cases >= 0),
  n_flags INT NOT NULL CHECK (n_flags >= 0),
  provenance TEXT NOT NULL CHECK (provenance IN ('seeded','real')),
  run_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (extract_id, lists_sha256)
);
CREATE INDEX IF NOT EXISTS preapproval_runs_agency ON preapproval_runs (agency_id, created_at);

CREATE TABLE IF NOT EXISTS preapproval_flags (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  run_id TEXT NOT NULL REFERENCES preapproval_runs(id),
  case_key TEXT NOT NULL,
  worker_ref TEXT,
  office TEXT,
  element_code TEXT NOT NULL CHECK (element_code ~ '^[0-9]{3}$'),
  element_name TEXT NOT NULL,
  list_file TEXT NOT NULL,
  list_sha256 TEXT NOT NULL CHECK (list_sha256 ~ '^[0-9a-f]{64}$'),
  fired_ranks TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (run_id, case_key, element_code)
);
CREATE INDEX IF NOT EXISTS preapproval_flags_case ON preapproval_flags (agency_id, case_key, element_code);
CREATE INDEX IF NOT EXISTS preapproval_flags_worker ON preapproval_flags (agency_id, run_id, worker_ref);
CREATE INDEX IF NOT EXISTS preapproval_flags_office ON preapproval_flags (agency_id, run_id, office);

CREATE TABLE IF NOT EXISTS preapproval_responses (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  flag_id TEXT NOT NULL REFERENCES preapproval_flags(id),
  -- Copied from the flag when the response is saved, so a later run's flag for the same case and element shows the same answer.
  case_key TEXT NOT NULL,
  element_code TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('checked_no_change','checked_fixed','not_needed')),
  reason TEXT,
  responded_by TEXT NOT NULL,
  responded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- Only dismissing a flag needs a reason.
  CHECK (outcome <> 'not_needed' OR (reason IS NOT NULL AND length(btrim(reason)) >= 10))
);
CREATE INDEX IF NOT EXISTS preapproval_responses_case ON preapproval_responses (agency_id, case_key, element_code, responded_at);

CREATE OR REPLACE FUNCTION preapproval_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only: record a new response or run the check again instead', TG_TABLE_NAME;
END $$;
DROP TRIGGER IF EXISTS preapproval_runs_no_change ON preapproval_runs;
CREATE TRIGGER preapproval_runs_no_change BEFORE UPDATE OR DELETE ON preapproval_runs FOR EACH ROW EXECUTE FUNCTION preapproval_immutable();
DROP TRIGGER IF EXISTS preapproval_runs_no_truncate ON preapproval_runs;
CREATE TRIGGER preapproval_runs_no_truncate BEFORE TRUNCATE ON preapproval_runs FOR EACH STATEMENT EXECUTE FUNCTION preapproval_immutable();
DROP TRIGGER IF EXISTS preapproval_flags_no_change ON preapproval_flags;
CREATE TRIGGER preapproval_flags_no_change BEFORE UPDATE OR DELETE ON preapproval_flags FOR EACH ROW EXECUTE FUNCTION preapproval_immutable();
DROP TRIGGER IF EXISTS preapproval_flags_no_truncate ON preapproval_flags;
CREATE TRIGGER preapproval_flags_no_truncate BEFORE TRUNCATE ON preapproval_flags FOR EACH STATEMENT EXECUTE FUNCTION preapproval_immutable();
DROP TRIGGER IF EXISTS preapproval_responses_no_change ON preapproval_responses;
CREATE TRIGGER preapproval_responses_no_change BEFORE UPDATE OR DELETE ON preapproval_responses FOR EACH ROW EXECUTE FUNCTION preapproval_immutable();
DROP TRIGGER IF EXISTS preapproval_responses_no_truncate ON preapproval_responses;
CREATE TRIGGER preapproval_responses_no_truncate BEFORE TRUNCATE ON preapproval_responses FOR EACH STATEMENT EXECUTE FUNCTION preapproval_immutable();

-- ===== Creates model_sources, the register of where each model or rule list comes from and the license or written permission to use it (X-3.5); a row is never edited, only ended
CREATE TABLE IF NOT EXISTS model_sources (
  id            TEXT PRIMARY KEY,
  agency_id     TEXT NOT NULL,
  name          TEXT NOT NULL,
  basis         TEXT NOT NULL CHECK (basis IN ('open_license','written_permission','own_work')),
  license_id    TEXT,                          -- an SPDX identifier when basis is open_license
  terms_url     TEXT CHECK (terms_url IS NULL OR terms_url ~ '^https://[^/@[:space:]]+'),
  evidence_sha256 TEXT CHECK (evidence_sha256 IS NULL OR evidence_sha256 ~* '^sha256:[0-9a-f]{64}$'), -- hash of the permission letter or license text kept on file
  note          TEXT,
  recorded_by   TEXT NOT NULL,
  recorded_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  ended_by      TEXT,
  ended_at      TIMESTAMPTZ,
  UNIQUE (agency_id, name),
  CHECK (basis <> 'open_license' OR (license_id IS NOT NULL AND terms_url IS NOT NULL)),
  CHECK (basis <> 'written_permission' OR evidence_sha256 IS NOT NULL)
);
CREATE OR REPLACE FUNCTION model_sources_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'a model source record cannot be deleted'; END IF;
  IF NEW.name IS DISTINCT FROM OLD.name OR NEW.basis IS DISTINCT FROM OLD.basis OR NEW.license_id IS DISTINCT FROM OLD.license_id OR NEW.terms_url IS DISTINCT FROM OLD.terms_url
     OR NEW.evidence_sha256 IS DISTINCT FROM OLD.evidence_sha256 OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by OR NEW.recorded_at IS DISTINCT FROM OLD.recorded_at THEN
    RAISE EXCEPTION 'a model source record cannot be edited; end it and record a new one';
  END IF;
  IF OLD.ended_at IS NOT NULL THEN RAISE EXCEPTION 'this model source record has already ended'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS model_sources_guard_trg ON model_sources;
CREATE TRIGGER model_sources_guard_trg BEFORE UPDATE OR DELETE ON model_sources FOR EACH ROW EXECUTE FUNCTION model_sources_guard();

-- ===== Creates data_dictionary, each State's list of case identifiers with their format and the State system field each comes from (X-20.7); a change is a new value, and the audit chain keeps the old one
CREATE TABLE IF NOT EXISTS data_dictionary (
  agency_id   TEXT NOT NULL,
  identifier  TEXT NOT NULL CHECK (identifier IN ('case_number','household_id','client_id')),
  charset     TEXT NOT NULL CHECK (charset IN ('digits','letters_digits','letters_digits_dash')),
  min_length  INT NOT NULL CHECK (min_length BETWEEN 1 AND 40),
  max_length  INT NOT NULL CHECK (max_length BETWEEN 1 AND 40),
  prefix      TEXT,
  state_field TEXT NOT NULL,                  -- the field or column in the State's own system this comes from
  description TEXT,
  set_by      TEXT NOT NULL,
  set_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, identifier),
  CHECK (min_length <= max_length)
);

-- ===== Creates help_content: versioned help contacts and per-role help, proposed by one person and approved by a State QC Director (gate HG-12)
CREATE TABLE IF NOT EXISTS help_content (
  id TEXT PRIMARY KEY,
  agency_id TEXT NOT NULL,
  version INTEGER,
  base_version INTEGER NOT NULL DEFAULT 0,
  body JSONB NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','active','superseded','rejected','withdrawn')),
  proposed_by TEXT NOT NULL REFERENCES users(id),
  proposed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  decision_note TEXT,
  UNIQUE (agency_id, version)
);
CREATE INDEX IF NOT EXISTS help_content_status ON help_content (agency_id, status);

-- ===== Account management (NIST 800-53 AC-2 with FedRAMP Moderate values): notices to the security role, unusual-use baselines, access reviews.
-- Notices to the security role (ISSO): account changes within 8 hours (AC-2(h)), unusual use of privileged accounts (AC-2(12)), inactivity and review events.
CREATE TABLE IF NOT EXISTS security_notices (
  id              UUID PRIMARY KEY,
  agency_id       TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('account_change','unusual_use','inactivity','access_review')),
  signal          TEXT NOT NULL,
  subject_user_id TEXT REFERENCES users(id),
  message         TEXT NOT NULL,
  detail          TEXT NOT NULL DEFAULT '{}',
  dedupe_key      TEXT NOT NULL,
  happened_at     TIMESTAMPTZ NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ,
  acknowledged_by TEXT REFERENCES users(id),
  UNIQUE (agency_id, dedupe_key),
  -- Nobody closes a notice about themselves.
  CONSTRAINT security_notices_not_self CHECK (acknowledged_by IS NULL OR subject_user_id IS NULL OR acknowledged_by <> subject_user_id)
);
CREATE INDEX IF NOT EXISTS security_notices_open ON security_notices (agency_id, created_at DESC) WHERE acknowledged_at IS NULL;
-- Who was told and when: the evidence for the 8-hour limit.
CREATE TABLE IF NOT EXISTS security_notice_recipients (
  notice_id   UUID NOT NULL REFERENCES security_notices(id),
  user_id     TEXT NOT NULL REFERENCES users(id),
  told_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  email       TEXT NOT NULL CHECK (email IN ('pending','sent','failed','not_configured')),
  PRIMARY KEY (notice_id, user_id)
);
-- Networks and browsers a privileged person has signed in from, as keyed hashes only (AC-2(12); privacy: no address or browser string is kept).
CREATE TABLE IF NOT EXISTS sign_in_profiles (
  agency_id  TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id),
  kind       TEXT NOT NULL CHECK (kind IN ('network','device')),
  value_hash TEXT NOT NULL,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (agency_id, user_id, kind, value_hash)
);
-- Access reviews (AC-2(j)): privileged accounts every 3 months, the rest every 12. Each item is one account as it stood when the review opened.
CREATE TABLE IF NOT EXISTS access_reviews (
  id           UUID PRIMARY KEY,
  agency_id    TEXT NOT NULL,
  scope        TEXT NOT NULL CHECK (scope IN ('privileged','standard')),
  opened_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  due_at       TIMESTAMPTZ NOT NULL,
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS access_reviews_scope ON access_reviews (agency_id, scope, opened_at DESC);
-- Indexes for the account watch's reads of the audit log and sessions.
CREATE INDEX IF NOT EXISTS audit_log_actor_ts ON audit_log (agency_id, actor_id, ts);
CREATE INDEX IF NOT EXISTS sessions_mfa_at ON sessions (mfa_at);
CREATE TABLE IF NOT EXISTS access_review_items (
  review_id  UUID NOT NULL REFERENCES access_reviews(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  roles      TEXT NOT NULL,
  privileged BOOLEAN NOT NULL,
  last_active_at TIMESTAMPTZ,
  decision   TEXT CHECK (decision IN ('keep','remove')),
  decided_by TEXT REFERENCES users(id),
  decided_at TIMESTAMPTZ,
  note       TEXT,
  PRIMARY KEY (review_id, user_id),
  -- Nobody reviews their own access.
  CONSTRAINT access_review_not_self CHECK (decided_by IS NULL OR decided_by <> user_id),
  CONSTRAINT access_review_decided CHECK ((decision IS NULL) = (decided_by IS NULL) AND (decision IS NULL) = (decided_at IS NULL))
);
-- Where the account watch has read up to in the audit log and the sessions table.
CREATE TABLE IF NOT EXISTS job_state (
  agency_id TEXT NOT NULL,
  name      TEXT NOT NULL,
  value     TEXT NOT NULL,
  PRIMARY KEY (agency_id, name)
);

-- ===== Agency separation (NIST SP 800-53 AC-3, AC-6; CMS ARC-AMPE AC-03; IRS Pub 1075 3.3.1).
-- Each administering agency (the "State agency" of 7 CFR 271.2) has its own database, and that database is the
-- separation: a login reaches one database only. Inside it, every row still names its agency, so rows can be
-- exported or linked across agencies later without guessing where they came from.
-- The agency comes from the login itself (session_user), which only the migration login can map and which
-- the application cannot change (SET ROLE changes current_user only; SET SESSION AUTHORIZATION needs a superuser).
CREATE TABLE IF NOT EXISTS db_login_agency (
  role_name  TEXT PRIMARY KEY,
  agency_id  TEXT NOT NULL,
  purpose    TEXT NOT NULL CHECK (purpose IN ('migration','app','reporting','audit_read')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- SECURITY DEFINER with a fixed search_path: a login cannot shadow the map with a temporary table of the same name,
-- and logins need no read access to the map (which lists every login).
CREATE OR REPLACE FUNCTION qcp_current_agency() RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS
  $$ SELECT agency_id FROM public.db_login_agency WHERE role_name = session_user $$;
REVOKE ALL ON FUNCTION qcp_current_agency() FROM PUBLIC;
-- REVOKE TEMPORARY ON DATABASE runs in the migration runner (server/db/client.ts ROLES): only the database owner may change database rights, and this file runs as qcp_owner.

-- The 19 tables that had no agency column get one, filled from the login.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['scim_group_members','user_roles','totp_secrets','webauthn_credentials','sessions','challenges',
    'api_keys','rule_records','hearing_continuances','training_lessons','training_badge_awards','iee_rejects','iee_recompute_results',
    'rule_start_corrections','qa_flag_items','security_notice_recipients','access_review_items','jurisdictions'] LOOP
    EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS agency_id TEXT NOT NULL DEFAULT qcp_current_agency()', t);
  END LOOP;
END $$;

-- The group roles (qcp_app, qcp_reporting, qcp_audit_read) and the owner role are made by the migration runner before this file runs (server/db/client.ts ROLES), because only a login with CREATEROLE may create a role and this file runs as qcp_owner.
GRANT USAGE ON SCHEMA public TO qcp_app, qcp_reporting, qcp_audit_read;
GRANT EXECUTE ON FUNCTION qcp_current_agency() TO qcp_app, qcp_reporting, qcp_audit_read;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qcp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO qcp_app;
REVOKE INSERT, UPDATE, DELETE ON db_login_agency, schema_migrations FROM qcp_app;
-- The audit log only grows (AU-9). Its triggers already refuse changes; the app login is not granted them either.
REVOKE UPDATE, DELETE ON audit_log FROM qcp_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO qcp_reporting;
-- Reporting reads case and workload data, never sign-in secrets or the login map.
REVOKE SELECT ON db_login_agency, totp_secrets, webauthn_credentials, sessions, challenges, api_keys FROM qcp_reporting;
REVOKE SELECT ON users FROM qcp_reporting;
DO $$ BEGIN
  EXECUTE (SELECT format('GRANT SELECT (%s) ON users TO qcp_reporting', string_agg(quote_ident(column_name), ', '))
           FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'users' AND column_name <> 'password_hash');
END $$;
-- Tables added by later migrations get the same grants.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO qcp_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO qcp_app;
GRANT SELECT ON audit_log TO qcp_audit_read;

-- ===== Fair hearings: a benefit held at the earlier amount always has that amount (7 CFR 273.15(k)(1)).
ALTER TABLE hearings DROP CONSTRAINT IF EXISTS hearings_frozen_benefit_when_held;
ALTER TABLE hearings ADD CONSTRAINT hearings_frozen_benefit_when_held CHECK (aid_pending <> 'active' OR frozen_benefit IS NOT NULL);

-- ===== Policy chat records and desk aids (X-19.12, X-19.13, X-19.14, S-11). Access: database constraints and triggers that apply to every writer.
-- A chat exchange can change only in its retention and hold fields, and can be removed only by the retention sweep, past its date, off hold, with no case, appeal or audit open.
-- ===== X-19.12: an exchange can be a refusal, and records the parts of the question the rules do not cover
ALTER TABLE policy_chat_exchanges DROP CONSTRAINT IF EXISTS policy_chat_exchanges_mode_check;
ALTER TABLE policy_chat_exchanges ADD CONSTRAINT policy_chat_exchanges_mode_check CHECK (mode IN ('retrieval_only','model','no_answer'));
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS not_covered_by_sources TEXT NOT NULL DEFAULT '[]';   -- JSON list of the question parts no rule, source or manual passage covers

-- ===== X-19.14: retention date and hold on each filed exchange
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS keep_until DATE;                   -- NULL until the State sets a period (policyChat.keepDays); never removed while NULL
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS hold BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS hold_reason TEXT;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS hold_by TEXT;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS hold_at TIMESTAMPTZ;
ALTER TABLE policy_chat_exchanges DROP CONSTRAINT IF EXISTS policy_chat_exchanges_hold_reason;
ALTER TABLE policy_chat_exchanges ADD CONSTRAINT policy_chat_exchanges_hold_reason CHECK (NOT hold OR (hold_reason IS NOT NULL AND hold_by IS NOT NULL));
CREATE INDEX IF NOT EXISTS policy_chat_retention ON policy_chat_exchanges (agency_id, keep_until) WHERE NOT hold;

-- True while the case an exchange concerned is still open: not yet transmitted, a dispute not closed, a hearing not decided or withdrawn, or a QA audit not done (S-11).
CREATE OR REPLACE FUNCTION chat_record_case_still_open(cid TEXT) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT cid IS NOT NULL AND (
    EXISTS (SELECT 1 FROM cases WHERE id = cid AND transmitted_at IS NULL)
    OR EXISTS (SELECT 1 FROM disputes WHERE case_id = cid AND status <> 'Closed')
    OR EXISTS (SELECT 1 FROM hearings WHERE case_id = cid AND status NOT IN ('decided','withdrawn'))
    OR EXISTS (SELECT 1 FROM qa_audits WHERE case_id = cid AND status = 'drawn'))
$$;
-- Why an exchange cannot be removed now, or NULL when it can. The sweep sets qc.chat_retention_sweep to 'on' for its own transaction only.
CREATE OR REPLACE FUNCTION chat_record_why_kept(e policy_chat_exchanges) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN coalesce(current_setting('qc.chat_retention_sweep', true), '') <> 'on' THEN 'policy chat exchanges cannot be changed or removed'
    WHEN e.hold THEN 'a policy chat exchange on hold cannot be removed'
    WHEN e.keep_until IS NULL OR e.keep_until >= current_date THEN 'a policy chat exchange cannot be removed before its retention date'
    WHEN chat_record_case_still_open(e.case_id) THEN 'a policy chat exchange cannot be removed while its case, appeal or audit is open'
  END
$$;
-- Keeps the immutability rule: every column but the retention date and the hold fields is fixed, and only the sweep removes a row.
CREATE OR REPLACE FUNCTION policy_chat_exchange_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  open_fields CONSTANT TEXT[] := ARRAY['keep_until','hold','hold_reason','hold_by','hold_at'];
  why TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - open_fields) IS DISTINCT FROM (to_jsonb(OLD) - open_fields) THEN
      RAISE EXCEPTION 'policy chat exchanges cannot be changed or removed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  why := chat_record_why_kept(OLD);
  IF why IS NOT NULL THEN RAISE EXCEPTION '%', why USING ERRCODE = 'check_violation'; END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS policy_chat_no_change ON policy_chat_exchanges;
CREATE TRIGGER policy_chat_no_change BEFORE UPDATE OR DELETE ON policy_chat_exchanges FOR EACH ROW EXECUTE FUNCTION policy_chat_exchange_guard();
-- A decision on an answer is never changed. It is removed only with its exchange, under the same conditions.
CREATE OR REPLACE FUNCTION policy_chat_feedback_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE why TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'policy chat exchanges cannot be changed or removed' USING ERRCODE = 'check_violation';
  END IF;
  SELECT chat_record_why_kept(e) INTO why FROM policy_chat_exchanges e WHERE e.id = OLD.exchange_id;
  IF why IS NOT NULL THEN RAISE EXCEPTION '%', why USING ERRCODE = 'check_violation'; END IF;
  RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS policy_chat_feedback_no_change ON policy_chat_feedback;
CREATE TRIGGER policy_chat_feedback_no_change BEFORE UPDATE OR DELETE ON policy_chat_feedback FOR EACH ROW EXECUTE FUNCTION policy_chat_feedback_guard();

-- ===== X-19.13: desk aids and handouts generated from the rule store, and the flag a rule change raises on the training module that uses one
CREATE TABLE IF NOT EXISTS desk_aids (
  id          TEXT PRIMARY KEY,
  agency_id   TEXT NOT NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('desk_aid','handout')),
  title       TEXT NOT NULL,
  rule_ids    TEXT NOT NULL,                       -- JSON list of rule ids the aid prints
  module_id   TEXT REFERENCES training_modules(id), -- the training module that uses it (X-17.1)
  edition     TEXT NOT NULL,                       -- edition last generated: a hash of each rule's edition and manual section
  rule_editions TEXT NOT NULL,                     -- JSON map of rule id to that rule's edition when last generated
  created_by  TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  generated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS desk_aids_module ON desk_aids (agency_id, module_id);
CREATE TABLE IF NOT EXISTS training_modules_to_review (
  id           TEXT PRIMARY KEY,
  agency_id    TEXT NOT NULL,
  module_id    TEXT NOT NULL REFERENCES training_modules(id),
  desk_aid_id  TEXT NOT NULL REFERENCES desk_aids(id),
  old_edition  TEXT NOT NULL,
  new_edition  TEXT NOT NULL,
  rule_ids     TEXT NOT NULL,                      -- JSON list of the rules whose edition changed
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewed')),
  raised_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS training_modules_to_review_open ON training_modules_to_review (agency_id, module_id, status);

-- Login grants for the two new tables, as the baseline gives every table that names an agency.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['desk_aids','training_modules_to_review'] LOOP
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO qcp_app', t);
    EXECUTE format('GRANT SELECT ON %I TO qcp_reporting', t);
  END LOOP;
END $$;

-- ===== Case history runs past release to the Regional Office outcome (DE-2.1, DE-2.4): case_events may hold kind 'regional_office'; the table stays append-only.
ALTER TABLE case_events DROP CONSTRAINT IF EXISTS case_events_kind_check;
ALTER TABLE case_events ADD CONSTRAINT case_events_kind_check CHECK (kind IN ('stage','assignment','regional_office'));

-- ===== Negative cases record their disposition on Form FNS-245 item N (7 CFR 275.13(e)), so the rule that kept negative cases without one is dropped.
ALTER TABLE cases DROP CONSTRAINT IF EXISTS cases_check;
