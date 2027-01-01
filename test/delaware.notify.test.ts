// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Application tests for Delaware's client reminders: consent per channel, STOP reply, quiet hours, content limits, delivery status with retries, provider chosen by configuration, and each message sent once when send runs overlap.
 * @module delaware.notify.test
 * @see DE-5.2 to DE-5.6
 * @remarks
 * Data handled: isolated test records (fabricated phone numbers and contact preferences); checks that messages hold only the case reference, action and phone.
 * Access: enforced by the application under test; the tests run as administrator and supervisor roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { apiEnv, until } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { NotificationService } from "../server/domain/notify/service.js";
import { startBackground } from "../server/background.js";
import {
  ConsoleProvider,
  DeliveryRejected,
  registerProvider,
  type Provider,
} from "../server/domain/notify/providers.js";

const SECRET = randomBytes(32).toString("hex");
const console_ = new ConsoleProvider(SECRET);
registerProvider(console_);
class Flaky implements Provider {
  name = "flaky";
  calls = 0;
  async send(): Promise<{ providerRef: string }> {
    this.calls++;
    throw new DeliveryRejected("SEND_FAILED", "Carrier refused the notice.");
  }
}
const flaky = new Flaky();
registerProvider(flaky);
/** Holds its first send until let go, so a test can run a second send run while the first is mid-send. */
class Slow implements Provider {
  name = "slow";
  sent: string[] = [];
  release = () => {};
  started = Promise.resolve();
  private first = true;
  private began = () => {};
  constructor() {
    this.started = new Promise((r) => (this.began = r));
  }
  async send(m: { body: string }): Promise<{ providerRef: string }> {
    if (this.first) {
      this.first = false;
      this.began();
      await new Promise<void>((r) => (this.release = r));
    }
    this.sent.push(m.body);
    return { providerRef: `slow-${this.sent.length}` };
  }
}
const slow = new Slow();
registerProvider(slow);

