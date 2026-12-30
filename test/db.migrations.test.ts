// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves that each schema file runs once and is recorded with its checksum, that a database whose recorded checksum differs from the current file refuses to start with a plain message, that a row recorded before checksums existed is filled in, and that a production start only checks the recorded checksums and changes nothing.
 * @module db.migrations.test
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - an empty embedded database in a temporary folder that the test deletes.
 * Access: none - pure computation on a throwaway database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import {
  assertProductionPgTls,
  openLocalDb,
  openPgDb,
  migrationChecksum,
  checkMigrationsCurrent,
  MigrationChangedError,
  MigrationPendingError,
} from "../server/db/client.js";

const baseline = migrationChecksum(
  readFileSync(new URL("../server/db/schema.sql", import.meta.url), "utf8"),
);
async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), "qcp-migrate-"));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test("a new database records the baseline once, with its checksum, and a second start runs nothing", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    const { rows } = await db.query<{ name: string; checksum: string }>(
      "SELECT name, checksum FROM schema_migrations WHERE name = 'schema.sql'",
    );
    assert.deepEqual(rows, [{ name: "schema.sql", checksum: baseline }]);
    const files = (await db.query("SELECT 1 FROM schema_migrations")).rows
      .length;
    await db.close();
    const again = await openLocalDb(dir); // a second start runs nothing and still matches
    assert.equal(
      (await again.query("SELECT 1 FROM schema_migrations")).rows.length,
      files,
    );
    const retired = await again.query(
      `SELECT
        to_regclass('public.sample_reset_rows') AS rows_table,
        to_regclass('public.sample_reset_state') AS state_table,
        to_regprocedure('public.sample_reset_record(text,text[],text[])') AS record_fn,
        to_regprocedure('public.sample_reset_finish(text,jsonb)') AS finish_fn`,
    );
    assert.deepEqual(retired.rows, [
      {
        rows_table: null,
        state_table: null,
        record_fn: null,
        finish_fn: null,
      },
    ]);
    await again.close();
  }));

test("when recording a migration fails, its schema and data changes roll back and the next start can retry", async () =>
  withDir(async (dir) => {
    const migration = "013_notification_delivery_audit.sql";
    const db = await openLocalDb(dir);
    try {
      // Recreate the preceding schema in this disposable database.
      await db.exec(
        "ALTER TABLE notification_messages DROP COLUMN delivery_audit_pending",
      );
      await db.query("DELETE FROM schema_migrations WHERE name=$1", [
        migration,
      ]);
      await db.exec(`
        INSERT INTO notification_messages (id, agency_id, case_ref, channel, template,
          milestone, body, language, status, attempts, send_after, next_attempt_at,
          sent_at, provider_ref)
        VALUES (gen_random_uuid(), 'test-agency', 'test-case', 'email', 'reminder',
          'previous-send', 'Fixture', 'en', 'scheduled', 1, now(), now(), now(), 'confirmed-1');
        CREATE FUNCTION refuse_migration_entry() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'test migration ledger failure'; END $$;
        CREATE TRIGGER refuse_migration_entry BEFORE INSERT ON schema_migrations
        FOR EACH ROW EXECUTE FUNCTION refuse_migration_entry();
      `);
    } finally {
      await db.close();
    }
    await assert.rejects(openLocalDb(dir), /test migration ledger failure/);

    const interrupted = new PGlite({ dataDir: dir, extensions: { vector } });
    try {
      assert.equal(
        (
          await interrupted.query(
            `SELECT 1 FROM information_schema.columns
           WHERE table_name='notification_messages' AND column_name='delivery_audit_pending'`,
          )
        ).rows.length,
        0,
      );
      assert.deepEqual(
        (await interrupted.query("SELECT status FROM notification_messages"))
          .rows,
        [{ status: "scheduled" }],
      );
      assert.equal(
        (
          await interrupted.query(
            "SELECT 1 FROM schema_migrations WHERE name=$1",
            [migration],
          )
        ).rows.length,
        0,
      );
      await interrupted.exec(
        "DROP TRIGGER refuse_migration_entry ON schema_migrations",
      );
    } finally {
      await interrupted.close();
    }
    const recovered = await openLocalDb(dir);
    try {
      await checkMigrationsCurrent(recovered);
      assert.deepEqual(
        (
          await recovered.query(
            "SELECT status, provider_ref, delivery_audit_pending FROM notification_messages",
          )
        ).rows,
        [
          {
            status: "sent",
            provider_ref: "confirmed-1",
            delivery_audit_pending: true,
          },
        ],
      );
    } finally {
      await recovered.close();
    }
  }));

