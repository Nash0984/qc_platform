// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Checks that the migration which turns off the old sample accounts leaves none able to sign in, and deletes no account.
 * @module sample_accounts_disabled.test
 * @remarks
 * Data handled: invented test accounts in a disposable database.
 * Access: none - test-only harness.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";

test("no account with an @example.invalid email can sign in with a password", async () => {
  const e = await apiEnv();
  const account = (email: string) =>
    createTestActor(e, { name: "Test Person", roles: ["qc_reviewer"], email });
  const samples = [
    await account("sample.one@example.invalid"),
    await account("sample.two@example.invalid"),
  ];
  const kept = await account("kept@example.test");
  const login = (email: string, password: string | null) =>
    e.call({}, "POST", "/api/auth/login", { email, password });
  const openSession = await samples[0].signIn();
  const count = async () =>
    (await e.db.query("SELECT id FROM users")).rows.length;
  const before = await count();

  await e.db.exec(
    readFileSync(
      new URL("../server/db/047_disable_sample_accounts.sql", import.meta.url),
      "utf8",
    ),
  );

  for (const sample of samples)
    assert.equal((await login(sample.email, sample.password)).status, 401);
  assert.equal(
    (await e.call(openSession, "GET", "/api/cases")).status,
    401,
    "an open sample session ends",
  );
  const left = await e.db.query(
    "SELECT 1 FROM users WHERE lower(email) LIKE '%@example.invalid' AND (status <> 'disabled' OR password_hash IS NOT NULL)",
  );
  assert.equal(left.rows.length, 0);
  assert.equal(await count(), before, "no account is deleted");
  assert.equal((await login(kept.email, kept.password)).status, 200);
});
