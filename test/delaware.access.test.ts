// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's account and security rules: disabling an account needs a reason and ends its sessions, the access report matches the user table, role changes are logged, a privileged role given by hand waits for the role of gate HG-14 (security manager), who holds no user:admin, is neither the requester nor the person and has a fresh second factor, approval is refused when the account's roles changed since the request, a turned-off account with a privileged role turns back on only through an approved request, break-glass needs two other people and approvals or a close at the same moment take turns, security events leave without case content, and a masked test copy has no real names.
 * @module delaware.access.test
 * @see DE-6.6; DE-6.9; DE-7.4; DE-7.7; DE-8.3
 * @remarks
 * Data handled: synthetic test data only; checks that security events omit case content and that the masked copy has no real names, case numbers or addresses.
 * Access: enforced by the application under test; the tests run as administrator and supervisor roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { apiEnv, enrollPasskey } from "./support.js";
import { randomPassword } from "./actor_fixture.js";
import {
  createTestActor,
  createTestActors,
  type TestActor,
} from "./actor_fixture.js";
import { startSecurityExport } from "../server/audit/siem.js";
import { roleName, type AgencyConfig } from "../server/config.js";
import { Provisioning } from "../server/auth/provisioning.js";
import { createFirstAccount } from "../scripts/create_admin.js";

interface AdminUser {
  id: string;
  email: string;
  roles: string[];
  status: string;
  display_name: string;
}
interface AccessRow {
  id: string;
  roles: string;
  status: string;
}
const BG = "breakglass@demo.example";
const BG_PASSWORD = randomBytes(24).toString("base64url");
const testPassword = () => randomPassword("test.user@example.test");
const withBG = (c: AgencyConfig) => {
  c.breakGlass = { email: BG, maxHours: 4 };
};

test("disabling an account ends its sessions at once and is logged; you cannot disable yourself", async () => {
  const w = await twoAdmins();
  const e = w.e;
  const admin = w.actors.admin.signIn();
  const rev = w.actors.reviewer1.signIn();
  const [adminJar, reviewerJar] = await Promise.all([admin, rev]);
  assert.equal(
    (await e.call(reviewerJar, "GET", "/api/auth/me")).json.authenticated,
    true,
  );
  const users = (await e.call(adminJar, "GET", "/api/admin/users"))
    .json as AdminUser[];
  const target = users.find((u) => u.email === "reviewer1@demo.example")!;
  const self = users.find((u) => u.email === "admin@demo.example")!;
  assert.equal(
    (await e.call(adminJar, "POST", `/api/admin/users/${self.id}/disable`))
      .status,
    400,
  );
  assert.equal(
    (await e.call(reviewerJar, "POST", `/api/admin/users/${target.id}/disable`))
      .status,
    403,
    "a reviewer cannot disable accounts",
  );
  assert.equal(
    (
      await e.call(adminJar, "POST", `/api/admin/users/${target.id}/disable`, {
        reason: "left the unit",
      })
    ).status,
    200,
  );
  assert.equal(
    (await e.call(reviewerJar, "GET", "/api/auth/me")).json.authenticated,
    false,
    "the signed-in reviewer is signed out on the very next request",
  );
  const again = await e.call({}, "POST", "/api/auth/login", {
    email: "reviewer1@demo.example",
    password: "anything",
  });
  assert.notEqual(again.status, 200);
  const rows = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action='user.disable'",
    )
  ).rows;
  assert.equal(rows.length, 1);
});

test("access report lists exactly the users and roles in the system; a role change shows in it and in the audit trail", async () => {
  const w = await twoAdmins();
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const aud = await w.actors.auditor.signIn();
  const users = (await e.call(admin, "GET", "/api/admin/users"))
    .json as AdminUser[];
  const rep1 = (await e.call(aud, "GET", "/api/reports/access"))
    .json as AccessRow[];
  assert.equal(rep1.length, users.length);
  for (const u of users) {
    const r = rep1.find((x) => x.id === u.id);
    assert.ok(r, u.email);
    assert.deepEqual(
      r.roles.split(", ").filter(Boolean).sort(),
      [...u.roles].sort(),
    );
    assert.equal(r.status, u.status);
  }
  assert.equal(
    (
      await e.call(
        await w.actors.reviewer2.signIn(),
        "GET",
        "/api/reports/access",
      )
    ).status,
    403,
  );
  const t = users.find((u) => u.email === "reviewer2@demo.example")!;
  const bad = await e.call(admin, "POST", `/api/admin/users/${t.id}/roles`, {
    roles: ["qc_reviewer", "security_auditor"],
  });
  assert.equal(bad.status, 400, "incompatible duties are refused");
  assert.match(
    (
      (await e.call(aud, "GET", "/api/reports/access")).json as AccessRow[]
    ).find((x) => x.id === t.id)!.roles,
    /^qc_reviewer$/,
  );
  const sess = await w.actors.reviewer2.signIn();
  assert.equal(
    (
      await e.call(admin, "POST", `/api/admin/users/${t.id}/roles`, {
        roles: ["policy_staff"],
      })
    ).status,
    200,
  );
  assert.equal(
    (await e.call(sess, "GET", "/api/auth/me")).json.authenticated,
    false,
    "a role change forces sign-in again",
  );
  const rep2 = (await e.call(aud, "GET", "/api/reports/access"))
    .json as AccessRow[];
  assert.match(rep2.find((x) => x.id === t.id)!.roles, /^policy_staff$/);
  const logged = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action='user.roles'",
    )
  ).rows;
  assert.equal(
    logged.length,
    2,
    "the refused and the successful change are both in the audit trail",
  );
  const shown = await e.call(admin, "GET", "/api/admin/role-changes");
  assert.equal(shown.status, 200);
  assert.deepEqual(
    (
      shown.json as {
        account: string;
        added: string[];
        removed: string[];
      }[]
    ).map(({ account, added, removed }) => ({ account, added, removed })),
    [
      {
        account: t.display_name,
        added: ["policy_staff"],
        removed: ["qc_reviewer"],
      },
    ],
    "an administrator sees the change that was made, and the refused one is left out",
  );
  assert.equal(
    (await e.call(aud, "GET", "/api/admin/role-changes")).status,
    403,
    "the list is for administrators",
  );
});

test("break-glass: not configured means refused", async () => {
  const w = await twoAdmins();
  const off = w.e;
  assert.equal(
    (
      await off.call(
        await w.actors.admin.signIn(),
        "POST",
        "/api/break-glass/requests",
        { reason: "systems are down and nobody can sign in" },
      )
    ).status,
    503,
  );
});

test("break-glass: needs two other people to enable; time-limited; closing turns it off; all logged", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  assert.equal(
    (await e.call(admin, "GET", "/api/break-glass/state")).json.accountExists,
    false,
    "no account before set-up",
  );
  const { statusOf } = await provisionBreakGlass(e, admin);
  assert.deepEqual(
    (await e.call(admin, "GET", "/api/break-glass/state")).json,
    { configured: true, accountExists: true, maxHours: 4 },
    "set-up state shows the account and its time limit",
  );
  assert.equal(await statusOf(), "disabled", "created disabled");
  const rq = await e.call(admin, "POST", "/api/break-glass/requests", {
    reason: REQUEST_REASON,
  });
  assert.equal(rq.status, 200);
  const id = (rq.json as { id: string }).id;
  await assertTwoOtherApprovers(e, id, statusOf);
  await e.db.query(
    "UPDATE break_glass_requests SET expires_at = now() - interval '1 minute' WHERE id=$1",
    [id],
  );
  await e.bg.sweep();
  assert.equal(await statusOf(), "disabled", "turned off when the time is up");
  const rq2 = await e.call(admin, "POST", "/api/break-glass/requests", {
    reason: "second outage, again nobody can sign in",
  });
  assert.equal(rq2.status, 200, "a new request after the expiry");
  await e.call(admin, "POST", `/api/break-glass/requests/${rq2.json.id}/close`);
  const acts = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE resource_type='break_glass' OR action LIKE 'breakglass.%'",
    )
  ).rows.map((r) => r.action);
  for (const a of BG_ACTIONS) assert.ok(acts.includes(a), a);
});

/** The audit actions one break-glass cycle writes. */
const BG_ACTIONS = [
  "breakglass.provision",
  "breakglass.request",
  "breakglass.approve",
  "breakglass.enable",
  "breakglass.expire",
  "breakglass.close",
];

/** The requester, an approver twice and the auditor are refused; a second, different approver turns the account on for the configured hours. */
async function assertTwoOtherApprovers(
  e: Env,
  id: string,
  statusOf: () => Promise<string>,
) {
  const approve = async (actor: TestActor) =>
    e.call(
      await actor.signIn(),
      "POST",
      `/api/break-glass/requests/${id}/approve`,
      { reason: APPROVE_REASON },
    );
  assert.equal(
    (await approve(e.actors.admin)).status,
    403,
    "requester cannot approve",
  );
  assert.equal((await approve(e.actors.director)).json.enabled, false);
  assert.equal(await statusOf(), "disabled", "one approval is not enough");
  for (const [who, code, why] of [
    [e.actors.director, 409, "the same person cannot approve twice"],
    [
      e.actors.auditor,
      403,
      "the independent auditor never approves what it audits",
    ],
  ] as const)
    assert.equal((await approve(who)).status, code, why);
  const a2 = await approve(e.actors.securityManager);
  assert.equal(a2.json.enabled, true);
  assert.equal(await statusOf(), "active");
  const hrs = (Date.parse(a2.json.expiresAt) - Date.now()) / 3_600_000;
  const max = e.cfg.breakGlass!.maxHours;
  assert.ok(
    hrs > max - 0.1 && hrs <= max + 0.01,
    "limited to the configured hours",
  );
}

interface TestActors {
  admin: TestActor;
  admin2: TestActor;
  securityManager: TestActor;
  director: TestActor;
  auditor: TestActor;
  reviewer1: TestActor;
  reviewer2: TestActor;
  policy: TestActor;
}
type Env = Awaited<ReturnType<typeof apiEnv>> & { actors: TestActors };
type Jar = Awaited<ReturnType<Env["signin"]>>;
const REQUEST_REASON = "identity provider outage, no one can sign in";
const APPROVE_REASON = "Confirmed the outage with the help desk";

/** Creates the break-glass account (turned off) and returns its id and a reader for its status. */
async function provisionBreakGlass(e: Env, admin: Jar) {
  const made = await e.call(admin, "POST", "/api/break-glass/provision", {
    password: BG_PASSWORD,
  });
  assert.equal(made.status, 200);
  const id = (made.json as { id: string }).id;
  const statusOf = async () =>
    (
      await e.db.query<{ status: string }>(
        "SELECT status FROM users WHERE id=$1",
        [id],
      )
    ).rows[0].status;
  return { id, statusOf };
}

