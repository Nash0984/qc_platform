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
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {PGlite} from '@electric-sql/pglite';
import {vector} from '@electric-sql/pglite-pgvector';
import {
  openLocalDb,
  migrationChecksum,
  checkMigrationsCurrent,
  MigrationChangedError,
  MigrationPendingError,
} from '../server/db/client.js';

const baseline = migrationChecksum(
  readFileSync(new URL('../server/db/schema.sql', import.meta.url), 'utf8'),
);
async function withDir(fn: (dir: string) => Promise<void>) {
  const dir = mkdtempSync(join(tmpdir(), 'qcp-migrate-'));
  try {
    await fn(dir);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
}

test('a new database records the baseline once, with its checksum, and a second start runs nothing', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    const {rows} = await db.query<{name: string; checksum: string}>(
      "SELECT name, checksum FROM schema_migrations WHERE name = 'schema.sql'",
    );
    assert.deepEqual(rows, [{name: 'schema.sql', checksum: baseline}]);
    const files = (await db.query('SELECT 1 FROM schema_migrations')).rows
      .length;
    await db.close();
    const again = await openLocalDb(dir); // a second start runs nothing and still matches
    assert.equal(
      (await again.query('SELECT 1 FROM schema_migrations')).rows.length,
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

test('when recording a migration fails, its schema and data changes roll back and the next start can retry', async () =>
  withDir(async dir => {
    const migration = '013_notification_delivery_audit.sql';
    const db = await openLocalDb(dir);
    try {
      // Recreate the preceding schema in this disposable database.
      await db.exec(
        'ALTER TABLE notification_messages DROP COLUMN delivery_audit_pending',
      );
      await db.query('DELETE FROM schema_migrations WHERE name=$1', [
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

    const interrupted = new PGlite({dataDir: dir, extensions: {vector}});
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
        (await interrupted.query('SELECT status FROM notification_messages'))
          .rows,
        [{status: 'scheduled'}],
      );
      assert.equal(
        (
          await interrupted.query(
            'SELECT 1 FROM schema_migrations WHERE name=$1',
            [migration],
          )
        ).rows.length,
        0,
      );
      await interrupted.exec(
        'DROP TRIGGER refuse_migration_entry ON schema_migrations',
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
            'SELECT status, provider_ref, delivery_audit_pending FROM notification_messages',
          )
        ).rows,
        [
          {
            status: 'sent',
            provider_ref: 'confirmed-1',
            delivery_audit_pending: true,
          },
        ],
      );
    } finally {
      await recovered.close();
    }
  }));

test('retiring Clerk revokes only its sessions and preserves QC accounts, owner role and authenticators', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    const retirement = '031_remove_clerk_identity.sql';
    try {
      await db.exec('SET ROLE qcp_owner');
      await db.exec(
        readFileSync(
          new URL('../server/db/002_clerk_identity.sql', import.meta.url),
          'utf8',
        ),
      );
      await db.exec('RESET ROLE');
      await db.query('DELETE FROM schema_migrations WHERE name=$1', [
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
            'SELECT id_hash,revoked_at IS NOT NULL AS revoked FROM sessions ORDER BY id_hash',
          )
        ).rows,
        [
          {id_hash: 'clerk-session', revoked: true},
          {id_hash: 'native-session', revoked: false},
        ],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT password_hash FROM users WHERE id='owner-fixture'",
          )
        ).rows,
        [{password_hash: 'retained-password-hash'}],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT role_id FROM user_roles WHERE user_id='owner-fixture'",
          )
        ).rows,
        [{role_id: 'software_owner'}],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT public_key FROM webauthn_credentials WHERE user_id='owner-fixture'",
          )
        ).rows,
        [{public_key: 'retained-public-key'}],
      );
      assert.deepEqual(
        (
          await migrated.query(
            "SELECT to_regclass('public.clerk_identities') AS table_name",
          )
        ).rows,
        [{table_name: null}],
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

test('the current schema removes obsolete rule import bookkeeping', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    try {
      const columns = await db.query<{column_name: string}>(
        `SELECT column_name FROM information_schema.columns
         WHERE table_name='rule_records' AND column_name='seeded_from'`,
      );
      assert.deepEqual(columns.rows, []);
      const correctionHistory = await db.query<{present: boolean}>(
        "SELECT to_regclass('rule_start_corrections') IS NOT NULL AS present",
      );
      assert.deepEqual(correctionHistory.rows, [{present: false}]);
      const tables = await db.query<{present: boolean}>(
        "SELECT to_regclass('rule_records') IS NOT NULL AS present",
      );
      assert.deepEqual(tables.rows, [{present: true}]);
    } finally {
      await db.close();
    }
  }));

test('a database that ran an older copy of the baseline refuses to start and says what to do', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    await db.query(
      "UPDATE schema_migrations SET checksum = 'older-copy' WHERE name = 'schema.sql'",
    );
    await db.close();
    await assert.rejects(
      openLocalDb(dir),
      (e: unknown) =>
        e instanceof MigrationChangedError &&
        e.message.includes('rebuild this database') &&
        e.message.includes('schema.sql'),
    );
  }));

test('a row recorded before checksums existed gets the current checksum', async () =>
  withDir(async dir => {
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
          await again.query<{checksum: string}>(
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

test('production start checks a migrated database and changes nothing', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    await checkMigrationsCurrent(db); // a current database passes
    await db.query(
      "UPDATE schema_migrations SET checksum = NULL WHERE name = 'schema.sql'",
    );
    await assert.rejects(
      checkMigrationsCurrent(db),
      (e: unknown) =>
        e instanceof MigrationPendingError &&
        e.message.includes('npm run db:migrate') &&
        e.files.includes('schema.sql'),
    );
    assert.equal(
      (
        await db.query<{checksum: string | null}>(
          "SELECT checksum FROM schema_migrations WHERE name = 'schema.sql'",
        )
      ).rows[0].checksum,
      null,
      'the check must not write the checksum back',
    );
    await db.close();
  }));

test('production start refuses a database that never ran the schema files', async () => {
  const bare = new PGlite();
  await bare.waitReady;
  await assert.rejects(
    checkMigrationsCurrent(bare),
    (e: unknown) =>
      e instanceof MigrationPendingError &&
      e.message.includes('npm run db:migrate') &&
      e.message.includes('DATABASE_URL_DIRECT'),
  );
  await bare.close();
});

test('production start refuses a schema file that changed after it ran', async () =>
  withDir(async dir => {
    const db = await openLocalDb(dir);
    await db.query(
      "UPDATE schema_migrations SET checksum = 'older-copy' WHERE name = 'schema.sql'",
    );
    await assert.rejects(
      checkMigrationsCurrent(db),
      (e: unknown) =>
        e instanceof MigrationChangedError && e.message.includes('schema.sql'),
    );
    await db.close();
  }));
