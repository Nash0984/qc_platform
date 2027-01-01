// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Verification tests for the configured client reminders (queued from a letter's response date, sent at their time) and for swapping the email and text provider by configuration, including the open-source SMTP and text-gateway path.
 * @module notify.verify.test
 * @see DE-5.1; DE-5.6
 * @remarks
 * Data handled: synthetic test data only (fabricated phone numbers, addresses and case numbers); the SMTP server is a loopback stand-in inside the test.
 * Access: enforced by the application under test; the tests run as the administrator role.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer, type Socket } from "node:net";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { NotificationService } from "../server/domain/notify/service.js";
import {
  ConsoleProvider,
  registerProvider,
  resolveProvider,
  type OutboundMessage,
  type Provider,
} from "../server/domain/notify/providers.js";
import {
  OpenSourceProvider,
  openProviderFromEnv,
} from "../server/domain/notify/open_providers.js";
import type { AddressInfo } from "node:net";
import type { AgencyConfig } from "../server/config.js";

const consoleP = new ConsoleProvider("unused-secret");
registerProvider(consoleP);
class Named implements Provider {
  sent: OutboundMessage[] = [];
  constructor(public name: string) {}
  async send(m: OutboundMessage) {
    this.sent.push(m);
    return { providerRef: `${this.name}-${this.sent.length}` };
  }
}
const alpha = new Named("alpha"),
  beta = new Named("beta");
registerProvider(alpha);
registerProvider(beta);

const REMINDER = {
  letterKinds: ["verification_request"],
  daysBefore: [7, 1],
  action: "Send the papers we asked for",
  template: "reminder",
};

async function world(provider = "console", reminders: unknown[] = [REMINDER]) {
  const e = await apiEnv((c) => {
    c.messageProvider = provider;
    c.notifications!.reminders = reminders as NonNullable<
      AgencyConfig["notifications"]
    >["reminders"];
  });
  const scenario = await createCaseEligibilityScenario(e);
  const adminActor = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const admin = adminActor.principal;
  const n = new NotificationService(e.db, e.cfg, e.audit, e.key);
  const caseRows = (
    await e.db.query<{ id: string; case_number: string }>(
      "SELECT id, case_number FROM cases ORDER BY case_number LIMIT 3",
    )
  ).rows as { id: string; case_number: string }[];
  const tmpl = randomUUID();
  await e.db.query(
    "INSERT INTO letter_templates (id,agency_id,kind,language,version,title,body,status,authored_by) VALUES ($1,$2,'verification_request','en',1,'Verification request','Body','approved',$3)",
    [tmpl, e.cfg.agencyId, admin.id],
  );
  const letter = (
    caseId: string,
    kind: string,
    due: string,
    status = "batched",
  ) =>
    e.db.query(
      "INSERT INTO letters (id,agency_id,case_id,template_id,kind,template_version,rendered,sent_on,response_due,status,created_by) VALUES ($1,$2,$3,$4,$5,1,'text','2026-10-01',$6,$7,$8)",
      [randomUUID(), e.cfg.agencyId, caseId, tmpl, kind, due, status, admin.id],
    );
  const consent = (caseRef: string, channel: string, address: string) =>
    n.grantConsent(admin, {
      caseRef,
      channel,
      address,
      source: "told the reviewer by phone",
      language: "en",
      timezone: "America/New_York",
    });
  const list = async (caseRef: string) =>
    (
      (await n.list(admin, caseRef)) as {
        channel: string;
        milestone: string;
        sendAfter: string;
        status: string;
      }[]
    )
      .map((m) => ({
        channel: m.channel,
        milestone: m.milestone.replace(/^letter:[0-9a-f-]+:/, ""),
        at: new Date(m.sendAfter).toISOString(),
        status: m.status,
      }))
      .sort(
        (a, b) =>
          a.at.localeCompare(b.at) || a.channel.localeCompare(b.channel),
      );
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  return {
    cfg: e.cfg,
    db: e.db,
    n,
    admin,
    sup,
    caseRows,
    letter,
    consent,
    list,
  };
}