/** Turns the account on the only way there is: a request and two other approvers. Returns the request id. */
async function turnOnBreakGlass(e: Env, admin: Jar): Promise<string> {
  const rq = await e.call(admin, "POST", "/api/break-glass/requests", {
    reason: REQUEST_REASON,
  });
  const rqId = (rq.json as { id: string }).id;
  for (const who of [e.actors.director, e.actors.securityManager])
    await e.call(
      await who.signIn(),
      "POST",
      `/api/break-glass/requests/${rqId}/approve`,
      { reason: APPROVE_REASON },
    );
  return rqId;
}

/** The success rows written for the break-glass close action, with their resource id and reason. */
async function closeRows(e: Env) {
  return (
    await e.db.query<{ resource_id: string | null; detail: string }>(
      "SELECT resource_id, detail FROM audit_log WHERE action='breakglass.close' AND outcome='success' ORDER BY seq",
    )
  ).rows.map((r) => ({
    id: r.resource_id,
    reason: (JSON.parse(r.detail) as { reason?: string }).reason,
  }));
}

/** The enable, roles and sign-in reset routes each refuse the account with 403 and a deny row, and change nothing. */
async function assertAdminRoutesRefuse(e: Env, admin: Jar, id: string) {
  const sm = await e.actors.securityManager.signIn();
  const tries = [
    { who: admin, path: "enable", body: { reason: "maintenance" } },
    { who: admin, path: "roles", body: { roles: ["qc_director"] } },
    {
      who: sm,
      path: "reset-sign-in",
      body: { reason: "lost the emergency key" },
    },
  ];
  for (const { who, path, body } of tries) {
    const r = await e.call(who, "POST", `/api/admin/users/${id}/${path}`, body);
    assert.equal(r.status, 403, path);
    assert.equal(
      (r.json as { error?: string }).error,
      "break_glass_account",
      path,
    );
  }
  const roles = (
    await e.db.query<{ role_id: string }>(
      "SELECT role_id FROM user_roles WHERE user_id=$1",
      [id],
    )
  ).rows.map((r) => r.role_id);
  assert.deepEqual(roles, ["system_admin"], "roles unchanged");
  const denies = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE resource_id=$1 AND outcome='deny' ORDER BY seq",
      [id],
    )
  ).rows.map((r) => r.action);
  assert.deepEqual(denies, ["user.enable", "user.roles", "auth.mfa.reset"]);
}

/** Another account is still turned off and on by an administrator. */
async function assertOtherAccountsTurnOffAndOn(e: Env, admin: Jar) {
  const users = (await e.call(admin, "GET", "/api/admin/users"))
    .json as AdminUser[];
  const rev = users.find((u) => u.email === "reviewer2@demo.example")!;
  for (const [path, reason] of [
    ["disable", "on leave"],
    ["enable", "back from leave"],
  ])
    assert.equal(
      (
        await e.call(admin, "POST", `/api/admin/users/${rev.id}/${path}`, {
          reason,
        })
      ).status,
      200,
      path,
    );
}

test("the admin routes cannot turn the break-glass account on, change its roles or reset its sign-in; turning it off ends its use at once; each step is logged (F2, CWE-863; NIST 800-53 AC-2(3), AC-14)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const { id, statusOf } = await provisionBreakGlass(e, admin);
  await assertAdminRoutesRefuse(e, admin, id);
  assert.equal(await statusOf(), "disabled", "still turned off");
  const rqId = await turnOnBreakGlass(e, admin);
  assert.equal(await statusOf(), "active");
  // Emergency stop: one administrator turns it off from the account list, with no approvers.
  const off = await e.call(admin, "POST", `/api/admin/users/${id}/disable`, {
    reason: "outage over",
  });
  assert.equal(off.status, 200, JSON.stringify(off.json));
  assert.equal(await statusOf(), "disabled", "turned off at once");
  const req = await e.db.query<{ status: string }>(
    "SELECT status FROM break_glass_requests WHERE id=$1",
    [rqId],
  );
  assert.equal(req.rows[0].status, "closed", "its use has ended");
  assert.deepEqual(await closeRows(e), [{ id: rqId, reason: "outage over" }]);
  await assertOtherAccountsTurnOffAndOn(e, admin);
});

test("turning an account off needs a reason, and the message says what to enter; a stop with no open request names the account (PR #89 second review, item 1; NIST 800-53 AC-2, AU-3)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const { id, statusOf } = await provisionBreakGlass(e, admin);
  await turnOnBreakGlass(e, admin);
  for (const body of [undefined, {}, { reason: " x " }]) {
    const r = await e.call(
      admin,
      "POST",
      `/api/admin/users/${id}/disable`,
      body,
    );
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.match(
      (r.json as { message: string }).message,
      /Enter why you are turning off this account, in 3 to 500 characters\./,
    );
  }
  assert.equal(await statusOf(), "active", "no reason, no change");
  assert.deepEqual(await closeRows(e), []);
  // The request is over; a second stop has no request to name, so its row names the account.
  const say = async (reason: string) =>
    (await e.call(admin, "POST", `/api/admin/users/${id}/disable`, { reason }))
      .status;
  assert.equal(await say("outage over"), 200);
  assert.equal(await say("checking it stays off"), 200);
  assert.deepEqual((await closeRows(e)).at(-1), {
    id,
    reason: "checking it stays off",
  });
});

test("a break-glass stop changes the account, its request, its sessions and the log together, or none of them (PR #89 second review, item 1; third review, item 4)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const { statusOf, id } = await provisionBreakGlass(e, admin);
  const rqId = await turnOnBreakGlass(e, admin);
  const signedIn = await e.call({}, "POST", "/api/auth/login", {
    email: BG,
    password: BG_PASSWORD,
  });
  assert.equal(signedIn.status, 200, JSON.stringify(signedIn.json));
  const openSessions = async () =>
    (
      await e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
        [id],
      )
    ).rows[0].n;
  const before = await openSessions();
  assert.ok(before > 0, "the account has a session to keep");
  // Make the audit write fail inside the stop, after the account, request and session rows have changed.
  // The embedded file database is reused by the next test, so the trigger is dropped in finally, while the
  // database is still open: the shared afterEach (test/support.ts) closes a Postgres copy before t.after runs.
  await e.db.exec(`
    CREATE FUNCTION test_refuse_close() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.action = 'breakglass.close' THEN RAISE EXCEPTION 'test: audit write failed'; END IF; RETURN NEW; END $$;
    CREATE TRIGGER test_refuse_close BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION test_refuse_close();`);
  try {
    const off = await e.call(admin, "POST", `/api/admin/users/${id}/disable`, {
      reason: "outage over",
    });
    assert.equal(off.status, 500);
    assert.equal(await statusOf(), "active", "the account is unchanged");
    assert.equal(await openSessions(), before, "its sessions are unchanged");
    const req = await e.db.query<{ status: string }>(
      "SELECT status FROM break_glass_requests WHERE id=$1",
      [rqId],
    );
    assert.equal(req.rows[0].status, "enabled", "the request is unchanged");
  } finally {
    await e.db.exec(
      "DROP TRIGGER IF EXISTS test_refuse_close ON audit_log; DROP FUNCTION IF EXISTS test_refuse_close();",
    );
  }
});

/** The requester and the two approvers, as the break-glass service sees them, and a reader for a request's status and approvers. */
function bgPeople(e: Env) {
  const request = async (id: string) => {
    const r = (
      await e.db.query<{ status: string; approvals: string }>(
        "SELECT status, approvals FROM break_glass_requests WHERE id=$1",
        [id],
      )
    ).rows[0];
    const by = (JSON.parse(r.approvals) as { by: string }[]).map((a) => a.by);
    return { status: r.status, approvers: by.sort() };
  };
  return {
    asker: e.actors.admin.principal,
    approvers: [
      e.actors.director.principal,
      e.actors.securityManager.principal,
    ],
    request,
  };
}

/** A refusal from a request that changed first: 409, and the message says to refresh the list. */
/** A role's settings, read through a Map so a variable key never reaches Object.prototype. */
const roleDef = (c: AgencyConfig, r: string) =>
  new Map(Object.entries(c.roles)).get(r)!;

const refusedCleanly = (r: PromiseSettledResult<unknown>) => {
  assert.equal(r.status, "rejected");
  const err = r.reason as {
    status: number;
    message: string;
  };
  assert.equal(err.status, 409, err.message);
  assert.match(err.message, /Refresh the request list/);
};

test("a close at the same moment as the second approval always leaves the account off and the request ended (PR #89 third review, item 1)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const { statusOf } = await provisionBreakGlass(
    e,
    await w.actors.admin.signIn(),
  );
  const { asker, approvers, request } = bgPeople(e);
  const [first, second] = approvers;
  for (const closeFirst of [false, true]) {
    const { id } = await e.bg.request(asker, REQUEST_REASON);
    await e.bg.approve(first, id, APPROVE_REASON);
    const steps = [
      () => e.bg.approve(second, id, APPROVE_REASON),
      () => e.bg.close(first, id),
    ];
    if (closeFirst) steps.reverse();
    const [a, b] = await Promise.allSettled(steps.map((f) => f()));
    const [approved, closed] = closeFirst ? [b, a] : [a, b];
    assert.equal(closed.status, "fulfilled", String(closeFirst));
    assert.equal(await statusOf(), "disabled", "the account ends off");
    const { status } = await request(id);
    if (approved.status === "fulfilled") assert.equal(status, "closed");
    else {
      refusedCleanly(approved);
      assert.equal(status, "cancelled");
    }
  }
});

test("two first approvals at the same moment both count, so the account turns on (PR #89 third review, item 1)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const { statusOf } = await provisionBreakGlass(
    e,
    await w.actors.admin.signIn(),
  );
  const { asker, approvers, request } = bgPeople(e);
  const { id } = await e.bg.request(asker, REQUEST_REASON);
  const both = await Promise.allSettled(
    approvers.map((p) => e.bg.approve(p, id, APPROVE_REASON)),
  );
  assert.deepEqual(
    both.map((r) => r.status),
    ["fulfilled", "fulfilled"],
  );
  assert.deepEqual(await request(id), {
    status: "enabled",
    approvers: approvers.map((p) => p.id).sort(),
  });
  assert.equal(await statusOf(), "active");
});

