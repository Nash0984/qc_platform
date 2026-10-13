-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates rule_records, where rule data lives in the database; config/rules/*.json only seeds rows that do not yet exist.
-- @module db/002_rules
-- @see docs/rules-layout.md
-- @remarks
-- Data handled: none - rule text and citations only, no personal data.
-- Access: enforced by caller; rules change only through an approved rule change.
-- No tenant_id: Federal rules are shared by every tenant; State and office rules are keyed by jurisdiction and office.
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
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rule_records_id ON rule_records (id);