test("DE-5.1: a text and an email reminder are queued at each configured point and sent at that time, once", async () => {
  const w = await world();
  const [c1] = w.caseRows;
  await w.letter(c1.id, "verification_request", "2026-10-20");
  await w.consent(c1.case_number, "sms", "+13025550123");
  await w.consent(c1.case_number, "email", "client@demo.example");
  consoleP.sent.length = 0;
  const now = new Date("2026-10-10T12:00:00Z");
  assert.deepEqual(await w.n.scheduleReminders(now), { queued: 4 });
  // 7 days and 1 day before 20 October, at 14:00 UTC (10:00 in New York, outside quiet hours).
  assert.deepEqual(await w.list(c1.case_number), [
    {
      channel: "email",
      milestone: "d7",
      at: "2026-10-13T14:00:00.000Z",
      status: "scheduled",
    },
    {
      channel: "sms",
      milestone: "d7",
      at: "2026-10-13T14:00:00.000Z",
      status: "scheduled",
    },
    {
      channel: "email",
      milestone: "d1",
      at: "2026-10-19T14:00:00.000Z",
      status: "scheduled",
    },
    {
      channel: "sms",
      milestone: "d1",
      at: "2026-10-19T14:00:00.000Z",
      status: "scheduled",
    },
  ]);
  // Nothing goes early.
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-13T13:59:00Z"))).sent,
    0,
  );
  // At the first point both channels send.
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-13T14:01:00Z"))).sent,
    2,
  );
  assert.deepEqual(consoleP.sent.map((m) => [m.channel, m.to, m.body]).sort(), [
    [
      "email",
      "client@demo.example",
      `Case ${c1.case_number}: Send the papers we asked for. Call 555-0100.`,
    ],
    [
      "sms",
      "+13025550123",
      `Case ${c1.case_number}: Send the papers we asked for. Call 555-0100. Reply STOP to opt out.`,
    ],
  ]);
  // Running the scheduler again queues nothing new, and the second point sends on its day.
  assert.deepEqual(
    await w.n.scheduleReminders(new Date("2026-10-13T15:00:00Z")),
    { queued: 0 },
  );
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-19T14:01:00Z"))).sent,
    2,
  );
  assert.equal(consoleP.sent.length, 4);
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-21T00:00:00Z"))).sent,
    0,
  );
});

test("DE-5.1: no reminder goes to a client without consent, for another letter kind, for a past due date, or when none are configured", async () => {
  const w = await world();
  const [c1, c2, c3] = w.caseRows;
  await w.letter(c1.id, "verification_request", "2026-10-20"); // no consent
  await w.letter(c2.id, "interview_request", "2026-10-20"); // kind not configured
  await w.letter(c3.id, "verification_request", "2026-10-05"); // already past
  for (const c of [c1, c2, c3])
    if (c !== c1) await w.consent(c.case_number, "sms", "+13025550124");
  assert.deepEqual(
    await w.n.scheduleReminders(new Date("2026-10-10T12:00:00Z")),
    { queued: 0 },
  );
  assert.deepEqual(await w.n.list(w.admin), []);
  // A letter not yet batched is not a letter the client holds.
  await w.letter(c3.id, "verification_request", "2026-10-20", "generated");
  assert.deepEqual(
    await w.n.scheduleReminders(new Date("2026-10-10T12:00:00Z")),
    { queued: 0 },
  );
  // A State that configures no reminders gets none, even with consent and a due letter.
  const none = await world("console", []);
  await none.letter(none.caseRows[0].id, "verification_request", "2026-10-20");
  await none.consent(none.caseRows[0].case_number, "sms", "+13025550123");
  assert.deepEqual(
    await none.n.scheduleReminders(new Date("2026-10-10T12:00:00Z")),
    { queued: 0 },
  );
});