test("account messages say what to do next, in positive words (docs/COPY_STANDARD.md, Errors)", async () => {
  const w = await twoAdmins();
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const rev = await w.actors.reviewer1.signIn();
  const adminId = (
    await e.db.query<{ id: string }>("SELECT id FROM users WHERE email=$1", [
      w.actors.admin.email,
    ])
  ).rows[0].id;
  const said = async (
    who: typeof admin,
    path: string,
    body?: object,
  ): Promise<string> =>
    ((await e.call(who, "POST", path, body)).json as { message: string })
      .message;
  const messages = [
    await said(admin, `/api/admin/users/${adminId}/disable`),
    await said(admin, `/api/admin/users/${adminId}/enable`, { reason: "back" }),
    await said(admin, "/api/admin/users/no-such-id/disable", {
      reason: "left",
    }),
    await said(admin, "/api/admin/users/no-such-id/api-key"),
    await said(rev, `/api/admin/users/${adminId}/disable`),
  ];
  assert.match(messages[0], /^Ask another administrator to turn off/);
  assert.match(messages[1], /^Ask another administrator to turn your account/);
  assert.match(messages[2], /Refresh the account list and try again\.$/);
  assert.match(messages[3], /^Choose a service account\./);
  assert.match(messages[4], /Ask one to make this change\.$/);
  for (const m of messages) assert.doesNotMatch(m, /cannot|not found/i, m);
});

test("security events, including privileged role requests and break-glass use, go to the collector without case content; a collector outage loses nothing", async () => {
  const e = await apiEnv();
  const seen: string[] = [];
  let up = false;
  const fetchFn = ((_u: string, init?: RequestInit) => {
    if (!up) return Promise.resolve({ ok: false, status: 503 });
    seen.push(init!.body as string);
    return Promise.resolve({ ok: true, status: 200 });
  }) as unknown as typeof fetch;
  await assert.rejects(
    () =>
      new Promise((resolve) => {
        resolve(
          startSecurityExport(e.audit, {
            url: "http://insecure.example",
            fetchFn,
            outboundHosts: ["insecure.example"],
          }),
        );
      }),
    /https/,
  );
  const stop = startSecurityExport(e.audit, {
    url: "https://collector.example/in",
    intervalMs: 20,
    fetchFn,
    outboundHosts: ["collector.example"],
  });
  await e.audit.append({
    actorId: null,
    action: "auth.login",
    resourceType: "user",
    outcome: "failure",
    detail: { clientName: "Maria Secret", amount: 999 },
  });
  await e.audit.append({
    actorId: null,
    action: "case.view",
    resourceType: "case",
    outcome: "success",
    detail: { x: 1 },
  });
  // Privileged role requests and the break-glass account, refusals too, are security events (NIST 800-53 AU-6, AC-2(12)).
  for (const [action, outcome] of [
    ["role_grant.request", "success"],
    ["role_grant.decide", "deny"],
    ["breakglass.enable", "success"],
  ] as const)
    await e.audit.append({
      actorId: null,
      action,
      resourceType: "user",
      outcome,
      detail: { reason: "Secret reason text" },
    });
  await new Promise((r) => setTimeout(r, 120));
  assert.equal(seen.length, 0, "collector down: nothing delivered yet");
  up = true;
  // Wait for the retry to deliver all three events instead of sleeping a fixed time, which fails on a busy machine.
  const deadline = Date.now() + 5000;
  while (!seen.join("\n").includes('"breakglass.enable"')) {
    assert.ok(Date.now() < deadline, "the collector received the events");
    await new Promise((r) => setTimeout(r, 10));
  }
  stop();
  const all = seen.join("\n");
  assert.match(all, /auth\.login/);
  for (const action of [
    "role_grant.request",
    "role_grant.decide",
    "breakglass.enable",
  ])
    assert.ok(all.includes(`"${action}"`), action);
  assert.doesNotMatch(all, /Secret reason text/);
  // Look for the detail's name and field, not the bare number: a timestamp such as 13:46:05.999Z also holds 999.
  assert.doesNotMatch(all, /Maria Secret|"amount"/, "detail never leaves");
  assert.doesNotMatch(
    all,
    /case\.view/,
    "ordinary reads are not security events",
  );
});

// ---------- SEC-101(c): a privileged role given by hand waits for the security manager (gate HG-14) (NIST 800-53 AC-2, AC-5) ----------

/** The admin routes' replies these tests read. */
interface Reply {
  id: string;
  roleGrant?: { id: string; roles: string[] };
  ok?: boolean;
  roles?: string[];
  status?: string;
  error?: string;
  message: string;
  authenticated?: boolean;
}
/** The detail of a role_grant or user.create audit row. */
interface GrantDetail {
  status?: string;
  request?: string;
  roles?: string[];
  decision?: string;
  reason?: string;
}
interface RoleGrantRow {
  id: string;
  userId: string;
  roles: string[];
  requestedBy: string;
}
/** A role request id that is a valid UUID but names no request. */
const NO_REQUEST = "00000000-0000-4000-8000-0000000000ff";
/** Explicit agency accounts for the role-grant and account-security tests, with helpers to read requests and audit rows. */
async function twoAdmins(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv(mut);
  // The administrator role comes from the settings: the privileged role that holds user:admin.
  const adminRole = e.cfg.accountManagement.privilegedRoles.find((r) =>
    roleDef(e.cfg, r).permissions.includes("user:admin"),
  )!;
  // The decider's role comes from the settings: the required role of gate HG-14.
  const deciderRole = e.auth.policy.gate("HG-14").requiredRole;
  const actors = await createTestActors(e, {
    admin: {
      email: "admin@demo.example",
      name: "Test administrator",
      roles: [adminRole],
    },
    admin2: {
      email: "admin2@demo.example",
      name: "Second test administrator",
      roles: [adminRole],
    },
    securityManager: {
      email: "securitymgr@demo.example",
      name: "Test security manager",
      roles: [deciderRole],
    },
    director: {
      email: "director@demo.example",
      name: "Test QC director",
      roles: ["qc_director"],
    },
    auditor: {
      email: "auditor@demo.example",
      name: "Test security auditor",
      roles: ["security_auditor"],
    },
    reviewer1: {
      email: "reviewer1@demo.example",
      name: "Test QC reviewer one",
      roles: ["qc_reviewer"],
    },
    reviewer2: {
      email: "reviewer2@demo.example",
      name: "Test QC reviewer two",
      roles: ["qc_reviewer"],
    },
    policy: {
      email: "policy@demo.example",
      name: "Test policy staff",
      roles: ["policy_staff"],
    },
  });
  const testEnv: Env = { ...e, actors };
  const admin = await actors.admin.signIn();
  const admin2 = await actors.admin2.signIn();
  const smEmail = actors.securityManager.email;
  const sm = await actors.securityManager.signIn();
  const idOf = async (email: string) =>
    (
      await e.db.query<{ id: string }>("SELECT id FROM users WHERE email=$1", [
        email,
      ])
    ).rows[0].id;
  const rolesOf = async (id: string) =>
    (
      await e.db.query<{ role_id: string }>(
        "SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id",
        [id],
      )
    ).rows.map((r) => r.role_id);
  const grantRows = async (id: string) =>
    (
      await e.db.query<{
        status: string;
        decided_by: string | null;
        reason: string | null;
        roles: string;
        roles_at_request: string | null;
      }>(
        "SELECT status, decided_by, reason, roles, roles_at_request FROM role_grant_requests WHERE id=$1",
        [id],
      )
    ).rows;
  const audits = async (action: string, outcome?: string) =>
    (
      await e.db.query<{
        actor_id: string;
        resource_id: string;
        detail: string;
      }>(
        "SELECT actor_id, resource_id, detail FROM audit_log WHERE action=$1 AND ($2::text IS NULL OR outcome=$2) ORDER BY seq",
        [action, outcome ?? null],
      )
    ).rows.map((r) => ({ ...r, detail: JSON.parse(r.detail) as GrantDetail }));
  const send = async (
    who: typeof admin,
    method: string,
    url: string,
    body?: object,
  ) => {
    const r = await e.call(who, method, url, body);
    return { status: r.status, json: r.json as Reply };
  };
  const grants = async (who: typeof admin) => {
    const r = await e.call(who, "GET", "/api/admin/role-grants");
    return { status: r.status, json: r.json as RoleGrantRow[] };
  };
  const decide = (who: typeof admin, id: string, body?: object) =>
    send(who, "POST", `/api/admin/role-grants/${id}/decide`, body);
  /** Writes a request straight to the table, as it would stand after other changes. */
  const insert = async (
    id: string,
    userId: string,
    roles: string[],
    requestedBy: string,
  ) =>
    e.db.query(
      "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, requested_by, roles_at_request) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        id,
        e.cfg.agencyId,
        userId,
        // A request keeps the full role set the account gets on approval.
        JSON.stringify([...new Set([...(await rolesOf(userId)), ...roles])]),
        requestedBy,
        JSON.stringify(await rolesOf(userId)),
      ],
    );
  return {
    e: testEnv,
    adminRole,
    deciderRole,
    admin,
    admin2,
    sm,
    smEmail,
    smId: actors.securityManager.id,
    insert,
    adminId: actors.admin.id,
    admin2Id: actors.admin2.id,
    actors,
    idOf,
    rolesOf,
    grantRows,
    audits,
    send,
    grants,
    decide,
  };
}

test("an administrator who makes an account with a privileged role gets the account without it and one request for the security manager (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "newadmin@demo.example",
    name: "New Admin",
    password: "Long-Enough-Passphrase-2026!",
    roles: [w.adminRole],
  });
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(made.json.id), [], "no role applies yet");
  const list = await w.grants(w.admin2);
  assert.equal(list.status, 200);
  const pending = list.json;
  assert.equal(pending.length, 1);
  assert.equal(pending[0].id, made.json.roleGrant!.id);
  assert.equal(pending[0].userId, made.json.id);
  assert.equal(pending[0].requestedBy, w.adminId);
  assert.deepEqual(pending[0].roles, [w.adminRole]);
  assert.equal(
    (await w.grants(await w.actors.reviewer1.signIn())).status,
    403,
    "only administrators and the decider see role requests",
  );
  const asked = await w.audits("role_grant.request");
  assert.equal(asked.length, 1);
  assert.equal(asked[0].actor_id, w.adminId);
  assert.equal(asked[0].resource_id, made.json.id);
  assert.deepEqual(asked[0].detail.roles, [w.adminRole]);
  const created = await w.audits("user.create");
  assert.deepEqual(created.at(-1)!.detail.roles, []);
  assert.equal((await w.e.audit.verify()).ok, true);
});

