// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests account management under NIST 800-53 AC-2: inactivity warnings and switch-off at 90 days, notices to the security manager about account changes, access reviews (keep, remove, nobody reviews themselves, late), and the unusual-use signals for privileged accounts.
 * @module account_watch.test
 * @see NIST SP 800-53 Rev. 5 AC-2(3), AC-2(h), AC-2(j), AC-2(12); FedRAMP Moderate baseline parameters
 * @remarks
 * Data handled: invented demonstration staff only.
 * Access: none - the test drives the account watch and its routes on an in-memory database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor, createTestActors } from "./actor_fixture.js";
import { Provisioning } from "../server/auth/provisioning.js";
import {
  AgencyConfigSchema,
  validateInvariants,
  loadStateConfig,
} from "../server/config.js";
import {
  deviceOf,
  localParts,
  networkOf,
} from "../server/domain/account_watch.js";

const DAY = 86_400_000;
/** The admin routes' reply when a privileged role waits for the security manager (gate HG-14) (SEC-101(c)). */
interface Held {
  roleGrant: { id: string; roles: string[] };
}

async function world() {
  const e = await apiEnv();
  const actors = await createTestActors(e, {
    admin: { name: "Test administrator", roles: ["system_admin"] },
    secmgr: { name: "Test security manager", roles: ["security_manager"] },
    auditor: { name: "Test security auditor", roles: ["security_auditor"] },
    reviewer: { name: "Test QC reviewer", roles: ["qc_reviewer"] },
    reviewer2: { name: "Second test QC reviewer", roles: ["qc_reviewer"] },
    director: { name: "Test QC director", roles: ["qc_director"] },
    policy: { name: "Test policy staff", roles: ["policy_staff"] },
  });
  const ids = {
    admin: actors.admin.id,
    secmgr: actors.secmgr.id,
    auditor: actors.auditor.id,
    reviewer: actors.reviewer.id,
    reviewer2: actors.reviewer2.id,
  };
  // Start the watch after this test's accounts exist, as a running system would be.
  await e.db.query(
    "INSERT INTO job_state (agency_id, name, value) VALUES ($1,'audit_cursor',(SELECT COALESCE(MAX(seq),0)::text FROM audit_log)), ($1,'signin_cursor',$2), ($1,'inactivity_start','2000-01-01T00:00:00.000Z')",
    [e.cfg.agencyId, new Date().toISOString()],
  );
  const notices = async (signal?: string) =>
    (
      await e.db.query<{
        id: string;
        agency_id: string;
        kind: string;
        signal: string;
        subject_user_id: string | null;
        message: string;
        detail: string;
        dedupe_key: string;
        happened_at: Date;
        created_at: Date;
        acknowledged_at: Date | null;
        acknowledged_by: string | null;
      }>(
        "SELECT * FROM security_notices WHERE ($1::text IS NULL OR signal=$1) ORDER BY created_at",
        [signal ?? null],
      )
    ).rows;
  const told = async (noticeId: string) =>
    (
      await e.db.query<{ user_id: string }>(
        "SELECT user_id FROM security_notice_recipients WHERE notice_id=$1",
        [noticeId],
      )
    ).rows
      .map((r) => r.user_id)
      .sort();
  const status = async (uid: string) =>
    (
      await e.db.query<{ status: string }>(
        "SELECT status FROM users WHERE id=$1",
        [uid],
      )
    ).rows[0].status;
  const idle = (uid: string, days: number, now = Date.now()) =>
    e.db.query("UPDATE users SET last_active_at=$2 WHERE id=$1", [
      uid,
      new Date(now - days * DAY),
    ]);
  /** Runs the watch as the scheduler would; the lease is cleared so a test can run it twice in a row. */
  const run = async (now = new Date()) => {
    await e.db.query("DELETE FROM job_state WHERE name='account_watch_lease'");
    return e.watch.run(now);
  };
  /** The person who decides privileged role requests (gate HG-14), with a fresh second factor. */
  const decider = () => e.auth.principalOf(ids.secmgr, 2, new Date());
  return { e, ids, actors, notices, told, status, idle, run, decider };
}