async function world(provider = "console") {
  const e = await apiEnv((c) => {
    c.messageProvider = provider;
  });
  const admin = await createTestActor(e, {
    name: "Test notification administrator",
    roles: ["system_admin"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  console_.sent.length = 0;
  flaky.calls = 0;
  return {
    n: new NotificationService(e.db, e.cfg, e.audit, e.key),
    admin: admin.principal,
    reviewer: reviewer.principal,
    db: e.db,
    cfg: e.cfg,
    audit: e.audit,
    key: e.key,
  };
}
const consent = (over: Record<string, unknown> = {}) => ({
  caseRef: "260001",
  channel: "sms",
  address: "+13025550123",
  source: "told the reviewer by phone",
  language: "en",
  timezone: "America/New_York",
  ...over,
});
const sched = (over: Record<string, unknown> = {}) => ({
  caseRef: "260001",
  channel: "sms",
  template: "interview",
  milestone: "interview-7d",
  action: "Call to book your interview",
  ...over,
});

test("reminders: nothing is sent without consent; messages hold only the case reference, the action and a phone number", async () => {
  const w = await world();
  await assert.rejects(
    w.n.schedule(w.admin, sched()),
    /has not agreed to messages on this channel/,
  );
  await assert.rejects(
    w.n.grantConsent(w.reviewer, consent()),
    "only the notification manager records consent",
  );
  await w.n.grantConsent(w.admin, consent());
  const s = await w.n.schedule(
    w.admin,
    sched({ sendAfter: "2026-10-14T15:00:00Z" }),
  );
  await assert.rejects(
    w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" })),
    /already scheduled/,
    "the same milestone is not sent twice",
  );
  const r = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  assert.equal(r.sent, 1);
  assert.equal(console_.sent.length, 1);
  assert.equal(
    console_.sent[0].body,
    "Case 260001: Call to book your interview. Call 555-0100. Reply STOP to opt out.",
  );
  assert.equal(console_.sent[0].to, "+13025550123");
  const list = await w.n.list(w.admin, "260001");
  assert.equal(list[0].status, "sent");
  assert.ok(s.id);
  const long = "R".repeat(60);
  await w.n.grantConsent(w.admin, consent({ caseRef: long }));
  await assert.rejects(
    w.n.schedule(
      w.admin,
      sched({ caseRef: long, milestone: "long", action: "x".repeat(100) }),
    ),
    /limit is 160/,
    "a text that cannot fit with the opt-out line is refused, never cut",
  );
});

test("reminders: a STOP reply from the phone ends texts at once, cancels what is waiting, and is logged; a bad signature does nothing", async () => {
  const w = await world();
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  const body = { from: "+13025550123", text: " stop " };
  await assert.rejects(
    w.n.handleInbound({ "x-signature": "nope" }, body, "http://x"),
    /Signature/,
  );
  assert.deepEqual(
    await w.n.handleInbound(
      {
        "x-signature": createHmac("sha256", SECRET)
          .update(JSON.stringify({ from: "+13025550123", text: "hello" }))
          .digest("hex"),
      },
      { from: "+13025550123", text: "hello" },
      "http://x",
    ),
    { revoked: 0 },
  );
  const sig = createHmac("sha256", SECRET)
    .update(JSON.stringify(body))
    .digest("hex");
  assert.deepEqual(
    await w.n.handleInbound({ "x-signature": sig }, body, "http://x"),
    { revoked: 1 },
  );
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"))).sent,
    0,
  );
  assert.equal(console_.sent.length, 0, "nothing was sent after STOP");
  assert.equal((await w.n.list(w.admin, "260001"))[0].status, "cancelled");
  await assert.rejects(
    w.n.schedule(w.admin, sched({ milestone: "again" })),
    /has not agreed to messages on this channel/,
  );
  const ev = (
    await w.db.query("SELECT event, source FROM consent_events ORDER BY at")
  ).rows as { event: string; source: string }[];
  assert.deepEqual(
    ev.map((e) => e.event),
    ["granted", "revoked"],
  );
  assert.match(ev[1].source, /STOP/);
});

test("reminders: a message due at night waits for the client's next allowed time, in the client's own time zone", async () => {
  const w = await world();
  await w.n.grantConsent(w.admin, consent());
  // 03:00Z on 14 Oct is 23:00 in New York: inside quiet hours (21:00 to 08:00). The send moves to 08:00 New York = 12:00Z.
  const s = await w.n.schedule(
    w.admin,
    sched({ sendAfter: "2026-10-14T03:00:00Z" }),
  );
  assert.equal(s.sendAfter, "2026-10-14T12:00:00.000Z");
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-14T05:00:00Z"))).sent,
    0,
    "still night",
  );
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-14T12:30:00Z"))).sent,
    1,
  );
  // A client in Los Angeles has a different night: the same instant is 20:00 there, so it goes at once.
  await w.n.grantConsent(
    w.admin,
    consent({
      caseRef: "260002",
      address: "+13025550124",
      timezone: "America/Los_Angeles",
    }),
  );
  const la = await w.n.schedule(
    w.admin,
    sched({
      caseRef: "260002",
      milestone: "la",
      sendAfter: "2026-10-14T03:00:00Z",
    }),
  );
  assert.equal(la.sendAfter, "2026-10-14T03:00:00.000Z");
});

test("reminders: a failed send is retried on the set schedule, then shown as failed", async () => {
  const w = await world("flaky");
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  const t0 = new Date("2026-10-14T15:01:00Z");
  assert.equal((await w.n.dispatchDue(t0)).failed, 1);
  assert.equal(
    (await w.n.list(w.admin))[0].status,
    "scheduled",
    "still waiting for a retry",
  );
  assert.equal(
    (await w.n.dispatchDue(new Date(t0.getTime() + 60_000))).failed,
    0,
    "not retried before its wait is over",
  );
  assert.equal(
    (await w.n.dispatchDue(new Date(t0.getTime() + 6 * 60_000))).failed,
    1,
    "second try after 5 minutes",
  );
  assert.equal(
    (await w.n.dispatchDue(new Date(t0.getTime() + 60 * 60_000))).failed,
    1,
    "third and last try",
  );
  const m = (await w.n.list(w.admin))[0];
  assert.equal(m.status, "failed");
  assert.equal(m.attempts, 3);
  assert.equal(flaky.calls, 3);
});