test("DE-5.1: a point already passed is skipped, never sent late", async () => {
  const w = await world();
  const [c1] = w.caseRows;
  await w.letter(c1.id, "verification_request", "2026-10-20");
  await w.consent(c1.case_number, "sms", "+13025550123");
  // On 15 October the 7-day point (13 October) is gone; only the 1-day point (19 October) is queued.
  assert.deepEqual(
    await w.n.scheduleReminders(new Date("2026-10-15T12:00:00Z")),
    { queued: 1 },
  );
  assert.deepEqual(await w.list(c1.case_number), [
    {
      channel: "sms",
      milestone: "d1",
      at: "2026-10-19T14:00:00.000Z",
      status: "scheduled",
    },
  ]);
});

// ---- DE-5.6 ----

test("DE-5.6: the provider named in configuration is the one that sends; changing the name changes the sender", async () => {
  alpha.sent.length = 0;
  beta.sent.length = 0;
  const run = async (provider: string) => {
    const w = await world(provider, []);
    const [c1] = w.caseRows;
    await w.consent(c1.case_number, "sms", "+13025550123");
    await w.n.schedule(w.admin, {
      caseRef: c1.case_number,
      channel: "sms",
      template: "interview",
      milestone: "interview-7d",
      action: "Call to book your interview",
      sendAfter: "2026-10-14T15:00:00Z",
    });
    return (await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"))).sent;
  };
  assert.equal(await run("alpha"), 1);
  assert.deepEqual([alpha.sent.length, beta.sent.length], [1, 0]);
  assert.equal(await run("beta"), 1);
  assert.deepEqual([alpha.sent.length, beta.sent.length], [1, 1]);
  assert.equal(resolveProvider("alpha"), alpha);
  assert.equal(resolveProvider("beta"), beta);
  // Negative: no name, or a name nobody registered, never falls back to another sender.
  assert.throws(
    () => resolveProvider(undefined),
    (e: { code?: string }) => e.code === "PROVIDER_NOT_CONFIGURED",
  );
  assert.throws(
    () => resolveProvider("gamma"),
    (e: { code?: string }) => e.code === "PROVIDER_UNKNOWN",
  );
});

/** A loopback SMTP server that keeps the envelope and body of each message it accepts. */
function fakeSmtp(disconnectAfterAccept = false): Promise<{
  close: () => Promise<void>;
  port: number;
  mails: { from: string; to: string; data: string }[];
}> {
  const mails: { from: string; to: string; data: string }[] = [];
  const sockets = new Set<Socket>();
  const server = createServer((sock) => {
    sockets.add(sock);
    sock.once("close", () => sockets.delete(sock));
    let inData = false,
      buf = "",
      cur = { from: "", to: "", data: "" };
    sock.write("220 test ESMTP\r\n");
    sock.on("data", (chunk) => {
      buf += chunk.toString();
      let i: number;
      while (
        inData
          ? (i = buf.indexOf("\r\n.\r\n")) >= 0
          : (i = buf.indexOf("\r\n")) >= 0
      ) {
        if (inData) {
          cur.data = buf.slice(0, i);
          buf = buf.slice(i + 5);
          inData = false;
          mails.push(cur);
          cur = { from: "", to: "", data: "" };
          if (disconnectAfterAccept) {
            sock.destroy();
            return;
          }
          sock.write("250 queued\r\n");
          continue;
        }
        const line = buf.slice(0, i);
        buf = buf.slice(i + 2);
        if (/^EHLO/i.test(line)) sock.write("250 test\r\n");
        else if (/^MAIL FROM:/i.test(line)) {
          cur.from = /<([^>]*)>/.exec(line)![1];
          sock.write("250 ok\r\n");
        } else if (/^RCPT TO:/i.test(line)) {
          cur.to = /<([^>]*)>/.exec(line)![1];
          sock.write("250 ok\r\n");
        } else if (/^DATA/i.test(line)) {
          inData = true;
          sock.write("354 go\r\n");
        } else if (/^QUIT/i.test(line)) {
          sock.write("221 bye\r\n");
          sock.end();
        } else sock.write("250 ok\r\n");
      }
    });
  });
  return new Promise((res) =>
    server.listen(0, "127.0.0.1", () =>
      res({
        port: (server.address() as AddressInfo).port,
        mails,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            for (const socket of sockets) socket.destroy();
          }),
      }),
    ),
  );
}