test("helpers: network to /24 or /48, browser family without version, local time in the agency's zone", () => {
  assert.equal(networkOf("203.0.113.77"), "203.0.113.0/24");
  assert.equal(networkOf("::ffff:203.0.113.77"), "203.0.113.0/24");
  assert.equal(networkOf("2001:db8:abcd:12::1"), "2001:db8:abcd::/48");
  assert.equal(networkOf("2001:db8::1"), "2001:db8:0::/48");
  assert.equal(
    deviceOf(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36",
    ),
    "Chrome on Windows",
  );
  assert.equal(
    deviceOf(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15",
    ),
    "Safari on macOS",
  );
  assert.deepEqual(
    localParts(new Date("2026-10-18T07:00:00Z"), "America/New_York"),
    { date: "2026-10-18", weekday: 7, hhmm: "03:00" },
  );
});

test("configuration: FedRAMP limits are the ceiling, roles must exist, the time zone must be real", () => {
  const c = loadStateConfig("demo");
  for (const [path, v] of [
    [["inactivity", "disableAfterDays"], 91],
    [["reviews", "privilegedMonths"], 4],
    [["reviews", "otherMonths"], 13],
  ] as const) {
    const x = structuredClone(c) as unknown as {
      accountManagement: Record<string, Record<string, number>>;
    };
    x.accountManagement[path[0]][path[1]] = v;
    assert.equal(
      AgencyConfigSchema.safeParse(x).success,
      false,
      path.join("."),
    );
  }
  const bad = structuredClone(c);
  bad.accountManagement.notifyRoles = ["no_such_role"];
  bad.accountManagement.workHours.timeZone = "Mars/Olympus";
  const errs = validateInvariants(AgencyConfigSchema.parse(bad));
  assert.ok(errs.some((x) => x.includes("no_such_role")));
  assert.ok(errs.some((x) => x.includes("Mars/Olympus")));
});

test("inactivity: warnings at 14 and 3 days before, once each; switched off at 90 days; signed-in use resets the clock", async () => {
  const w = await world();
  const now = Date.now();
  await w.idle(w.ids.reviewer, 77, now);
  await w.run(new Date(now));
  await w.run(new Date(now));
  let warn = (
    await w.e.db.query<{ message: string }>(
      "SELECT message FROM account_notices WHERE user_id=$1 AND kind='inactivity_warning'",
      [w.ids.reviewer],
    )
  ).rows;
  assert.equal(warn.length, 1, "one warning, not one per run");
  assert.match(warn[0].message, /within 13 days/);
  await w.idle(w.ids.reviewer, 88, now);
  await w.run(new Date(now));
  warn = (
    await w.e.db.query<{ message: string }>(
      "SELECT message FROM account_notices WHERE user_id=$1 AND kind='inactivity_warning'",
      [w.ids.reviewer],
    )
  ).rows;
  assert.equal(
    warn.length,
    3,
    "a new idle period starts new warnings: 14-day and 3-day both due at 88 days",
  );
  assert.equal(await w.status(w.ids.reviewer), "active");

  const jar = await w.actors.reviewer2.signIn();
  await w.idle(w.ids.reviewer2, 95, now);
  await w.run(new Date(now));
  assert.equal(await w.status(w.ids.reviewer2), "disabled");
  assert.equal(
    (await w.e.call(jar, "GET", "/api/cases")).status,
    401,
    "sessions end",
  );
  const audit = (
    await w.e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='user.disable' AND resource_id=$1",
      [w.ids.reviewer2],
    )
  ).rows;
  assert.match(JSON.parse(audit[0].detail).reason, /Not used for 95 days/);
  // The security manager hears of it (AC-2(h)).
  const off = (await w.notices("disabled")).find(
    (n) => n.subject_user_id === w.ids.reviewer2,
  )!;
  assert.ok(off, "notice made");
  assert.deepEqual(await w.told(off.id), [w.ids.secmgr]);

  // Using the account moves the clock.
  const j2 = await w.actors.director.signIn();
  const dir = w.actors.director.id;
  await w.idle(dir, 50, now);
  await w.e.call(j2, "GET", "/api/cases");
  const last = (
    await w.e.db.query<{ last_active_at: Date | null }>(
      "SELECT last_active_at FROM users WHERE id=$1",
      [dir],
    )
  ).rows[0].last_active_at;
  assert.ok(now - new Date(last!).getTime() < 60_000);
});

