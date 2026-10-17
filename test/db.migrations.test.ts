// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves that each schema file runs once and is recorded with its checksum, that a database whose recorded checksum differs from the current file refuses to start with a plain message, that a row recorded before checksums existed is filled in, and that DATABASE_TRANSPORT accepts only tcp or websocket.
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
import {
  openLocalDb,
  migrationChecksum,
  MigrationChangedError,
  transportFrom,
} from "../src/db/client.js";

const baseline = migrationChecksum(
  readFileSync(new URL("../src/db/001_baseline.sql", import.meta.url), "utf8"),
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
      "SELECT name, checksum FROM schema_migrations WHERE name = '001_baseline.sql'",
    );
    assert.deepEqual(rows, [{ name: "001_baseline.sql", checksum: baseline }]);
    const files = (await db.query("SELECT 1 FROM schema_migrations")).rows
      .length;
    await db.close();
    const again = await openLocalDb(dir); // a second start runs nothing and still matches
    assert.equal(
      (await again.query("SELECT 1 FROM schema_migrations")).rows.length,
      files,
    );
    await again.close();
  }));

test("a database that ran an older copy of the baseline refuses to start and says what to do", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await db.query(
      `UPDATE schema_migrations SET checksum = 'older-copy' WHERE name = '001_baseline.sql'`,
    );
    await db.close();
    await assert.rejects(
      openLocalDb(dir),
      (e: unknown) =>
        e instanceof MigrationChangedError &&
        /rebuild this database/.test(e.message) &&
        /001_baseline\.sql/.test(e.message),
    );
  }));

test("a row recorded before checksums existed gets the current checksum", async () =>
  withDir(async (dir) => {
    const db = await openLocalDb(dir);
    await db.query(
      `UPDATE schema_migrations SET checksum = NULL WHERE name = '001_baseline.sql'`,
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
            "SELECT checksum FROM schema_migrations WHERE name = '001_baseline.sql'",
          )
        ).rows[0]!.checksum,
        baseline,
      );
      await again.close();
    } finally {
      console.warn = warn;
    }
    assert.equal(said.length, 1);
  }));

test("DATABASE_TRANSPORT accepts tcp (the default) and websocket, and names the choices on a typo", () => {
  assert.equal(transportFrom(undefined), "tcp");
  assert.equal(transportFrom(""), "tcp");
  assert.equal(transportFrom("websocket"), "websocket");
  assert.throws(
    () => transportFrom("web-socket"),
    /tcp \(the default\) or websocket/,
  );
});
