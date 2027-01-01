// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Opens the database, either embedded PGlite or hosted Postgres through node-postgres over TCP (Neon's advice for a long-running server, neon.com/docs/connect/choose-connection), loads the pgvector extension into the embedded database, makes the owner and group roles, creates the vector extension as the migration login (or says to ask the host administrator), runs the numbered SQL migrations as qcp_owner under an advisory lock (npm run db:migrate runs them at deploy), in production only checks that every file ran and none changed, and refuses to start when an applied migration file has changed, and gives the rest of the product one query and transaction interface. A failed ROLLBACK is added to the error that caused it (a pooled connection is closed) instead of being hidden, and a connection the server ends while it is checked out fails its query instead of ending the process.
 * @module db/client
 * @remarks
 * Data handled: none - passes queries through and stores nothing itself; connection strings come from the environment.
 * Access: the migration login makes qcp_owner and the group roles and holds qcp_owner only by SET ROLE (NIST AC-6); it refuses a role with extra rights. Otherwise the caller supplies the connection and it does not check roles.
 */
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import pg from "pg";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { rootCertificates } from "node:tls";
import { activePracticeAgencyId } from "../practice/sandbox_context.js";

/** What every query runner offers: the database itself and the transaction handed to a `transaction()` callback. */
export interface Queryable {
  query<T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: T[]; affectedRows?: number }>;
}
/** The one database surface the product codes against. PGlite (dev, tests) and node-postgres (Neon, RDS, Aurora) both provide it. */
export interface Db extends Queryable {
  /** Runs several statements with no parameters (migrations). */
  exec(sql: string): Promise<unknown>;
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  /** Set by the server so a failed ROLLBACK goes to the app log. Without it the failure goes to console.error (SQLSTATE only). */
  onRollbackFailure?: (failure: unknown) => void;
}

/** The schema files, in order. Before launch the first file is the whole schema and is edited in place; every database is then rebuilt from it. After launch, changes go in new numbered files and an applied file is never edited. */
export const MIGRATIONS = [
  "schema.sql",
  "001_software_owner_review.sql",
  "002_clerk_identity.sql",
  "003_software_owner_role_grants.sql",
  "004_second_look_training_runs.sql",
  "005_second_look_training_fingerprints.sql",
  "006_retire_unapproved_medicaid_example.sql",
  "007_snap_payment_correction.sql",
  "008_fns245_reporting.sql",
  "009_benefits_mailroom.sql",
  "009_case_evidence_review.sql",
  "010_mailroom_neural_reading.sql",
  "011_mailroom_filing_corrections.sql",
  "012_case_eligibility_advice.sql",
  "013_notification_delivery_audit.sql",
  "014_agency_design_system.sql",
  "015_shared_database_tenant_isolation.sql",
  "016_white_label_agency_settings.sql",
  "017_document_scan_lifecycle.sql",
  "018_white_label_return_address.sql",
  "019_public_glossary_versions.sql",
  "020_remove_legacy_rule_import_metadata.sql",
  "021_public_glossary_tenant_isolation.sql",
  "022_transmittal_review_reservations.sql",
  "023_regional_record_requests.sql",
  "024_second_party_review.sql",
  "025_sample_data_reset.sql",
  "026_remove_sample_data_reset.sql",
  "027_predictive_model_scopes.sql",
  "028_predictive_publication_failures.sql",
  "029_ai_governance_workspace.sql",
  "030_ai_governance_alerts.sql",
  "031_remove_clerk_identity.sql",
  "032_visitor_practice.sql",
  "033_pilot_impact_studies.sql",
  "034_pilot_impact_assignment_attestations.sql",
  "035_break_glass_one_open_request.sql",
  "036_sign_in_failure_window.sql",
  "037_benefit_amounts_in_cents.sql",
  "038_background_job_leases.sql",
  "039_audit_hash_algorithm.sql",
  "040_practice_password_reset.sql",
  "041_practice_sandbox.sql",
  "042_practice_sandbox_epoch.sql",
  "043_password_minimum_length.sql",
  "044_foreign_key_indexes.sql",
  "045_second_look_prediction_scores.sql",
  "046_rule_changes_one_open_per_agency.sql",
  "047_disable_sample_accounts.sql",
];
const migrationSql = (f: string) =>
  readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
