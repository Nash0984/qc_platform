// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verification tests that the idle timeout and the longest session length are State settings: a shorter setting ends a session sooner, use keeps an idle session alive, and values outside 1 to 60 minutes idle or 1 to 24 hours overall do not load.
 * @module session.verify.test
 * @see DE-7.6; NIST SP 800-63B-4 sec. 2.2.3
 * @remarks
 * Data handled: explicitly created test users and sessions; session ages are set in the test database.
 * Access: enforced by the sign-in service under test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";
import { AgencyConfigSchema, loadStateConfig } from "../server/config.js";

const MIN = 60_000;

/** Signs in and returns a way to make the session look idle for the given minutes, then call a signed-in page. */
async function session(mut?: (c: ReturnType<typeof loadStateConfig>) => void) {
  const e = await apiEnv(mut);
  const actor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const jar = await actor.signIn();
  const row = async () =>
    (
      await e.db.query<{
        id_hash: string;
        absolute_expires: Date;
        last_seen: Date;
      }>(
        "SELECT s.id_hash, s.absolute_expires, s.last_seen FROM sessions s JOIN users u ON u.id=s.user_id WHERE u.id=$1 AND s.stage='full' AND s.revoked_at IS NULL ORDER BY s.created_at DESC LIMIT 1",
        [actor.id],
      )
    ).rows[0];
  const idleFor = async (minutes: number) =>
    e.db.query(
      "UPDATE sessions SET last_seen = now() - make_interval(secs => $1) WHERE id_hash=$2",
      [minutes * 60, (await row()).id_hash],
    );
  const status = async () => (await e.call(jar, "GET", "/api/board")).status;
  return { e, jar, row, idleFor, status };
}

test("DE-7.6: the shipped idle timeout is 15 minutes; a session idle 10 minutes still works, one idle 20 minutes ends", async () => {
  assert.equal(loadStateConfig().auth.session.idleMinutes, 15);
  const s = await session();
  assert.equal(await s.status(), 200);
  await s.idleFor(10);
  assert.equal(await s.status(), 200);
  await s.idleFor(20);
  assert.equal(await s.status(), 401);
  // Once ended it stays ended, even for a request right after.
  assert.equal(await s.status(), 401);
});

test("DE-7.6: setting a shorter idle timeout ends the same 10 minute idle session that the shipped setting keeps", async () => {
  const s = await session((c) => {
    c.auth.session.idleMinutes = 5;
  });
  assert.equal(await s.status(), 200);
  await s.idleFor(4);
  assert.equal(await s.status(), 200, "4 minutes idle is inside 5");
  await s.idleFor(10);
  assert.equal(await s.status(), 401, "10 minutes idle is outside 5");
});

test("DE-7.6: a longer idle timeout keeps a session the shipped setting would end", async () => {
  const s = await session((c) => {
    c.auth.session.idleMinutes = 30;
  });
  await s.idleFor(20);
  assert.equal(await s.status(), 200);
});

test("DE-7.6: each request while signed in restarts the idle clock", async () => {
  const s = await session();
  await s.idleFor(14);
  assert.equal(await s.status(), 200);
  const seen = new Date((await s.row()).last_seen).getTime();
  assert.ok(
    Date.now() - seen < 30 * MIN * 0.1,
    "last seen is now, not 14 minutes ago",
  );
  await s.idleFor(14);
  assert.equal(
    await s.status(),
    200,
    "14 more minutes after the restart is still inside 15",
  );
});

test("DE-7.6: the longest session length comes from the setting and ends a busy session at its limit", async () => {
  assert.equal(loadStateConfig().auth.session.absoluteHours, 8);
  for (const hours of [8, 1]) {
    const s = await session((c) => {
      c.auth.session.absoluteHours = hours;
    });
    const left =
      new Date((await s.row()).absolute_expires).getTime() - Date.now();
    assert.ok(
      Math.abs(left - hours * 60 * MIN) < 2 * MIN,
      `${hours} hours: ${left / MIN} minutes left`,
    );
    assert.equal(await s.status(), 200);
    // Past the limit, a session in constant use is still ended.
    await s.e.db.query(
      "UPDATE sessions SET absolute_expires = now() - interval '1 minute' WHERE id_hash=$1",
      [(await s.row()).id_hash],
    );
    assert.equal(await s.status(), 401);
  }
});

test("DE-7.6: idle and session limits must be whole numbers inside the NIST SP 800-63B-4 AAL2 limits (1 hour idle, 24 hours overall)", () => {
  const load = (k: "idleMinutes" | "absoluteHours", v: number) => {
    const c = structuredClone(loadStateConfig());
    c.auth.session[k] = v;
    return AgencyConfigSchema.safeParse(c).success;
  };
  for (const v of [0, -5, 61, 9999, 7.5])
    assert.equal(load("idleMinutes", v), false, `idleMinutes ${v}`);
  for (const v of [1, 15, 60])
    assert.equal(load("idleMinutes", v), true, `idleMinutes ${v}`);
  for (const v of [0, -1, 25, 9999, 2.5])
    assert.equal(load("absoluteHours", v), false, `absoluteHours ${v}`);
  for (const v of [1, 8, 24])
    assert.equal(load("absoluteHours", v), true, `absoluteHours ${v}`);
});
