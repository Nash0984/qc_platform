-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Adds the governing-source check for rule records: rule_governing_valid() and a constraint requiring complete governing sources on rules written through the app at tier 0 or 1. Seeded rules are exempt in this version; later migrations tighten it.
-- @module db/004_governing_sources
-- @remarks
-- Data handled: none - source citations, URLs and document digests only.
-- Access: none - a database constraint that applies to every writer.
ALTER TABLE rule_changes ADD COLUMN IF NOT EXISTS proposed_digest TEXT;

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
         OR COALESCE(item.v->>'sha256','') !~* '^sha256:[0-9a-f]{64}$'
         OR COALESCE(item.v->>'role','') NOT IN ('establishes_requirement','implements_requirement','adds_or_changes_requirement','defines_procedure','interprets_requirement','authorizes_exception')
         OR length(btrim(COALESCE(item.v->>'roleExplanation',''))) < 12
    )
    AND (SELECT count(*) = count(DISTINCT item.v->>'identity') FROM jsonb_array_elements(sources) AS item(v)),
  false);
$$;

ALTER TABLE rule_records DROP CONSTRAINT IF EXISTS rule_records_governing_check;
ALTER TABLE rule_records ADD CONSTRAINT rule_records_governing_check
  CHECK (seeded_from IS NOT NULL OR tier > 1 OR rule_governing_valid(record->'source'->'governing')) NOT VALID;
