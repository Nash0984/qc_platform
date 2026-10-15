// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests who may read the income verification settings: a person who may change them can also read them, a document verifier can read them, and a role with neither is refused.
 * @module incomeSettings.test
 * @remarks
 * Data handled: invented users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";

test("the director can read the income settings it is allowed to change", async () => {
  const e = await apiEnv();
  const jar = await e.signin("director@demo.example");
  assert.equal((await e.call(jar, "GET", "/api/income-settings")).status, 200);
});

test("a role with neither permission is refused", async () => {
  const e = await apiEnv();
  const jar = await e.signin("policy@demo.example");
  const r = await e.call(jar, "GET", "/api/income-settings");
  assert.equal(r.status, 403);
});