test("reminders: an unknown or missing provider fails closed", async () => {
  const w = await world("not-registered");
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  await assert.rejects(
    w.n.dispatchDue(new Date("2026-10-14T15:01:00Z")),
    /not registered/,
  );
});

test("an accepted household notice is never resent when its audit write fails", async (t) => {
  const w = await world();
  await w.n.grantConsent(w.admin, consent());
  const { id } = await w.n.schedule(
    w.admin,
    sched({ sendAfter: "2026-10-14T15:00:00Z" }),
  );
  const append = w.audit.appendIn.bind(w.audit);
  t.mock.method(
    w.audit,
    "appendIn",
    async (...args: Parameters<typeof append>) => {
      if (args[1].action === "notify.send" && args[1].outcome === "success")
        throw new Error("test audit write failure");
      return append(...args);
    },
  );
  const status = () =>
    w.db.query(
      "SELECT status, attempts, provider_ref, delivery_audit_pending FROM notification_messages WHERE id=$1",
      [id],
    );
  await assert.rejects(
    w.n.dispatchDue(new Date("2026-10-14T15:01:00Z")),
    /test audit write failure/,
  );
  assert.equal(console_.sent.length, 1);
  assert.deepEqual((await status()).rows, [
    {
      status: "sent",
      attempts: 1,
      provider_ref: "console-1",
      delivery_audit_pending: true,
    },
  ]);

  t.mock.restoreAll();
  const restarted = new NotificationService(w.db, w.cfg, w.audit, w.key);
  const later = new Date("2026-10-14T16:00:00Z");
  await Promise.all([w.n.dispatchDue(later), restarted.dispatchDue(later)]);
  assert.equal(console_.sent.length, 1);
  assert.deepEqual((await status()).rows, [
    {
      status: "sent",
      attempts: 1,
      provider_ref: "console-1",
      delivery_audit_pending: false,
    },
  ]);
  assert.deepEqual(
    (
      await w.db.query(
        "SELECT outcome FROM audit_log WHERE resource_id=$1 AND action='notify.send'",
        [id],
      )
    ).rows,
    [{ outcome: "success" }],
  );
  assert.equal((await w.audit.verify()).ok, true);
});

test("a worker holds an unconfirmed notice for review even after its lease would have expired", async () => {
  let calls = 0;
  let failSend!: () => void;
  let notifyStarted!: () => void;
  const started = new Promise<void>((r) => (notifyStarted = r));
  registerProvider({
    name: "lost-notice-response",
    async send() {
      calls++;
      notifyStarted();
      await new Promise<void>((r) => (failSend = r));
      throw new Error("Connection closed before acknowledgement");
    },
  });
  const w = await world("lost-notice-response");
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  const first = w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  await started;
  const restarted = new NotificationService(w.db, w.cfg, w.audit, w.key);
  const later = new Date("2026-10-14T16:00:00Z");
  try {
    assert.equal((await restarted.dispatchDue(later)).sent, 0);
    assert.equal(calls, 1);
    const [row] = await w.n.list(w.admin);
    assert.equal(row.status, "blocked");
    assert.match(String(row.blockReason), /Delivery unconfirmed/);
  } finally {
    failSend();
    assert.equal((await first).blocked, 1);
  }
  assert.equal((await restarted.dispatchDue(later)).sent, 0);
  assert.equal(calls, 1);
});

