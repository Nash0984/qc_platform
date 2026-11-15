-- SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
-- SPDX-License-Identifier: LicenseRef-Proprietary
-- @file Reads bounded SQL definitions from an authorized source database without executing business routines.
-- @module tools/dev/portfolio_definition_query
-- @remarks
-- Data handled: schema definitions, source object identities and statement snapshots; no credential values.
-- Access: developer-only read-only source inspection; replace the final offset with a validated nonnegative integer.

WITH objects AS (
  SELECT 'routine'::text AS kind, n.nspname::text AS namespace,
    p.proname::text AS name,
    pg_get_function_identity_arguments(p.oid)::text AS identity,
    pg_get_functiondef(p.oid)::text AS definition
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%' AND p.prokind IN ('f', 'p', 'w')
  UNION ALL
  SELECT 'constraint', n.nspname, c.conname, c.oid::text,
    pg_get_constraintdef(c.oid, true)
  FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
  UNION ALL
  SELECT 'view', n.nspname, c.relname, c.oid::text, pg_get_viewdef(c.oid, true)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind IN ('v', 'm')
    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
  UNION ALL
  SELECT 'trigger', n.nspname, t.tgname, t.oid::text,
    pg_get_triggerdef(t.oid, true)
  FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE NOT t.tgisinternal
    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
  UNION ALL
  SELECT 'column_default', n.nspname, c.relname || '.' || a.attname,
    d.oid::text, pg_get_expr(d.adbin, d.adrelid, true)
  FROM pg_attrdef d JOIN pg_class c ON c.oid = d.adrelid
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum = d.adnum
    JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
  UNION ALL
  SELECT 'index', n.nspname, c.relname, c.oid::text, pg_get_indexdef(c.oid)
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE c.relkind = 'i'
    AND n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
  UNION ALL
  SELECT 'row_security', schemaname, tablename || '.' || policyname,
    policyname, jsonb_build_object('roles', roles, 'command', cmd,
      'permissive', permissive, 'using', qual, 'withCheck', with_check)::text
  FROM pg_policies
  UNION ALL
  SELECT 'enum', n.nspname, t.typname, t.oid::text,
    jsonb_agg(e.enumlabel ORDER BY e.enumsortorder)::text
  FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    JOIN pg_enum e ON e.enumtypid = t.oid
  WHERE n.nspname NOT IN ('pg_catalog', 'information_schema')
  GROUP BY n.nspname, t.typname, t.oid
)
SELECT *, count(*) OVER ()::int AS source_object_count,
  current_timestamp AS observed_at,
  pg_current_snapshot()::text AS transaction_snapshot
FROM objects
ORDER BY kind, namespace, name, identity
LIMIT 50 OFFSET /*OFFSET*/0
