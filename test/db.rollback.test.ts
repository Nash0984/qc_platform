// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves a failed ROLLBACK is never hidden: the error that started the rollback is still the one thrown, the rollback failure rides on it as its cause or goes to the injected report, and a pooled connection is closed instead of returning to the pool. The real-pool test runs only when TEST_DATABASE_URL is set.
 * @module db.rollback.test
 * @remarks
 * Data handled: none - uses a stand-in connection pool and no personal data.
 * Access: none.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { EventEmitter } from "node:events";
import { PgDb, rollbackAfter } from "../server/db/client.js";

/** A pool with one connection. `rollbackFails` makes ROLLBACK throw; `released` records each release argument. */
function fakePool(rollbackFails: boolean) {
  const released: unknown[] = [];
  const client = Object.assign(new EventEmitter(), {
    query: (sql: string) =>
      sql === "ROLLBACK" && rollbackFails
        ? Promise.reject(new Error("connection lost"))
        : Promise.resolve({ rows: [], rowCount: 0 }),
    release: (arg?: unknown) => released.push(arg),
  });
  const pool = { connect: () => Promise.resolve(client) } as unknown as pg.Pool;
  return { db: new PgDb(pool), released, client };
}

test("a failed ROLLBACK keeps the original error, adds itself as its cause and closes the connection", async () => {
  const { db, released } = fakePool(true);
  const original = new Error("constraint broke");
  await assert.rejects(
    () =>
      db.transaction(() => {
        throw original;
      }),
    (e: unknown) => {
      assert.equal(e, original, "the caller sees the original error");
      const note = e.cause as Error;
      assert.match(note.message, /rollback after this error also failed/i);
      assert.equal((note.cause as Error).message, "connection lost");
      return true;
    },
  );
  assert.deepEqual(released, [true], "the connection is destroyed, not reused");
});

test("a clean ROLLBACK adds nothing and returns the connection to the pool", async () => {
  const { db, released } = fakePool(false);
  const original = new Error("constraint broke");
  await assert.rejects(
    () =>
      db.transaction(() => {
        throw original;
      }),
    (e: unknown) => e === original && (e as Error).cause === undefined,
  );
  assert.deepEqual(released, [false]);
});

test("a rollback failure that cannot ride on the error is logged with its code only", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const withCause = new Error("first", { cause: new Error("earlier") });
  const failure = Object.assign(new Error("row value 123-45-6789"), {
    code: "08006",
  });
  const reject = () => Promise.reject(failure);
  assert.equal(await rollbackAfter(withCause, reject), true);
  assert.equal(await rollbackAfter("not an error", reject), true);
  assert.equal(logged.mock.callCount(), 2);
  for (const c of logged.mock.calls) {
    assert.deepEqual(c.arguments, [
      "database: ROLLBACK failed after another error:",
      "08006",
    ]);
  }
  assert.equal((withCause.cause as Error).message, "earlier", "cause kept");
});

test("a failure that cannot ride on the error goes to the injected report, and a throwing report or frozen error changes nothing", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const failure = new Error("connection lost");
  const reject = () => Promise.reject(failure);
  const seen: unknown[] = [];
  const withCause = new Error("first", { cause: new Error("earlier") });
  assert.equal(
    await rollbackAfter(withCause, reject, (f) => seen.push(f)),
    true,
  );
  assert.equal(seen[0], failure);
  const frozen = Object.freeze(new Error("frozen"));
  assert.equal(await rollbackAfter(frozen, reject, (f) => seen.push(f)), true);
  assert.equal(seen.length, 2, "a frozen error is reported, not thrown over");
  assert.equal(frozen.cause, undefined);
  const boom = () => {
    throw new Error("logger broke");
  };
  assert.equal(await rollbackAfter(withCause, reject, boom), true);
  assert.equal(logged.mock.callCount(), 0, "console is the fallback only");
});

test("PgDb passes a rollback failure to onRollbackFailure when the error has a cause already", async () => {
  const { db } = fakePool(true);
  const seen: unknown[] = [];
  db.onRollbackFailure = (f) => seen.push(f);
  const original = new Error("x", { cause: new Error("earlier") });
  await assert.rejects(
    () =>
      db.transaction(() => {
        throw original;
      }),
    (e: unknown) => e === original,
  );
  assert.equal(seen.length, 1);
});

const url = process.env.TEST_DATABASE_URL;
test(
  "on a real pool, a connection whose ROLLBACK failed is destroyed and the pool still works",
  {
    skip: url ? false : "set TEST_DATABASE_URL to a throwaway database to run",
  },
  async () => {
    const pool = new pg.Pool({ connectionString: url, max: 1 });
    pool.on("error", () => {});
    try {
      const db = new PgDb(pool);
      // Ending the backend inside the transaction makes the later ROLLBACK fail on a dead connection.
      await assert.rejects(() =>
        db.transaction((tx) =>
          tx.query("SELECT pg_terminate_backend(pg_backend_pid())"),
        ),
      );
      assert.equal(pool.totalCount, 0, "the failed connection is gone");
      const r = await db.query<{ ok: number }>("SELECT 1 AS ok");
      assert.equal(r.rows[0].ok, 1, "the pool opens a fresh connection");
    } finally {
      await pool.end();
    }
  },
);

test("a checked-out connection has an error listener during the transaction, so a dropped connection cannot end the process, and none after", async () => {
  const { db, client } = fakePool(false);
  assert.equal(client.listenerCount("error"), 0);
  await db.transaction(() => {
    assert.equal(client.listenerCount("error"), 1);
    // Without a listener, emitting 'error' on an EventEmitter throws; node-postgres does this when the server ends the connection.
    assert.doesNotThrow(() =>
      client.emit("error", new Error("Connection terminated unexpectedly")),
    );
    return Promise.resolve();
  });
  assert.equal(client.listenerCount("error"), 0, "removed before release");
});