test("DE-5.6: the open-source provider sends email through the State's SMTP server and text through its gateway, from settings alone", async () => {
  const smtp = await fakeSmtp();
  const calls: {
    url: string;
    init: { method: string; headers: Record<string, string>; body: string };
  }[] = [];
  let gatewayOk = true;
  const fetcher = (async (
    url: string,
    init: (typeof calls)[number]["init"],
  ) => {
    calls.push({ url, init });
    return gatewayOk
      ? { ok: true, json: async () => ({ id: "gw-77" }) }
      : { ok: false, status: 429, json: async () => ({}) };
  }) as unknown as typeof fetch;
  const open = new OpenSourceProvider(
    {
      smtpUrl: `smtp://127.0.0.1:${smtp.port}`,
      from: "snap-office@state.example",
      smsUrl: "http://gateway.test/send",
      smsToken: "tok-123",
      outboundHosts: ["127.0.0.1", "gateway.test"],
    },
    fetcher,
  );
  registerProvider(open);
  try {
    const w = await world("open-source", []);
    const [c1] = w.caseRows;
    await w.consent(c1.case_number, "email", "client@demo.example");
    await w.consent(c1.case_number, "sms", "+13025550123");
    for (const channel of ["email", "sms"])
      await w.n.schedule(w.admin, {
        caseRef: c1.case_number,
        channel,
        template: "interview",
        milestone: `m-${channel}`,
        action: "Call to book your interview",
        sendAfter: "2026-10-14T15:00:00Z",
      });
    const r = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
    assert.deepEqual([r.sent, r.failed], [2, 0]);
    // Email: envelope from the setting, to the client, body is the approved message.
    assert.equal(smtp.mails.length, 1);
    assert.equal(smtp.mails[0].from, "snap-office@state.example");
    assert.equal(smtp.mails[0].to, "client@demo.example");
    assert.ok(
      smtp.mails[0].data.includes(
        `Case ${c1.case_number}: Call to book your interview. Call 555-0100.`,
      ),
      smtp.mails[0].data,
    );
    // Text: one POST to the gateway with the bearer token and the message.
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "http://gateway.test/send");
    assert.equal(calls[0].init.method, "POST");
    assert.equal(calls[0].init.headers.authorization, "Bearer tok-123");
    assert.deepEqual(JSON.parse(calls[0].init.body), {
      to: "+13025550123",
      message: `Case ${c1.case_number}: Call to book your interview. Call 555-0100. Reply STOP to opt out.`,
    });
    // Negative: a refusing gateway fails the message, which waits for a retry; it is not shown as sent.
    gatewayOk = false;
    await w.n.schedule(w.admin, {
      caseRef: c1.case_number,
      channel: "sms",
      template: "interview",
      milestone: "m-again",
      action: "Call to book your interview",
      sendAfter: "2026-10-14T16:00:00Z",
    });
    const f = await w.n.dispatchDue(new Date("2026-10-14T16:01:00Z"));
    assert.deepEqual([f.sent, f.failed], [0, 1]);
    const row = (
      await w.db.query<{
        status: string;
        attempts: number;
        last_error: string | null;
      }>(
        "SELECT status, attempts, last_error FROM notification_messages WHERE milestone='m-again'",
      )
    ).rows[0];
    assert.deepEqual(
      [row.status, row.attempts, row.last_error],
      ["scheduled", 1, "The message provider refused the notice."],
    );
  } finally {
    await smtp.close();
  }
});