test("retiring Clerk revokes only its sessions and preserves QC accounts, owner role and authenticators", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    const retirement = "031_remove_clerk_identity.sql";
    try {
      await db.exec("SET ROLE qcp_owner");
      await db.exec(
        readFileSync(
          new URL("../server/db/002_clerk_identity.sql", import.meta.url),
          "utf8",
        ),
      );
      await db.exec("RESET ROLE");
      await db.query("DELETE FROM schema_migrations WHERE name=$1", [
        retirement,
      ]);
      await db.exec(`
        INSERT INTO users (id,agency_id,email,display_name,password_hash)
        VALUES ('owner-fixture','test-agency','owner@example.test','Test Owner','retained-password-hash');
        INSERT INTO user_roles (user_id,role_id,agency_id) VALUES ('owner-fixture','software_owner','test-agency');
        INSERT INTO webauthn_credentials (id,user_id,public_key,agency_id)
        VALUES ('fixture-passkey','owner-fixture','retained-public-key','test-agency');
        INSERT INTO sessions (id_hash,user_id,absolute_expires,stage,csrf,agency_id)
        VALUES ('native-session','owner-fixture',now()+interval '1 hour','full','test-csrf','test-agency'),
               ('clerk-session','owner-fixture',now()+interval '1 hour','full','test-csrf','test-agency');
        UPDATE sessions SET clerk_session_id='retired-session',clerk_issuer='https://retired.example.test',
          clerk_subject='retired-subject',clerk_verified_until=now()+interval '1 hour'
        WHERE id_hash='clerk-session';
        INSERT INTO clerk_identities (agency_id,issuer,subject,user_id)
        VALUES ('test-agency','https://retired.example.test','retired-subject','owner-fixture');
      `);
    } finally {
      await db.close();
    }
    const migrated = await openLocalDb(dir);
    try {
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT id_hash,revoked_at IS NOT NULL AS revoked FROM sessions ORDER BY id_hash",
          )
        ).rows,
        [
          { id_hash: "clerk-session", revoked: true },
          { id_hash: "native-session", revoked: false },
        ],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT password_hash FROM users WHERE id='owner-fixture'",
          )
        ).rows,
        [{ password_hash: "retained-password-hash" }],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT role_id FROM user_roles WHERE user_id='owner-fixture'",
          )
        ).rows,
        [{ role_id: "software_owner" }],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT public_key FROM webauthn_credentials WHERE user_id='owner-fixture'",
          )
        ).rows,
        [{ public_key: "retained-public-key" }],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT to_regclass('public.clerk_identities') AS table_name",
          )
        ).rows,
        [{ table_name: null }],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT column_name FROM information_schema.columns WHERE table_name='sessions' AND column_name LIKE 'clerk_%'",
          )
        ).rows,
        [],
      );
    } finally {
      await migrated.close();
    }
  }));

