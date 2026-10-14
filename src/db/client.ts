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

const MIGRATIONS = ['001_init.sql', '002_rules.sql', '003_rule_changes.sql', '004_governing_sources.sql', '005_policy_documents.sql', '006_audit_hardening.sql', '007_case_results.sql', '008_released_findings.sql', '009_reviewer_supervisor.sql', '010_governing_required.sql', '011_notifications.sql', '012_alerts.sql', '013_letters.sql', '014_callcenter.sql', '015_grades.sql', '016_stage_marks.sql', '017_training.sql', '018_operations.sql', '019_case_events.sql', '020_regional_outcomes.sql', '021_break_glass.sql', '022_read_online_governing.sql', '023_policy_chat.sql', '024_case_documents.sql', '025_sample_frames.sql', '026_identity.sql', '027_foreign_key_indexes.sql', '028_access_changes.sql', '029_second_look_predictions.sql', '030_second_look_runs.sql', '031_second_look_assignments.sql', '032_second_look_settings.sql', '033_iee_extracts.sql', '034_iee_mappings.sql', '035_iee_recompute.sql', '036_rule_start_corrections.sql', '037_second_look_evidence.sql', '038_second_look_emergency_off.sql'];
const migrationSql = () => MIGRATIONS.map((f) => readFileSync(new URL(`./${f}`, import.meta.url), 'utf8'));
/** Held for the whole migration run so two servers starting together cannot both change the schema. */
const MIGRATION_LOCK = 7_261_026;

/** Opens an embedded Postgres (PGlite) for development and tests. Pass a directory for persistence, nothing for in-memory. */
export async function openLocalDb(dataDir?: string): Promise<PGlite> {
  const db = new PGlite(dataDir);
  await db.waitReady;
  for (const sql of migrationSql()) await db.exec(sql);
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
    try { for (const sql of migrationSql()) await c.query(sql); }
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