test("inactivity never switches off service accounts", async () => {
  const w = await world();
  await createTestActor(w.e, {
    name: "Test document intake adapter",
    kind: "service",
    roles: ["service_adapter"],
  });
  await w.e.db.query(
    "UPDATE users SET last_active_at=now() - interval '200 days'",
  );
  await w.run();
  const svc = (
    await w.e.db.query<{ status: string }>(
      "SELECT status FROM users WHERE kind='service'",
    )
  ).rows;
  assert.ok(svc.length && svc.every((r) => r.status === "active"));
});

test("an administrator can switch an account back on with a reason, never their own; its clock restarts", async () => {
  const w = await world();
  const adm = await w.actors.admin.signIn();
  assert.equal(
    (
      await w.e.call(
        adm,
        "POST",
        `/api/admin/users/${w.ids.reviewer}/disable`,
        { reason: "Left the unit" },
      )
    ).status,
    200,
  );
  assert.equal(await w.status(w.ids.reviewer), "disabled");
  assert.equal(
    (
      await w.e.call(
        adm,
        "POST",
        `/api/admin/users/${w.ids.reviewer}/enable`,
        {},
      )
    ).status,
    400,
    "a reason is required",
  );
  assert.equal(
    (
      await w.e.call(adm, "POST", `/api/admin/users/${w.ids.reviewer}/enable`, {
        reason: "Back from leave",
      })
    ).status,
    200,
  );
  assert.equal(await w.status(w.ids.reviewer), "active");
  assert.equal(
    (
      await w.e.call(adm, "POST", `/api/admin/users/${w.ids.admin}/enable`, {
        reason: "Myself",
      })
    ).status,
    400,
  );
  const rev = await w.actors.reviewer.signIn();
  assert.equal(
    (
      await w.e.call(
        rev,
        "POST",
        `/api/admin/users/${w.ids.reviewer2}/enable`,
        { reason: "x y z" },
      )
    ).status,
    403,
  );
});

test("AC-2(h): switch-off, removed roles and a move reach the security manager; nobody is told about themselves", async () => {
  const w = await world();
  await w.run(); // first run: sets the cursors
  const adm = await w.actors.admin.signIn();
  await w.e.call(adm, "POST", `/api/admin/users/${w.ids.reviewer}/disable`, {
    reason: "Left the agency",
  });
  await w.run();
  // Switched off by the identity provider (the administrator screen refuses it: two people must keep receiving notices, and one must decide privileged role requests).
  await new Provisioning(w.e.db, w.e.cfg, w.e.audit, w.e.auth).setActive(
    w.ids.secmgr,
    false,
    "scim",
  );
  const dir = w.actors.director.id;
  await w.e.db.query("UPDATE users SET provisioned_by='admin' WHERE id=$1", [
    dir,
  ]);
  await w.e.auth.setRoles(dir, ["qc_supervisor"], w.ids.admin);
  await w.e.audit.append({
    actorId: "scim",
    action: "user.update",
    resourceType: "user",
    resourceId: w.ids.reviewer2,
    outcome: "success",
    detail: { fields: ["office"] },
  });
  await w.run();
  const off = await w.notices("disabled");
  const rev = off.find((n) => n.subject_user_id === w.ids.reviewer)!;
  assert.match(rev.message, /turned off\. Reason: Left the agency/);
  assert.deepEqual(await w.told(rev.id), [w.ids.secmgr]);
  // The security manager's own switch-off goes to the security auditor instead.
  const own = off.find((n) => n.subject_user_id === w.ids.secmgr)!;
  assert.deepEqual(await w.told(own.id), [w.ids.auditor]);
  const removed = (await w.notices("roles_removed"))[0];
  assert.match(removed.message, /no longer has these roles: State QC director/);
  assert.match((await w.notices("transferred"))[0].message, /office changed/);
  // Each notice once, and within the 8-hour limit (here: the same run).
  await w.run();
  assert.equal((await w.notices("disabled")).length, 2);
  for (const n of await w.notices())
    assert.ok(
      new Date(n.created_at).getTime() - new Date(n.happened_at).getTime() <
        8 * 3600_000,
    );
});