/** SHA-256 of a migration file's text, recorded when the file runs. */
export const migrationChecksum = (sql: string) =>
  createHash("sha256").update(sql).digest("hex");
/** A short fingerprint of every schema file. A test database copied from a template is reused only while this value is unchanged. */
export const schemaChecksum = (): string =>
  migrationChecksum(
    [ROLES, EXTENSIONS, ...MIGRATIONS.map(migrationSql)].join("\n"),
  );
/**
 * Runs as the migration login before any schema file, because only a login with CREATEROLE may make a role.
 * qcp_owner owns every table. The login holds it WITH INHERIT FALSE, SET TRUE (PostgreSQL 16 and later): it gets no table rights by default and takes them only by SET ROLE, which the runner does for the schema files (NIST AC-6).
 * The group roles carry each login's purpose. A role made earlier by someone else is accepted only with no extra rights; a qcp_app with BYPASSRLS would skip every agency row policy.
 */
const ROLES = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_owner') THEN CREATE ROLE qcp_owner NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_app') THEN CREATE ROLE qcp_app NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_reporting') THEN CREATE ROLE qcp_reporting NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_audit_read') THEN CREATE ROLE qcp_audit_read NOLOGIN; END IF;
END $$;
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT rolname FROM pg_roles
    WHERE rolname IN ('qcp_owner', 'qcp_app', 'qcp_reporting', 'qcp_audit_read')
      AND (rolcanlogin OR rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb OR rolreplication)
  LOOP
    RAISE EXCEPTION 'Role % has more rights than it needs. Remove LOGIN, SUPERUSER, BYPASSRLS, CREATEROLE, CREATEDB and REPLICATION from it, then run the setup again.', r.rolname;
  END LOOP;
END $$;
DO $$
DECLARE su boolean := (SELECT rolsuper FROM pg_roles WHERE rolname = current_user);
BEGIN
  IF su THEN RETURN; END IF; -- a superuser may SET ROLE to any role
  IF NOT pg_has_role(current_user, 'qcp_owner', 'SET') THEN
    EXECUTE format('GRANT qcp_owner TO %I WITH INHERIT FALSE, SET TRUE', current_user);
  END IF;
  IF pg_has_role(current_user, 'qcp_owner', 'USAGE') THEN
    RAISE EXCEPTION 'Login % inherits the rights of qcp_owner, so it can change every table without SET ROLE. Grant it again with: GRANT qcp_owner TO % WITH INHERIT FALSE, SET TRUE', current_user, current_user;
  END IF;
END $$;
GRANT USAGE, CREATE ON SCHEMA public TO qcp_owner;
-- No login may make a temporary table: one named db_login_agency would let a login fake its agency.
DO $$ BEGIN EXECUTE format('REVOKE TEMPORARY ON DATABASE %I FROM PUBLIC', current_database()); END $$;
`;
/**
 * Runs as the migration login, before SET ROLE, because pgvector is not a trusted extension: qcp_owner may not create it.
 * A superuser login (PGlite, the test server) creates it here; on a hosted database the host's administrator creates it once (docs/DATABASE.md). The tables name the type without a schema, so the extension must sit in public; a host that put it in another schema (Supabase's dashboard uses "extensions") gets the command that moves it.
 * When it already exists, IF NOT EXISTS returns before any rights check, so a login without the right still starts.
 */
const EXTENSIONS = `
DO $$
BEGIN
  CREATE EXTENSION IF NOT EXISTS vector;
EXCEPTION WHEN insufficient_privilege THEN
  RAISE EXCEPTION 'The vector extension (pgvector) is not in database %, and login % may not add it. Ask the host administrator to run CREATE EXTENSION vector; in this database once, then start again.', current_database(), current_user;
END $$;
DO $$
DECLARE at TEXT := (SELECT n.nspname FROM pg_extension e JOIN pg_namespace n ON n.oid = e.extnamespace WHERE e.extname = 'vector');
BEGIN
  IF at <> 'public' THEN
    RAISE EXCEPTION 'The vector extension (pgvector) is in schema %, but the tables are in schema public and look for it there. Ask the host administrator to run ALTER EXTENSION vector SET SCHEMA public; in database %, then start again.', at, current_database();
  END IF;