test("the SMTP pool does not send a household notice again after losing the acceptance reply", async (t) => {
  const smtp = await fakeSmtp(true);
  t.after(smtp.close);
  const open = new OpenSourceProvider({
    smtpUrl: `smtp://127.0.0.1:${smtp.port}`,
    from: "snap-office@state.example",
    outboundHosts: ["127.0.0.1"],
  });
  registerProvider(open);
  const w = await world("open-source", []);
  const [c1] = w.caseRows;
  await w.consent(c1.case_number, "email", "client@demo.example");
  await w.n.schedule(w.admin, {
    caseRef: c1.case_number,
    channel: "email",
    template: "interview",
    milestone: "uncertain-email",
    action: "Call to book your interview",
    sendAfter: "2026-10-14T15:00:00Z",
  });
  const result = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  assert.deepEqual([result.sent, result.blocked], [0, 1]);
  assert.equal((await w.list(c1.case_number))[0].status, "blocked");
  assert.equal(
    (await w.n.dispatchDue(new Date("2026-10-14T16:01:00Z"))).sent,
    0,
  );
  assert.equal(
    smtp.mails.length,
    1,
    "the SMTP server received only one message",
  );
});

test("DE-5.6: the open-source provider is built only from the settings present, and refuses a channel it has no setting for", async () => {
  const hosts = ["127.0.0.1", "gateway.test"];
  assert.equal(openProviderFromEnv({}, hosts), null);
  assert.equal(openProviderFromEnv({}, hosts, "a@state.example"), null);
  assert.equal(
    openProviderFromEnv(
      { SMTP_URL: "smtp://127.0.0.1:1" },
      hosts,
      "a@state.example",
    )?.name,
    "open-source",
  );
  assert.equal(
    openProviderFromEnv({ SMS_GATEWAY_URL: "http://gateway.test/send" }, hosts)
      ?.name,
    "open-source",
  );
  // X-21.1: a mail server or text gateway that is not on outboundHosts is refused at start-up.
  assert.throws(
    () =>
      openProviderFromEnv({ SMS_GATEWAY_URL: "http://gateway.test/send" }, []),
    (e: { code?: string }) => e.code === "OUTBOUND_HOST_BLOCKED",
  );
  assert.throws(
    () =>
      openProviderFromEnv(
        { SMTP_URL: "smtp://mail.elsewhere.example:25" },
        hosts,
      ),
    (e: { code?: string }) => e.code === "OUTBOUND_HOST_BLOCKED",
  );
  // SEC-105 & SEC-114: production requires TLS on SMTP and HTTPS on the text gateway.
  assert.throws(
    () =>
      openProviderFromEnv(
        { SMS_GATEWAY_URL: "http://gateway.test/send" },
        hosts,
        undefined,
        true,
      ),
    /must use https:\/\//,
  );
  assert.throws(
    () =>
      openProviderFromEnv(
        { SMTP_URL: "ftp://127.0.0.1:21" },
        hosts,
        "a@state.example",
        true,
      ),
    /SMTP_URL in production must use smtps:\/\/ or smtp:\/\//,
  );
  assert.equal(
    openProviderFromEnv(
      {
        SMTP_URL: "smtp://127.0.0.1:587",
        SMS_GATEWAY_URL: "https://gateway.test/send",
      },
      hosts,
      "a@state.example",
      true,
    )?.name,
    "open-source",
  );
  assert.equal(
    openProviderFromEnv(
      { SMTP_URL: "smtps://127.0.0.1:465" },
      hosts,
      "a@state.example",
      true,
    )?.name,
    "open-source",
  );
  // Resend HTTPS API (port 443): allowed when api.resend.com:443 is listed, refused otherwise,
  // and takes precedence over SMTP_URL without requiring the unused SMTP host on outboundHosts.
  assert.throws(
    () => openProviderFromEnv({ RESEND_API_KEY: "re_test_123" }, hosts),
    (e: { code?: string }) => e.code === "OUTBOUND_HOST_BLOCKED",
  );
  assert.equal(
    openProviderFromEnv(
      {
        RESEND_API_KEY: "re_test_123",
        SMTP_URL: "smtps://resend:key@smtp.elsewhere.example:465",
      },
      ["api.resend.com:443"],
      "no-reply@state.example",
    )?.name,
    "open-source",
  );
  const resendCalls: {
    url: string;
    init: {
      method: string;
      redirect?: string;
      headers: Record<string, string>;
      body: string;
    };
  }[] = [];
  let resendStatus = 200;
  const resendProvider = new OpenSourceProvider(
    {
      resendApiKey: "re_live_token",
      from: "no-reply@state.example",
      outboundHosts: ["api.resend.com:443"],
    },
    ((url: string, init: (typeof resendCalls)[number]["init"]) => {
      resendCalls.push({ url, init });
      return Promise.resolve({
        ok: resendStatus >= 200 && resendStatus < 300,
        status: resendStatus,
        json: () => Promise.resolve({ id: "resend-msg-42" }),
      });
    }) as unknown as typeof fetch,
  );
  const sent = await resendProvider.send({
    to: "visitor@example.test",
    body: "Verify your account",
    subject: "Verify account",
    fromName: "Demonstration State",
    language: "en",
    channel: "email",
  });
  assert.equal(sent.providerRef, "resend-msg-42");
  assert.equal(resendCalls.length, 1);
  assert.equal(resendCalls[0].url, "https://api.resend.com/emails");
  assert.equal(resendCalls[0].init.method, "POST");
  assert.equal(resendCalls[0].init.redirect, "error");
  assert.equal(
    resendCalls[0].init.headers.authorization,
    "Bearer re_live_token",
  );
  assert.deepEqual(JSON.parse(resendCalls[0].init.body), {
    from: "Demonstration State <no-reply@state.example>",
    to: ["visitor@example.test"],
    subject: "Verify account",
    text: "Verify your account",
  });
  resendStatus = 422;
  await assert.rejects(
    resendProvider.send({
      to: "visitor@example.test",
      body: "x",
      language: "en",
      channel: "email",
    }),
    (e: { code?: string }) => e.code === "SEND_FAILED",
  );
  resendStatus = 502;
  await assert.rejects(
    resendProvider.send({
      to: "visitor@example.test",
      body: "x",
      language: "en",
      channel: "email",
    }),
    /did not confirm delivery/,
  );
  const textOnly = new OpenSourceProvider(
    { smsUrl: "http://gateway.test/send", outboundHosts: hosts },
    (async () => ({
      ok: true,
      json: async () => ({}),
    })) as unknown as typeof fetch,
  );
  await assert.rejects(
    textOnly.send({
      to: "a@b.example",
      body: "x",
      language: "en",
      channel: "email",
    }),
    (e: { code?: string }) => e.code === "PROVIDER_NOT_CONFIGURED",
  );
  const mailOnly = new OpenSourceProvider({
    smtpUrl: "smtp://127.0.0.1:1",
    from: "a@state.example",
    outboundHosts: hosts,
  });
  await assert.rejects(
    mailOnly.send({
      to: "+13025550123",
      body: "x",
      language: "en",
      channel: "sms",
    }),
    (e: { code?: string }) => e.code === "PROVIDER_NOT_CONFIGURED",
  );
  await assert.rejects(
    mailOnly.send({ to: "x", body: "x", language: "en", channel: "voice" }),
    (e: { code?: string }) => e.code === "CHANNEL_UNSUPPORTED",
  );
});