test("AC-2(j): reviews open for privileged and other accounts; keep, remove, nobody reviews themselves; late reviews are reported", async () => {
  const w = await world();
  const t0 = new Date();
  await w.run(t0);
  const reviews = (
    await w.e.db.query<{
      id: string;
      agency_id: string;
      scope: string;
      opened_at: Date;
      due_at: Date;
      completed_at: Date | null;
    }>("SELECT * FROM access_reviews ORDER BY scope")
  ).rows;
  assert.deepEqual(
    reviews.map((r) => r.scope),
    ["privileged", "standard"],
  );
  const priv = reviews[0];
  const items = (
    await w.e.db.query<{ user_id: string }>(
      "SELECT user_id FROM access_review_items WHERE review_id=$1",
      [priv.id],
    )
  ).rows.map((r) => r.user_id);
  for (const u of [w.ids.admin, w.ids.secmgr, w.ids.auditor])
    assert.ok(
      items.includes(u),
      "privileged role holders are in the privileged review",
    );
  assert.ok(!items.includes(w.ids.reviewer));
  // Not reopened before 3 months.
  await w.run(new Date(t0.getTime() + 30 * DAY));
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM access_reviews WHERE scope='privileged'",
      )
    ).rows[0].n,
    1,
  );

  const sm = await w.actors.secmgr.signIn();
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/access-reviews/${priv.id}/accounts/${w.ids.secmgr}`,
        { decision: "keep" },
      )
    ).status,
    403,
    "not your own",
  );
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/access-reviews/${priv.id}/accounts/${w.ids.auditor}`,
        { decision: "keep" },
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/access-reviews/${priv.id}/accounts/${w.ids.auditor}`,
        { decision: "remove" },
      )
    ).status,
    409,
    "decided once",
  );
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/access-reviews/${priv.id}/accounts/${w.ids.admin}`,
        { decision: "remove", note: "Changed job" },
      )
    ).status,
    200,
  );
  assert.equal(
    await w.status(w.ids.admin),
    "disabled",
    "remove switches the account off now",
  );
  const aud = await w.actors.auditor.signIn();
  assert.equal(
    (await w.e.call(aud, "GET", `/api/access-reviews/${priv.id}`)).status,
    200,
    "the auditor can read",
  );
  assert.equal(
    (
      await w.e.call(
        aud,
        "POST",
        `/api/access-reviews/${priv.id}/accounts/${w.ids.secmgr}`,
        { decision: "keep" },
      )
    ).status,
    403,
    "but not decide",
  );
  const rev = await w.actors.reviewer.signIn();
  assert.equal((await w.e.call(rev, "GET", "/api/access-reviews")).status, 403);

  // Past its due date and unfinished: reported once.
  await w.run(new Date(t0.getTime() + 31 * DAY));
  await w.run(new Date(t0.getTime() + 32 * DAY));
  assert.equal(
    (await w.notices("review_overdue")).filter((n) =>
      n.message.includes("privileged"),
    ).length,
    1,
  );
  // A new privileged review opens 3 months on.
  await w.run(
    new Date(new Date(t0).setUTCMonth(t0.getUTCMonth() + 3) + 60_000),
  );
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM access_reviews WHERE scope='privileged'",
      )
    ).rows[0].n,
    2,
  );
});