END $$;
`;
const TRACKING = [
  "CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())",
  "ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT",
].join(";\n");

/** Thrown when a migration file differs from the copy this database applied. The database and the code no longer describe the same schema. */
export class MigrationChangedError extends Error {
  constructor(readonly file: string) {
    super(
      `The schema file ${file} has changed since this database ran it, so the database and the code no longer match. ` +
        'Before launch: rebuild this database from the current file (docs/DATABASE.md, "Rebuild a database"). ' +
        "After launch: put the change back in the old file and add it as a new numbered file instead.",
    );
    this.name = "MigrationChangedError";
  }
}

interface MigrationRunner {
  exec(sql: string): Promise<unknown>;
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}
/**
 * Runs each schema file that has not run yet and records it with its checksum, so a file runs once.
 * A file already run must still match its recorded checksum; if it does not, the database is out of date and start-up stops.
 * A row recorded before checksums existed gets the current file's checksum, with a warning, because its original text is unknown.
 */
async function migrate(c: MigrationRunner): Promise<void> {
  await c.exec(ROLES);
  await c.exec(EXTENSIONS);
  await c.exec("SET ROLE qcp_owner");
  try {
    await runFiles(c);
  } finally {
    await c.exec("RESET ROLE");
  }
}
/**
 * Takes qcp_owner's rights until the open transaction ends (SET LOCAL, so the role returns by itself at COMMIT or ROLLBACK), as the migration runner does for the schema files.
 * Operator commands that write tables (agency:configure, db:login) call it first: the migration login holds qcp_owner WITH INHERIT FALSE, SET TRUE, so it owns no table and cannot run qcp_current_agency() until it takes the role (NIST AC-6).
 * Stops with the one-time grant when the login may not take the role. A superuser (PGlite, a local test server) always may.
 */
export async function setOwnerRole(tx: Queryable): Promise<void> {
  const r = (
    await tx.query<{ login: string; can: boolean }>(
      `SELECT current_user::text AS login,
              CASE WHEN EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qcp_owner')
                   THEN pg_has_role(current_user, 'qcp_owner', 'SET') ELSE false END AS can`,
    )
  ).rows[0];
  if (!r?.can)
    throw new Error(
      `The login ${r?.login ?? "in use"} may not take the qcp_owner role, so it cannot change agency settings. Run npm run db:migrate with this login first. If the roles already exist, ask the database administrator to run: GRANT qcp_owner TO ${r?.login ?? "<login>"} WITH INHERIT FALSE, SET TRUE;`,
    );
  await tx.query("SET LOCAL ROLE qcp_owner");
}
/** Runs each schema file not run yet, as qcp_owner. */
async function runFiles(c: MigrationRunner): Promise<void> {
  await c.exec(TRACKING);
  const done = new Map(
    (await c.query("SELECT name, checksum FROM schema_migrations")).rows.map(
      (r) => [r.name as string, r.checksum as string | null],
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
          "UPDATE schema_migrations SET checksum = $2 WHERE name = $1",
          [f, sum],
        );
      } else if (recorded !== sum) throw new MigrationChangedError(f);
      continue;
    }
    await c.exec("BEGIN");
    try {
      await c.exec(sql);
      await c.query(
        "INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)",
        [f, sum],
      );
      await c.exec("COMMIT");
    } catch (e) {
      // Closing is not needed here: `runMigrations` ends its pool after this throws, and `openLocalDb` closes the embedded database.
      await rollbackAfter(e, () => c.exec("ROLLBACK"));
      throw e;
    }
  }
}
/**
 * Runs `rollback` after `original` was thrown and keeps `original` as the error the caller sees.
 * When the rollback itself fails, the failure is added as the `cause` of `original`, so a log shows both and the app's error logger (logErr) hides database message text in it.
 * When it cannot be added (the error already has a cause, is frozen, or is not an Error), the failure goes to `report`, or to console.error with its SQLSTATE only when no `report` is given.
 * Returns true when the rollback failed, so a caller can discard the connection. This function closes nothing itself.
 */
export async function rollbackAfter(
  original: unknown,
  rollback: () => Promise<unknown>,
  report?: (failure: unknown) => void,
): Promise<boolean> {
  try {
    await rollback();
    return false;
  } catch (failure) {
    if (!addCause(original, failure)) {
      try {
        if (report) report(failure);
        else
          console.error(
            "database: ROLLBACK failed after another error:",
            (failure as { code?: unknown } | null)?.code ??
              (failure instanceof Error ? failure.name : typeof failure),
          );
      } catch {
        // A failing report must not replace the original error the caller is about to get.
      }
    }
    return true;
  }
}
/** Sets `cause` on `original` to a note that wraps the rollback failure. False when it cannot (not an Error, already has a cause, or frozen). */
function addCause(original: unknown, failure: unknown): boolean {
  if (!(original instanceof Error) || original.cause !== undefined)
    return false;
  try {
    original.cause = new Error("The rollback after this error also failed.", {
      cause: failure,
    });
    return true;
  } catch {
    return false;
  }
}
/** Thrown in production when a schema file has not run in this database. Run `npm run db:migrate` first. */
export class MigrationPendingError extends Error {
  constructor(readonly files: string[]) {
    super(
      `The database schema is not up to date: ${files.join(", ")} has not run in this database. ` +
        "Run npm run db:migrate with the migration login (DATABASE_URL_DIRECT), then start the server again.",
    );
    this.name = "MigrationPendingError";
  }
}

/**
 * Production start-up check: reads each schema file's recorded checksum and refuses a database with a file that has not run or whose file changed.
 * It only reads and never migrates, so the server's own login needs no migration rights (`npm run db:migrate` does that at deploy).
 */
export async function checkMigrationsCurrent(c: {
  query(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}): Promise<void> {
  const present = (
    await c.query(
      "SELECT to_regclass('schema_migrations') IS NOT NULL AS present",
    )
  ).rows[0]?.present;
  const done = new Map<string, string | null>();
  if (present)
    for (const r of (
      await c.query("SELECT name, checksum FROM schema_migrations")
    ).rows)
      done.set(r.name as string, (r.checksum as string | null) ?? null);
  const pending: string[] = [];
  for (const f of MIGRATIONS) {
    const recorded = done.get(f);
    if (recorded === undefined || recorded === null) {
      pending.push(f);
      continue;
    }
    if (recorded !== migrationChecksum(migrationSql(f)))
      throw new MigrationChangedError(f);
  }
  if (pending.length) throw new MigrationPendingError(pending);
}

/** Held for the whole migration run so two servers starting together cannot both change the schema. */
const MIGRATION_LOCK = 7_261_026;

/** Opens an embedded Postgres (PGlite) for development and tests. Pass a directory for persistence, nothing for in-memory. */
export async function openLocalDb(dataDir?: string): Promise<PGlite> {
  // pgvector for the policy chat's meaning-based search (policy_chunks); a hosted Postgres needs the same extension installed.
  // Options go in one object: PGlite ignores a second argument when the first (dataDir) is undefined, so the extension would not load in memory.
  const raw = new PGlite({ dataDir, extensions: { vector } });
  try {
    await raw.waitReady;
    await migrate(raw);
    return wrapLocalDb(raw);
  } catch (e) {
    await raw.close().catch(() => {});
    throw e;
  }
}

function wrapLocalDb(raw: PGlite): PGlite {
  const origQuery = raw.query.bind(raw);
  const origTransaction = raw.transaction.bind(raw);
  const origClone = raw.clone.bind(raw);
  raw.query = (async <T = Record<string, unknown>>(
    sql: string,
    params?: unknown[],
    options?: unknown,
  ) => {
    const practiceAgency = activePracticeAgencyId();
    if (!practiceAgency)
      return origQuery<T>(sql, params as never, options as never);
    return origTransaction(async (tx) => {
      await tx.query("SELECT set_config('qcp.practice_agency', $1, true)", [
        practiceAgency,
      ]);
      return tx.query<T>(sql, params as never, options as never);
    });
  }) as PGlite["query"];
  raw.transaction = <T>(
    fn: (tx: Parameters<Parameters<PGlite["transaction"]>[0]>[0]) => Promise<T>,
  ) => {
    const practiceAgency = activePracticeAgencyId();
    return origTransaction(async (tx) => {
      if (practiceAgency)
        await tx.query("SELECT set_config('qcp.practice_agency', $1, true)", [
          practiceAgency,
        ]);
      return fn(tx);
    });
  };
  raw.clone = async () => wrapLocalDb((await origClone()) as unknown as PGlite);
  return raw;
}

/**
 * Makes node-postgres return the same JavaScript values PGlite does, so the code behaves identically on both:
 * bigint (int8) as a number, and a date as UTC midnight rather than local midnight.
 */
const types = {
  getTypeParser(oid: number, format?: "text" | "binary") {
    if (oid === 20) return (v: string) => Number(v);
    if (oid === 1082) return (v: string) => new Date(`${v}T00:00:00Z`);
    return pg.types.getTypeParser(oid, format);
  },
};

/** Exported so a test can give it a pool whose connection fails on ROLLBACK. */
export class PgDb implements Db {
  onRollbackFailure?: (failure: unknown) => void;
  constructor(private readonly pool: pg.Pool) {}
  async query<T = Record<string, unknown>>(
    sql: string,
    params: unknown[] = [],
  ) {
    const practiceAgency = activePracticeAgencyId();
    if (!practiceAgency) {
      const r = await this.pool.query(sql, params);
      return { rows: r.rows as T[], affectedRows: r.rowCount ?? 0 };
    }
    return this.transaction((tx) => tx.query<T>(sql, params));
  }
  async exec(sql: string) {
    await this.pool.query(sql);
  }
  async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
    const practiceAgency = activePracticeAgencyId();
    const c = await this.pool.connect();
    c.on("error", ignoreClientError);
    const tx: Queryable = {
      async query<R = Record<string, unknown>>(
        sql: string,
        params: unknown[] = [],
      ) {
        const r = await c.query(sql, params);
        return { rows: r.rows as R[], affectedRows: r.rowCount ?? 0 };
      },
    };
    // A connection whose ROLLBACK failed may still hold the open transaction, so it is closed instead of going back to the pool (node-postgres: release(true) destroys the client).
    let discard = false;
    try {
      await c.query("BEGIN");
      if (practiceAgency)
        await c.query("SELECT set_config('qcp.practice_agency', $1, true)", [
          practiceAgency,
        ]);
      const out = await fn(tx);
      await c.query("COMMIT");
      return out;
    } catch (e) {
      discard = await rollbackAfter(
        e,
        () => c.query("ROLLBACK"),
        (f) => this.onRollbackFailure?.(f),
      );
      throw e;
    } finally {
      c.off("error", ignoreClientError);
      c.release(discard);
    }
  }
  private closing?: Promise<void>;
  /** Safe to call more than once: node-postgres throws on a second `pool.end()`, so every call waits for the one that is draining the pool. */
  close(): Promise<void> {
    return (this.closing ??= this.pool.end());
  }
}

export interface PgOptions {
  /** Connection used by the running app. On Neon this is the pooled address. */
  url: string;
  /** Connection used only to migrate. On Neon this is the direct (non-pooled) address, because the migration lock needs one fixed connection. Defaults to `url`. */
  migrationUrl?: string;
  /** Largest number of connections this server keeps open. */
  max?: number;
  /** Production: never migrate here. The schema is only checked, and `npm run db:migrate` runs the migrations at deploy. */
  production?: boolean;
}

/** Production hosted Postgres must use TLS; public hosts and CA-configured private hosts verify certificates (SEC-116). */
export function assertProductionPgTls(
  url: string,
  env: NodeJS.ProcessEnv = process.env,
): { rejectUnauthorized: boolean; ca?: string[] } | null {
  const parsed = new URL(url);
  const sslmode = parsed.searchParams.get("sslmode")?.toLowerCase();
  if (
    sslmode === "disable" ||
    sslmode === "allow" ||
    sslmode === "prefer" ||
    sslmode === "no-verify"
  )
    throw new Error(
      `DATABASE_URL in production must require TLS (sslmode=require, verify-ca, or verify-full), not sslmode=${sslmode}.`,
    );
  if (sslmode) return null;
  const caBundle = env.QCP_CA_BUNDLE_PEM?.trim();
  if (caBundle)
    return { rejectUnauthorized: true, ca: [...rootCertificates, caBundle] };
  // Railway's official postgres-ssl image uses a self-signed cert on the private WireGuard mesh.
  const isRailwayInternal = parsed.hostname
    .toLowerCase()
    .endsWith(".railway.internal");
  const hasCustomCa =
    Boolean(env.NODE_EXTRA_CA_CERTS) || Boolean(env.PGSSLROOTCERT);
  if (isRailwayInternal && !hasCustomCa) return { rejectUnauthorized: false };
  return { rejectUnauthorized: true };
}

const newPool = (url: string, max: number, production = false): pg.Pool => {
  const ssl = production ? assertProductionPgTls(url) : null;
  const pool = new pg.Pool({
    connectionString: url,
    max,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    query_timeout: 60_000,
    types,
    ...(ssl ? { ssl } : {}),
  });
  // An idle connection dropped by the host must not crash the server; the pool replaces it.
  pool.on("error", (e) =>
    console.error("database pool: idle connection error:", e.message),
  );
  return pool;
};

/**
 * node-postgres emits `error` on a checked-out connection when the server ends it (a restart, a failover, an idle timeout, pg_terminate_backend). With no listener Node ends the whole process.
 * The query that was running fails with the same error, so the caller already sees it; this listener only keeps the process alive. Idle connections are covered by the pool's own listener.
 */
function ignoreClientError(): void {}

/** Brings a hosted schema up to date with the migration login, under an advisory lock. `npm run db:migrate` runs this at deploy. */
export async function runMigrations(
  migrationUrl: string,
  o: { production?: boolean } = {},
): Promise<void> {
  const migrator = newPool(migrationUrl, 1, o.production ?? false);
  const c = await migrator.connect();
  c.on("error", ignoreClientError);
  try {
    await c.query("SELECT pg_advisory_lock($1)", [MIGRATION_LOCK]);
    try {
      await migrate({
        exec: (sql) => c.query(sql),
        query: (sql, params) => c.query(sql, params),
      });
    } finally {
      await c.query("SELECT pg_advisory_unlock($1)", [MIGRATION_LOCK]);
    }
  } finally {
    c.off("error", ignoreClientError);
    c.release();
    await migrator.end();
  }
}

/**
 * Opens a hosted Postgres (Neon, Aurora, RDS). Outside production it migrates first under an advisory lock.
 * In production it only checks the schema (`checkMigrationsCurrent`) and refuses to start when it is not current.
 */
export async function openPgDb(o: PgOptions): Promise<Db> {
  if (o.production) {
    const db = new PgDb(newPool(o.url, o.max ?? 10, true));
    try {
      await checkMigrationsCurrent(db);
    } catch (e) {
      await db.close();
      throw e;
    }
    return db;
  }
  await runMigrations(o.migrationUrl ?? o.url);
  return new PgDb(newPool(o.url, o.max ?? 10));
}

/**
 * Chooses the database from the environment. DATABASE_URL (pooled on Neon) selects hosted Postgres,
 * DATABASE_URL_DIRECT (direct on Neon) is used for migrations, and with no DATABASE_URL the embedded database in QCP_DB_DIR is used.
 * `production` (the server passes its settings' environment; NODE_ENV=production also turns it on) makes a hosted database check its schema instead of migrating it.
 */
export async function openDbFromEnv(
  env: NodeJS.ProcessEnv = process.env,
  o: { production?: boolean } = {},
): Promise<Db> {
  if (env.DATABASE_URL)
    return openPgDb({
      url: env.DATABASE_URL,
      migrationUrl: env.DATABASE_URL_DIRECT,
      max: env.DATABASE_POOL_MAX ? Number(env.DATABASE_POOL_MAX) : undefined,
      production: o.production ?? env.NODE_ENV === "production",
    });
  return openLocalDb(env.QCP_DB_DIR ?? "data/pgdata");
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