test("only the role of gate HG-14 decides: an administrator, the QC director and a decider who also holds user:admin are refused; a request the decider sent is refused; a stale second factor is refused; each refusal is logged (SEC-101(c), gate HG-14, NIST 800-53 AC-5)", async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "newadmin@demo.example",
    name: "New Admin",
    password: "Long-Enough-Passphrase-2026!",
    roles: [w.adminRole],
  });
  const gid = made.json.roleGrant!.id;
  const body = { decision: "approve", reason: "I need a second account" };
  // The administrator who asked, another administrator, and a person with neither role.
  for (const who of [w.admin, w.admin2, await w.actors.director.signIn()]) {
    const r = await w.decide(who, gid, body);
    assert.equal(r.status, 403);
    assert.equal(r.json.error, "forbidden");
    assert.ok(
      r.json.message.startsWith(
        `Only ${w.e.auth.deciderWords()} decides role requests.`,
      ),
    );
  }
  // A body with no reason from someone who may not decide still hears "not yours to decide" first.
  assert.equal((await w.decide(w.admin, gid, {})).status, 403);
  // Someone with the decider's role and user:admin together: whoever can send a request must not decide one.
  const both = await w.e.auth.principalOf(w.smId, 2, new Date());
  both.roles.push(w.adminRole);
  await assert.rejects(
    () => w.e.auth.decideRoleGrant(both, gid, "approve", "Looks right"),
    (e: { code?: string; status?: number }) =>
      e.code === "forbidden" && e.status === 403,
  );
  // A request the decider sent (written straight to the table; the routes only let administrators send one).
  const own = "00000000-0000-4000-8000-000000000002";
  await w.insert(
    own,
    await w.idOf("policy@demo.example"),
    [w.adminRole],
    w.smId,
  );
  const mine = await w.decide(w.sm, own, body);
  assert.equal(mine.status, 403);
  assert.equal(mine.json.error, "own_request");
  assert.match(mine.json.message, /another person must decide/);
  const stale = await w.e.auth.principalOf(
    w.smId,
    2,
    new Date(Date.now() - (w.e.cfg.auth.mfa.stepUpMinutes + 1) * 60_000),
  );
  await assert.rejects(
    () => w.e.auth.decideRoleGrant(stale, gid, "approve", "Looks right"),
    (e: { code?: string; status?: number; message?: string }) =>
      e.code === "step_up_required" &&
      e.status === 401 &&
      (e.message ?? "").includes("passkey or security key"),
  );
  const denied = await w.audits("role_grant.decide", "deny");
  assert.deepEqual(
    denied.map((d) => [d.actor_id, d.detail.reason]),
    [
      [w.adminId, `requires role ${w.deciderRole}`],
      [w.admin2Id, `requires role ${w.deciderRole}`],
      [await w.idOf("director@demo.example"), `requires role ${w.deciderRole}`],
      [w.adminId, `requires role ${w.deciderRole}`],
      [w.smId, "holds user:admin"],
      [w.smId, "own request"],
      [w.smId, "step-up needed"],
    ],
  );
  assert.equal((await w.grantRows(gid))[0].status, "pending");
  assert.deepEqual(await w.rolesOf(made.json.id), []);
});

test("the person a privileged role is for cannot decide it, even as the decider; the setting lists which roles are privileged (SEC-101(c), gate HG-14)", async () => {
  // A jurisdiction may list more privileged roles; here policy staff is one.
  const w = await twoAdmins((c) => {
    c.accountManagement.privilegedRoles.push("policy_staff");
  });
  const before = await w.rolesOf(w.smId);
  const r = await w.send(w.admin, "POST", `/api/admin/users/${w.smId}/roles`, {
    roles: [...before, "policy_staff"],
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.roleGrant!.roles, ["policy_staff"]);
  assert.deepEqual(await w.rolesOf(w.smId), before);
  const self = await w.decide(w.sm, r.json.roleGrant!.id, {
    decision: "approve",
    reason: "It is for me",
  });
  assert.equal(self.status, 403);
  assert.equal(self.json.error, "self");
  const denied = await w.audits("role_grant.decide", "deny");
  assert.equal(denied.length, 1);
  assert.equal(denied[0].detail.reason, "own account");
  assert.deepEqual(await w.rolesOf(w.smId), before);
});

test("the security manager with a fresh second factor approves: the roles apply, the person's sessions end, and the request and decision are logged (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf("policy@demo.example");
  const before = await w.rolesOf(pid);
  const sess = await w.actors.policy.signIn();
  const r = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: [...before, w.adminRole],
  });
  assert.equal(r.status, 200);
  const gid = r.json.roleGrant!.id;
  assert.deepEqual(await w.rolesOf(pid), before, "current roles kept");
  assert.equal(
    (await w.send(sess, "GET", "/api/auth/me")).json.authenticated,
    true,
    "nothing changed yet, so the session stays",
  );
  const missing = await w.decide(w.sm, gid, { decision: "approve" });
  assert.equal(missing.status, 400);
  assert.match(missing.json.message, /^Enter why you are approving/);
  const ok = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Covers system administration while the team is short",
  });
  assert.equal(ok.status, 200);
  assert.deepEqual(ok.json, {
    ok: true,
    status: "approved",
    roles: [w.adminRole],
  });
  assert.deepEqual(await w.rolesOf(pid), [...before, w.adminRole].sort());
  assert.equal(
    (await w.send(sess, "GET", "/api/auth/me")).json.authenticated,
    false,
    "a role change forces sign-in again",
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, "approved");
  assert.equal(row.decided_by, w.smId);
  const logged = [
    ...(await w.audits("role_grant.request", "success")),
    ...(await w.audits("role_grant.decide", "success")),
  ].filter((a) => a.detail.request === gid);
  assert.equal(logged.length, 2);
  assert.equal(logged[1].actor_id, w.smId);
  assert.equal(logged[1].detail.decision, "approve");
  assert.match(logged[1].detail.reason ?? "", /team is short/);
  const again = await w.decide(w.sm, gid, {
    decision: "refuse",
    reason: "Changed my mind",
  });
  assert.equal(again.status, 409, "a decided request stays decided");
  assert.equal((await w.grants(w.admin2)).json.length, 0);
  assert.equal((await w.e.audit.verify()).ok, true);
});

test("the security manager refuses: the roles do not apply, and the request keeps the refusal and its reason (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "newadmin@demo.example",
    name: "New Admin",
    password: "Long-Enough-Passphrase-2026!",
    roles: [w.adminRole],
  });
  const gid = made.json.roleGrant!.id;
  const no = await w.decide(w.sm, gid, {
    decision: "refuse",
    reason: "The unit already has two administrators",
  });
  assert.equal(no.status, 200);
  assert.equal(no.json.status, "refused");
  assert.deepEqual(await w.rolesOf(made.json.id), []);
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, "refused");
  assert.equal(row.decided_by, w.smId);
  assert.equal(row.reason, "The unit already has two administrators");
  const decided = await w.audits("role_grant.decide", "success");
  assert.equal(decided.length, 1);
  assert.equal(decided[0].detail.decision, "refuse");
  assert.equal(decided[0].detail.reason, row.reason);
  // The administrator who asked is told (walkthrough F6).
  const told = (
    await w.e.db.query<{ message: string }>(
      "SELECT message FROM account_notices WHERE user_id=$1 AND kind='role_request_decided'",
      [w.adminId],
    )
  ).rows;
  assert.equal(told.length, 1);
  assert.match(told[0].message, /refused your role request for New Admin/);
});

test("a role that is not privileged applies at once when an administrator makes an account, as before (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const role = Object.keys(w.e.cfg.roles).find(
    (r) =>
      roleDef(w.e.cfg, r).kind === "human" &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      !roleDef(w.e.cfg, r).staffScoped,
  )!;
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "newstaff@demo.example",
    name: "New Staff",
    password: "Long-Enough-Passphrase-2026!",
    roles: [role],
  });
  assert.equal(made.status, 200);
  assert.equal(made.json.roleGrant, undefined);
  assert.deepEqual(await w.rolesOf(made.json.id), [role]);
  assert.equal((await w.audits("role_grant.request")).length, 0);
});

/** Asks for the administrator role for the policy staff member, keeping their role, and returns the person and the request. */
async function askAdminRoleForPolicy(w: Awaited<ReturnType<typeof twoAdmins>>) {
  const pid = await w.idOf("policy@demo.example");
  const before = await w.rolesOf(pid);
  const r = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: [...before, w.adminRole],
  });
  assert.equal(r.status, 200);
  return { pid, before, gid: r.json.roleGrant!.id };
}

test("a role that conflicts, given between the request and the approval, refuses the approval with 409 (roles changed) and a deny row; the request still waits (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, gid } = await askAdminRoleForPolicy(w);
  // Another path (here the database itself) gives a role kept apart from the administrator role.
  const kept = w.e.cfg.roleExclusions.find(([a]) => a === w.adminRole)![1];
  await w.e.db.query(
    "INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,NULL)",
    [pid, kept],
  );
  const roles = await w.rolesOf(pid);
  const r = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  // Approval replaces the roles with the set asked for, so a role given in between is caught as a changed role set.
  assert.equal(r.status, 409);
  assert.equal(r.json.error, "wrong_state");
  assert.equal((await w.grantRows(gid))[0].status, "pending");
  assert.deepEqual(await w.rolesOf(pid), roles);
  const denied = await w.audits("role_grant.decide", "deny");
  assert.deepEqual(
    denied.map((d) => [d.detail.request, d.detail.reason]),
    [[gid, "wrong_state"]],
  );
});

test("Change role replaces the role: a privileged role that conflicts with the old one is accepted, the old role stays while it waits, and approval leaves only the new role (walkthrough F5)", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf("policy@demo.example");
  const priv = w.e.cfg.accountManagement.privilegedRoles;
  // A role that is not privileged and a privileged one that one person may not hold together, both from the settings.
  const [from, to] = w.e.cfg.roleExclusions
    .map(([a, b]) => (priv.includes(a) ? [b, a] : [a, b]))
    .find(
      ([a, b]) =>
        !priv.includes(a) &&
        priv.includes(b) &&
        roleDef(w.e.cfg, a).kind === "human" &&
        !roleDef(w.e.cfg, a).staffScoped &&
        roleDef(w.e.cfg, b).kind === "human",
    )!;
  assert.equal(
    (
      await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
        roles: [from],
      })
    ).status,
    200,
  );
  const r = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: [to],
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.deepEqual(r.json.roleGrant!.roles, [to]);
  assert.deepEqual(
    await w.rolesOf(pid),
    [from],
    "the old role stays while the new one waits",
  );
  const ok = await w.decide(w.sm, r.json.roleGrant!.id, {
    decision: "approve",
    reason: "Moves to the new duty",
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual(ok.json.roles, [to]);
  assert.deepEqual(await w.rolesOf(pid), [to], "one role, the one asked for");
  // The administrator who sent the request is told the outcome (walkthrough F6).
  const me = (await w.send(w.admin, "GET", "/api/auth/me")).json as unknown as {
    notices: { kind: string; message: string }[];
  };
  const told = me.notices.find((n) => n.kind === "role_request_decided");
  assert.ok(told, "the requester has a notice");
  assert.match(told.message, /approved your role request/);
  assert.ok(told.message.includes(roleName(w.e.cfg, to)));
  assert.ok(told.message.includes("Moves to the new duty"));
});