test("AC-2(12): new network, new browser and outside-hours sign-ins on privileged accounts; ordinary accounts are not watched", async () => {
  const w = await world();
  const signIn = async (uid: string, ip: string, ua: string, at: Date) => {
    await w.e.auth.newSession(uid, "full", { ip, ua });
    await w.e.db.query(
      "UPDATE sessions SET mfa_at=$2 WHERE user_id=$1 AND mfa_at > now() - interval '1 minute'",
      [uid, at],
    );
  };
  const chrome =
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/141.0 Safari/537.36";
  const tue = new Date("2026-10-13T14:00:00Z"); // Tuesday 10:00 in New York
  await w.e.db.query(
    "UPDATE job_state SET value=$2 WHERE agency_id=$1 AND name='signin_cursor'",
    [w.e.cfg.agencyId, new Date(tue.getTime() - 60_000).toISOString()],
  );
  await signIn(w.ids.admin, "203.0.113.10", chrome, tue);
  await signIn(
    w.ids.reviewer,
    "198.51.100.5",
    chrome,
    new Date(tue.getTime() + 1000),
  );
  await w.run(new Date(tue.getTime() + 5 * 60_000));
  assert.equal(
    (await w.notices()).filter((n) => n.kind === "unusual_use").length,
    0,
    "the first sign-in has nothing to compare with",
  );
  await signIn(
    w.ids.admin,
    "203.0.113.99",
    chrome,
    new Date(tue.getTime() + 3600_000),
  ); // same /24
  await signIn(
    w.ids.admin,
    "198.51.100.7",
    "Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0",
    new Date(tue.getTime() + 7200_000),
  );
  await signIn(
    w.ids.reviewer,
    "192.0.2.1",
    "Firefox/131.0 Linux",
    new Date(tue.getTime() + 7200_000),
  );
  await w.run(new Date(tue.getTime() + 3 * 3600_000));
  const net = await w.notices("new_network");
  assert.equal(net.length, 1);
  assert.equal(net[0].subject_user_id, w.ids.admin);
  assert.ok(
    !JSON.stringify(net[0]).includes("198.51.100"),
    "no address is kept",
  );
  assert.equal((await w.notices("new_device")).length, 1);
  const sun = new Date("2026-10-18T07:00:00Z"); // Sunday 03:00 in New York
  await signIn(w.ids.admin, "203.0.113.10", chrome, sun);
  await w.run(new Date(sun.getTime() + 60_000));
  const late = await w.notices("off_hours");
  assert.equal(late.length, 1);
  assert.match(late[0].message, /2026-10-18 03:00, America\/New_York/);
  assert.equal(
    (await w.notices()).filter((n) => n.subject_user_id === w.ids.reviewer)
      .length,
    0,
  );
});

test("AC-2(12): repeated refusals, bulk reads, a privileged role given, the emergency account, a new sign-in method", async () => {
  const w = await world();
  await w.run();
  const now = new Date();
  for (let i = 0; i < 10; i++)
    await w.e.audit.append({
      actorId: w.ids.admin,
      action: "case.read",
      outcome: "deny",
    });
  await w.e.audit.append({
    actorId: w.ids.auditor,
    action: "auth.mfa.enroll",
    outcome: "success",
    detail: { method: "webauthn" },
  });
  await w.e.audit.append({
    actorId: null,
    action: "breakglass.use",
    outcome: "success",
  });
  const dir = w.actors.director.id;
  await w.e.db.query("UPDATE users SET provisioned_by='admin' WHERE id=$1", [
    dir,
  ]);
  await w.e.auth
    .setRoles(dir, ["qc_director", "system_admin"], w.ids.secmgr)
    .catch(() => undefined);
  // A privileged role waits for the security manager (gate HG-14); the notice comes when it is given.
  // The reviewer role does not fit with the auditor role, so policy staff stays while the auditor role waits.
  const asked = await w.e.auth.setRoles(
    w.ids.reviewer2,
    ["policy_staff", "security_auditor"],
    w.ids.admin,
  );
  await w.e.auth.decideRoleGrant(
    await w.decider(),
    asked.roleGrant!.id,
    "approve",
    "Covers the audit work while the auditor is away",
  );
  // Bulk: the auditor usually reads 5 records a day, today 60.
  for (let d = 1; d <= 30; d++)
    for (let i = 0; i < 5; i++)
      await w.e.db.query(
        "INSERT INTO audit_log (agency_id, ts, actor_id, action, outcome, detail, prev_hash, hash) VALUES ($1,$2,$3,'case.read','success','{}',md5(random()::text),md5(random()::text))",
        [w.e.cfg.agencyId, new Date(now.getTime() - d * DAY), w.ids.auditor],
      );
  for (let i = 0; i < 60; i++)
    await w.e.audit.append({
      actorId: w.ids.auditor,
      action: "report.monthly.read",
      outcome: "success",
    });
  await w.e.db.query("DELETE FROM job_state WHERE name='bulk_last'");
  await w.run(now);
  assert.equal((await w.notices("repeated_refusals")).length, 1);
  assert.match(
    (await w.notices("bulk_reads"))[0].message,
    /read or exported 60 records today.*usual day is 5/,
  );
  assert.equal((await w.notices("authenticator_added")).length, 1);
  assert.equal((await w.notices("break_glass_used")).length, 1);
  const granted = await w.notices("privileged_role_granted");
  assert.ok(granted.some((n) => n.subject_user_id === w.ids.reviewer2));
});