test("the current schema removes obsolete rule import bookkeeping", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    try {
      const columns = await db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name='rule_records' AND column_name='seeded_from'`,
      );
      assert.deepEqual(columns.rows, []);
      const correctionHistory = await db.query<{ present: boolean }>(
        "SELECT to_regclass('rule_start_corrections') IS NOT NULL AS present",
      );
      assert.deepEqual(correctionHistory.rows, [{ present: false }]);
      const tables = await db.query<{ present: boolean }>(
        "SELECT to_regclass('rule_records') IS NOT NULL AS present",
      );
      assert.deepEqual(tables.rows, [{ present: true }]);
    } finally {
      await db.close();
    }
  }));

test("a database that ran an older copy of the baseline refuses to start and says what to do", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await db.query(
      "UPDATE schema_migrations SET checksum = 'older-copy' WHERE name = 'schema.sql'",
    );
    await db.close();
    await assert.rejects(
      openLocalDb(dir),
      (e: unknown) =>
        e instanceof MigrationChangedError &&
        e.message.includes("rebuild this database") &&
        e.message.includes("schema.sql"),
    );
  }));

test("a row recorded before checksums existed gets the current checksum", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await db.query(
      "UPDATE schema_migrations SET checksum = NULL WHERE name = 'schema.sql'",
    );
    await db.close();
    const warn = console.warn;
    const said: string[] = [];
    console.warn = (m: string) => {
      said.push(m);
    };
    try {
      const again = await openLocalDb(dir);
      assert.equal(
        (
          await again.query<{ checksum: string }>(
            "SELECT checksum FROM schema_migrations WHERE name = 'schema.sql'",
          )
        ).rows[0].checksum,
        baseline,
      );
      await again.close();
    } finally {
      console.warn = warn;
    }
    assert.equal(said.length, 1);
  }));

test("production start checks a migrated database and changes nothing", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await checkMigrationsCurrent(db); // a current database passes
    await db.query(
      "UPDATE schema_migrations SET checksum = NULL WHERE name = 'schema.sql'",
    );
    await assert.rejects(
      checkMigrationsCurrent(db),
      (e: unknown) =>
        e instanceof MigrationPendingError &&
        e.message.includes("npm run db:migrate") &&
        e.files.includes("schema.sql"),
    );
    assert.equal(
      (
        await db.query<{ checksum: string | null }>(
          "SELECT checksum FROM schema_migrations WHERE name = 'schema.sql'",
        )
      ).rows[0].checksum,
      null,
      "the check must not write the checksum back",
    );
    await db.close();
  }));

test("production start refuses a database that never ran the schema files", async () => {
  const bare = new PGlite();
  await bare.waitReady;
  await assert.rejects(
    checkMigrationsCurrent(bare),
    (e: unknown) =>
      e instanceof MigrationPendingError &&
      e.message.includes("npm run db:migrate") &&
      e.message.includes("DATABASE_URL_DIRECT"),
  );
  await bare.close();
});

test("production start refuses a schema file that changed after it ran", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await db.query(
      "UPDATE schema_migrations SET checksum = 'older-copy' WHERE name = 'schema.sql'",
    );
    await assert.rejects(
      checkMigrationsCurrent(db),
      (e: unknown) =>
        e instanceof MigrationChangedError && e.message.includes("schema.sql"),
    );
    await db.close();
  }));

test("storing benefits in cents converts each dollar amount, keeps empty amounts empty, and keeps the held-benefit rule", async () =>
  withDir(async (dir) => {
    const migration = "037_benefit_amounts_in_cents.sql";
    const db = await openLocalDb(dir);
    try {
      // Put the two columns back to the dollar form the earlier schema had, with the rows a live database holds.
      await db.exec("SET ROLE qcp_owner");
      await db.exec(`
        ALTER TABLE notice_anchors DROP CONSTRAINT notice_anchors_prior_benefit_cents_not_negative;
        ALTER TABLE hearings DROP CONSTRAINT hearings_frozen_benefit_cents_not_negative;
        ALTER TABLE notice_anchors ALTER COLUMN prior_benefit_cents TYPE numeric;
        ALTER TABLE notice_anchors RENAME COLUMN prior_benefit_cents TO prior_benefit;
        ALTER TABLE hearings ALTER COLUMN frozen_benefit_cents TYPE numeric;
        ALTER TABLE hearings RENAME COLUMN frozen_benefit_cents TO frozen_benefit;
      `);
      await db.exec("RESET ROLE");
      await db.query("DELETE FROM schema_migrations WHERE name=$1", [
        migration,
      ]);
      await db.exec(`
        INSERT INTO cases (id,agency_id,review_no,case_number,case_type,sample_month,office,due_date,data)
        VALUES ('case-fixture','test-agency','R-1','N-1','Active','2026-09','Main','2026-12-01','{}');
        INSERT INTO notice_anchors (id,agency_id,case_id,kind,notice_date,prior_benefit,source,recorded_by)
        VALUES ('00000000-0000-4000-8000-000000000001','test-agency','case-fixture','a','2026-10-01',298.50,'worker_entered','t'),
               ('00000000-0000-4000-8000-000000000002','test-agency','case-fixture','b','2026-10-01',0,'worker_entered','t'),
               ('00000000-0000-4000-8000-000000000003','test-agency','case-fixture','c','2026-10-01',NULL,'worker_entered','t'),
               ('00000000-0000-4000-8000-000000000004','test-agency','case-fixture','d','2026-10-01',1183,'worker_entered','t');
        INSERT INTO hearings (id,agency_id,case_id,anchor_id,requested_on,final_action_due,aid_pending,frozen_benefit,created_by)
        VALUES ('00000000-0000-4000-8000-0000000000a1','test-agency','case-fixture','00000000-0000-4000-8000-000000000001','2026-10-05','2026-12-19','active',298.50,'t'),
               ('00000000-0000-4000-8000-0000000000a3','test-agency','case-fixture','00000000-0000-4000-8000-000000000003','2026-10-05','2026-12-19','none',NULL,'t');
      `);
    } finally {
      await db.close();
    }
    const migrated = await openLocalDb(dir);
    try {
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT kind, prior_benefit_cents AS cents FROM notice_anchors ORDER BY kind",
          )
        ).rows,
        [
          { kind: "a", cents: 29850 },
          { kind: "b", cents: 0 },
          { kind: "c", cents: null },
          { kind: "d", cents: 118300 },
        ],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT aid_pending AS aid, frozen_benefit_cents AS cents FROM hearings ORDER BY aid_pending",
          )
        ).rows,
        [
          { aid: "active", cents: 29850 },
          { aid: "none", cents: null },
        ],
      );
      assert.deepEqual(
        (
          await migrated.query(
            `SELECT table_name, data_type FROM information_schema.columns
             WHERE column_name IN ('prior_benefit_cents','frozen_benefit_cents') ORDER BY table_name`,
          )
        ).rows,
        [
          { table_name: "hearings", data_type: "integer" },
          { table_name: "notice_anchors", data_type: "integer" },
        ],
      );
      // 7 CFR 273.15(k)(1): a held benefit always has its amount, and no amount is below zero.
      await assert.rejects(
        migrated.query(
          "UPDATE hearings SET frozen_benefit_cents = NULL WHERE aid_pending='active'",
        ),
        /hearings_frozen_benefit_when_held/,
      );
      await assert.rejects(
        migrated.query(
          "UPDATE notice_anchors SET prior_benefit_cents = -1 WHERE kind='a'",
        ),
        /notice_anchors_prior_benefit_cents_not_negative/,
      );
    } finally {
      await migrated.close();
    }
  }));

test("production hosted Postgres rejects insecure sslmode before connecting (SEC-116)", async () => {
  for (const mode of ["disable", "allow", "prefer", "no-verify"]) {
    await assert.rejects(
      openPgDb({
        url: `postgres://user:pass@db.example/app?sslmode=${mode}`,
        production: true,
      }),
      /must require TLS/,
    );
  }
  assert.equal(
    assertProductionPgTls(
      "postgres://user:pass@db.example/app?sslmode=require",
    ),
    null,
  );
  assert.equal(
    assertProductionPgTls(
      "postgres://user:pass@db.example/app?sslmode=verify-full",
    ),
    null,
  );
  assert.deepEqual(
    assertProductionPgTls("postgres://user:pass@db.example/app", {}),
    { rejectUnauthorized: true },
  );
  // Railway private Postgres uses a self-signed cert over WireGuard unless a custom CA is supplied.
  assert.deepEqual(
    assertProductionPgTls("postgres://postgres.railway.internal/railway", {}),
    { rejectUnauthorized: false },
  );
  assert.deepEqual(
    assertProductionPgTls("postgres://postgres.railway.internal/railway", {
      NODE_EXTRA_CA_CERTS: "/etc/ssl/railway-pg-ca.pem",
    }),
    { rejectUnauthorized: true },
  );
  assert.deepEqual(
    assertProductionPgTls("postgres://postgres.railway.internal/railway", {
      PGSSLROOTCERT: "/etc/ssl/railway-pg-ca.pem",
    }),
    { rejectUnauthorized: true },
  );
  const caPem = "-----BEGIN CERTIFICATE-----\nTEST\n-----END CERTIFICATE-----";
  const bundled = assertProductionPgTls(
    "postgres://postgres.railway.internal/railway",
    { QCP_CA_BUNDLE_PEM: caPem },
  );
  assert.equal(bundled?.rejectUnauthorized, true);
  assert.ok(Array.isArray(bundled?.ca) && bundled.ca.includes(caPem));
  assert.throws(
    () =>
      assertProductionPgTls(
        "postgres://postgres.railway.internal/railway?sslmode=disable",
        {},
      ),
    /must require TLS/,
  );
});

test("every foreign key constraint in public schema has a valid leading index", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    try {
      const { rows } = await db.query<{
        table_name: string;
        conname: string;
      }>(`
        SELECT t.relname AS table_name, c.conname
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace AND n.nspname = 'public'
        WHERE c.contype = 'f'
          AND NOT EXISTS (
            SELECT 1
            FROM pg_index i
            JOIN pg_class ic ON ic.oid = i.indexrelid
            JOIN pg_am am ON am.oid = ic.relam
            WHERE i.indrelid = c.conrelid
              AND am.amname = 'btree'
              AND i.indisvalid
              AND i.indpred IS NULL
              AND (string_to_array(i.indkey::text, ' ')::smallint[])[1:cardinality(c.conkey)] = c.conkey
          )
        ORDER BY t.relname, c.conname;
      `);
      assert.deepEqual(rows, []);
    } finally {
      await db.close();
    }
  }));