test("turning a privileged account back on with all its roles keeps every role after approval (walkthrough F9)", async () => {
  const w = await twoAdmins();
  const { pid, before } = await askAdminRoleForPolicy(w);
  const both = [...before, w.adminRole].sort();
  const [first] = await w.grants(w.sm).then((g) => g.json);
  assert.deepEqual(
    [...first.roles].sort(),
    both,
    "the request shows the full role set",
  );
  await w.decide(w.sm, first.id, {
    decision: "approve",
    reason: "Covers admin",
  });
  assert.deepEqual(await w.rolesOf(pid), both);
  await w.send(w.admin, "POST", `/api/admin/users/${pid}/disable`, {
    reason: "On leave",
  });
  const on = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: both,
  });
  assert.equal(on.status, 200, JSON.stringify(on.json));
  assert.deepEqual(
    await w.rolesOf(pid),
    both,
    "nothing changes while it waits",
  );
  const ok = await w.decide(w.sm, on.json.roleGrant!.id, {
    decision: "approve",
    reason: "Back from leave",
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.deepEqual(await w.rolesOf(pid), both, "no role lost");
  const [u] = (
    await w.e.db.query<{ status: string }>(
      "SELECT status FROM users WHERE id=$1",
      [pid],
    )
  ).rows;
  assert.equal(u.status, "active");
});

test("a request in another agency's rows is not listed, and deciding it gives 404 with a deny row (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf("policy@demo.example");
  await w.e.db.query(
    "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, requested_by, roles_at_request) VALUES ($4, 'other-agency', $1, $2, $3, '[]')",
    [pid, JSON.stringify([w.adminRole]), w.adminId, NO_REQUEST],
  );
  assert.deepEqual((await w.grants(w.admin2)).json, []);
  assert.deepEqual((await w.grants(w.sm)).json, []);
  const r = await w.decide(w.sm, NO_REQUEST, {
    decision: "approve",
    reason: "Looks right",
  });
  assert.equal(r.status, 404);
  assert.match(r.json.message, /Refresh the list of role requests/);
  const denied = await w.audits("role_grant.decide", "deny");
  assert.deepEqual(
    denied.map((d) => [d.detail.request, d.detail.reason]),
    [[NO_REQUEST, "not_found"]],
  );
  // An id that is not a request id never reaches the database; it is refused after sign-in, with a deny row.
  const bad = await w.decide(w.sm, "not-a-request", {
    decision: "approve",
    reason: "Looks right",
  });
  assert.equal(bad.status, 400);
  assert.match(bad.json.message, /Refresh the list of role requests/);
  assert.equal(
    (await w.audits("role_grant.decide", "deny")).at(-1)!.detail.reason,
    "bad id",
  );
  assert.deepEqual(await w.rolesOf(pid), ["policy_staff"]);
});

test("a person without the decider role who tries to decide gets 403 and a deny row (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { gid } = await askAdminRoleForPolicy(w);
  const rev = await w.actors.reviewer1.signIn();
  const r = await w.decide(rev, gid, { decision: "approve", reason: "Fine" });
  assert.equal(r.status, 403);
  assert.equal(
    (await w.audits("role_grant.decide", "deny")).length,
    1,
    "the refusal is logged",
  );
  assert.equal((await w.grantRows(gid))[0].status, "pending");
});

test('the decision reason is 3 to 500 characters after trimming: 2, "  ab  " and 501 are refused, 3 and 500 are kept (SEC-101(c), gate HG-14)', async () => {
  const w = await twoAdmins();
  const { gid } = await askAdminRoleForPolicy(w);
  for (const reason of ["ab", "  ab  ", "x".repeat(501)]) {
    const r = await w.decide(w.sm, gid, { decision: "refuse", reason });
    assert.equal(r.status, 400, JSON.stringify(reason));
    assert.match(r.json.message, /in 3 to 500 characters\.$/);
  }
  assert.equal((await w.grantRows(gid))[0].status, "pending");
  const ok3 = await w.decide(w.sm, gid, {
    decision: "refuse",
    reason: "abc",
  });
  assert.equal(ok3.status, 200);
  assert.equal((await w.grantRows(gid))[0].reason, "abc");
  const second = await askAdminRoleForPolicy(w);
  const long = "y".repeat(500);
  const ok500 = await w.decide(w.sm, second.gid, {
    decision: "refuse",
    reason: long,
  });
  assert.equal(ok500.status, 200);
  assert.equal((await w.grantRows(second.gid))[0].reason, long);
});

test("a role change that removes one role and adds a privileged one removes it now and ends the sessions, while the privileged role waits (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf("policy@demo.example");
  const [keep] = await w.rolesOf(pid);
  // Give a second role that fits with both, then take it away while asking for the administrator role.
  const second = Object.keys(w.e.cfg.roles).find(
    (r) =>
      r !== keep &&
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      w.e.auth.policy.rolesAreCompatible([keep, r, w.adminRole]) === null,
  )!;
  assert.equal(
    (
      await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
        roles: [keep, second],
      })
    ).status,
    200,
  );
  const sess = await w.actors.policy.signIn();
  const r = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: [keep, w.adminRole],
  });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(pid), [keep]);
  assert.equal(
    (await w.send(sess, "GET", "/api/auth/me")).json.authenticated,
    false,
    "the removal ends the sessions",
  );
  assert.equal((await w.grantRows(r.json.roleGrant!.id))[0].status, "pending");
});

test("a later role change that drops a waiting role closes its request, and approving it after is refused (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  assert.equal(
    (
      await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
        roles: before,
      })
    ).status,
    200,
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, "refused");
  assert.equal(row.decided_by, w.adminId);
  assert.equal(
    row.reason,
    "Closed because a later role change removed this role.",
  );
  const closed = (await w.audits("role_grant.decide", "success")).filter(
    (a) => a.detail.request === gid,
  );
  assert.equal(closed.length, 1);
  assert.equal(closed[0].detail.decision, "refuse");
  const late = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Approving the old ask",
  });
  assert.equal(late.status, 409);
  assert.deepEqual(await w.rolesOf(pid), before);
});

test("turning an account off closes its waiting requests, and an account that is not active cannot get an approval (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, gid } = await askAdminRoleForPolicy(w);
  assert.equal(
    (
      await w.send(w.admin, "POST", `/api/admin/users/${pid}/disable`, {
        reason: "Left the unit",
      })
    ).status,
    200,
  );
  const [row] = await w.grantRows(gid);
  assert.equal(row.status, "refused");
  assert.equal(row.decided_by, w.adminId);
  assert.equal(row.reason, "Closed because the account was turned off.");
  // A request that still waits on an account that is not active, and not turned off, is refused at approval.
  const e2 = await twoAdmins();
  const asked = await askAdminRoleForPolicy(e2);
  await e2.e.db.query("UPDATE users SET status='pending' WHERE id=$1", [
    asked.pid,
  ]);
  const r = await e2.decide(e2.sm, asked.gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  assert.equal(r.status, 409);
  assert.equal(r.json.error, "account_off");
  assert.match(r.json.message, /Turn it back on, then decide again\.$/);
  assert.equal((await e2.grantRows(asked.gid))[0].status, "pending");
  assert.deepEqual(await e2.rolesOf(asked.pid), asked.before);
});

test("a twoPersonControl field sent to the account route is dropped, so the privileged role still waits (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "sneaky@demo.example",
    name: "Sneaky Admin",
    password: testPassword(),
    roles: [w.adminRole],
    twoPersonControl: true,
  });
  assert.equal(made.status, 200);
  assert.deepEqual(made.json.roleGrant!.roles, [w.adminRole]);
  assert.deepEqual(await w.rolesOf(made.json.id), []);
});

test("two security managers approving the same request at the same moment: one succeeds, the other gets 409, and the roles and the decision are written once (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  // A second person with the decider's role.
  const secondSecurityManager = await createTestActor(w.e, {
    email: "sm2@demo.example",
    name: "Second test security manager",
    roles: [w.deciderRole],
  });
  const sm2 = await secondSecurityManager.signIn();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  const body = { decision: "approve", reason: "Covers system administration" };
  const both = await Promise.all([
    w.decide(w.sm, gid, body),
    w.decide(sm2, gid, body),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.deepEqual(await w.rolesOf(pid), [...before, w.adminRole].sort());
  const added = (await w.audits("user.roles", "success")).filter(
    (a) => a.resource_id === pid && a.detail.roles?.includes(w.adminRole),
  );
  assert.equal(added.length, 1, "the roles are written once");
  const decided = (await w.audits("role_grant.decide", "success")).filter(
    (a) => a.detail.request === gid,
  );
  assert.equal(decided.length, 1);
  assert.equal((await w.grantRows(gid))[0].status, "approved");
});

test("a role change that keeps the waiting role closes the older request and makes one new request; a change by any other path makes approval answer 409; the request keeps the roles it was sent against (SEC-101(c), gate HG-14, NIST 800-53 AC-2(7))", async () => {
  const w = await twoAdmins();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  assert.equal(
    (await w.grantRows(gid))[0].roles_at_request,
    JSON.stringify([...before].sort()),
    "the roles at sending, sorted",
  );
  // A role change that keeps the waiting role changes what the request was sent against, so the request closes and a new one waits.
  const other = Object.keys(w.e.cfg.roles).find(
    (r) =>
      !before.includes(r) &&
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      w.e.auth.policy.rolesAreCompatible([r, w.adminRole]) === null,
  )!;
  const moved = await w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
    roles: [other, w.adminRole],
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.json));
  const [old] = await w.grantRows(gid);
  assert.equal(old.status, "refused");
  // The old request asked for a role set with a role this change removed.
  assert.equal(
    old.reason,
    "Closed because a later role change removed this role.",
  );
  const late = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Approving the old ask",
  });
  assert.equal(late.status, 409);
  assert.equal(late.json.error, "wrong_state");
  assert.deepEqual(await w.rolesOf(pid), [other]);
  // The newer request was sent against the roles now, so it applies.
  const newer = moved.json.roleGrant!.id;
  assert.equal(
    (
      await w.decide(w.sm, newer, {
        decision: "approve",
        reason: "Covers system administration",
      })
    ).status,
    200,
  );
  assert.deepEqual(await w.rolesOf(pid), [other, w.adminRole].sort());
  // A change made straight in the table, which closes nothing, is caught the same way.
  const w2 = await twoAdmins();
  const asked = await askAdminRoleForPolicy(w2);
  await w2.e.db.query("UPDATE user_roles SET role_id=$2 WHERE user_id=$1", [
    asked.pid,
    other,
  ]);
  const r = await w2.decide(w2.sm, asked.gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  assert.equal(r.status, 409);
  assert.deepEqual(await w2.rolesOf(asked.pid), [other]);
  const denied = await w2.audits("role_grant.decide", "deny");
  assert.equal(denied.at(-1)!.detail.reason, "wrong_state");
});