test("reminders: two send runs at the same time (two servers, or a slow run and the next tick) send each message once", async () => {
  const w = await world();
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  await w.n.schedule(
    w.admin,
    sched({ milestone: "interview-3d", sendAfter: "2026-10-14T15:00:00Z" }),
  );
  const other = new NotificationService(w.db, w.cfg, w.audit, w.key);
  const now = new Date("2026-10-14T15:01:00Z");
  const [a, b] = await Promise.all([
    w.n.dispatchDue(now),
    other.dispatchDue(now),
  ]);
  assert.equal(a.sent + b.sent, 2, "two messages, two sends in all");
  assert.equal(
    console_.sent.length,
    2,
    "the provider was called once per message",
  );
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-14T16:00:00Z"))).sent,
    0,
    "a later run finds nothing left to send",
  );
});

test("reminders: a run that held its claim past the retry wait skips messages another run has since claimed, so none goes twice", async (t) => {
  // Lease renewal uses the wall clock, unlike the historical batch timestamp.
  // Keep that clock after the batch lease, during the recipient's allowed hours.
  // Otherwise a legitimate nighttime deferral makes this concurrency test fail.
  t.mock.timers.enable({
    apis: ["Date"],
    now: new Date("2026-10-14T15:20:00Z"),
  });
  const w = await world("slow");
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T15:00:00Z" }));
  await w.n.schedule(
    w.admin,
    sched({ milestone: "interview-3d", sendAfter: "2026-10-14T15:00:00Z" }),
  );
  const first = w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  await slow.started;
  // The first run claimed both at 15:01 for one retry wait and is stuck on its first send, which renewed only that row.
  // A run after the batch claim ran out finds the second message due again and sends it.
  const later = new Date();
  const second = await new NotificationService(
    w.db,
    w.cfg,
    w.audit,
    w.key,
  ).dispatchDue(later);
  slow.release();
  const a = await first;
  assert.equal(a.sent + second.sent, 2, "two messages, two sends in all");
  assert.equal(slow.sent.length, 2, "the provider sent each message once");
});

test("reminders: the send timer skips its tick while the last send run is still going", async (t) => {
  const w = await world();
  t.mock.timers.enable({ apis: ["setInterval"] });
  const before = process.env.QCP_SCHEDULER;
  process.env.QCP_SCHEDULER = "1";
  t.after(() => {
    if (before === undefined) delete process.env.QCP_SCHEDULER;
    else process.env.QCP_SCHEDULER = before;
  });
  let calls = 0;
  let finish = () => {};
  const slow = {
    dispatchDue: () => {
      calls++;
      return new Promise<void>((r) => {
        finish = r;
      });
    },
    scheduleReminders: async () => {},
  };
  const idle = async () => {};
  const hooks: (() => Promise<void>)[] = [];
  const app = {
    addHook: (_n: string, f: () => Promise<void>) => hooks.push(f),
    log: { error: () => {} },
  };
  startBackground(
    app as never,
    {
      cfg: w.cfg,
      audit: w.audit,
      db: w.db,
      bg: { sweep: idle },
      access: { sweep: idle },
      notifySvc: slow,
      alertSvc: { evaluate: idle, sendSummariesIfDue: idle },
      qaFlags: { generate: idle },
    } as never,
  );
  assert.ok(
    w.cfg.notifications,
    "the test agency has household notifications set up",
  );
  // A tick first takes the job lease in the database, so a run starts after that query, not inside the tick.
  const settle = () => new Promise((r) => setImmediate(r));
  t.mock.timers.tick(60_000);
  await until(() => calls === 1);
  t.mock.timers.tick(60_000);
  t.mock.timers.tick(60_000);
  for (let i = 0; i < 20; i++) await settle();
  assert.equal(calls, 1, "no second run while the first is still sending");
  finish();
  await until(
    () => calls === 2,
    () => t.mock.timers.tick(60_000),
  );
  assert.equal(calls, 2, "the next tick after the run ends starts a new run");
  for (const h of hooks) await h();
});

