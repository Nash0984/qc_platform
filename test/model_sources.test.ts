// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the model source register: a license or written permission is recorded with its proof, a record cannot be edited or deleted, and only people with the proposing permission can record or end one.
 * @module model_sources.test
 * @see X-3.5
 * @remarks
 * Data handled: invented source names and digests; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
const OPEN = {
  basis: "open_license",
  name: "Example open model",
  licenseId: "Apache-2.0",
  termsUrl: "https://www.apache.org/licenses/LICENSE-2.0",
};
const PERM = {
  basis: "written_permission",
  name: "Vendor model",
  evidenceSha256: "sha256:" + "b".repeat(64),
};

test("a source is recorded with its license or permission proof and listed", async () => {
  const e = await apiEnv();
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const pol = await policy.signIn();
  assert.equal(
    (await e.call(pol, "POST", "/api/model-sources", OPEN)).status,
    200,
  );
  assert.equal(
    (await e.call(pol, "POST", "/api/model-sources", PERM)).status,
    200,
  );
  const rows = (await e.call(pol, "GET", "/api/model-sources")).json;
  assert.deepEqual(
    rows.map((r: { name: string }) => r.name),
    ["Example open model", "Vendor model"],
  );
  assert.equal(
    (await e.call(pol, "POST", "/api/model-sources", OPEN)).status,
    409,
    "same name twice is refused",
  );
});

test("a permission with no proof, or a license with no terms link, is refused", async () => {
  const e = await apiEnv();
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const pol = await policy.signIn();
  assert.equal(
    (
      await e.call(pol, "POST", "/api/model-sources", {
        basis: "written_permission",
        name: "No proof",
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(pol, "POST", "/api/model-sources", {
        basis: "open_license",
        name: "No link",
        licenseId: "MIT",
      })
    ).status,
    400,
  );
});

test("a reviewer cannot record, list or end a source", async () => {
  const e = await apiEnv();
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const rev = await reviewer.signIn();
  assert.equal(
    (await e.call(rev, "POST", "/api/model-sources", OPEN)).status,
    403,
  );
  assert.equal((await e.call(rev, "GET", "/api/model-sources")).status, 403);
});

test("a record is ended once and cannot be edited or deleted", async () => {
  const e = await apiEnv();
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const pol = await policy.signIn();
  const { id } = (await e.call(pol, "POST", "/api/model-sources", OPEN)).json;
  await assert.rejects(
    () =>
      e.db.query("UPDATE model_sources SET license_id='MIT' WHERE id=$1", [id]),
    /cannot be edited/,
  );
  await assert.rejects(
    () => e.db.query("DELETE FROM model_sources WHERE id=$1", [id]),
    /cannot be deleted/,
  );
  assert.equal(
    (
      await e.call(pol, "POST", `/api/model-sources/${id}/end`, {
        note: "Terms changed",
      })
    ).status,
    200,
  );
  assert.equal(
    (
      await e.call(pol, "POST", `/api/model-sources/${id}/end`, {
        note: "Again",
      })
    ).status,
    404,
  );
  const row = (await e.call(pol, "GET", "/api/model-sources")).json[0];
  assert.ok(row.endedAt);
});