test("approval and a role change at the same moment take turns on the account row: the approval applies to the roles it was sent against, or is refused (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  const other = Object.keys(w.e.cfg.roles).find(
    (r) =>
      !before.includes(r) &&
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r) &&
      w.e.auth.policy.rolesAreCompatible([r, w.adminRole]) === null,
  )!;
  const [approved, changed] = await Promise.all([
    w.decide(w.sm, gid, {
      decision: "approve",
      reason: "Covers system administration",
    }),
    w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, {
      roles: [other, w.adminRole],
    }),
  ]);
  assert.equal(changed.status, 200);
  const now = await w.rolesOf(pid);
  if (approved.status === 200)
    // Approved first: the change then kept the administrator role and set the other one.
    assert.deepEqual(now, [other, w.adminRole].sort());
  else {
    // The change came first: it closed the request, so the role still waits on the newer request.
    assert.equal(approved.status, 409);
    assert.deepEqual(now, [other]);
  }
  assert.equal(
    (await w.grantRows(gid))[0].status,
    // The change came first: it closed the request it made stale.
    approved.status === 200 ? "approved" : "refused",
  );
});

test("approval is refused when the administrator who sent the request is no longer an active administrator, and for the break-glass account (SEC-101(c), gate HG-14; CWE-863)", async () => {
  const w = await twoAdmins(withBG);
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  await w.e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
    w.adminId,
  ]);
  const gone = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  assert.equal(gone.status, 409);
  assert.match(gone.json.message, /no longer an active administrator/);
  assert.deepEqual(await w.rolesOf(pid), before);
  await w.e.db.query("UPDATE users SET status='active' WHERE id=$1", [
    w.adminId,
  ]);
  // The break-glass account changes only through its own two-approver flow, even when a request reaches the table.
  const { id: bgId } = await provisionBreakGlass(w.e, w.admin2);
  const bgReq = "00000000-0000-4000-8000-000000000007";
  await w.insert(bgReq, bgId, [w.deciderRole], w.adminId);
  const bg = await w.decide(w.sm, bgReq, {
    decision: "approve",
    reason: "Covers the emergency",
  });
  assert.equal(bg.status, 403);
  assert.equal(bg.json.error, "break_glass_account");
  assert.equal((await w.grantRows(bgReq))[0].status, "pending");
  const denied = (await w.audits("role_grant.decide", "deny")).map(
    (d) => d.detail.reason,
  );
  assert.deepEqual(denied, ["wrong_state", "break_glass_account"]);
});

test("the break-glass account is created turned off in the same INSERT, and its creation row says so (SEC-101(c); server/auth/break_glass.ts)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  const { id, statusOf } = await provisionBreakGlass(e, admin);
  assert.equal(await statusOf(), "disabled");
  const made = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='user.create' AND resource_id=$1",
      [id],
    )
  ).rows.map((r) => JSON.parse(r.detail) as { status?: string });
  assert.deepEqual(
    made.map((d) => d.status),
    ["disabled"],
  );
  assert.equal(
    (
      await e.db.query(
        "SELECT 1 FROM audit_log WHERE action IN ('user.enable','user.disable') AND resource_id=$1",
        [id],
      )
    ).rows.length,
    0,
    "no turn-off step after the create",
  );
});

/** An assignable agency role a person may hold alone; software ownership is granted only by trusted operator setup, never by the identity provider. */
function lonePrivilegedRole(w: Awaited<ReturnType<typeof twoAdmins>>): string {
  const am = w.e.cfg.accountManagement;
  const watch = [...am.notifyRoles, ...am.fallbackRoles];
  return am.privilegedRoles.find(
    (r) =>
      r !== "software_owner" &&
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !watch.includes(r) &&
      w.e.auth.policy.rolesAreCompatible([r]) === null,
  )!;
}

test("a turned-off account with a privileged role is turned back on only by approving a role request sent while it is off; one with no privileged role stays one step (SEC-101(c), gate HG-14, NIST 800-53 AC-5)", async () => {
  const w = await twoAdmins();
  const role = lonePrivilegedRole(w);
  const rev = await w.idOf("reviewer2@demo.example");
  // The role arrives the way the identity provider gives it, with no request.
  await w.e.auth.setRoles(rev, [role], "identity-provider", true);
  const path = (id: string, verb: string) => `/api/admin/users/${id}/${verb}`;
  assert.equal(
    (
      await w.send(w.admin, "POST", path(rev, "disable"), {
        reason: "On leave",
      })
    ).status,
    200,
  );
  const on = await w.send(w.admin, "POST", path(rev, "enable"), {
    reason: "Back from leave",
  });
  assert.equal(on.status, 403);
  assert.equal(on.json.error, "role_grant_required");
  assert.match(on.json.message, /send the request\.$/);
  assert.equal((await w.audits("user.enable", "deny")).length, 1);
  // The same roles, sent while the account is off, make a request with no role added and no role change now.
  const rolesBefore = (await w.audits("user.roles", "success")).length;
  const asked = await w.send(w.admin, "POST", path(rev, "roles"), {
    roles: [role, role],
  });
  assert.equal(asked.status, 200, JSON.stringify(asked.json));
  assert.deepEqual(asked.json.roleGrant!.roles, [role]);
  assert.equal((await w.audits("user.roles", "success")).length, rolesBefore);
  const status = async (id: string) =>
    (
      await w.e.db.query<{ status: string }>(
        "SELECT status FROM users WHERE id=$1",
        [id],
      )
    ).rows[0].status;
  assert.equal(await status(rev), "disabled");
  const ok = await w.decide(w.sm, asked.json.roleGrant!.id, {
    decision: "approve",
    reason: "Back from leave, still the unit lead",
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(await status(rev), "active");
  assert.deepEqual(await w.rolesOf(rev), [role]);
  const turnedOn = await w.audits("user.enable", "success");
  assert.equal(turnedOn.length, 1);
  assert.equal(turnedOn[0].actor_id, w.smId);
  assert.equal((turnedOn[0].detail as { gate?: string }).gate, "HG-14");
  // An account with no privileged role turns off and on in one step each.
  const other = await w.idOf("reviewer1@demo.example");
  for (const [verb, reason] of [
    ["disable", "On leave"],
    ["enable", "Back from leave"],
  ])
    assert.equal(
      (await w.send(w.admin, "POST", path(other, verb), { reason })).status,
      200,
      verb,
    );
  assert.equal(await status(other), "active");
});

test("turning an account back on, by hand or by the identity provider, closes its waiting requests, and turning it off through the provider does too (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const prov = new Provisioning(w.e.db, w.e.cfg, w.e.audit, w.e.auth);
  // A request sent while the account is off, then the account turned on in one step: the request was sent against its earlier state.
  const pid = await w.idOf("policy@demo.example");
  await w.e.auth.disableAccount(pid, {
    actorId: w.adminId,
    reason: "On leave",
  });
  const off = await askAdminRoleForPolicy(w);
  await w.e.auth.enableAccount(pid, { actorId: w.adminId, reason: "Back" });
  const [row] = await w.grantRows(off.gid);
  assert.equal(row.status, "refused");
  assert.equal(row.reason, "Closed because the account was turned back on.");
  // The provider turns the account off, and then back on.
  const second = await askAdminRoleForPolicy(w);
  await prov.setActive(pid, false, "scim");
  assert.equal((await w.grantRows(second.gid))[0].status, "refused");
  assert.equal(
    (await w.grantRows(second.gid))[0].reason,
    "Closed because the account was turned off.",
  );
  const closed = (await w.audits("role_grant.decide", "success")).filter(
    (a) => a.detail.request === second.gid,
  );
  assert.equal(closed.length, 1);
  assert.equal(closed[0].actor_id, "scim");
});

test("a decider whose role may use an app code is asked for one in the step-up message; others are asked for a passkey or security key (auth.mfa.appCodeRoles)", async () => {
  const keys = await twoAdmins();
  const gid = (await askAdminRoleForPolicy(keys)).gid;
  const stale = (w: typeof keys) =>
    w.e.auth.principalOf(
      w.smId,
      2,
      new Date(Date.now() - (w.e.cfg.auth.mfa.stepUpMinutes + 1) * 60_000),
    );
  const message = async (w: typeof keys, id: string) => {
    try {
      await w.e.auth.decideRoleGrant(
        await stale(w),
        id,
        "approve",
        "Looks right",
      );
    } catch (e) {
      return (e as Error).message;
    }
    return "";
  };
  assert.doesNotMatch(await message(keys, gid), /app code/);
  const codes = await twoAdmins((c) => {
    c.auth.mfa.appCodeRoles = [
      c.humanGates.find((g) => g.id === "HG-14")!.requiredRole,
    ];
    c.auth.mfa.appCodeReason = "Step-up message test";
  });
  const gid2 = (await askAdminRoleForPolicy(codes)).gid;
  assert.match(await message(codes, gid2), /passkey, security key or app code/);
});

test("a role change that lands between the first role check and the approval transaction is caught by the second check under the account row lock (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  const other = Object.keys(w.e.cfg.roles).find(
    (r) =>
      !before.includes(r) &&
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r),
  )!;
  // Change storage between preflight and the approval transaction, not through a private implementation hook.
  const realTransaction = w.e.db.transaction.bind(w.e.db);
  let changedBeforeTransaction = false;
  w.e.db.transaction = async (work) => {
    w.e.db.transaction = realTransaction;
    await w.e.db.query("UPDATE user_roles SET role_id=$2 WHERE user_id=$1", [
      pid,
      other,
    ]);
    changedBeforeTransaction = true;
    return realTransaction(work);
  };
  const r = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  assert.equal(r.status, 409);
  assert.equal(changedBeforeTransaction, true);
  assert.match(r.json.message, /roles changed after the request was sent/);
  assert.deepEqual(await w.rolesOf(pid), [other]);
  assert.equal((await w.grantRows(gid))[0].status, "pending");
});