test("notices: the security manager reads and closes them; the auditor reads only; nobody sees or closes their own", async () => {
  const w = await world();
  await w.run();
  const adm = await w.actors.admin.signIn();
  await w.e.call(adm, "POST", `/api/admin/users/${w.ids.reviewer}/disable`, {
    reason: "Left",
  });
  // Switched off by the identity provider (the administrator screen refuses it: two people must keep receiving notices, and one must decide privileged role requests).
  await new Provisioning(w.e.db, w.e.cfg, w.e.audit, w.e.auth).setActive(
    w.ids.secmgr,
    false,
    "scim",
  );
  await w.run();
  await w.e.db.query("UPDATE users SET status='active' WHERE id=$1", [
    w.ids.secmgr,
  ]);
  const sm = await w.actors.secmgr.signIn();
  const list = (await w.e.call(sm, "GET", "/api/security/notices?open=1"))
    .json as { id: string; subject: string; signal: string; message: string }[];
  assert.ok(list.length >= 1);
  assert.ok(
    !list.some(
      (n) =>
        n.subject === "Dana Whitfield" &&
        n.message.includes("turned off. Reason: Test"),
    ),
    "not their own",
  );
  const one = list.find((n) => n.signal === "disabled")!;
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/security/notices/${one.id}/acknowledge`,
        {},
      )
    ).status,
    200,
  );
  const own = (await w.notices("disabled")).find(
    (n) => n.subject_user_id === w.ids.secmgr,
  )!;
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/security/notices/${own.id}/acknowledge`,
        {},
      )
    ).status,
    403,
  );
  const aud = await w.actors.auditor.signIn();
  assert.equal(
    (await w.e.call(aud, "GET", "/api/security/notices")).status,
    200,
  );
  assert.equal(
    (
      await w.e.call(
        aud,
        "POST",
        `/api/security/notices/${own.id}/acknowledge`,
        {},
      )
    ).status,
    403,
  );
  const rev = await w.actors.reviewer2.signIn();
  assert.equal(
    (await w.e.call(rev, "GET", "/api/security/notices")).status,
    403,
  );
});

test("two servers at once: only one run holds the lease", async () => {
  const w = await world();
  await w.e.db.query("DELETE FROM job_state WHERE name='account_watch_lease'");
  const now = new Date();
  const [a, b] = await Promise.all([w.e.watch.run(now), w.e.watch.run(now)]);
  assert.deepEqual([a.ran, b.ran].sort(), [false, true]);
});

test("signing in answers an inactivity warning, so it is not shown afterwards", async () => {
  const w = await world();
  await w.idle(w.ids.reviewer, 80);
  await w.run();
  const open = async () =>
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM account_notices WHERE user_id=$1 AND kind='inactivity_warning' AND read_at IS NULL",
        [w.ids.reviewer],
      )
    ).rows[0].n;
  assert.equal(await open(), 1);
  const jar = await w.actors.reviewer.signIn();
  await w.e.call(jar, "GET", "/api/cases");
  assert.equal(await open(), 0);
});

test("switching the watch on never switches off old accounts at once: the 90 days start at the first run", async () => {
  const e = await apiEnv();
  await createTestActor(e, {
    name: "Inactive test reviewer",
    roles: ["qc_reviewer"],
  });
  const firstRunAt = new Date();
  await e.db.query(
    "DELETE FROM job_state WHERE name IN ('inactivity_start','account_watch_lease')",
  );
  await e.db.query(
    "UPDATE users SET last_active_at=now() - interval '400 days'",
  );
  assert.equal((await e.watch.run(firstRunAt)).ran, true);
  const off = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM users WHERE status='disabled'",
    )
  ).rows[0].n;
  assert.equal(off, 0);
  // 77 days after the first run, the first warning goes out.
  await e.db.query("DELETE FROM job_state WHERE name='account_watch_lease'");
  assert.equal(
    (await e.watch.run(new Date(firstRunAt.getTime() + 77 * DAY))).ran,
    true,
  );
  const warned = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM account_notices WHERE kind='inactivity_warning'",
    )
  ).rows[0].n;
  assert.ok(warned > 0);
});

