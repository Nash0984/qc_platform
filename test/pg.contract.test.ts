// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the hosted-Postgres adapter behaves like the embedded one: migrations run once under a lock, transactions commit and roll back, row counts are reported, and numbers and dates come back as the same JavaScript values. Runs only when TEST_DATABASE_URL is set (a throwaway database, such as a Neon test branch); otherwise it is skipped. TEST_DATABASE_TRANSPORT=websocket runs it over Neon's port-443 driver.
 * @module pg.contract.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic rows in a scratch table that the test creates and drops; no personal data.
 * Access: none - pure computation; needs a database URL with permission to create tables (TEST_DATABASE_URL, and TEST_DATABASE_URL_DIRECT for migrations on a pooled host).
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  openPgDb as open,
  transportFrom,
  type PgOptions,
} from '../server/db/client.js';

const url = process.env.TEST_DATABASE_URL,
  direct = process.env.TEST_DATABASE_URL_DIRECT ?? url;
const skip = url
  ? false
  : 'set TEST_DATABASE_URL to a throwaway database to run';
const transport = transportFrom(process.env.TEST_DATABASE_TRANSPORT);
const openPgDb = (o: PgOptions) => open({...o, transport});

test(
  'two servers starting together both migrate cleanly (the migration lock holds)',
  {skip},
  async () => {
    const [a, b] = await Promise.all([
      openPgDb({url: url!, migrationUrl: direct, max: 2}),
      openPgDb({url: url!, migrationUrl: direct, max: 2}),
    ]);
    await a.close();
    await b.close();
  },
);
test(
  'values match the embedded database: bigint is a number, a date is UTC midnight',
  {skip},
  async () => {
    const db = await openPgDb({url: url!, migrationUrl: direct, max: 2});
    try {
      const {
        rows: [r],
      } = await db.query<{big: number; d: Date; n: string; ts: Date}>(
        "SELECT 5::bigint AS big, DATE '2026-10-13' AS d, 1.50::numeric AS n, now() AS ts",
      );
      assert.equal(r.big, 5);
      assert.equal(typeof r.big, 'number');
      assert.equal(r.d.toISOString(), '2026-10-13T00:00:00.000Z');
      assert.equal(r.n, '1.50');
      assert.ok(r.ts instanceof Date);
    } finally {
      await db.close();
    }
  },
);
test(
  'a transaction commits on success and rolls back on error, and counts affected rows',
  {skip},
  async () => {
    const db = await openPgDb({url: url!, migrationUrl: direct, max: 2});
    const t = `contract_probe_${Date.now()}`;
    try {
      await db.exec(`CREATE TABLE ${t} (id int PRIMARY KEY, v text)`);
      await db.transaction(async tx => {
        await tx.query(`INSERT INTO ${t} VALUES (1,'a'),(2,'b')`);
      });
      await assert.rejects(
        db.transaction(async tx => {
          await tx.query(`INSERT INTO ${t} VALUES (3,'c')`);
          throw new Error('stop');
        }),
        /stop/,
      );
      assert.equal(
        (await db.query(`SELECT 1 FROM ${t}`)).rows.length,
        2,
        'the failed transaction left nothing behind',
      );
      assert.equal((await db.query(`UPDATE ${t} SET v='z'`)).affectedRows, 2);
      assert.equal(
        (await db.query(`UPDATE ${t} SET v='z' WHERE id=99`)).affectedRows,
        0,
      );
    } finally {
      await db.exec(`DROP TABLE IF EXISTS ${t}`).catch(() => {});
      await db.close();
    }
  },
);
