-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates client contact preferences and consent, an append-only consent history, and the delivery log of messages sent to households.
-- @module db/011_notifications
-- @see DE-5 (docs/TEST_MAP.md)
-- @remarks
-- Data handled: contact addresses (phone or email) and message bodies are stored as plain text here; the case is referenced by case_ref only.
-- Access: enforced by caller; consent_events is append-only by trigger.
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
