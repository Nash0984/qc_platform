// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the hourly check with the State's sign-in (DE-7.4): a session from a provider is refused once its check is due, a trip back to the same provider keeps it (same second factor, same end time, new token), and a refusal, another person or a planted return ends it. An open event stream sends a ping every 25 seconds while its session holds and closes on the first check after the session ends.
 * @module idp_recheck.test
 * @see DE-7.4; NIST AC-2(13); RFC 9700 sec. 4.7.1; OWASP Session Management Cheat Sheet
 * @remarks
 * Data handled: invented test accounts and a throwaway signing key; no real data.
 * Access: none - a stand-in OpenID provider runs on a local port; the platform runs in an in-memory test database.
 */
import { test, after, mock } from "node:test";
import assert from "node:assert/strict";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { randomUUID } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { apiEnv, BASE_URL } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { loadStateConfig, AgencyConfigSchema } from "../server/config.js";
import type { AgencyConfig } from "../server/config.js";
import type { AddressInfo } from "node:net";

const CLIENT = "qc-platform-test";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = {
  ...(await exportJWK(publicKey)),
  kid: "k1",
  alg: "RS256",
  use: "sig",
};

/** What the stand-in provider does at its next sign-in: let a subject in, or refuse. */
const idpState: { sub: string; refuse: boolean } = {
  sub: "sub-reviewer1",
  refuse: false,
};
const codes = new Map<string, { nonce: string; sub: string }>();
let alternateAuthorizationEndpoint: string | undefined;

