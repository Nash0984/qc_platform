// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises explicit owner setup alongside existing staff, credential preservation and duplicate-owner refusal.
 * @module software_owner_setup.test
 * @remarks Data handled: isolated test accounts only.
 * Access: trusted operator setup; normal sign-in protections remain enforced.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { setupSoftwareOwner } from "../server/auth/software_owner_setup.js";

test("operator can establish the first owner despite existing administrators, without rewriting their credentials", async () => {
  const e = await apiEnv();
  try {
    const staff = await createTestActor(e, {
      name: "Existing administrator",
      roles: ["system_admin"],
    });
    const before = await e.db.query(
      "SELECT id,password_hash FROM users WHERE id=$1",
      [staff.id],
    );
    const password = randomBytes(32).toString("base64url") + "Aa9!";
    const input = {
      email: "owner@example.test",
      name: "Test software owner",
      initialPassword: password,
    };
    assert.deepEqual(
      await setupSoftwareOwner(e.db, e.audit, e.auth, e.cfg.agencyId, input),
      { changed: true },
    );
    const owner = await e.db.query<{
      id: string;
      must_change_password: boolean;
    }>(
      "SELECT id,must_change_password FROM users WHERE agency_id=$1 AND email=$2",
      [e.cfg.agencyId, input.email],
    );
    assert.equal(owner.rows[0].must_change_password, true);
    assert.deepEqual(
      (
        await e.db.query("SELECT role_id FROM user_roles WHERE user_id=$1", [
          owner.rows[0].id,
        ])
      ).rows,
      [{ role_id: "software_owner" }],
    );
    assert.deepEqual(
      (
        await e.db.query("SELECT id,password_hash FROM users WHERE id=$1", [
          staff.id,
        ])
      ).rows,
      before.rows,
    );
    assert.deepEqual(
      await setupSoftwareOwner(e.db, e.audit, e.auth, e.cfg.agencyId, {
        email: input.email,
      }),
      { changed: false },
    );
    await assert.rejects(
      setupSoftwareOwner(e.db, e.audit, e.auth, e.cfg.agencyId, {
        ...input,
        email: "another@example.test",
      }),
      /already has a software owner/,
    );
    assert.equal(
      (
        await e.db.query("SELECT 1 FROM users WHERE email=$1", [
          "another@example.test",
        ])
      ).rows.length,
      0,
    );
    assert.equal((await e.audit.verify()).ok, true);
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test("new owner setup without credentials does not create an account", async () => {
  const e = await apiEnv();
  try {
    await assert.rejects(
      setupSoftwareOwner(e.db, e.audit, e.auth, e.cfg.agencyId, {
        email: "owner@example.test",
        name: "Test owner",
      }),
      /securely supplied initial password/,
    );
    assert.equal(
      (
        await e.db.query("SELECT 1 FROM users WHERE email=$1", [
          "owner@example.test",
        ])
      ).rows.length,
      0,
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});
