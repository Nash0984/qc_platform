// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that a signed-in session used from a new network address or browser writes one audit entry, signs nobody out, and stays quiet when the context is unchanged.
 * @module session_context.test
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: a synthetic account and example network addresses only.
 * Access: test only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bootWorld } from "./support.js";
import { currentCode } from "../server/auth/totp.js";
import { q } from "../server/db/client.js";

const PW = "correct horse battery staple 77";
const HOME = { ip: "203.0.113.5", ua: "Browser A" };

async function fullSession() {
  const { db, auth } = await bootWorld((c) => {
    c.auth.mfa.appCodeRoles = ["qc_reviewer"];
    c.auth.mfa.appCodeReason = "session context test";
  });
  await auth.createUser({
    email: "ctx@x.gov",
    name: "Ctx",
    password: PW,
    roles: ["qc_reviewer"],
  });
  const s = await auth.login("ctx@x.gov", PW, HOME);
  const sess = (await auth.getSession(s.token, HOME))!;
  const en = await auth.startTotpEnroll(sess, "ctx@x.gov");
  await auth.confirmTotpEnroll(sess, currentCode(en.secret), HOME);
  return { db, auth, token: s.token };
}
const entries = (db: Parameters<typeof q>[0]) =>
  q<{ detail: string }>(
    db,
    "SELECT detail FROM audit_log WHERE action='session.context_changed' ORDER BY seq",
  );

test("a session used from the same network and browser writes no change entry", async () => {
  const { db, auth, token } = await fullSession();
  for (let i = 0; i < 3; i++) assert.ok(await auth.getSession(token, HOME));
  assert.equal((await entries(db)).length, 0);
});

test("a new network address writes one entry, a new browser writes one more, and the session stays signed in", async () => {
  const { db, auth, token } = await fullSession();
  const moved = { ip: "198.51.100.9", ua: HOME.ua };
  for (let i = 0; i < 3; i++) assert.ok(await auth.getSession(token, moved));
  let rows = await entries(db);
  assert.equal(
    rows.length,
    1,
    "repeat requests from the new address stay quiet",
  );
  const first = JSON.parse(rows[0].detail) as Record<string, unknown>;
  assert.equal(first.networkChanged, true);
  assert.equal(first.browserChanged, false);
  assert.deepEqual(first.from, HOME);
  const other = { ip: moved.ip, ua: "Browser B" };
  assert.ok(await auth.getSession(token, other));
  rows = await entries(db);
  assert.equal(rows.length, 2);
  const second = JSON.parse(rows[1].detail) as Record<string, unknown>;
  assert.equal(second.networkChanged, false);
  assert.equal(second.browserChanged, true);
});

test("two requests from a new network at the same moment write one entry", async () => {
  const { db, auth, token } = await fullSession();
  const moved = { ip: "198.51.100.77", ua: HOME.ua };
  await Promise.all([1, 2, 3, 4].map(() => auth.getSession(token, moved)));
  assert.equal((await entries(db)).length, 1);
});
