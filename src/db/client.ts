// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opens the database, either embedded PGlite or hosted Postgres, runs the numbered SQL migrations under an advisory lock, and gives the rest of the product one query and transaction interface.
 * @module db/client
 * @remarks
 * Data handled: none - passes queries through and stores nothing itself; connection strings come from the environment.
 * Access: none - the caller supplies the connection; it does not check roles.
 */
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { Pool as NeonPool, neonConfig } from '@neondatabase/serverless';
import ws from 'ws';
import { readFileSync } from 'node:fs';

/** What every query runner offers: the database itself and the transaction handed to a `transaction()` callback. */
export interface Queryable {
  query<T = Record<string, any>>(sql: string, params?: any[]): Promise<{ rows: T[]; affectedRows?: number }>;
}
/** The one database surface the product codes against. PGlite (dev, tests) and node-postgres (Neon, RDS, Aurora) both provide it. */
export interface Db extends Queryable {
  /** Runs several statements with no parameters (migrations). */
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** The schema files, in order. The first is the whole schema as it stood before the first release; later changes go in new numbered files. */
const MIGRATIONS = ['001_baseline.sql'];
const migrationSql = (f: string) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
const TRACKING = 'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())';
/** Runs each schema file that has not run yet and records it, so a file runs once. Files are also safe to run again, so a database made before this record existed starts cleanly. */
async function migrate(c: { exec(sql: string): Promise<unknown>; query(sql: string, params?: any[]): Promise<{ rows: any[] }> }): Promise<void> {
  await c.exec(TRACKING);
  const done = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name as string));
  for (const f of MIGRATIONS) {
    if (done.has(f)) continue;
    await c.exec(migrationSql(f));
    await c.query('INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING', [f]);
  }
}
/** Held for the whole migration run so two servers starting together cannot both change the schema. */
const MIGRATION_LOCK = 7_261_026;

/** Opens an embedded Postgres (PGlite) for development and tests. Pass a directory for persistence, nothing for in-memory. */
export async function openLocalDb(dataDir?: string): Promise<PGlite> {
  const db = new PGlite(dataDir);
  await db.waitReady;
  await migrate(db);
  return db;
}

/** Same as openLocalDb, kept so existing callers read naturally. */
export const openDb = openLocalDb;

/**
 * Makes node-postgres return the same JavaScript values PGlite does, so the code behaves identically on both:
 * bigint (int8) as a number, and a date as UTC midnight rather than local midnight.
 */
const types = {
  getTypeParser(oid: number, format?: any) {
    if (oid === 20) return (v: string) => Number(v);
    if (oid === 1082) return (v: string) => new Date(`${v}T00:00:00Z`);
    return pg.types.getTypeParser(oid, format);
  },
} as pg.CustomTypesConfig;

class PgDb implements Db {
  constructor(private readonly pool: pg.Pool) {}
  async query<T = Record<string, any>>(sql: string, params: any[] = []) {
    const r = await this.pool.query(sql, params);
    return { rows: r.rows as T[], affectedRows: r.rowCount ?? 0 };
  }
  async exec(sql: string) { await this.pool.query(sql); }
  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    const tx: Queryable = {
      async query<R = Record<string, any>>(sql: string, params: any[] = []) {
        const r = await c.query(sql, params);
        return { rows: r.rows as R[], affectedRows: r.rowCount ?? 0 };
      },
    };
    try {
      await c.query('BEGIN');
      const out = await fn(tx);
      await c.query('COMMIT');
      return out;
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally { c.release(); }
  }
  close() { return this.pool.end(); }
}

export type PgOptions = {
  /** Connection used by the running app. On Neon this is the pooled address. */
  url: string;
  /** Connection used only to migrate. On Neon this is the direct (non-pooled) address, because the migration lock needs one fixed connection. Defaults to `url`. */
  migrationUrl?: string;
  /** Largest number of connections this server keeps open. */
  max?: number;
};

/** Neon hosts use Neon's own driver (WebSocket transport); any other Postgres uses the standard driver. */
const isNeon = (url: string) => /\.neon\.tech(:|\/|$)/.test(new URL(url).host);
const newPool = (url: string, max: number): pg.Pool => {
  if (isNeon(url)) neonConfig.webSocketConstructor = ws;
  const Pool = (isNeon(url) ? NeonPool : pg.Pool) as typeof pg.Pool;
  const pool = new Pool({ connectionString: url, max, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000, query_timeout: 60_000, types });
  // An idle connection dropped by the host must not crash the server; the pool replaces it.
  pool.on('error', (e) => console.error('database pool: idle connection error:', e.message));
  return pool;
};

/** Opens a hosted Postgres (Neon, Aurora, RDS) and brings its schema up to date under an advisory lock. */
export async function openPgDb(o: PgOptions): Promise<Db> {
  const migrator = newPool(o.migrationUrl ?? o.url, 1);
  const c = await migrator.connect();
  try {
    await c.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    try { await migrate({ exec: (sql) => c.query(sql), query: (sql, params) => c.query(sql, params) }); }
    finally { await c.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]); }
  } finally { c.release(); await migrator.end(); }
  return new PgDb(newPool(o.url, o.max ?? 10));
}

/**
 * Chooses the database from the environment. DATABASE_URL (pooled on Neon) selects hosted Postgres,
 * DATABASE_URL_DIRECT (direct on Neon) is used for migrations, and with neither set the embedded database in QCP_DB_DIR is used.
 */
export async function openDbFromEnv(env: NodeJS.ProcessEnv = process.env): Promise<Db> {
  if (env.DATABASE_URL) return openPgDb({ url: env.DATABASE_URL, migrationUrl: env.DATABASE_URL_DIRECT, max: env.DATABASE_POOL_MAX ? Number(env.DATABASE_POOL_MAX) : undefined });
  return openLocalDb(env.QCP_DB_DIR ?? 'data/pgdata');
}

export async function q<T = Record<string, any>>(db: Queryable, sql: string, params: any[] = []): Promise<T[]> {
  const r = await db.query<T>(sql, params);
  return r.rows;
}
export async function one<T = Record<string, any>>(db: Queryable, sql: string, params: any[] = []): Promise<T | undefined> {
  return (await q<T>(db, sql, params))[0];
}
