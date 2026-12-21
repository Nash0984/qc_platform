// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests password hashing: new hashes use PBKDF2-HMAC-SHA-512 with a random salt, wrong passwords and damaged hashes are refused, an earlier scrypt hash still signs in and is replaced at that sign-in, and a raised iteration count is applied the same way. Also tests sealing: a sealed value opens with its full 16-byte tag, and a value whose tag is cut short is refused on every Node version. Also tests that the generated developer key is refused in production.
 * @module password_hash.test
 * @see S-5 (FIPS 140 validated modules); NIST SP 800-63B-4 sec. 3.1.1.2; NIST SP 800-132
 * @remarks
 * Data handled: invented passwords and test accounts only; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, scryptSync } from "node:crypto";
import { z } from "zod";
import {
  hashPassword,
  loadDataKey,
  needsRehash,
  open,
  seal,
  verifyPassword,
} from "../server/auth/crypto.js";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

const PW = `${randomBytes(24).toString("base64url")}Aa9!`;
/** The scrypt form the platform wrote before this change. */
const oldScrypt = (pw: string) => {
  const salt = randomBytes(16);
  return [
    "scrypt",
    1024,
    8,
    1,
    salt.toString("base64"),
    scryptSync(pw, salt, 64, { N: 1024, r: 8, p: 1 }).toString("base64"),
  ].join("$");
};

test("new hashes are PBKDF2-HMAC-SHA-512 with a 16-byte salt and a 64-byte hash, and two hashes of one password differ", async () => {
  const a = await hashPassword(PW, 1000),
    b = await hashPassword(PW, 1000);
  const [scheme, iter, salt, hash] = a.split("$");
  assert.equal(scheme, "pbkdf2-sha512");
  assert.equal(iter, "1000");
  assert.equal(Buffer.from(salt, "base64").length, 16);
  assert.equal(Buffer.from(hash, "base64").length, 64);
  assert.notEqual(a, b, "a random salt each time");
  assert.equal(await verifyPassword(PW, a, 1000), true);
  assert.equal(await verifyPassword(PW + "x", a, 1000), false);
});

test("a missing, unknown or damaged hash never matches", async () => {
  assert.equal(await verifyPassword(PW, null, 1000), false);
  assert.equal(await verifyPassword(PW, "md5$abc", 1000), false);
  assert.equal(
    await verifyPassword(PW, "pbkdf2-sha512$1000$!!$??", 1000),
    false,
  );
  assert.equal(await verifyPassword(PW, "pbkdf2-sha512$1000", 1000), false);
});

test("needsRehash: scrypt hashes and lower iteration counts are replaced; current ones are kept", async () => {
  assert.equal(needsRehash(oldScrypt(PW), 1000), true);
  assert.equal(needsRehash(await hashPassword(PW, 1000), 2000), true);
  assert.equal(needsRehash(await hashPassword(PW, 2000), 2000), false);
});

test("an account with an earlier scrypt hash signs in once and is moved to PBKDF2, with the change logged", async () => {
  const e = await apiEnv();
  const actor = await createTestActor(e, {
    email: "reviewer1@demo.example",
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  assert.ok(actor.password);
  await e.db.query("UPDATE users SET password_hash=$1 WHERE id=$2", [
    oldScrypt(actor.password),
    actor.id,
  ]);
  await actor.signIn();
  const h = (
    await e.db.query<{ password_hash: string | null }>(
      "SELECT password_hash FROM users WHERE id=$1",
      [actor.id],
    )
  ).rows[0].password_hash!;
  assert.ok(h.startsWith("pbkdf2-sha512$1000$"));
  const acts = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action='auth.password.rehash'",
    )
  ).rows;
  assert.equal(acts.length, 1);
  const jar = await actor.signIn();
  assert.equal(
    z
      .object({ authenticated: z.boolean() })
      .parse((await e.call(jar, "GET", "/api/auth/me")).json).authenticated,
    true,
    "still signs in after the change",
  );
});

test("new accounts are created with PBKDF2 hashes", async () => {
  const e = await apiEnv();
  const actor = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  const rows = (
    await e.db.query<{ password_hash: string | null }>(
      "SELECT password_hash FROM users WHERE id=$1 AND password_hash IS NOT NULL",
      [actor.id],
    )
  ).rows;
  assert.equal(rows.length, 1);
  assert.ok(
    rows.every((r) => String(r.password_hash).startsWith("pbkdf2-sha512$")),
  );
});

test("a sealed value opens with its full tag, and a value whose tag is cut short is refused", () => {
  // Set the GCM tag length explicitly so truncated tags are rejected consistently.
  const FULL_TAG_BYTES = 16;
  const SHORT_TAG_BYTES = 12;
  const key = randomBytes(32);
  const sealed = seal(key, "totp-seed");
  assert.equal(open(key, sealed), "totp-seed");
  const [iv, tag, ct] = sealed.split(".");
  const tagBytes = Buffer.from(tag, "base64");
  assert.equal(tagBytes.length, FULL_TAG_BYTES);
  const cut = [
    iv,
    tagBytes.subarray(0, SHORT_TAG_BYTES).toString("base64"),
    ct,
  ].join(".");
  assert.throws(() => open(key, cut));
});

test("the generated developer key is refused when NODE_ENV or the State environment is production", (t) => {
  const saved = {
    QCP_DATA_KEY: process.env.QCP_DATA_KEY,
    QCP_ALLOW_DEV_KEY: process.env.QCP_ALLOW_DEV_KEY,
    NODE_ENV: process.env.NODE_ENV,
  };
  t.after(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  });
  delete process.env.QCP_DATA_KEY;
  process.env.QCP_ALLOW_DEV_KEY = "1";
  process.env.NODE_ENV = "production";
  assert.throws(
    () => loadDataKey("test"),
    /Set QCP_DATA_KEY and remove QCP_ALLOW_DEV_KEY/,
  );
  delete process.env.NODE_ENV;
  assert.throws(
    () => loadDataKey("production"),
    /Set QCP_DATA_KEY and remove QCP_ALLOW_DEV_KEY/,
  );
  assert.equal(
    loadDataKey("training").length,
    32,
    "a training copy may still use it",
  );
  process.env.QCP_DATA_KEY = "ab".repeat(32);
  process.env.NODE_ENV = "production";
  assert.equal(
    loadDataKey("production").toString("hex"),
    "ab".repeat(32),
    "a production server with QCP_DATA_KEY starts",
  );
});
