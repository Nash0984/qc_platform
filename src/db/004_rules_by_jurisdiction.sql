-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Moves rule records from the fixed federal/state/office layers to the jurisdiction tree: a rule is issued by one jurisdiction, an office rule becomes a rule of the office's own jurisdiction, and federalId becomes floorId. Rewrites rule keys, open and decided rule changes. Safe to run again.
-- @module db/004_rules_by_jurisdiction
-- @see docs/rules-layout.md; config/jurisdictions/jurisdictions.json
-- @remarks
-- Data handled: rule records and rule change proposals only (rules, sources, dates); no personal data. Rows keep their agency_id and the row rules that go with it.
-- Access: runs once as the database owner. Rows of rule_start_corrections are append-only history and keep their old keys.
CREATE OR REPLACE FUNCTION pg_temp.rule_key_by_jurisdiction(k TEXT) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT split_part(k, '|', 1) || '|'
      || CASE WHEN split_part(k, '|', 2) = 'office' THEN split_part(k, '|', 4) ELSE split_part(k, '|', 3) END
      || '|' || split_part(k, '|', 5)
$$;
CREATE OR REPLACE FUNCTION pg_temp.record_by_jurisdiction(r JSONB) RETURNS JSONB LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN r IS NULL THEN NULL ELSE
    (r - 'layer' - 'office' - 'federalId')
      || jsonb_build_object('jurisdiction', CASE WHEN r->>'layer' = 'office' THEN r->>'office' ELSE r->>'jurisdiction' END)
      || CASE WHEN r ? 'federalId' THEN jsonb_build_object('floorId', r->>'federalId') ELSE '{}'::jsonb END
  END
$$;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'rule_records' AND column_name = 'layer') THEN
    UPDATE rule_changes SET
      rule_key = pg_temp.rule_key_by_jurisdiction(rule_key),
      proposed = pg_temp.record_by_jurisdiction(proposed),
      base = pg_temp.record_by_jurisdiction(base);
    UPDATE rule_records SET
      rule_key = pg_temp.rule_key_by_jurisdiction(rule_key),
      jurisdiction = CASE WHEN layer = 'office' THEN office ELSE jurisdiction END,
      record = pg_temp.record_by_jurisdiction(record);
    ALTER TABLE rule_records DROP COLUMN layer;
    ALTER TABLE rule_records DROP COLUMN office;
  END IF;
END $$;
COMMENT ON COLUMN rule_records.rule_key IS 'id | jurisdiction | effective.from';