/** A stand-in OpenID provider: discovery, keys, an authorization endpoint that answers at once, and a token endpoint. */
async function handleIdpRequest(req: IncomingMessage, res: ServerResponse) {
  const base = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;
  const u = new URL(req.url!, base);
  if (u.pathname === "/.well-known/openid-configuration") {
    res.setHeader("content-type", "application/json");
    return res.end(
      JSON.stringify({
        issuer: base,
        authorization_endpoint:
          alternateAuthorizationEndpoint ?? `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        code_challenge_methods_supported: ["S256"],
      }),
    );
  }
  if (u.pathname === "/jwks") {
    res.setHeader("content-type", "application/json");
    return res.end(JSON.stringify({ keys: [jwk] }));
  }
  if (u.pathname === "/auth") {
    const back = new URL(u.searchParams.get("redirect_uri")!);
    back.searchParams.set("state", u.searchParams.get("state")!);
    if (idpState.refuse) back.searchParams.set("error", "access_denied");
    else {
      const code = randomUUID();
      codes.set(code, {
        nonce: u.searchParams.get("nonce")!,
        sub: idpState.sub,
      });
      back.searchParams.set("code", code);
    }
    res.statusCode = 302;
    res.setHeader("location", back.href);
    return res.end();
  }
  if (u.pathname === "/token") {
    let body = "";
    for await (const c of req) body += c;
    const c = codes.get(new URLSearchParams(body).get("code") ?? "");
    res.setHeader("content-type", "application/json");
    if (!c) {
      res.statusCode = 400;
      return res.end(JSON.stringify({ error: "invalid_grant" }));
    }
    codes.delete(new URLSearchParams(body).get("code")!);
    const id_token = await new SignJWT({
      nonce: c.nonce,
      amr: ["mfa"],
      acr: "phr",
      auth_time: Math.floor(Date.now() / 1000),
    })
      .setProtectedHeader({ alg: "RS256", kid: "k1" })
      .setIssuer(base)
      .setAudience(CLIENT)
      .setSubject(c.sub)
      .setIssuedAt()
      .setExpirationTime("5m")
      .sign(privateKey);
    return res.end(
      JSON.stringify({
        access_token: "x",
        token_type: "Bearer",
        expires_in: 300,
        id_token,
      }),
    );
  }
  res.statusCode = 404;
  return res.end("{}");
}
const idp: Server = createServer((req, res) => {
  void handleIdpRequest(req, res).catch((err) => {
    if (!res.headersSent) res.statusCode = 500;
    res.end(String(err));
  });
});
await new Promise<void>((r) => idp.listen(0, "127.0.0.1", r));
after(() => idp.close());
const ISSUER = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;

/** A browser: cookies by name, sent on every request. */
class Browser {
  jar = new Map<string, string>();
  get cookie() {
    return [...this.jar].map(([k, v]) => `${k}=${v}`).join("; ");
  }
  take(sc: string | string[] | undefined) {
    for (const line of ([] as string[]).concat(sc ?? [])) {
      const [kv] = line.split(";");
      const i = kv.indexOf("=");
      this.jar.set(kv.slice(0, i), kv.slice(i + 1));
    }
  }
  session() {
    return this.jar.get("qcp_session");
  }
}

async function world() {
  const e = await apiEnv((c: AgencyConfig) => {
    c.auth.oidc.providers = [
      {
        id: "test",
        label: "Test sign-in",
        issuer: ISSUER,
        clientId: CLIENT,
        clientSecret: "x",
        allowInsecureHttp: true,
        trustIdpMfa: true,
      },
    ];
    // X-21.1: the test provider is the only host this deployment may call.
    c.outboundHosts = [new URL(ISSUER).host];
  });
  const supervisor = await createTestActor(e, {
    email: "supervisor@example.test",
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    email: "reviewer.one@example.test",
    name: "Test QC reviewer one",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const otherReviewer = await createTestActor(e, {
    email: "reviewer.two@example.test",
    name: "Test QC reviewer two",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const uid = reviewer.id;
  const other = otherReviewer.id;
  await e.db.query(
    "UPDATE users SET idp_issuer=$2, idp_subject=$3 WHERE id=$1",
    [uid, ISSUER, "sub-reviewer1"],
  );
  await e.db.query(
    "UPDATE users SET idp_issuer=$2, idp_subject=$3 WHERE id=$1",
    [other, ISSUER, "sub-reviewer2"],
  );
  const req = async (
    b: Browser,
    method: string,
    url: string,
    csrf?: string,
  ) => {
    const r = await e.app.inject({
      method: method as "GET",
      url,
      headers: {
        ...(b.cookie ? { cookie: b.cookie } : {}),
        ...(csrf ? { "x-csrf-token": csrf } : {}),
      },
    });
    b.take(r.headers["set-cookie"]);
    let json = null;
    try {
      json = r.json();
    } catch {
      /* redirect */
    }
    return {
      status: r.statusCode,
      location: r.headers.location,
      json,
    };
  };
  /** Start at the platform, go to the provider, come back. Returns the platform's final answer. */
  const federate = async (
    b: Browser,
    start = "/api/auth/oidc/test/start",
    carry?: Browser,
  ) => {
    const s = await req(b, "GET", start);
    assert.equal(s.status, 302);
    const authorize = new URL(s.location!);
    assert.equal(authorize.origin, ISSUER, "only the configured IdP origin");
    assert.equal(authorize.pathname, "/auth");
    assert.equal(
      authorize.searchParams.get("redirect_uri"),
      `${BASE_URL}/api/auth/oidc/test/callback`,
      "the callback stays on the configured platform route",
    );
    const atIdp = await fetch(s.location!, { redirect: "manual" });
    const cb = new URL(atIdp.headers.get("location")!);
    return req(carry ?? b, "GET", cb.pathname + cb.search);
  };
  const sessionRow = async (_b: Browser) =>
    (
      await e.db.query<{
        id_hash: string;
        user_id: string;
        created_at: Date;
        last_seen: Date;
        absolute_expires: Date;
        stage: string;
        aal: number;
        mfa_at: Date | null;
        csrf: string;
        ip: string | null;
        ua: string | null;
        revoked_at: Date | null;
        idp_provider: string | null;
        idp_checked_at: Date | null;
      }>(
        "SELECT * FROM sessions WHERE user_id=$1 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1",
        [uid],
      )
    ).rows[0];
  /** Moves the last check back in time, as if the hour has passed. */
  const age = (minutes: number) =>
    e.db.query(
      "UPDATE sessions SET idp_checked_at = idp_checked_at - make_interval(mins => $1) WHERE idp_provider IS NOT NULL",
      [minutes],
    );
  const audits = async (action: string) =>
    (
      await e.db.query<{ outcome: string; detail: string }>(
        "SELECT outcome, detail FROM audit_log WHERE action=$1 ORDER BY seq",
        [action],
      )
    ).rows.map((r) => ({
      outcome: r.outcome,
      detail: typeof r.detail === "string" ? JSON.parse(r.detail) : r.detail,
    }));
  return {
    e,
    uid,
    other,
    supervisor,
    req,
    federate,
    sessionRow,
    age,
    audits,
  };
}

test("a provider session runs normally until its hourly check is due, then only sign-out works", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  const back = await w.federate(b);
  assert.equal(back.location, "/");
  const me = await w.req(b, "GET", "/api/auth/me");
  assert.equal(me.json.stage, "full");
  assert.equal(me.json.recheck.provider, "test");
  assert.equal(me.json.recheck.due, false);
  assert.ok(Date.parse(me.json.recheck.dueAt) - Date.now() > 59 * 60_000);
  assert.equal(
    Date.parse(me.json.recheck.dueAt) - Date.parse(me.json.recheck.earlyAt),
    10 * 60_000,
  );
  assert.equal((await w.req(b, "GET", "/api/cases")).status, 200);

  await w.age(61);
  const blocked = await w.req(b, "GET", "/api/cases");
  assert.equal(blocked.status, 401);
  assert.equal(blocked.json.error, "reauth_required");
  assert.equal(blocked.json.provider, "test");
  const dueMe = await w.req(b, "GET", "/api/auth/me");
  assert.equal(dueMe.json.recheck.due, true);
  assert.equal(
    dueMe.json.permissions,
    undefined,
    "no profile while the check is due",
  );
  assert.equal(dueMe.json.recheck.start, "/api/auth/oidc/test/start");
  // A refused request does not keep the session alive.
  const seen = (await w.sessionRow(b)).last_seen;
  await w.req(b, "GET", "/api/cases");
  assert.equal(String((await w.sessionRow(b)).last_seen), String(seen));
  // Sign-out still works.
  assert.equal(
    (await w.req(b, "POST", "/api/auth/logout", dueMe.json.csrf)).status,
    200,
  );
  assert.equal((await w.req(b, "GET", "/api/cases")).status, 401);
});

test("the trip back keeps the session, its second factor and its end time, replaces its token and returns to the page", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  const before = await w.sessionRow(b);
  const oldCookie = b.session()!;
  await w.age(61);
  const back = await w.federate(
    b,
    "/api/auth/oidc/test/start?return=" +
      encodeURIComponent("/cases/abc?tab=income"),
  );
  assert.equal(back.status, 302);
  assert.equal(back.location, "/#/cases/abc?tab=income");
  assert.notEqual(b.session(), oldCookie, "new session token");
  const after = await w.sessionRow(b);
  assert.equal(
    after.created_at.toString(),
    before.created_at.toString(),
    "same session row",
  );
  assert.equal(
    after.absolute_expires.toString(),
    before.absolute_expires.toString(),
    "8-hour end time unchanged",
  );
  assert.equal(String(after.mfa_at), String(before.mfa_at));
  assert.equal(after.aal, before.aal);
  assert.equal(after.csrf, before.csrf, "other tabs keep their CSRF token");
  assert.ok(Date.now() - new Date(after.idp_checked_at!).getTime() < 60_000);
  assert.equal((await w.req(b, "GET", "/api/cases")).status, 200);
  // The old token no longer works.
  const stale = new Browser();
  stale.jar.set("qcp_session", oldCookie);
  assert.equal((await w.req(stale, "GET", "/api/cases")).status, 401);
  assert.deepEqual(
    (await w.audits("auth.recheck")).map((a) => a.outcome),
    ["success"],
  );
  const n = (
    await w.e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1",
      [w.uid],
    )
  ).rows[0].n;
  assert.equal(n, 1, "no second session was made");
});

test("the provider refusing the check ends the session and sends the person to the sign-in screen", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  await w.age(61);
  idpState.refuse = true;
  const back = await w.federate(b);
  idpState.refuse = false;
  assert.equal(back.location, "/?signin=idp_refused");
  const live = (
    await w.e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
      [w.uid],
    )
  ).rows[0].n;
  assert.equal(live, 0);
  const a = await w.audits("auth.recheck");
  assert.equal(a.at(-1)!.outcome, "failure");
  assert.equal(a.at(-1)!.detail.reason, "provider_refused");
});

test("a person switched off in the platform is refused at once and at the provider return", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  await w.age(61);
  await w.e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [w.uid]);
  assert.equal((await w.req(b, "GET", "/api/cases")).status, 401);
  const back = await w.federate(b);
  assert.equal(back.location, "/?signin=disabled");
  assert.equal((await w.req(b, "GET", "/api/cases")).status, 401);
});

test("another person signing in at the provider ends the first person's session", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  await w.age(61);
  idpState.sub = "sub-reviewer2";
  const back = await w.federate(b);
  idpState.sub = "sub-reviewer1";
  assert.equal(back.status, 302);
  const mine = (
    await w.e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
      [w.uid],
    )
  ).rows[0].n;
  assert.equal(mine, 0);
  const me = await w.req(b, "GET", "/api/auth/me");
  assert.equal(me.json.user.id, w.other);
  assert.equal(
    (await w.audits("auth.recheck")).at(-1)!.detail.reason,
    "other_person",
  );
});

test("a return that finishes in a different browser, or twice, is refused", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  // Planted sign-in: the attacker starts, the victim's browser finishes.
  const attacker = new Browser();
  const victim = new Browser();
  const planted = await w.federate(attacker, undefined, victim);
  assert.equal(planted.location, "/?signin=bad_state");
  assert.equal(victim.session(), undefined);
  // Replay of the same return.
  const b = new Browser();
  const s = await w.req(b, "GET", "/api/auth/oidc/test/start");
  const atIdp = await fetch(s.location!, { redirect: "manual" });
  const cb = new URL(atIdp.headers.get("location")!);
  assert.equal((await w.req(b, "GET", cb.pathname + cb.search)).location, "/");
  assert.equal(
    (await w.req(b, "GET", cb.pathname + cb.search)).location,
    "/?signin=bad_state",
  );
});

test("only a page path inside the app is kept as the place to return to", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  for (const bad of [
    "https://evil.example",
    "//evil.example/x",
    "/%2f%2fevil.example/x",
    "/%252f%252fevil.example/x",
    "/x\\y",
    "/%5cy",
    "/%255cy",
    "javascript:alert(1)",
    "/x\n//evil.example",
    "/x%0a//evil.example",
    "/x%250a//evil.example",
    "/x%0d%0aLocation:%20https://evil.example",
    "/%ZZ",
    "/" + "a".repeat(400),
  ]) {
    const b = new Browser();
    const back = await w.federate(
      b,
      "/api/auth/oidc/test/start?return=" + encodeURIComponent(bad),
    );
    assert.equal(back.location, "/", bad);
  }
});

test("OIDC ignores a callback-supplied return path and refuses an unapproved IdP endpoint", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  const start = await w.req(
    b,
    "GET",
    "/api/auth/oidc/test/start?return=" + encodeURIComponent("/cases/approved"),
  );
  assert.equal(start.status, 302);
  const atIdp = await fetch(start.location!, { redirect: "manual" });
  const callback = new URL(atIdp.headers.get("location")!);
  callback.searchParams.set("return", "https://evil.example/");
  const done = await w.req(b, "GET", callback.pathname + callback.search);
  assert.equal(done.location, "/#/cases/approved");

  alternateAuthorizationEndpoint = "http://127.0.0.1:9/auth";
  try {
    const blockedWorld = await world();
    const blocked = await blockedWorld.req(
      new Browser(),
      "GET",
      "/api/auth/oidc/test/start",
    );
    assert.equal(blocked.location, undefined);
    assert.ok(blocked.status >= 500, "unapproved discovery target is refused");
  } finally {
    alternateAuthorizationEndpoint = undefined;
  }
});

test("sessions without a State sign-in are never sent back, and the check cannot be set above one hour", async () => {
  const w = await world();
  const jar = await w.supervisor.signIn();
  await w.age(600);
  const me = await w.e.call(jar, "GET", "/api/auth/me");
  assert.equal(me.json.recheck, null);
  assert.equal((await w.e.call(jar, "GET", "/api/cases")).status, 200);
  const cfg = loadStateConfig("demo");
  assert.equal(cfg.auth.session.idpRecheckMinutes, 60);
  const over = structuredClone(cfg);
  over.auth.session.idpRecheckMinutes = 61;
  assert.equal(
    AgencyConfigSchema.safeParse(over).success,
    false,
    "AC-2(13) platform limit: at most one hour",
  );
});

test("a session whose provider was removed from the configuration ends when its check is due", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  await w.age(61);
  const saved = w.e.cfg.auth.oidc.providers;
  w.e.cfg.auth.oidc.providers = [];
  const r = await w.req(b, "GET", "/api/cases");
  w.e.cfg.auth.oidc.providers = saved;
  assert.equal(r.status, 401);
  assert.equal(r.json.error, "unauthenticated");
});

test("an escaped address is checked like the plain one, and open event streams see the check fall due", async () => {
  idpState.sub = "sub-reviewer1";
  idpState.refuse = false;
  const w = await world();
  const b = new Browser();
  await w.federate(b);
  const hash = (await w.sessionRow(b)).id_hash;
  assert.equal(await w.e.auth.sessionStillValid(hash), true);
  await w.age(61);
  assert.equal(
    await w.e.auth.sessionStillValid(hash),
    false,
    "the stream helper ends the stream on its next 25-second check",
  );
  const esc = await w.req(b, "GET", "/%61pi/cases");
  assert.equal(esc.status, 401);
  assert.equal(esc.json.error, "reauth_required");
  const enroll = await w.req(b, "POST", "/%61pi/auth/mfa/totp/enroll/start");
  assert.equal(
    enroll.status,
    403,
    "CSRF and the check apply on escaped addresses too",
  );
});

test("an open event stream pings every 25 seconds while the session holds, and closes on the next check after it ends (DE-7.4)", async () => {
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
  const jar = await reviewer.signIn();
  const userId = reviewer.id;
  // Each 25-second check calls auth.sessionStillValid; the test waits for those calls to settle, so a slow database cannot race it.
  const checks: Promise<unknown>[] = [];
  const realCheck = e.auth.sessionStillValid.bind(e.auth);
  mock.method(e.auth, "sessionStillValid", (hash: string) => {
    const p = realCheck(hash);
    checks.push(p);
    return p;
  });
  // The stream subscribes to the board right after it sets its 25-second timer, so a subscription means the timer exists.
  let subscribed: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => (subscribed = resolve));
  const realSubscribe = e.svc.subscribe.bind(e.svc);
  mock.method(
    e.svc,
    "subscribe",
    (...args: Parameters<typeof e.svc.subscribe>) => {
      const off = realSubscribe(...args);
      subscribed();
      return off;
    },
  );
  const settle = async () => {
    await Promise.allSettled(checks);
    for (let i = 0; i < 5; i++)
      await new Promise((resolve) => setImmediate(resolve));
  };
  mock.timers.enable({ apis: ["setInterval"] });
  try {
    const open = e.app.inject({
      method: "GET",
      url: "/api/board/stream",
      headers: { cookie: jar.cookie ?? "" },
    });
    await opened;
    mock.timers.tick(25_000);
    await settle();
    await e.auth.revokeSessions(userId);
    mock.timers.tick(25_000);
    await settle();
    const r = await open;
    assert.equal(r.statusCode, 200);
    assert.equal(r.headers["content-type"], "text/event-stream");
    assert.equal(
      r.payload.split(": ping").length - 1,
      1,
      "one ping while the session held, none after it ended",
    );
    assert.ok(r.payload.startsWith(": connected"));
  } finally {
    mock.timers.reset();
    mock.restoreAll();
  }
});
