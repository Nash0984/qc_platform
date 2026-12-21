// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the income verification settings: who may read them (a person who may change them, a document verifier; a role with neither is refused) and that a failed audit write leaves the restricted-income setting unchanged.
 * @module income_settings.test
 * @remarks
 * Data handled: invented users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";

test("the director can read the income settings it is allowed to change", async () => {
  const e = await apiEnv();
  const director = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const jar = await director.signIn();
  assert.equal((await e.call(jar, "GET", "/api/income-settings")).status, 200);
});

test("a role with neither permission is refused", async () => {
  const e = await apiEnv();
  const policyStaff = await createTestActor(e, {
    name: "Test policy staff member",
    roles: ["policy_staff"],
  });
  const jar = await policyStaff.signIn();
  const r = await e.call(jar, "GET", "/api/income-settings");
  assert.equal(r.status, 403);
});

test("a failed audit write leaves the restricted-income setting unchanged", async (t) => {
  const e = await apiEnv();
  const director = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const jar = await director.signIn();
  const append = e.audit.appendIn.bind(e.audit);
  t.mock.method(
    e.audit,
    "appendIn",
    async (...args: Parameters<typeof append>) => {
      if (args[1].action === "income.restricted.write")
        throw new Error("test audit write failure");
      return append(...args);
    },
  );
  const put = await e.call(jar, "PUT", "/api/income-settings/restricted", {
    allowed: true,
    reason: "The agency confirmed the section S-4 handling rules.",
  });
  assert.equal(put.status, 500);
  const read = await e.call(jar, "GET", "/api/income-settings");
  assert.equal(
    (read.json as { restrictedIncomeAllowed: boolean }).restrictedIncomeAllowed,
    false,
  );
});
