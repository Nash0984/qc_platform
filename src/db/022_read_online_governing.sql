-- A governing source may be marked readOnline (read at its address, no stored copy). It then needs no digest; if a digest is given it must still be well formed.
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