test("an account made with only privileged roles waits turned off with no role, and approval gives the role and turns it on (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const made = await w.send(w.admin, "POST", "/api/admin/users", {
    email: "onlypriv@demo.example",
    name: "Only Privileged",
    password: "Long-Enough-Passphrase-2026!",
    roles: [w.adminRole],
  });
  assert.equal(made.status, 200);
  const status = async () =>
    (
      await w.e.db.query<{ status: string }>(
        "SELECT status FROM users WHERE id=$1",
        [made.json.id],
      )
    ).rows[0].status;
  assert.equal(await status(), "disabled", "no active account with no role");
  assert.equal(
    (await w.audits("user.create", "success")).at(-1)!.detail.status,
    "disabled",
  );
  const ok = await w.decide(w.sm, made.json.roleGrant!.id, {
    decision: "approve",
    reason: "New administrator for the unit",
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(await status(), "active");
  assert.deepEqual(await w.rolesOf(made.json.id), [w.adminRole]);
});

test("a hand role change that removes the role of gate HG-14 from its last active holder is refused with 409 and a deny row; turning that account off is allowed, its row says lastDecider, the security role is told, and admin:create makes a new one (gate HG-14; NIST 800-53 AC-2(3), AC-2(h))", async () => {
  const w = await twoAdmins();
  // A third person receives security notices, so only the HG-14 rule is in play.
  await createTestActor(w.e, {
    email: "auditor2@demo.example",
    name: "Second test auditor",
    roles: [w.e.cfg.accountManagement.fallbackRoles[0]],
  });
  const keep = await w.rolesOf(w.smId);
  const other = keep.filter((r) => r !== w.deciderRole);
  const plain = Object.keys(w.e.cfg.roles).find(
    (r) =>
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r),
  )!;
  const drop = await w.send(
    w.admin,
    "POST",
    `/api/admin/users/${w.smId}/roles`,
    {
      roles: other.length ? other : [plain],
    },
  );
  assert.equal(drop.status, 409, JSON.stringify(drop.json));
  assert.equal(drop.json.error, "last_decider");
  assert.match(drop.json.message, /Add a second one first/);
  assert.deepEqual(await w.rolesOf(w.smId), keep);
  const denied = (await w.audits("user.change", "deny")).filter(
    (d) => (d.detail as { gate?: string }).gate === "HG-14",
  );
  assert.equal(denied.length, 1);
  // Turning the account off is never refused.
  const off = await w.send(
    w.admin,
    "POST",
    `/api/admin/users/${w.smId}/disable`,
    {
      reason: "Left the agency",
    },
  );
  assert.equal(off.status, 200, JSON.stringify(off.json));
  const row = (await w.audits("user.disable", "success")).at(-1)!;
  assert.equal(row.resource_id, w.smId);
  assert.equal((row.detail as { lastDecider?: boolean }).lastDecider, true);
  await w.e.watch.run(new Date());
  const told = (
    await w.e.db.query<{ message: string }>(
      "SELECT message FROM security_notices WHERE signal='disabled' AND subject_user_id=$1",
      [w.smId],
    )
  ).rows;
  assert.ok(told.length > 0);
  assert.match(
    told[0].message,
    /admin:create with .*--email.*--name.*--security-manager/,
  );
  // Recovery: with no active holder left, admin:create makes a new one.
  const made = await createFirstAccount(w.e.cfg, w.e.auth, {
    email: "new-sm@demo.example",
    name: "New Security Manager",
    securityManager: true,
  });
  assert.ok("password" in made, JSON.stringify(made));
  assert.equal(made.role, w.deciderRole);
});

test("the inactivity sweep turns off the last active holder of gate HG-14 like anyone else, and the row says lastDecider (NIST 800-53 AC-2(3))", async () => {
  const w = await twoAdmins();
  await w.e.watch.run(new Date());
  await w.e.db.query(
    "UPDATE users SET last_active_at = now() - interval '400 days', created_at = now() - interval '400 days'",
  );
  await w.e.db.query(
    "UPDATE job_state SET value=$1 WHERE name='inactivity_start'",
    [new Date(Date.now() - 400 * 86_400_000).toISOString()],
  );
  await w.e.db.query("DELETE FROM job_state WHERE name='account_watch_lease'");
  await w.e.watch.run(new Date());
  const status = (
    await w.e.db.query<{ status: string }>(
      "SELECT status FROM users WHERE id=$1",
      [w.smId],
    )
  ).rows[0].status;
  assert.equal(status, "disabled");
  const rows = (await w.audits("user.disable", "success")).filter(
    (d) => d.resource_id === w.smId,
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0].actor_id, "system");
  assert.equal((rows[0].detail as { lastDecider?: boolean }).lastDecider, true);
});

test("the break-glass address cannot be used for an account made outside the break-glass service (CWE-863)", async () => {
  const w = await twoAdmins(withBG);
  const r = await w.send(w.admin, "POST", "/api/admin/users", {
    email: BG.toUpperCase(),
    name: "Not The Emergency Account",
    password: "Long-Enough-Passphrase-2026!",
    roles: ["policy_staff"],
  });
  assert.equal(r.status, 403);
  assert.equal(r.json.error, "break_glass_account");
  assert.equal(
    (await w.audits("user.create", "deny")).at(-1)!.detail.reason,
    "break_glass_account",
  );
  const { id } = await provisionBreakGlass(w.e, w.admin);
  assert.ok(id, "the break-glass service still makes it");
});

test("turning a privileged account back on is refused by enableAccount itself, under the account row lock, with a deny row (gate HG-14)", async () => {
  const w = await twoAdmins();
  const role = lonePrivilegedRole(w);
  const rev = await w.idOf("reviewer2@demo.example");
  await w.e.auth.disableAccount(rev, {
    actorId: w.adminId,
    reason: "On leave",
  });
  // A privileged role arrives while the account is off, after any check a caller made first.
  await w.e.auth.setRoles(rev, [role], "identity-provider", true);
  await assert.rejects(
    () => w.e.auth.enableAccount(rev, { actorId: w.adminId, reason: "Back" }),
    (e: { code?: string }) => e.code === "role_grant_required",
  );
  assert.equal(
    (
      await w.e.db.query<{ status: string }>(
        "SELECT status FROM users WHERE id=$1",
        [rev],
      )
    ).rows[0].status,
    "disabled",
  );
  assert.equal((await w.audits("user.enable", "deny")).length, 1);
});

test("one request waits per account: a second one is refused with 409, also when two are sent at the same moment (index role_grant_requests_one_waiting)", async () => {
  const w = await twoAdmins();
  const pid = await w.idOf("policy@demo.example");
  const before = await w.rolesOf(pid);
  const body = { roles: [...before, w.adminRole] };
  const both = await Promise.all([
    w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, body),
    w.send(w.admin, "POST", `/api/admin/users/${pid}/roles`, body),
  ]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 409]);
  assert.equal(both.find((r) => r.status === 409)!.json.error, "exists");
  assert.equal(
    (
      await w.e.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM role_grant_requests WHERE user_id=$1 AND status='pending'",
        [pid],
      )
    ).rows[0].n,
    1,
  );
  // The table refuses a second waiting row even if a code path skips the check.
  await assert.rejects(() =>
    w.insert(
      "00000000-0000-4000-8000-000000000009",
      pid,
      [w.adminRole],
      w.adminId,
    ),
  );
});

test("a sender turned off between the first check and the approval transaction is caught under the account row lock (SEC-101(c), gate HG-14)", async () => {
  const w = await twoAdmins();
  const { pid, before, gid } = await askAdminRoleForPolicy(w);
  const realTransaction = w.e.db.transaction.bind(w.e.db);
  let disabledBeforeTransaction = false;
  w.e.db.transaction = async (work) => {
    w.e.db.transaction = realTransaction;
    await w.e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
      w.adminId,
    ]);
    disabledBeforeTransaction = true;
    return realTransaction(work);
  };
  const r = await w.decide(w.sm, gid, {
    decision: "approve",
    reason: "Covers system administration",
  });
  assert.equal(r.status, 409);
  assert.equal(disabledBeforeTransaction, true);
  assert.match(r.json.message, /no longer an active administrator/);
  assert.deepEqual(await w.rolesOf(pid), before);
  assert.equal((await w.grantRows(gid))[0].status, "pending");
});

test("with a second active holder of gate HG-14, removing the role from one applies, and turning one off writes no lastDecider marker (gate HG-14)", async () => {
  const w = await twoAdmins();
  // A third person receives security notices, so only the HG-14 rule is in play.
  await createTestActor(w.e, {
    email: "auditor2@demo.example",
    name: "Second test auditor",
    roles: [w.e.cfg.accountManagement.fallbackRoles[0]],
  });
  const secondSecurityManager = await createTestActor(w.e, {
    email: "sm2@demo.example",
    name: "Second test security manager",
    roles: [w.deciderRole],
  });
  const sm2 = secondSecurityManager.id;
  const plain = Object.keys(w.e.cfg.roles).find(
    (r) =>
      roleDef(w.e.cfg, r).kind === "human" &&
      !roleDef(w.e.cfg, r).staffScoped &&
      !w.e.cfg.accountManagement.privilegedRoles.includes(r),
  )!;
  const drop = await w.send(w.admin, "POST", `/api/admin/users/${sm2}/roles`, {
    roles: [plain],
  });
  assert.equal(drop.status, 200, JSON.stringify(drop.json));
  assert.deepEqual(await w.rolesOf(sm2), [plain]);
  // Give it back by the provider path, then turn one holder off.
  await w.e.auth.setRoles(sm2, [w.deciderRole], "identity-provider", true);
  assert.equal(
    await w.e.auth.disableAccount(w.smId, {
      actorId: w.adminId,
      reason: "Left",
    }),
    true,
  );
  const row = (await w.audits("user.disable", "success")).at(-1)!;
  assert.equal(row.resource_id, w.smId);
  assert.equal(
    (row.detail as { lastDecider?: boolean }).lastDecider,
    undefined,
  );
});