test("a role without contact permission rights is refused with who can record it, named from the roles that hold the permission", async () => {
  const w = await world();
  const who = w.n.policy.roleNamesHolding("notify:manage")!;
  await assert.rejects(
    w.n.grantConsent(w.sup, {
      caseRef: w.caseRows[0].case_number,
      channel: "sms",
      address: "+13025550100",
      source: "told the reviewer by phone",
      language: "en",
      timezone: "America/New_York",
    }),
    (e: { status?: number; message: string }) =>
      e.status === 403 &&
      e.message ===
        `You do not have permission to record contact permission. Ask someone with the ${who} role to do it.`,
  );
});

test("with no sender set up, the delivery job sends nothing, keeps the notice queued and does not fail", async () => {
  const w = await world();
  const caseRef = w.caseRows[0].case_number;
  await w.consent(caseRef, "sms", "+13025550100");
  await w.n.schedule(w.admin, {
    caseRef,
    channel: "sms",
    milestone: "no-sender",
    action: "Send the papers we asked for",
    template: "reminder",
    sendAfter: "2026-10-14T15:00:00.000Z",
  });
  delete w.cfg.messageProvider;
  const result = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
  assert.deepEqual(result, { sent: 0, failed: 0, blocked: 0, deferred: 0 });
  assert.equal((await w.list(caseRef))[0].status, "scheduled");
});