test("a privileged role given to a new account once the security manager approves it, and the emergency account switched on, reach the security manager", async () => {
  const w = await world();
  const adm = await w.actors.admin.signIn();
  const made = await w.e.call(adm, "POST", "/api/admin/users", {
    email: "newadmin@example.test",
    name: "New Admin",
    password: "Long-Enough-Passphrase-2026!",
    roles: ["system_admin"],
  });
  assert.equal(made.status, 200);
  // An account made outside the admin routes comes with its role at once, so it reaches the "new account" notice.
  const second = {
    id: await w.e.auth.createUser({
      email: "admin2@example.test",
      name: "Second Admin",
      password: "Long-Enough-Passphrase-2026!",
      roles: ["system_admin"],
      provisionedBy: "admin",
    }),
  };
  // The security manager approves at gate HG-14.
  await w.e.auth.decideRoleGrant(
    await w.decider(),
    (made.json as Held).roleGrant.id,
    "approve",
    "New administrator for the agency QC Unit",
  );
  await w.e.audit.append({
    actorId: w.ids.admin,
    action: "breakglass.enable",
    resourceType: "break_glass",
    resourceId: "r1",
    outcome: "success",
    detail: { expiresAt: "2026-10-16T10:00:00.000Z" },
  });
  await w.run();
  const g = (await w.notices("privileged_role_granted")).find(
    (n) => n.subject_user_id === made.json.id,
  )!;
  assert.match(
    g.message,
    /New Admin was given a privileged role: Agency administrator/,
  );
  assert.match(
    (await w.notices("privileged_role_granted")).find(
      (n) => n.subject_user_id === second.id,
    )!.message,
    /new account for Second Admin was made with a privileged role: Agency administrator/,
  );
  assert.match(
    (await w.notices("break_glass_enabled"))[0].message,
    /switched on until 2026-10-16 10:00 UTC/,
  );
});

test("at least two people keep receiving security notices: the last ones cannot be switched off or lose the role", async () => {
  const w = await world();
  const adm = await w.actors.admin.signIn();
  // The demo has one security manager and one security auditor: switching either off would leave one.
  const r = await w.e.call(
    adm,
    "POST",
    `/api/admin/users/${w.ids.auditor}/disable`,
    { reason: "Test" },
  );
  assert.equal(r.status, 409);
  assert.equal(r.json.error, "last_watchers");
  assert.equal(
    (
      await w.e.call(adm, "POST", `/api/admin/users/${w.ids.secmgr}/roles`, {
        roles: ["qc_reviewer"],
      })
    ).status,
    409,
  );
  await w.e.db.query("UPDATE users SET provisioned_by='admin' WHERE id=$1", [
    w.ids.reviewer2,
  ]);
  const asked = await w.e.call(
    adm,
    "POST",
    `/api/admin/users/${w.ids.reviewer2}/roles`,
    { roles: ["policy_staff", "security_auditor"] },
  );
  assert.equal(asked.status, 200);
  // The auditor role is privileged, so the security manager approves it (SEC-101(c), gate HG-14).
  await w.e.auth.decideRoleGrant(
    await w.decider(),
    (asked.json as Held).roleGrant.id,
    "approve",
    "Second auditor so notices keep reaching two people",
  );
  assert.equal(
    (
      await w.e.call(adm, "POST", `/api/admin/users/${w.ids.auditor}/disable`, {
        reason: "Left",
      })
    ).status,
    200,
    "with a third person it is allowed",
  );
});

test("a role change counts only the roles that apply now: one that moves a security notice role into a waiting request is refused when too few would be left (SEC-101(c))", async () => {
  const w = await world();
  const adm = await w.actors.admin.signIn();
  // The demo has one security manager and one security auditor. Asking for policy staff and security manager would leave the auditor with policy staff only until the security manager decides.
  const r = await w.e.call(
    adm,
    "POST",
    `/api/admin/users/${w.ids.auditor}/roles`,
    { roles: ["policy_staff", "security_manager"] },
  );
  assert.equal(r.status, 409);
  assert.equal((r.json as { error: string }).error, "last_watchers");
  const deny = await w.e.db.query<{ detail: string }>(
    "SELECT detail FROM audit_log WHERE action='user.change' AND outcome='deny' AND resource_id=$1",
    [w.ids.auditor],
  );
  assert.equal(deny.rows.length, 1);
  const roles = await w.e.db.query<{ role_id: string }>(
    "SELECT role_id FROM user_roles WHERE user_id=$1",
    [w.ids.auditor],
  );
  assert.deepEqual(
    roles.rows.map((x) => x.role_id),
    ["security_auditor"],
  );
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM role_grant_requests",
      )
    ).rows[0].n,
    0,
  );
});

