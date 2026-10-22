// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opens the database, either embedded PGlite or hosted Postgres over TCP, runs the numbered SQL migrations under an advisory lock, refuses to start when an applied migration file has changed, and gives the rest of the product one query and transaction interface.
 * @module db/client
 * @remarks
 * Data handled: none - passes queries through and stores nothing itself; connection strings come from the environment.
 * Access: none - the caller supplies the connection; it does not check roles.
 */
import {PGlite} from '@electric-sql/pglite';
import pg from 'pg';
import {Pool as NeonPool, neonConfig} from '@neondatabase/serverless';
import ws from 'ws';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

/** What every query runner offers: the database itself and the transaction handed to a `transaction()` callback. */
export interface Queryable {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{rows: T[]; affectedRows?: number}>;
}
/** The one database surface the product codes against. PGlite (dev, tests) and node-postgres (Neon, RDS, Aurora) both provide it. */
export interface Db extends Queryable {
  /** Runs several statements with no parameters (migrations). */
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** The schema files, in order. Before launch the first file is the whole schema and is edited in place; every database is then rebuilt from it. After launch, changes go in new numbered files and an applied file is never edited. */
const MIGRATIONS = ['schema.sql'];
const migrationSql = (f: string) =>
  readFileSync(new URL(`./${f}`, import.meta.url), 'utf8');
/** SHA-256 of a migration file's text, recorded when the file runs. */
export const migrationChecksum = (sql: string) =>
  createHash('sha256').update(sql).digest('hex');
/** A short fingerprint of every schema file. A test database copied from a template is reused only while this value is unchanged. */
export const schemaChecksum = (): string =>
  migrationChecksum(MIGRATIONS.map(migrationSql).join('\n'));
const TRACKING = [
  'CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())',
  'ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT',
].join(';\n');

/** Thrown when a migration file differs from the copy this database applied. The database and the code no longer describe the same schema. */
export class MigrationChangedError extends Error {
  constructor(readonly file: string) {
    super(
      `The schema file ${file} has changed since this database ran it, so the database and the code no longer match. ` +
        'Before launch: rebuild this database from the current file (docs/DATABASE.md, "Rebuild a database"). ' +
        'After launch: put the change back in the old file and add it as a new numbered file instead.',
    );
    this.name = 'MigrationChangedError';
  }
}

type MigrationRunner = {
  exec(sql: string): Promise<unknown>;
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{rows: Record<string, unknown>[]}>;
};
/**
 * Runs each schema file that has not run yet and records it with its checksum, so a file runs once.
 * A file already run must still match its recorded checksum; if it does not, the database is out of date and start-up stops.
 * A row recorded before checksums existed gets the current file's checksum, with a warning, because its original text is unknown.
 */
async function migrate(c: MigrationRunner): Promise<void> {
  await c.exec(TRACKING);
  const done = new Map(
    (await c.query('SELECT name, checksum FROM schema_migrations')).rows.map(
      r => [r.name as string, r.checksum as string | null],
    ),
  );
  for (const f of MIGRATIONS) {
    const sql = migrationSql(f),
      sum = migrationChecksum(sql);
    if (done.has(f)) {
      const recorded = done.get(f);
      if (recorded === null || recorded === undefined) {
        console.warn(
          `database: ${f} was recorded before checksums existed; assuming it matches the current file.`,
        );
        await c.query(
          'UPDATE schema_migrations SET checksum = $2 WHERE name = $1',
          [f, sum],
        );
      } else if (recorded !== sum) throw new MigrationChangedError(f);
      continue;
    }
    await c.exec(sql);
    await c.query(
      'INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET checksum = EXCLUDED.checksum',
      [f, sum],
    );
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

/**
 * Makes node-postgres return the same JavaScript values PGlite does, so the code behaves identically on both:
 * bigint (int8) as a number, and a date as UTC midnight rather than local midnight.
 */
const types = {
  getTypeParser(oid: number, format?: 'text' | 'binary') {
    if (oid === 20) return (v: string) => Number(v);
    if (oid === 1082) return (v: string) => new Date(`${v}T00:00:00Z`);
    return pg.types.getTypeParser(oid, format);
  },
} as pg.CustomTypesConfig;

class PgDb implements Db {
  constructor(private readonly pool: pg.Pool) {}
  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    const r = await this.pool.query(sql, params);
    return {rows: r.rows as T[], affectedRows: r.rowCount ?? 0};
  }
  async exec(sql: string) {
    await this.pool.query(sql);
  }
  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const c = await this.pool.connect();
    const tx: Queryable = {
      async query<R = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ) {
        const r = await c.query(sql, params);
        return {rows: r.rows as R[], affectedRows: r.rowCount ?? 0};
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
    } finally {
      c.release();
    }
  }
  private closing?: Promise<void>;
  /** Safe to call more than once: node-postgres throws on a second `pool.end()`, so every call waits for the one that is draining the pool. */
  close(): Promise<void> {
    return (this.closing ??= this.pool.end());
  }
}

export type PgOptions = {
  /** Connection used by the running app. On Neon this is the pooled address. */
  url: string;
  /** Connection used only to migrate. On Neon this is the direct (non-pooled) address, because the migration lock needs one fixed connection. Defaults to `url`. */
  migrationUrl?: string;
  /** Largest number of connections this server keeps open. */
  max?: number;
  /** TCP unless the network allows only HTTPS out. */
  transport?: Transport;
};

/**
 * How the server reaches hosted Postgres. `tcp` (the default) is node-postgres over TCP port 5432, which Neon's connection guide
 * recommends for a long-running server (https://neon.com/docs/connect/choose-connection). `websocket` is Neon's driver over port 443,
 * for a network that allows only HTTPS out; it works only with Neon.
 */
export type Transport = 'tcp' | 'websocket';
export function transportFrom(value: string | undefined): Transport {
  if (value === undefined || value === '' || value === 'tcp') return 'tcp';
  if (value === 'websocket') return 'websocket';
  throw new Error(
    `DATABASE_TRANSPORT is "${value}". Use tcp (the default) or websocket.`,
  );
}
const newPool = (url: string, max: number, transport: Transport): pg.Pool => {
  if (transport === 'websocket') neonConfig.webSocketConstructor = ws;
  const Pool = (
    transport === 'websocket' ? NeonPool : pg.Pool
  ) as typeof pg.Pool;
  const pool = new Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 60_000,
    types,
  });
  // An idle connection dropped by the host must not crash the server; the pool replaces it.
  pool.on('error', e =>
    console.error('database pool: idle connection error:', e.message),
  );
  return pool;
};