test("SEC-118: contact address is sealed at rest, decrypted on send, revokes on STOP with or without CALL_HASH_KEY, and reads legacy plaintext rows", async () => {
  const sent: string[] = [];
  registerProvider({
    name: "sec118-test",
    send(msg) {
      sent.push(msg.to);
      return Promise.resolve({ providerRef: `ref-${sent.length}` });
    },
    parseInbound(_h, body) {
      return body as { from: string; text: string };
    },
  });
  const savedHashKey = process.env.CALL_HASH_KEY;
  try {
    process.env.CALL_HASH_KEY = "sec118-synthetic-hash-key";
    const w = await world("sec118-test");
    const caseRef = w.caseRows[0].case_number;
    const phone = "+13025550199";
    await w.consent(caseRef, "sms", phone);
    const stored = (
      await w.db.query<{ address: string; address_hash: string | null }>(
        "SELECT address, address_hash FROM contact_preferences WHERE agency_id=$1 AND case_ref=$2 AND channel='sms'",
        [w.cfg.agencyId, caseRef],
      )
    ).rows[0];
    assert.ok(stored.address.startsWith("enc:v1:"));
    assert.equal(stored.address.includes(phone), false);
    assert.ok(stored.address_hash);

    await w.n.schedule(w.admin, {
      caseRef,
      channel: "sms",
      milestone: "sec118-sealed",
      action: "Send the papers we asked for",
      template: "reminder",
      sendAfter: "2026-10-14T15:00:00.000Z",
    });
    const dispatched = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
    assert.equal(dispatched.sent, 1);
    assert.deepEqual(sent, [phone]);

    const revokedIndexed = await w.n.handleInbound(
      {},
      { from: phone, text: "STOP" },
      "/webhook",
    );
    assert.equal(revokedIndexed.revoked, 1);

    // Re-grant with CALL_HASH_KEY unset to verify fallback scan + decrypt matching.
    delete process.env.CALL_HASH_KEY;
    await w.consent(caseRef, "sms", phone);
    const revokedFallback = await w.n.handleInbound(
      {},
      { from: phone, text: "STOP" },
      "/webhook",
    );
    assert.equal(revokedFallback.revoked, 1);

    // Legacy unsealed row remains readable for delivery.
    const legacyRef = w.caseRows[1].case_number;
    const legacyPhone = "+13025550188";
    await w.db.query(
      "INSERT INTO contact_preferences (agency_id,case_ref,channel,address,consent,consented_at,source,language,timezone) VALUES ($1,$2,'sms',$3,'granted',now(),'legacy','en','America/New_York')",
      [w.cfg.agencyId, legacyRef, legacyPhone],
    );
    await w.n.schedule(w.admin, {
      caseRef: legacyRef,
      channel: "sms",
      milestone: "sec118-legacy",
      action: "Send the papers we asked for",
      template: "reminder",
      sendAfter: "2026-10-14T15:00:00.000Z",
    });
    const legacySent = await w.n.dispatchDue(new Date("2026-10-14T15:01:00Z"));
    assert.equal(legacySent.sent, 1);
    assert.deepEqual(sent, [phone, legacyPhone]);
  } finally {
    if (savedHashKey === undefined) delete process.env.CALL_HASH_KEY;
    else process.env.CALL_HASH_KEY = savedHashKey;
  }
});
