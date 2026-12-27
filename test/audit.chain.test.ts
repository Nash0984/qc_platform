// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the audit log stays one unbroken chain when two servers write to it at the same time: every entry is kept, none is lost to a collision, and the verifier finds the chain intact. Also proves a failed write reaches the caller and a failing export listener is counted and reported without stopping the write.
 * @module audit.chain.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic audit entries only; no personal data.
 * Access: none for appending; reading and verifying are enforced by the caller (audit:read, audit:verify).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { q, type Db } from "../server/db/client.js";
import { Audit, auditKeyFromEnv, hashRecord } from "../server/audit/chain.js";
import { openTestDb } from "./support.js";

test("two writers appending at once make one intact chain with every entry kept", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "chain-test"),
    b = new Audit(db, "chain-test"); // two instances stand in for two servers
  await Promise.all(
    Array.from({ length: 40 }, (_, i) =>
      (i % 2 ? a : b).append({
        action: "probe",
        outcome: "success",
        detail: { i },
      }),
    ),
  );
  const rows = await q<{ prev_hash: string }>(
    db,
    "SELECT prev_hash FROM audit_log WHERE agency_id='chain-test'",
  );
  assert.equal(rows.length, 40, "no entry was lost");
  assert.equal(
    new Set(rows.map((r) => r.prev_hash)).size,
    40,
    "no two entries extend the same previous entry",
  );
  assert.deepEqual(await a.verify(), { ok: true, checked: 40 });
});
test("a different State on the same database has its own chain", async () => {
  const db = await openTestDb();
  const x = new Audit(db, "one"),
    y = new Audit(db, "two");
  await Promise.all([
    x.append({ action: "probe", outcome: "success" }),
    y.append({ action: "probe", outcome: "success" }),
    x.append({ action: "probe", outcome: "success" }),
  ]);
  assert.equal((await x.verify()).ok, true);
  assert.equal((await y.verify()).ok, true);
});
test("a detail value left undefined is stored as valid JSON and the chain still checks", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "undefined-detail");
  await a.append({
    action: "probe",
    outcome: "deny",
    detail: { rule: undefined, list: [1, undefined], kept: "yes" },
  });
  const [row] = await q<{ detail: unknown }>(
    db,
    "SELECT detail::text AS detail FROM audit_log WHERE agency_id = 'undefined-detail'",
  );
  assert.deepEqual(JSON.parse(String(row.detail)), {
    kept: "yes",
    list: [1, null],
  });
  assert.equal((await a.verify()).ok, true);
});

test("DE-6.2: a row altered outside the app is found, and so is a deleted or reordered link", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "tamper");
  for (let i = 0; i < 6; i++)
    await a.append({
      actorId: "u1",
      action: "case.read",
      resourceType: "case",
      resourceId: `c${i}`,
      outcome: "success",
    });
  assert.equal((await a.verify()).ok, true);
  // The append-only trigger is the first defence. An owner who switches it off must still be caught by the chain check.
  await db.query("ALTER TABLE audit_log DISABLE TRIGGER USER");
  const seqs = (
    await q<{ seq: string }>(
      db,
      "SELECT seq FROM audit_log WHERE agency_id='tamper' ORDER BY seq",
    )
  ).map((r) => r.seq);
  await db.query("UPDATE audit_log SET actor_id='someone-else' WHERE seq=$1", [
    Number(seqs[2]),
  ]);
  const changed = await a.verify();
  assert.equal(changed.ok, false, "a changed actor is detected");
  assert.equal(
    Number(changed.brokenAtSeq),
    Number(seqs[2]),
    "and the break is named at that row",
  );
  await db.query("UPDATE audit_log SET actor_id='u1' WHERE seq=$1", [seqs[2]]);
  assert.equal(
    (await a.verify()).ok,
    true,
    "restoring the value heals the chain, so the check was tracking the content",
  );
  await db.query("DELETE FROM audit_log WHERE seq=$1", [seqs[3]]);
  const gap = await a.verify();
  assert.equal(gap.ok, false, "a deleted row is detected");
  assert.equal(Number(gap.brokenAtSeq), Number(seqs[4]));
});