test("quiet: a client's own quiet hours replace the agency's", async () => {
  const w = await world();
  await w.n.grantConsent(
    w.admin,
    consent({ quietStart: "11:00", quietEnd: "13:00" }),
  );
  const s = await w.n.schedule(
    w.admin,
    sched({ sendAfter: "2026-10-14T15:30:00Z" }),
  );
  assert.equal(s.sendAfter, "2026-10-14T17:00:00.000Z");
});
test("send: consent and quiet hours are checked again at send time", async () => {
  const w = await world();
  await w.n.grantConsent(w.admin, consent());
  await w.n.schedule(w.admin, sched({ sendAfter: "2026-10-14T23:00:00Z" }));
  const night = await w.n.dispatchDue(new Date("2026-10-15T02:00:00Z"));
  assert.deepEqual([night.sent, night.deferred], [0, 1]);
  await w.db.query("UPDATE contact_preferences SET consent='revoked'");
  const day = await w.n.dispatchDue(new Date("2026-10-15T15:00:00Z"));
  assert.deepEqual([day.sent, day.blocked], [0, 1]);
});
test("stop: every opt-out word ends texts", async () => {
  const w = await world();
  for (const text of [
    "STOP",
    "stopall",
    "Unsubscribe",
    "cancel",
    "END",
    "quit",
  ]) {
    await w.n.grantConsent(w.admin, consent());
    const body = { from: "+13025550123", text };
    const sig = createHmac("sha256", SECRET)
      .update(JSON.stringify(body))
      .digest("hex");
    assert.deepEqual(
      await w.n.handleInbound({ "x-signature": sig }, body, "http://x"),
      { revoked: 1 },
      text,
    );
  }
});
test("breaker: sending pauses after the set number of failures in a row", async () => {
  const w = await world("flaky");
  w.cfg.notifications!.breakerFailures = 1;
  await w.n.grantConsent(w.admin, consent());
  for (const milestone of ["a", "b"])
    await w.n.schedule(
      w.admin,
      sched({ milestone, sendAfter: "2026-10-14T15:00:00Z" }),
    );
  await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  await w.n.dispatchDue(new Date("2026-10-14T15:10:00Z"));
  assert.equal(flaky.calls, 1);
  await w.n.dispatchDue(new Date("2026-10-14T15:20:00Z"));
  assert.equal(flaky.calls, 2);
});

test("SEC-104: staff consent revocation requires a human with notify:manage", async () => {
  const e = await apiEnv((c) => {
    c.messageProvider = "console";
  });
  const admin = await createTestActor(e, {
    name: "Test notification admin",
    roles: ["system_admin"],
  });
  const reader = await createTestActor(e, {
    name: "Test policy reader",
    roles: ["policy_staff"],
  });
  const n = new NotificationService(e.db, e.cfg, e.audit, e.key);
  await n.grantConsent(admin.principal, consent());
  await n.schedule(
    admin.principal,
    sched({ milestone: "sec-104", sendAfter: "2026-10-14T15:00:00Z" }),
  );

  // Unprivileged human is refused via HTTP route and service, with a deny audit entry.
  const readerJar = await reader.signIn();
  const deniedHttp = await e.call(
    readerJar,
    "POST",
    "/api/notifications/consent/revoke",
    {
      caseRef: "260001",
      channel: "sms",
      source: "staff phone call",
    },
  );
  assert.equal(deniedHttp.status, 403);
  await assert.rejects(
    () =>
      n.revokeConsentAsStaff(
        { ...admin.principal, kind: "service" },
        "260001",
        "sms",
        "service call",
      ),
    (err: { status?: number; code?: string }) =>
      err.status === 403 && err.code === "forbidden",
  );
  const denies = (
    await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action='notify.consent.revoke' AND outcome='deny'",
    )
  ).rows;
  assert.equal(denies.length, 2);

  // Authorized human with notify:manage succeeds and cancels waiting notices.
  const adminJar = await admin.signIn();
  const okHttp = await e.call(
    adminJar,
    "POST",
    "/api/notifications/consent/revoke",
    {
      caseRef: "260001",
      channel: "sms",
      source: "household asked by phone",
    },
  );
  assert.equal(okHttp.status, 200);
  assert.equal((okHttp.json as { cancelled: number }).cancelled, 1);
});