test("a new account must set its own password before anything else: the server refuses other calls and the second sign-in step, checks the rules, clears the flag and logs it (walkthrough F1)", async () => {
  const e = await apiEnv();
  const adminRole = Object.keys(e.cfg.roles).find((r) =>
    roleDef(e.cfg, r).permissions.includes("user:admin"),
  );
  assert.ok(
    adminRole,
    "the test state must name its account administrator role",
  );
  const adminAccount = await createTestActor(e, {
    name: "Test account administrator",
    roles: [adminRole],
  });
  const admin = await adminAccount.signIn();
  const temp = testPassword();
  // A role that is not privileged, so the account works at once.
  const role = Object.keys(e.cfg.roles).find(
    (r) =>
      roleDef(e.cfg, r).kind === "human" &&
      !roleDef(e.cfg, r).staffScoped &&
      !e.cfg.accountManagement.privilegedRoles.includes(r),
  )!;
  const made = await e.call(admin, "POST", "/api/admin/users", {
    email: "newperson@demo.example",
    name: "New Person",
    password: temp,
    roles: [role],
  });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const jar: { cookie?: string; csrf?: string } = {};
  const l = await e.call(jar, "POST", "/api/auth/login", {
    email: "newperson@demo.example",
    password: temp,
  });
  assert.equal(l.status, 200);
  const lj = l.json as {
    csrf: string;
    mustChangePassword?: boolean;
    passwordRules: { minLength: number };
  };
  jar.csrf = lj.csrf;
  assert.equal(lj.mustChangePassword, true);
  assert.equal(
    lj.passwordRules.minLength,
    e.cfg.auth.password.minLength,
    "the rules come from the settings",
  );
  const me = (await e.call(jar, "GET", "/api/auth/me")).json as {
    mustChangePassword?: boolean;
    user?: unknown;
  };
  assert.equal(me.mustChangePassword, true);
  assert.equal(me.user, undefined, "nothing else until the password");
  for (const [method, url] of [
    ["POST", "/api/auth/webauthn/register/options"],
    ["POST", "/api/auth/mfa/totp/enroll/start"],
    ["GET", "/api/cases"],
  ] as const) {
    const r = await e.call(jar, method, url);
    assert.equal(r.status, 403, url);
    assert.equal((r.json as Reply).error, "password_change_required", url);
  }
  const wrong = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: "not-the-password",
    newPassword: "A-Brand-New-Pass-Phrase-77",
  });
  assert.equal(wrong.status, 401);
  const weak = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: temp,
    newPassword: "x".repeat(Math.max(1, e.cfg.auth.password.minLength - 1)),
  });
  assert.equal(weak.status, 400);
  assert.equal((weak.json as Reply).error, "weak_password");
  assert.match((weak.json as Reply).message, /at least/);
  const same = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: temp,
    newPassword: temp,
  });
  assert.equal(same.status, 400);
  const own = "A-Brand-New-Pass-Phrase-77";
  const ok = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: temp,
    newPassword: own,
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(
    (ok.json as { stage: string }).stage,
    "enroll",
    "the second sign-in step comes next",
  );
  const [row] = (
    await e.db.query<{ must_change_password: boolean; password_hash: string }>(
      "SELECT must_change_password, password_hash FROM users WHERE email='newperson@demo.example'",
    )
  ).rows;
  assert.equal(row.must_change_password, false);
  assert.match(row.password_hash, /^pbkdf2-sha512\$/);
  // The second sign-in step now opens, and the old password no longer works.
  await enrollPasskey(e.call, jar, e.origin);
  assert.equal(
    ((await e.call(jar, "GET", "/api/auth/me")).json as { stage: string })
      .stage,
    "full",
  );
  const old = await e.call({}, "POST", "/api/auth/login", {
    email: "newperson@demo.example",
    password: temp,
  });
  assert.equal(old.status, 401);
  const logged = (
    await e.db.query<{ outcome: string }>(
      "SELECT outcome FROM audit_log WHERE action='auth.password.change' ORDER BY seq",
    )
  ).rows.map((r) => r.outcome);
  assert.deepEqual(logged, ["failure", "deny", "deny", "success"]);

  // A voluntary change from a full session needs a recent second step, so a stolen session cannot set a new password.
  await e.db.query(
    "UPDATE sessions SET mfa_at=now() - interval '1 day' WHERE user_id=(SELECT id FROM users WHERE email='newperson@demo.example') AND revoked_at IS NULL",
  );
  const stale = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: own,
    newPassword: "Another-New-Pass-Phrase-88",
  });
  assert.equal(stale.status, 401);
  assert.equal((stale.json as Reply).error, "step_up_required");
  // A locked account stops the guessing here as at sign-in, even with the right password.
  await e.db.query(
    "UPDATE sessions SET mfa_at=now() WHERE user_id=(SELECT id FROM users WHERE email='newperson@demo.example') AND revoked_at IS NULL",
  );
  await e.db.query(
    "UPDATE users SET locked_until=now() + interval '1 hour' WHERE email='newperson@demo.example'",
  );
  const locked = await e.call(jar, "POST", "/api/auth/password", {
    currentPassword: own,
    newPassword: "Another-New-Pass-Phrase-88",
  });
  assert.equal(locked.status, 423);
});

test("the first administrator from admin:create must also set their own password at first sign-in (walkthrough F1, scripts/create_admin.ts)", async () => {
  const e = await apiEnv();
  await e.db.query(
    "UPDATE users SET status='disabled' WHERE id IN (SELECT ur.user_id FROM user_roles ur WHERE ur.role_id = ANY($1))",
    [
      Object.keys(e.cfg.roles).filter((r) =>
        roleDef(e.cfg, r).permissions.includes("user:admin"),
      ),
    ],
  );
  const made = await createFirstAccount(e.cfg, e.auth, {
    email: "first@demo.example",
    name: "First Admin",
    securityManager: false,
  });
  assert.ok("password" in made && made.password);
  const l = await e.call({}, "POST", "/api/auth/login", {
    email: "first@demo.example",
    password: made.password,
  });
  assert.equal(l.status, 200);
  assert.equal(
    (l.json as { mustChangePassword?: boolean }).mustChangePassword,
    true,
  );
});

test("approving emergency access needs a written reason and a fresh second sign-in step, each refusal is logged, and the reason is kept (review finding A; NIST 800-53 AC-5)", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  await provisionBreakGlass(e, await w.actors.admin.signIn());
  const { asker, approvers, request } = bgPeople(e);
  const { id } = await e.bg.request(asker, REQUEST_REASON);
  const [first] = approvers;
  await assert.rejects(
    e.bg.approve(first, id, "short"),
    (x: { status: number }) => x.status === 400,
  );
  await assert.rejects(
    e.bg.approve(first, id, undefined),
    (x: { status: number }) => x.status === 400,
  );
  const stale = {
    ...first,
    mfaAt: new Date(Date.now() - (e.cfg.auth.mfa.stepUpMinutes + 1) * 60_000),
  };
  await assert.rejects(
    e.bg.approve(stale, id, APPROVE_REASON),
    (x: { status: number; code: string }) =>
      x.status === 401 && x.code === "step_up_required",
  );
  assert.deepEqual((await request(id)).approvers, [], "nothing counted");
  const denied = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='breakglass.approve' AND outcome='deny' ORDER BY seq",
    )
  ).rows.map((r) => (JSON.parse(r.detail) as { reason: string }).reason);
  assert.deepEqual(denied, ["no reason", "no reason", "step-up needed"]);
  assert.deepEqual(await e.bg.approve(first, id, APPROVE_REASON), {
    enabled: false,
  });
  const ok = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='breakglass.approve' AND outcome='success'",
    )
  ).rows;
  assert.equal(
    (JSON.parse(ok[0].detail) as { reason: string }).reason,
    APPROVE_REASON,
  );
});

test("a fully signed-in session adds a sign-in method only with a fresh second sign-in step, and the person is told (review finding C, SEC-107)", async () => {
  const e = await apiEnv((c) => {
    // A role from the settings that may use an authenticator app, so the app path can be tried too.
    c.auth.mfa.appCodeRoles = [
      Object.keys(c.roles).find(
        (r) =>
          roleDef(c, r).kind === "human" &&
          !c.accountManagement.privilegedRoles.includes(r),
      )!,
    ];
    c.auth.mfa.appCodeReason = "Test: shared devices on the floor";
  });
  const reviewer = await createTestActor(e, {
    email: "reviewer1@demo.example",
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  const email = reviewer.email;
  const jar = await reviewer.signIn();
  const uid = reviewer.id;
  await e.db.query(
    "UPDATE sessions SET mfa_at = now() - make_interval(mins => $2) WHERE user_id=$1",
    [uid, e.cfg.auth.mfa.stepUpMinutes + 5],
  );
  for (const url of [
    "/api/auth/webauthn/register/options",
    "/api/auth/mfa/totp/enroll/start",
    "/api/auth/mfa/totp/enroll/confirm",
  ]) {
    const r = await e.call(jar, "POST", url, { code: "000000" });
    assert.equal(r.status, 401, url);
    assert.equal((r.json as Reply).error, "step_up_required", url);
  }
  assert.equal(await e.stepUp(email, jar), 200);
  await enrollPasskey(e.call, jar, e.origin);
  const told = (
    await e.db.query<{ message: string }>(
      "SELECT message FROM account_notices WHERE user_id=$1 AND kind='sign_in_method_added'",
      [uid],
    )
  ).rows;
  assert.equal(told.length, 1);
  assert.match(told[0].message, /passkey or security key/);
});

test("break-glass: the database refuses a second open request for one agency", async () => {
  const w = await twoAdmins(withBG);
  const e = w.e;
  const admin = await w.actors.admin.signIn();
  await provisionBreakGlass(e, admin);
  const first = await e.call(admin, "POST", "/api/break-glass/requests", {
    reason: REQUEST_REASON,
  });
  assert.equal(first.status, 200);
  // Two requests sent at the same moment both pass the read check; only the index stops the second insert.
  await assert.rejects(
    e.db.query(
      "INSERT INTO break_glass_requests (id,agency_id,requested_by,reason) SELECT $1, agency_id, requested_by, reason FROM break_glass_requests WHERE id=$2",
      ["second-open-request", (first.json as { id: string }).id],
    ),
    (error: { code?: string }) => error.code === "23505",
  );
});

test("sign-in refuses an email longer than 254 characters before it reaches the audit record", async () => {
  const w = await twoAdmins();
  const e = w.e;
  const tooLong = `${"a".repeat(250)}@demo.example`;
  const r = await e.call({}, "POST", "/api/auth/login", {
    email: tooLong,
    password: "anything",
  });
  assert.equal(r.status, 400);
  const rows = (
    await e.db.query<{ n: string }>(
      "SELECT count(*) AS n FROM audit_log WHERE action='auth.login' AND detail::text LIKE $1",
      [`%${"a".repeat(250)}%`],
    )
  ).rows;
  assert.equal(Number(rows[0].n), 0);
});