/** A database whose next transaction fails on demand, standing in for a lost connection or a full disk. */
function failingDb(db: Db) {
  const state = { fail: false };
  const wrapped: Db = {
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    close: () => db.close(),
    transaction: (fn) => {
      if (state.fail) return Promise.reject(new Error("disk full"));
      return db.transaction(fn);
    },
  };
  return { wrapped, state };
}

test("guard (passes on old code too): a failed audit write reaches the caller, and the next write still goes through", async () => {
  const db = await openTestDb();
  const { wrapped, state } = failingDb(db);
  const a = new Audit(wrapped, "write-fails");
  state.fail = true;
  await assert.rejects(
    a.append({ action: "probe", outcome: "success" }),
    /disk full/,
    "the caller sees the failed write, so a route cannot report success without an audit row",
  );
  state.fail = false;
  await a.append({ action: "probe", outcome: "success" });
  assert.deepEqual(await a.verify(), { ok: true, checked: 1 });
});

test("a listener that throws never stops the write, and the failure is counted and reported", async () => {
  const db = await openTestDb();
  const reported: {
    err: unknown;
    entry: { action: string; outcome: string };
  }[] = [];
  const a = new Audit(db, "listener-fails", false, (err, entry) =>
    reported.push({ err, entry }),
  );
  const seen: string[] = [];
  a.subscribe(() => {
    throw new Error("collector buffer broke");
  });
  a.subscribe((r) => seen.push(r.action));
  await a.append({
    actorId: "u1",
    action: "auth.login",
    outcome: "failure",
    detail: { clientName: "Maria Secret" },
  });
  assert.deepEqual(await a.verify(), { ok: true, checked: 1 }, "entry written");
  assert.deepEqual(seen, ["auth.login"], "later listeners still run");
  assert.equal(a.listenerFailures, 1);
  assert.equal(reported.length, 1, "the callback fired once");
  assert.match(String((reported[0].err as Error).message), /buffer broke/);
  assert.deepEqual(
    reported[0].entry,
    { action: "auth.login", outcome: "failure" },
    "the report names the action and outcome, never the actor or the detail",
  );
});

test("a callback that throws does not stop the write or hide the count", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "callback-fails", false, () => {
    throw new Error("logger broke");
  });
  a.subscribe(() => {
    throw new Error("listener broke");
  });
  await a.append({ action: "probe", outcome: "success" });
  assert.equal(a.listenerFailures, 1);
  assert.equal((await a.verify()).ok, true);
});

test("head returns the newest entry number and hash, and nothing for an empty log", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "head-test");
  assert.equal(await a.head(), null);
  await a.append({ action: "probe", outcome: "success", detail: { n: 1 } });
  await a.append({ action: "probe", outcome: "success", detail: { n: 2 } });
  const last = await q<{ seq: string; hash: string }>(
    db,
    "SELECT seq, hash FROM audit_log WHERE agency_id='head-test' ORDER BY seq DESC LIMIT 1",
  );
  assert.deepEqual(await a.head(), {
    seq: Number(last[0].seq),
    hash: last[0].hash,
  });
  // Another State's entries never show as this chain's head.
  await new Audit(db, "other-head-test").append({
    action: "probe",
    outcome: "success",
    detail: {},
  });
  assert.equal((await a.head())?.hash, last[0].hash);
});

const KEY = Buffer.alloc(32, 7);
const OTHER_KEY = Buffer.alloc(32, 9);

