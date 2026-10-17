// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that a hosted database has exactly the schema the code expects: it builds a fresh embedded database from the schema files, fingerprints both (columns, constraints, indexes, triggers and functions), and prints any part that differs. Exits 1 on a difference.
 * @module scripts/db-check
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - reads only the database catalog (table, column, index, trigger and function definitions), never rows.
 * Access: needs DATABASE_URL (and DATABASE_TRANSPORT=websocket where only HTTPS is allowed out); the role only has to read the catalog.
 */
import {
  openLocalDb,
  openDbFromEnv,
  type Queryable,
} from "../src/db/client.js";

/** One hash and count per kind of schema object in the public schema. NOT NULL rows of pg_constraint are left out because Postgres versions record them differently; the column list already carries nullability. */
export const FINGERPRINT = `
SELECT kind, md5(string_agg(item, E'\\n' ORDER BY item)) AS hash, count(*)::int AS n FROM (
  SELECT 'columns' kind, table_name||'.'||column_name||':'||data_type||':'||is_nullable||':'||coalesce(column_default,'') item FROM information_schema.columns WHERE table_schema='public'
  UNION ALL SELECT 'constraints', conrelid::regclass::text||':'||conname||':'||pg_get_constraintdef(oid) FROM pg_constraint WHERE connamespace='public'::regnamespace AND contype<>'n'
  UNION ALL SELECT 'indexes', indexname||':'||indexdef FROM pg_indexes WHERE schemaname='public'
  UNION ALL SELECT 'triggers', tgrelid::regclass::text||':'||tgname||':'||pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal
  UNION ALL SELECT 'functions', p.proname||':'||md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.pronamespace='public'::regnamespace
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

if (import.meta.url === `file://${process.argv[1]}`) {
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
  const diffs = Object.keys(want).filter(
    (k) => want[k]!.hash !== have[k]?.hash,
  );
  for (const k of Object.keys(want))
    console.log(
      `${diffs.includes(k) ? "DIFFERS" : "same   "} ${k}: expected ${want[k]!.n}, found ${have[k]?.n ?? 0}`,
    );
  if (diffs.length) {
    console.log(
      'The database does not match the schema files. See docs/DATABASE.md, "Rebuild a database".',
    );
    process.exit(1);
  }
  console.log("The database matches the schema files.");
}
