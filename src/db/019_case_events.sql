-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates case_events, the permanent history of every stage change and assignment change with who, when and why.
-- @module db/019_case_events
-- @see DE-1.5, DE-2.1
-- @remarks
-- Data handled: user ids and case ids with free-text reasons; no client identifiers.
-- Access: enforced by caller; a trigger refuses UPDATE and DELETE.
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
