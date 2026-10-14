-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates staff alert rules, alerts, snooze and escalate actions, preferences and email records, and records when a case entered its current stage.
-- @module db/012_alerts
-- @see DE-3 (docs/TEST_MAP.md)
-- @remarks
-- Data handled: staff user ids and case references only; email bodies hold alert text.
-- Access: enforced by caller; recipients are chosen by the alert rule.
ALTER TABLE cases ADD COLUMN IF NOT EXISTS stage_entered_at TIMESTAMPTZ NOT NULL DEFAULT now();
CREATE OR REPLACE FUNCTION cases_stage_entered() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF NEW.stage IS DISTINCT FROM OLD.stage THEN NEW.stage_entered_at := now(); END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS cases_stage_entered_trg ON cases;
CREATE TRIGGER cases_stage_entered_trg BEFORE UPDATE ON cases FOR EACH ROW EXECUTE FUNCTION cases_stage_entered();

CREATE TABLE IF NOT EXISTS alert_rules (
  id uuid PRIMARY KEY,
  tenant_id text NOT NULL,
  name text NOT NULL,
  trigger text NOT NULL CHECK (trigger IN ('days_to_deadline','days_in_stage','item_missing','federal_return','returned_mail')),
  threshold integer,
  recipients text[] NOT NULL,
  channels text[] NOT NULL,
  cooldown_hours integer NOT NULL DEFAULT 24,
  escalate_after_hours integer,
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
