-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary

-- @file Replaces rule_governing_valid() so a governing source marked readOnline needs no stored digest, though a digest that is given must still be well formed.
-- @module db/022_read_online_governing
-- @remarks
-- Data handled: none - source citations and URLs only.
-- Access: none - a database constraint that applies to every writer.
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
         OR NOT (
              COALESCE(item.v->>'sha256','') ~* '^sha256:[0-9a-f]{64}$'
              OR (item.v->>'readOnline' = 'true' AND COALESCE(item.v->>'sha256','') = '')
            )
         OR COALESCE(item.v->>'retrievedAt','') !~ '^\d{4}-\d{2}-\d{2}$'
         OR length(btrim(COALESCE(item.v->>'reviewedBy',''))) = 0
         OR COALESCE(item.v->>'role','') NOT IN ('establishes_requirement','implements_requirement','adds_or_changes_requirement','defines_procedure','interprets_requirement','authorizes_exception')
         OR length(btrim(COALESCE(item.v->>'roleExplanation',''))) < 12
    )
    AND (SELECT count(*) = count(DISTINCT item.v->>'identity') FROM jsonb_array_elements(sources) AS item(v)),
  false);
$$;
