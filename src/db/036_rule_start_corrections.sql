-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Creates the append-only record of start-date corrections the seed applied to rules already in the database, so a corrected date in a rule file reaches databases seeded earlier without hiding that it changed.
-- @module db/036_rule_start_corrections
-- @see config/rules; src/rules/store.ts
-- @remarks
-- Data handled: rule keys and dates only.
-- Access: written by the seed at start-up; no route reads it yet.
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
