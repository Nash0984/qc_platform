-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds the policy chat's refused answers and uncovered question parts, the chat records' retention date and legal hold with a removal path the immutability trigger still guards, and the desk aids generated from the rule store with the flags they raise on the training modules that use them. Every statement is safe to run again.
-- @module db/002_chat_records
-- @see X-19.12; X-19.13; X-19.14; S-11
-- @remarks
-- Data handled: the structures that hold policy chat exchanges (questions, answers, sources), their retention and hold fields, desk aid records and training module flags; the file inserts no rows.
-- Access: database constraints and triggers that apply to every writer. A chat exchange can change only in its retention and hold fields, and can be removed only by the retention sweep, past its date, off hold, with no case, appeal or audit open.

-- ===== X-19.12: an exchange can be a refusal, and records the parts of the question the rules do not cover
ALTER TABLE policy_chat_exchanges DROP CONSTRAINT IF EXISTS policy_chat_exchanges_mode_check;
ALTER TABLE policy_chat_exchanges ADD CONSTRAINT policy_chat_exchanges_mode_check CHECK (mode IN ('retrieval_only','model','refused'));
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS uncovered TEXT NOT NULL DEFAULT '[]';   -- JSON list of the question parts no rule, source or manual passage covers

-- ===== X-19.14: retention date and legal hold on each filed exchange
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS retention_until DATE;                   -- NULL until the State sets a period (policyChat.retentionDays); never removed while NULL
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS legal_hold BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS legal_hold_reason TEXT;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS legal_hold_by TEXT;
ALTER TABLE policy_chat_exchanges ADD COLUMN IF NOT EXISTS legal_hold_at TIMESTAMPTZ;
ALTER TABLE policy_chat_exchanges DROP CONSTRAINT IF EXISTS policy_chat_exchanges_hold_reason;
ALTER TABLE policy_chat_exchanges ADD CONSTRAINT policy_chat_exchanges_hold_reason CHECK (NOT legal_hold OR (legal_hold_reason IS NOT NULL AND legal_hold_by IS NOT NULL));
CREATE INDEX IF NOT EXISTS policy_chat_retention ON policy_chat_exchanges (agency_id, retention_until) WHERE NOT legal_hold;

-- True while the case an exchange concerned is still open: not yet transmitted, a dispute not closed, a hearing not decided or withdrawn, or a QA audit not done (S-11).
CREATE OR REPLACE FUNCTION policy_chat_case_open(cid TEXT) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT cid IS NOT NULL AND (
    EXISTS (SELECT 1 FROM cases WHERE id = cid AND transmitted_at IS NULL)
    OR EXISTS (SELECT 1 FROM disputes WHERE case_id = cid AND status <> 'Closed')
    OR EXISTS (SELECT 1 FROM hearings WHERE case_id = cid AND status NOT IN ('decided','withdrawn'))
    OR EXISTS (SELECT 1 FROM qa_audits WHERE case_id = cid AND status = 'drawn'))
$$;
-- Why an exchange cannot be removed now, or NULL when it can. The sweep sets qc.chat_retention_sweep to 'on' for its own transaction only.
CREATE OR REPLACE FUNCTION policy_chat_removal_block(e policy_chat_exchanges) RETURNS TEXT LANGUAGE sql STABLE AS $$
  SELECT CASE
    WHEN coalesce(current_setting('qc.chat_retention_sweep', true), '') <> 'on' THEN 'policy chat exchanges cannot be changed or removed'
    WHEN e.legal_hold THEN 'a policy chat exchange on legal hold cannot be removed'
    WHEN e.retention_until IS NULL OR e.retention_until >= current_date THEN 'a policy chat exchange cannot be removed before its retention date'
    WHEN policy_chat_case_open(e.case_id) THEN 'a policy chat exchange cannot be removed while its case, appeal or audit is open'
  END
$$;
-- Keeps the immutability rule: every column but the retention date and the hold fields is fixed, and only the sweep removes a row.
CREATE OR REPLACE FUNCTION policy_chat_exchange_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  open_fields CONSTANT TEXT[] := ARRAY['retention_until','legal_hold','legal_hold_reason','legal_hold_by','legal_hold_at'];
  why TEXT;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - open_fields) IS DISTINCT FROM (to_jsonb(OLD) - open_fields) THEN
      RAISE EXCEPTION 'policy chat exchanges cannot be changed or removed' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  why := policy_chat_removal_block(OLD);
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
  SELECT policy_chat_removal_block(e) INTO why FROM policy_chat_exchanges e WHERE e.id = OLD.exchange_id;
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
CREATE TABLE IF NOT EXISTS training_module_flags (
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
CREATE INDEX IF NOT EXISTS training_module_flags_open ON training_module_flags (agency_id, module_id, status);

-- Row rules and reporting reads for the two new tables, as the baseline gives every table that names an agency.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['desk_aids','training_module_flags'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS own_agency ON %I', t);
    EXECUTE format('CREATE POLICY own_agency ON %I TO qcp_app, qcp_reporting, qcp_audit_read USING (agency_id = (SELECT qcp_current_agency())) WITH CHECK (agency_id = (SELECT qcp_current_agency()))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO qcp_app', t);
    EXECUTE format('GRANT SELECT ON %I TO qcp_reporting', t);
  END LOOP;
END $$;
