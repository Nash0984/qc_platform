// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Proves that each schema file runs once and is recorded with its checksum, that every deployed migration file matches its pinned SHA-256 checksum, that no already-merged migration file differs from origin/main, that a database whose recorded checksum differs from the current file refuses to start with a plain message, that a row recorded before checksums existed is filled in, and that a production start only checks the recorded checksums and changes nothing.
 * @module db.migrations.test
 * @see docs/DATABASE.md
 * @remarks
 * Data handled: none - an empty embedded database in a temporary folder that the test deletes.
 * Access: none - pure computation on a throwaway database.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite-pgvector";
import {
  assertProductionPgTls,
  openLocalDb,
  openPgDb,
  MIGRATIONS,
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

// SHA-256 checksums for all 47 migration files deployed to production as of e4c6048 (including both 009_* files).
const DEPLOYED_MIGRATION_CHECKSUMS: Readonly<Record<string, string>> = {
  "schema.sql":
    "026cc6d32927a38707b5b3f84028928128b0a4f4527312bf42bcb254380566c1",
  "001_software_owner_review.sql":
    "438c438c1ad9555d788cf18bc738352a2f5a5a1ba34f0d7259cfc7a9074dee6d",
  "002_clerk_identity.sql":
    "9452551ad00a795d05f563eb6a04e71abb83a5bfe9d0365512902a79cf5974e2",
  "003_software_owner_role_grants.sql":
    "bbb3de647879e08076a677601ae7ca64ed6ec63e5e8df46779a00d91c9e6e75e",
  "004_second_look_training_runs.sql":
    "d1570e2d0502df72c6d8aa8513bf674106ae14eb5dda6e19721c5d86f1a31d92",
  "005_second_look_training_fingerprints.sql":
    "1b1310eff6040fc1de18c11aa0f29879a735323e05661c5cb4af17599469719b",
  "006_retire_unapproved_medicaid_example.sql":
    "2bc172fb5f68c867510c608fbd35f090950f292dc0f87e05aec6ea1c5e2c1542",
  "007_snap_payment_correction.sql":
    "1bf248669590d7a3c57f6b6411d1f553c0c8c087eed03feb5e8db868632d7836",
  "008_fns245_reporting.sql":
    "085624ed8747b0a200410088791b4425dc4aac75a137856be459fadd85e42468",
  "009_benefits_mailroom.sql":
    "ed93ec4082ce2344feef612047590a353978f86ea1fefce93917d77e16759077",
  "009_case_evidence_review.sql":
    "a695829d5f24444c0a934cea24e2066a2b62859d0516c7c8f0d5cb9d089cf0ff",
  "010_mailroom_neural_reading.sql":
    "57a6ba04986f0b253d68ca359483f56c3cc0dec56ecdd2fe542adb5d834fe97f",
  "011_mailroom_filing_corrections.sql":
    "c57150965ac327f0f5a7c04250438d1de9431ac3dbd888af30eb809a2c21796d",
  "012_case_eligibility_advice.sql":
    "9e2d6f4b2683bab764b0ed7c7eefa1977f2e3cc87f51f688ba18c21daa9ae1f6",
  "013_notification_delivery_audit.sql":
    "cf0d957ca5509b2f899c351bdc7136a5022b1d4812e0dc2ddc2811f2b85b6454",
  "014_agency_design_system.sql":
    "90493d6dd6d40fbf7898abffb6e8e9cd0d40a844ff5308ae1f96319cbc2c296f",
  "015_shared_database_tenant_isolation.sql":
    "2ecdccb5760202c6f73f6f4fdc3bc156936620626fc1ac08992b62330b89931c",
  "016_white_label_agency_settings.sql":
    "8ce586b5104ab548c242efaa7331286067fce61439325a0e488c0b9aa0c2b6de",
  "017_document_scan_lifecycle.sql":
    "68b56c4f8593465ab4579b65b0fa1e01004313ab2269514ae67f4b6f2d2fa5ed",
  "018_white_label_return_address.sql":
    "be90ec5183d171c879d99cac65888a9b96776d07e482e21cdc75afe8879c2325",
  "019_public_glossary_versions.sql":
    "495a80517a18f1128866ac534495e6e322757563587460764ac5b8152258d5b0",
  "020_remove_legacy_rule_import_metadata.sql":
    "058df9fc5bb7fd61c69909d6185e96eec7b5252655dbf7952ecc294144cf2d56",
  "021_public_glossary_tenant_isolation.sql":
    "795edadd799d149eaa52abc757cb0ede32a62e7da56ee9cf878bef8b81260f1c",
  "022_transmittal_review_reservations.sql":
    "a89dfa2b7cf0853743553330fb14c356ff3f6cc63e9ed5820308d919d131fae1",
  "023_regional_record_requests.sql":
    "afe85a6c8a1c6d4a9385f42a8712441d9c7034281343143b61406ea76880f81d",
  "024_second_party_review.sql":
    "c61eb1753285750d56ef452cd341a290fe08df03645c9099e18556bf34d8022a",
  "025_sample_data_reset.sql":
    "029f1d3f7d0ab92e9b4f923c1b2d6b9bad8986055a17d08bb0219278fa252cd5",
  "026_remove_sample_data_reset.sql":
    "915699fb9ca980d15f3175b01b2febc82509171baff576a4ce80b53d36e0ded7",
  "027_predictive_model_scopes.sql":
    "b5f44d2c291f5dbe440a17e4945a15be330c1f4e7646aae7a6f2ef8d311467c2",
  "028_predictive_publication_failures.sql":
    "3fd303489355b31dafcbfae47aeb37fc4e0b42dbd0a9c3e09a4b7f6cf2d34da5",
  "029_ai_governance_workspace.sql":
    "aec56bf3614866b4c1b0618cde3053e7499113cf7c1bfc08a91685767352798a",
  "030_ai_governance_alerts.sql":
    "36a5bb1ade9bcd7e418149098b663430c987fc61dd90541695f032a690677ddf",
  "031_remove_clerk_identity.sql":
    "76c3cb5eb9efb4432bf5c52ded2e7ede91b6d6e3b6c663a9b7aa89f110e86c7f",
  "032_visitor_practice.sql":
    "f73ddd7fa0f75662035ac261dbcb0def2e4c9845d8a54c4cf524978cb44ff7bd",
  "033_pilot_impact_studies.sql":
    "226f7a74936782a5e23dfb24c8c6fa821e0df1e64e428ea80f3caf5fd09c24c3",
  "034_pilot_impact_assignment_attestations.sql":
    "c6e732fc68738b50528a1f6fb2d462f02759b37e15e0607a893f0a4f256a0c25",
  "035_break_glass_one_open_request.sql":
    "2333363a3e2b5cc6c18bcf674622d0edc36dbf4c9f240000fd941e37c0669f08",
  "036_sign_in_failure_window.sql":
    "708cd25a8f95fe78b24c222a237a3a82d24d49150b93431f3e60893bc410ab86",
  "037_benefit_amounts_in_cents.sql":
    "4058c1529a2cce077f5b6bce1d4c6b66848f9bfe0aa12d98af42235e9752d84e",
  "038_background_job_leases.sql":
    "e2e0fa71d4e9699266ef9e62025597f6141ec9d40107855dbba3c388e0812449",
  "039_audit_hash_algorithm.sql":
    "a6ec2b411c7be5cf0fc6f64363f414b3cfc2a643a5f676928061479b446a8cfb",
  "040_practice_password_reset.sql":
    "8b189c1b1829905c678ec8fd0874eca936f42d4665e24bfd32717e83d007c22c",
  "041_practice_sandbox.sql":
    "ae711b0a57ee70eb449b3f72e87ef1b77c478236b4987dbaac16d20949aa6138",
  "042_practice_sandbox_epoch.sql":
    "e295021ee940e923599f3fee0a6616d43ba685aa3a2c220c78572e644c876fd1",
  "043_password_minimum_length.sql":
    "5ede155c4eb5a0211dcd229e8c039af4695d163019da120662da9273e37d8b5f",
  "044_foreign_key_indexes.sql":
    "d547457117e84c5d70b6fc29349116c4ebfa9e487716bdadb020c26dbc0a16c3",
  "045_second_look_prediction_scores.sql":
    "91c369cf6d4b2472b10616860cdce2cb3e0cd152921d2f79996f8cb902bd41e4",
};

function findChangedMergedMigrations(
  repoDir: string,
  baseRef = "refs/remotes/origin/main",
): string[] {
  const refCheck = spawnSync(
    "git",
    ["rev-parse", "--verify", "--quiet", baseRef],
    { cwd: repoDir },
  );
  if (refCheck.status !== 0) {
    throw new Error(
      `migration immutability check requires ${baseRef}; fetch origin/main (e.g. git fetch origin main)`,
    );
  }
  const base = execFileSync("git", ["merge-base", "HEAD", baseRef], {
    cwd: repoDir,
    encoding: "utf8",
  }).trim();
  const files = execFileSync(
    "git",
    ["ls-tree", "-r", "-z", "--name-only", base, "--", "server/db"],
    { cwd: repoDir, encoding: "utf8" },
  )
    .split("\0")
    .filter(
      (file) =>
        file === "server/db/schema.sql" ||
        /^server\/db\/\d+_[^/]+\.sql$/.test(file),
    );
  const changed: string[] = [];
  for (const file of files) {
    const missing = !existsSync(join(repoDir, file));
    const differs =
      !missing &&
      spawnSync("git", ["diff", "--quiet", base, "--", file], { cwd: repoDir })
        .status !== 0;
    if (missing || differs) changed.push(file);
  }
  return changed.sort();
}

test("every deployed migration file matches its recorded production SHA-256 checksum", () => {
  for (const [file, expected] of Object.entries(DEPLOYED_MIGRATION_CHECKSUMS)) {
    assert.ok(
      MIGRATIONS.includes(file),
      `${file} is missing from MIGRATIONS in server/db/client.ts`,
    );
    const actual = migrationChecksum(
      readFileSync(new URL(`../server/db/${file}`, import.meta.url), "utf8"),
    );
    assert.equal(
      actual,
      expected,
      `${file} differs from its deployed SHA-256 checksum; revert the edit and add a new numbered migration instead`,
    );
  }
});

test("no already-merged migration file differs from origin/main", () => {
  const changed = findChangedMergedMigrations(".");
  assert.deepEqual(
    changed,
    [],
    "already-merged migration files are immutable; add a new numbered migration instead",
  );
});

test("migration immutability check catches modified or deleted merged migrations and allows new ones", () => {
  const verifyScript = readFileSync(
    new URL("../scripts/verify.sh", import.meta.url),
    "utf8",
  );
  const fnMatch = /^migration_immutability_check\(\) \{[\s\S]*?^\}/m.exec(
    verifyScript,
  );
  assert.ok(
    fnMatch,
    "migration_immutability_check must be defined in scripts/verify.sh",
  );
  const runShellCheck = (cwd: string) =>
    spawnSync(
      "bash",
      ["-euo", "pipefail", "-c", `${fnMatch[0]}\nmigration_immutability_check`],
      { cwd, encoding: "utf8" },
    );

  const dir = mkdtempSync(join(tmpdir(), "qcp-migrate-"));
  try {
    const git = (...args: string[]) =>
      execFileSync("git", args, { cwd: dir, encoding: "utf8" });
    const dbDir = join(dir, "server", "db");
    mkdirSync(dbDir, { recursive: true });
    writeFileSync(join(dbDir, "schema.sql"), "-- baseline\nSELECT 1;\n");
    writeFileSync(join(dbDir, "001_init.sql"), "-- init\nSELECT 2;\n");

    git("init", "-b", "main");
    git("config", "user.name", "Test User");
    git("config", "user.email", "test@example.test");
    git("add", ".");
    git("commit", "-m", "baseline");

    assert.throws(
      () => findChangedMergedMigrations(dir),
      /refs\/remotes\/origin\/main/,
    );
    const missingRef = runShellCheck(dir);
    assert.equal(missingRef.status, 1);
    assert.match(missingRef.stderr, /refs\/remotes\/origin\/main/);

    const head = git("rev-parse", "HEAD").trim();
    git("update-ref", "refs/remotes/origin/main", head);
    git("checkout", "-b", "feature");

    assert.deepEqual(findChangedMergedMigrations(dir), []);
    assert.equal(runShellCheck(dir).status, 0);

    writeFileSync(join(dbDir, "002_next.sql"), "-- next\nSELECT 3;\n");
    assert.deepEqual(findChangedMergedMigrations(dir), []);
    assert.equal(runShellCheck(dir).status, 0);

    writeFileSync(join(dbDir, "001_init.sql.metadata.json"), "{}\n");
    assert.deepEqual(findChangedMergedMigrations(dir), []);
    assert.equal(runShellCheck(dir).status, 0);

    writeFileSync(
      join(dbDir, "001_init.sql"),
      "-- changed comment\nSELECT 2;\n",
    );
    assert.deepEqual(findChangedMergedMigrations(dir), [
      "server/db/001_init.sql",
    ]);
    const edited = runShellCheck(dir);
    assert.equal(edited.status, 1);
    assert.match(edited.stderr, /server\/db\/001_init\.sql/);

    writeFileSync(join(dbDir, "001_init.sql"), "-- init\nSELECT 2;\n");
    rmSync(join(dbDir, "schema.sql"));
    assert.deepEqual(findChangedMergedMigrations(dir), [
      "server/db/schema.sql",
    ]);
    const deleted = runShellCheck(dir);
    assert.equal(deleted.status, 1);
    assert.match(deleted.stderr, /server\/db\/schema\.sql/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