/** Opens a hosted Postgres (Neon, Aurora, RDS) and brings its schema up to date under an advisory lock. */
export async function openPgDb(o: PgOptions): Promise<Db> {
  const transport = o.transport ?? 'tcp';
  const migrator = newPool(o.migrationUrl ?? o.url, 1, transport);
  const c = await migrator.connect();
  try {
    await c.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK]);
    try {
      await migrate({
        exec: sql => c.query(sql),
        query: (sql, params) => c.query(sql, params),
      });
    } finally {
      await c.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK]);
    }
  } finally {
    c.release();
    await migrator.end();
  }
  return new PgDb(newPool(o.url, o.max ?? 10, transport));
}

/**
 * Chooses the database from the environment. DATABASE_URL (pooled on Neon) selects hosted Postgres,
 * DATABASE_URL_DIRECT (direct on Neon) is used for migrations, DATABASE_TRANSPORT picks tcp (default) or websocket,
 * and with no DATABASE_URL the embedded database in QCP_DB_DIR is used.
 */
export async function openDbFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): Promise<Db> {
  if (env.DATABASE_URL)
    return openPgDb({
      url: env.DATABASE_URL,
      migrationUrl: env.DATABASE_URL_DIRECT,
      max: env.DATABASE_POOL_MAX ? Number(env.DATABASE_POOL_MAX) : undefined,
      transport: transportFrom(env.DATABASE_TRANSPORT),
    });
  return openLocalDb(env.QCP_DB_DIR ?? 'data/pgdata');
}

export async function q<T = Record<string, unknown>>(
  db: Queryable,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  const r = await db.query<T>(sql, params);
  return r.rows;
}
export async function one<T = Record<string, unknown>>(
  db: Queryable,
  sql: string,
  params: unknown[] = [],
): Promise<T | undefined> {
  return (await q<T>(db, sql, params))[0];
}
