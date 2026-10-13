-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds the optional call-center tables: a call log keyed by a caller hash, and a callback queue, plus an address hash on contact preferences for caller lookup.
-- @module db/014_callcenter
-- @remarks
-- Data handled: caller phone numbers are kept only as keyed hashes; the call log holds no names or content.
-- Access: enforced by caller.
ALTER TABLE contact_preferences ADD COLUMN IF NOT EXISTS address_hash text;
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
