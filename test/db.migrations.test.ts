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
import {
  openLocalDb,
  migrationChecksum,
  checkMigrationsCurrent,
  MigrationChangedError,
  MigrationPendingError,
} from '../server/db/client.js';
import {readRuleFiles, seedRules} from '../server/rules/store.js';
import {bindAgency} from '../server/db/agency.js';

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
    await again.close();
  }));

test('retirement keeps the unapproved sample history and does not change approved or SNAP rules', async () =>
  withDir(async dir => {
    const migration = '006_retire_unapproved_medicaid_example.sql';
    const fixture = readRuleFiles(new URL('./fixtures/', import.meta.url));
    const governed = fixture[0].rule.id;
    const db = await openLocalDb(dir);
    try {
      await bindAgency(db, 'test-agency', {allowMigrationLogin: true});
      await seedRules(db, [...fixture, ...readRuleFiles().slice(0, 1)]);
      await db.query(
        "UPDATE rule_records SET record = jsonb_set(record, '{changedBy}', '\"test-approver\"') WHERE id=$1",
        [governed],
      );
      await db.query('DELETE FROM schema_migrations WHERE name=$1', [
        migration,
      ]);
    } finally {
      await db.close();
    }
    const migrated = await openLocalDb(dir);
    try {
      const {rows} = await migrated.query<{
        id: string;
        status: string;
        jsonStatus: string;
      }>(
        `SELECT id, status, record->>'status' AS "jsonStatus" FROM rule_records
         WHERE seeded_from = $1 ORDER BY id`,
        [fixture[0].file],
      );
      assert.equal(rows.length, 3);
      for (const row of rows) {
        const status = row.id === governed ? 'active' : 'retired';
        assert.equal(row.status, status);
        assert.equal(row.jsonStatus, status);
      }
      const snap = readRuleFiles()[0].rule;
      assert.deepEqual(
        (
          await migrated.query('SELECT status FROM rule_records WHERE id=$1', [
            snap.id,
          ])
        ).rows,
        [{status: snap.status}],
      );
    } finally {
      await migrated.close();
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