test("a keyed log hashes with HMAC-SHA-256, verifies with its key and fails without it or with another", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "keyed", false, undefined, KEY);
  await a.append({ action: "a.one", outcome: "success" });
  await a.append({ action: "a.two", outcome: "success" });
  const rows = await q<{ hash_alg: string }>(
    db,
    "SELECT hash_alg FROM audit_log WHERE agency_id='keyed' ORDER BY seq",
  );
  assert.deepEqual(
    rows.map((r) => r.hash_alg),
    ["hmac-sha256", "hmac-sha256"],
  );
  assert.deepEqual(await a.verify(), { ok: true, checked: 2 });
  const noKey = new Audit(db, "keyed", false, undefined, undefined);
  assert.equal((await noKey.verify()).ok, false);
  const wrong = new Audit(db, "keyed", false, undefined, OTHER_KEY);
  assert.equal(
    (await wrong.verify()).reason,
    "row content does not match its hash",
  );
});

test("a log that has rows without a key can start using one, and its old rows stay covered", async () => {
  const db = await openTestDb();
  const plain = new Audit(db, "moves", false, undefined, undefined);
  await plain.append({ action: "old.one", outcome: "success" });
  await plain.append({ action: "old.two", outcome: "success" });
  const keyed = new Audit(db, "moves", false, undefined, KEY);
  await keyed.append({ action: "new.one", outcome: "success" });
  assert.deepEqual(await keyed.verify(), { ok: true, checked: 3 });
});

test("once a log is keyed, an instance with no key refuses to write, so the chain cannot be extended without the key", async () => {
  const db = await openTestDb();
  await new Audit(db, "no-downgrade", false, undefined, KEY).append({
    action: "k.one",
    outcome: "success",
  });
  await assert.rejects(
    new Audit(db, "no-downgrade", false, undefined, undefined).append({
      action: "k.two",
      outcome: "success",
    }),
    /QCP_AUDIT_KEY is required/,
  );
});

test("QCP_AUDIT_KEY must be 64 hex characters, and none set means plain hashing", () => {
  assert.equal(auditKeyFromEnv({}), undefined);
  assert.equal(auditKeyFromEnv({ QCP_AUDIT_KEY: "" }), undefined);
  assert.equal(auditKeyFromEnv({ QCP_AUDIT_KEY: "ab".repeat(32) })?.length, 32);
  assert.throws(
    () => auditKeyFromEnv({ QCP_AUDIT_KEY: "too short" }),
    /64 hex characters/,
  );
});

test("a detail is stored with its keys in UTF-16 code unit order, whatever the host language (RFC 8785 section 3.2.3)", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "key-order");
  // Code unit order: "Zeta" (Z is 90), then "aB" (B is 66), "a_b" (_ is 95), "alpha" (l is 108).
  // A locale order puts "alpha" and "a_b" before "Zeta", so this fails on `localeCompare`.
  await a.append({
    action: "probe",
    outcome: "success",
    detail: { alpha: 2, a_b: 4, Zeta: 1, aB: 3 },
  });
  const [row] = await q<{ detail: string }>(
    db,
    "SELECT detail FROM audit_log WHERE agency_id = 'key-order'",
  );
  assert.equal(row.detail, '{"Zeta":1,"aB":3,"a_b":4,"alpha":2}');
  assert.equal((await a.verify()).ok, true);
});

test("a forged row with no key after keyed rows is found", async () => {
  const db = await openTestDb();
  const a = new Audit(db, "forged", false, undefined, KEY);
  await a.append({ action: "k.one", outcome: "success" });
  const prev = (await a.head())!.hash;
  const ts = new Date().toISOString();
  const row = {
    agency: "forged",
    ts,
    actor: "",
    roles: "",
    action: "k.two",
    rtype: "",
    rid: "",
    outcome: "success",
    detail: "{}",
  };
  await db.query(
    "INSERT INTO audit_log (agency_id, ts, actor_roles, action, outcome, detail, prev_hash, hash, hash_alg) VALUES ('forged',$1,'','k.two','success','{}',$2,$3,'sha256')",
    [ts, prev, hashRecord(prev, row)],
  );
  const v = await a.verify();
  assert.equal(v.ok, false);
  assert.equal(v.reason, "an unkeyed row follows keyed rows");
});
