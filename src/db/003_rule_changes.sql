-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates rule_changes, the queue of proposed rule edits; a rule changes in rule_records only when its proposal is approved (gate HG-7). A unique index allows one open proposal per rule version.
-- @module db/003_rule_changes
-- @see HG-7 (docs/CHANGELOG.md, 2026-10-10)
-- @remarks
-- Data handled: none - rule records and reasons only, no personal data.
-- Access: enforced by caller; approval is gate HG-7 (QC director).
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
  decision_note TEXT
);
CREATE INDEX IF NOT EXISTS rule_changes_status ON rule_changes (tenant_id, status, proposed_at DESC);
-- One open proposal per rule version, so two people cannot queue conflicting edits.
CREATE UNIQUE INDEX IF NOT EXISTS rule_changes_one_open ON rule_changes (rule_key) WHERE status = 'proposed';
