// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the minimum password length: the default of 8, the 6 and 64 limits, the owner-only save, the audit entry, and that a change never locks out an existing person.
 * @module password_minimum_length.test
 * @remarks
 * Data handled: synthetic test data only (throwaway accounts and passwords).
 * Access: none - exercises the routes and the auth service in a disposable database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import {
  PASSWORD_MINIMUM_CEILING,
  PASSWORD_MINIMUM_DEFAULT,
  PASSWORD_MINIMUM_FLOOR,
  currentPasswordMinimum,
} from "../server/auth/password_minimum.js";

const PATH = "/api/admin/password-minimum-length";
/** Builds a policy-passing password of exactly `n` characters (no common word, no repeats). */
const pw = (n: number) => "Qx7!vKm2$Tz9rWb4#Lc8nJf3&Hd6sPg5Yu1".slice(0, n);

async function world() {
  const e = await apiEnv();
  const owner = await createTestActor(e, {
    email: "owner-min@example.test",
    name: "Owner",
    roles: ["trainer"],
  });
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'software_owner')",
    [owner.id],
  );
  const admin = await createTestActor(e, {
    email: "admin-min@example.test",
    name: "Admin",
    roles: ["system_admin"],
  });
  return { e, owner, admin };
}

test("the default minimum is 8 and the public rules say so", async () => {
  const { e } = await world();
  assert.equal(PASSWORD_MINIMUM_DEFAULT, 8);
  assert.equal(e.cfg.auth.password.minLength, 8);
  const rules = await e.call({}, "GET", "/api/auth/password-rules");
  assert.equal(rules.status, 200);
  assert.equal((rules.json as { minLength: number }).minLength, 8);
  await assert.rejects(
    () =>
      e.auth.createUser({
        email: "seven@example.test",
        name: "Seven",
        password: pw(7),
        roles: ["qc_reviewer"],
      }),
    (x: { code?: string }) => x.code === "weak_password",
  );
  await e.auth.createUser({
    email: "eight@example.test",
    name: "Eight",
    password: pw(8),
    roles: ["qc_reviewer"],
  });
});

test("the owner can save 6 to 64 and nothing outside it", async () => {
  const { e, owner } = await world();
  const jar = await owner.signIn();
  assert.equal(PASSWORD_MINIMUM_FLOOR, 6);
  assert.equal(PASSWORD_MINIMUM_CEILING, 64);
  for (const bad of [5, 0, -1, 65, 7.5, "abc", null]) {
    const r = await e.call(jar, "PUT", PATH, { minLength: bad });
    assert.equal(r.status, 400, `refuses ${String(bad)}`);
    assert.equal((r.json as { error: string }).error, "bad_value");
  }
  for (const good of [6, 64, 8]) {
    const r = await e.call(jar, "PUT", PATH, { minLength: good });
    assert.equal(r.status, 200, `accepts ${good}`);
    assert.equal((r.json as { minLength: number }).minLength, good);
  }
  // The database refuses a value below the floor even if the server code were bypassed.
  await assert.rejects(() =>
    e.db.query(
      "UPDATE agency_security_settings SET password_minimum_length=5 WHERE agency_id=$1",
      [e.cfg.agencyId],
    ),
  );
  // A bad setting file cannot lower the floor.
  assert.equal(await currentPasswordMinimum(e.db, "no-such-agency", 3), 6);
});

test("only the platform owner can read or save it", async () => {
  const { e, admin } = await world();
  const jar = await admin.signIn();
  const read = await e.call(jar, "GET", PATH);
  assert.equal(read.status, 403);
  const put = await e.call(jar, "PUT", PATH, { minLength: 6 });
  assert.equal(put.status, 403);
  const anon = await e.call({}, "PUT", PATH, { minLength: 6 });
  assert.ok([401, 403].includes(anon.status));
  const rows = await e.db.query("SELECT 1 FROM agency_security_settings");
  assert.equal(rows.rows.length, 0, "nothing was saved");
  const denied = await e.db.query(
    "SELECT 1 FROM audit_log WHERE action='config.password_minimum_length' AND outcome='deny'",
  );
  assert.ok(denied.rows.length >= 2, "refusals are logged");
});

test("a save is audited, applies to new passwords, and never locks out an existing person", async () => {
  const { e, owner } = await world();
  const early = await createTestActor(e, {
    email: "early-min@example.test",
    name: "Early",
    roles: ["qc_reviewer"],
    password: pw(8),
  });
  const jar = await owner.signIn();
  const saved = await e.call(jar, "PUT", PATH, { minLength: 12 });
  assert.equal(saved.status, 200);
  const entry = await e.db.query<{
    actor_id: string;
    detail: string;
  }>(
    "SELECT actor_id, detail FROM audit_log WHERE action='config.password_minimum_length' AND outcome='success'",
  );
  assert.equal(entry.rows.length, 1);
  assert.equal(entry.rows[0].actor_id, owner.id);
  const detail = JSON.parse(entry.rows[0].detail) as {
    oldValue: number;
    newValue: number;
    changedBy: string;
  };
  assert.equal(detail.oldValue, 8);
  assert.equal(detail.newValue, 12);
  assert.equal(detail.changedBy, owner.id);
  const rules = await e.call({}, "GET", "/api/auth/password-rules");
  assert.equal((rules.json as { minLength: number }).minLength, 12);
  // A new password is held to 12 now.
  await assert.rejects(
    () =>
      e.auth.createUser({
        email: "late-min@example.test",
        name: "Late",
        password: pw(11),
        roles: ["qc_reviewer"],
      }),
    (x: { code?: string }) => x.code === "weak_password",
  );
  // The person who set 8 characters earlier still signs in.
  const again = await e.call({}, "POST", "/api/auth/login", {
    email: early.email,
    password: early.password,
  });
  assert.equal(again.status, 200);
});
