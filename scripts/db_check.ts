// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that a hosted database has exactly the schema the code expects: it builds a fresh embedded database from the schema files, fingerprints both (columns, constraints, indexes, triggers, functions (not those an extension such as pgvector installs, whose version the host sets), views, sequences, row-level security policies, which tables have row-level security turned on and forced, and the grants to the qcp_app, qcp_reporting and qcp_audit_read group roles), and prints any part that differs or exists on only one side. Exits 1 on a difference.
 * @module scripts/db_check
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - reads only the database catalog (table, column, index, trigger, function, view, sequence, policy and grant definitions), never rows.
 * Access: needs DATABASE_URL; the role only has to read the catalog.
 */
import {
  openLocalDb,
  openDbFromEnv,
  type Queryable,
} from "../server/db/client.js";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { comparePaths } from "../server/reference_data_storage/reference_manifest.js";

/** One hash and count per kind of schema object in the public schema. NOT NULL rows of pg_constraint are left out because Postgres versions record them differently; the column list already carries nullability. Functions an extension installs (pgvector's) are left out: they belong to the extension's version, and pg_get_functiondef cannot print its aggregates. Policies, the row-security flags and the group-role grants are what keep agencies apart (docs/DATABASE.md), so a change to any of them shows as a difference. */
export const FINGERPRINT = `
SELECT kind, md5(string_agg(item, E'\\n' ORDER BY item)) AS hash, count(*)::int AS n FROM (
  SELECT 'columns' kind, table_name||'.'||column_name||':'||data_type||':'||is_nullable||':'||coalesce(column_default,'') item FROM information_schema.columns WHERE table_schema='public'
  UNION ALL SELECT 'constraints', conrelid::regclass::text||':'||conname||':'||pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype<>'n'
  UNION ALL SELECT 'indexes', indexname||':'||indexdef FROM pg_indexes WHERE schemaname='public'
  UNION ALL SELECT 'triggers', t.tgrelid::regclass::text||':'||t.tgname||':'||pg_get_triggerdef(t.oid) FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid WHERE NOT t.tgisinternal AND c.relnamespace='public'::regnamespace
  UNION ALL SELECT 'functions', p.proname||':'||md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace AND p.prokind<>'a' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e')
  UNION ALL SELECT 'views', viewname||':'||md5(definition) FROM pg_views WHERE schemaname='public'
  UNION ALL SELECT 'sequences', sequence_name||':'||data_type||':'||increment FROM information_schema.sequences WHERE sequence_schema='public'
  UNION ALL SELECT 'policies', tablename||':'||policyname||':'||permissive||':'||array_to_string(roles,',')||':'||cmd||':'||coalesce(qual,'')||':'||coalesce(with_check,'') FROM pg_policies WHERE schemaname='public'
  UNION ALL SELECT 'row security', relname||':'||relrowsecurity||':'||relforcerowsecurity FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('r','p')
  UNION ALL SELECT 'grants', grantee||':'||table_name||':'||privilege_type FROM information_schema.role_table_grants WHERE table_schema='public' AND grantee IN ('qcp_app','qcp_reporting','qcp_audit_read')
  UNION ALL SELECT 'function grants', grantee||':'||routine_name||':'||privilege_type FROM information_schema.role_routine_grants WHERE routine_schema='public' AND grantee IN ('qcp_app','qcp_reporting','qcp_audit_read')
) x GROUP BY kind ORDER BY kind`;

export async function fingerprint(
  db: Queryable,
): Promise<Record<string, { hash: string; n: number }>> {
  const { rows } = await db.query<{ kind: string; hash: string; n: number }>(
    FINGERPRINT,
  );
  return Object.fromEntries(
    rows.map((r) => [r.kind, { hash: r.hash, n: Number(r.n) }]),
  );
}

// Run only when started as a script, not when a test imports it. fileURLToPath decodes spaces and other escaped characters in the path.
if (fileURLToPath(import.meta.url) === resolve(process.argv[1] ?? "")) {
  if (!process.env.DATABASE_URL) {
    console.error("Set DATABASE_URL to the database to check.");
    process.exit(2);
  }
  const fresh = await openLocalDb();
  const want = await fingerprint(fresh);
  await fresh.close();
  const hosted = await openDbFromEnv();
  const have = await fingerprint(hosted);
  await hosted.close();
  const kinds = [...new Set([...Object.keys(want), ...Object.keys(have)])].sort(
    comparePaths,
  );
  const diffs = kinds.filter((k) => want[k]?.hash !== have[k]?.hash);
  for (const k of kinds)
    console.log(
      `${diffs.includes(k) ? "DIFFERS" : "same   "} ${k}: expected ${want[k]?.n ?? 0}, found ${have[k]?.n ?? 0}`,
    );
  if (diffs.length) {
    console.log(
      'The database does not match the schema files. See docs/DATABASE.md, "Rebuild a database".',
    );
    process.exit(1);
  }
  console.log("The database matches the schema files.");
}