test("an account keeps its roles while the only role asked for is privileged and waits; a kept role that does not fit with it does not block the request, because approval replaces the roles (SEC-101(c), walkthrough F5)", async () => {
  const w = await world();
  const adm = await w.actors.admin.signIn();
  const roleRows = async (id: string) =>
    (
      await w.e.db.query<{ role_id: string }>(
        "SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id",
        [id],
      )
    ).rows.map((x) => x.role_id);
  const policy = w.actors.policy.id;
  const before = await roleRows(policy);
  const r = await w.e.call(adm, "POST", `/api/admin/users/${policy}/roles`, {
    roles: ["system_admin"],
  });
  assert.equal(r.status, 200);
  assert.deepEqual((r.json as Held).roleGrant.roles, ["system_admin"]);
  assert.deepEqual(await roleRows(policy), before, "no empty role list");
  // The auditor keeps the auditor role while security manager waits. The two are kept apart, but approval replaces the roles, so the request is accepted.
  const moved = await w.e.call(
    adm,
    "POST",
    `/api/admin/users/${w.ids.auditor}/roles`,
    { roles: ["security_manager"] },
  );
  assert.equal(moved.status, 200, JSON.stringify(moved.json));
  assert.deepEqual((moved.json as Held).roleGrant.roles, ["security_manager"]);
  assert.deepEqual(await roleRows(w.ids.auditor), ["security_auditor"]);
});

test("removing access in a review needs a fresh second-factor check", async () => {
  const w = await world();
  await w.run();
  const priv = (
    await w.e.db.query<{ id: string }>(
      "SELECT id FROM access_reviews WHERE scope='privileged'",
    )
  ).rows[0].id;
  const sm = await w.actors.secmgr.signIn();
  await w.e.db.query(
    "UPDATE sessions SET mfa_at = now() - interval '1 hour' WHERE user_id=$1",
    [w.ids.secmgr],
  );
  const r = await w.e.call(
    sm,
    "POST",
    `/api/access-reviews/${priv}/accounts/${w.ids.admin}`,
    { decision: "remove" },
  );
  assert.equal(r.status, 401);
  assert.equal(r.json.error, "step_up_required");
  assert.equal(await w.status(w.ids.admin), "active");
  assert.equal(
    (
      await w.e.call(
        sm,
        "POST",
        `/api/access-reviews/${priv}/accounts/${w.ids.admin}`,
        { decision: "keep" },
      )
    ).status,
    200,
    "keep needs no fresh check",
  );
});

test("service keys unused for 90 days are revoked and the security manager is told", async () => {
  const w = await world();
  const service = await createTestActor(w.e, {
    name: "Test extraction service",
    kind: "service",
    roles: ["service_adapter"],
  });
  const svc = (
    await w.e.db.query<{ id: string }>(
      "SELECT id FROM users WHERE kind='service' LIMIT 1",
    )
  ).rows[0]?.id;
  assert.equal(svc, service.id, "the fixture created the expected service");
  const key = await w.e.auth.createApiKey(svc, "extract adapter", w.ids.admin);
  assert.ok(await w.e.auth.principalFromApiKey(key));
  await w.e.db.query(
    "UPDATE api_keys SET last_used_at=now() - interval '91 days', created_at=now() - interval '200 days' WHERE user_id=$1",
    [svc],
  );
  await w.run();
  assert.equal(await w.e.auth.principalFromApiKey(key), null);
  assert.match(
    (await w.notices("key_revoked"))[0].message,
    /extract adapter.*not used for 91 days/,
  );
});

test("the security manager can see whether the automatic account checks ran: off before the first run, on after it (walkthrough F10)", async () => {
  const w = await world();
  const sm = await w.actors.secmgr.signIn();
  const watch = async () =>
    (
      (await w.e.call(sm, "GET", "/api/ops/status")).json as {
        accountWatch: { running: boolean; status: string };
      }
    ).accountWatch;
  assert.deepEqual(await watch(), { running: false, status: "has never run" });
  await w.run();
  assert.equal((await watch()).running, true);
});
