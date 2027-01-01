// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file End-to-end tests of the HTTP API through the real app: session stages and CSRF, API keys, step-up re-confirmation, the variance exclusion and negative case fields with the 409 exclusion_not_met reply, and OIDC sign-in with a mock identity provider.
 * @module api.test
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); passwords, software passkeys and tokens are throwaway test values.
 * Access: enforced by the API under test; the tests sign in as demo roles (reviewer, supervisor, admin, adapter key).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { OAuth2Server } from "oauth2-mock-server";
import {
  apiEnv,
  bootWorld,
  BASE_URL,
  enrollPasskey,
  usePasskey,
  jsonArray,
  jsonObject,
  jsonString,
  type SoftPasskey,
} from "./support.js";
import { loadStateConfig, roleName } from "../server/config.js";
import { actionName, detailFields } from "../portal/pages/audit_labels.js";
import { stageMarks } from "../server/domain/stages.js";
import { workCase, workCaseToDetermination } from "./case_work_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";
import { EXCLUSION_LABELS, EXCLUSIONS } from "../server/domain/findings.js";
import {
  NOT_COMPLETE_REASONS,
  SAVE_EXCLUSION_QUESTIONS,
} from "../server/domain/negative_review.js";

interface Jar {
  cookie?: string;
  csrf?: string;
}
async function env(mut?: (c: ReturnType<typeof loadStateConfig>) => void) {
  const { cfg, db, ...built } = await bootWorld(mut);
  const scenario = await createCaseEligibilityScenario(
    { ...built, cfg, db },
    {
      caseCount: 8,
      includeStaffReferences: true,
      sampleMonth: "2025-10",
      localAgencyCode: "047",
      authorizedCents: 19_800,
    },
  );
  const admin = await createTestActor(built, {
    email: "admin@example.test",
    name: "Test Administrator",
    roles: ["system_admin"],
  });
  const auditor = await createTestActor(built, {
    email: "auditor@example.test",
    name: "Test Auditor",
    roles: ["security_auditor"],
  });
  const accounts = {
    reviewerOne: {
      email: scenario.emails.reviewerOne,
      password: scenario.password,
    },
    reviewerTwo: {
      email: scenario.emails.reviewerTwo,
      password: scenario.password,
    },
    supervisor: {
      email: scenario.emails.supervisor,
      password: scenario.password,
    },
    director: {
      email: scenario.emails.director,
      password: scenario.password,
    },
    admin: { email: admin.email, password: admin.password! },
    auditor: { email: auditor.email, password: auditor.password! },
  };
  const P = (role: keyof typeof scenario.ids) =>
    built.auth.principalOf(scenario.ids[role], 2, new Date());
  const call = async (
    jar: Jar,
    method: string,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const r = await built.app.inject({
      method: method as "GET",
      url,
      payload: body as object,
      headers: {
        ...(jar.cookie ? { cookie: jar.cookie } : {}),
        ...(jar.csrf && method !== "GET" ? { "x-csrf-token": jar.csrf } : {}),
        ...headers,
      },
    });
    const sc = r.headers["set-cookie"];
    if (sc) jar.cookie = String(Array.isArray(sc) ? sc[0] : sc).split(";")[0];
    let json: unknown = null;
    try {
      json = r.json<unknown>();
    } catch {
      /* not json */
    }
    return { status: r.statusCode, json, headers: r.headers, body: r.body };
  };
  const keys: Partial<Record<keyof typeof accounts, SoftPasskey>> = {};
  const origin = new URL(BASE_URL).origin;
  const signin = async (role: keyof typeof accounts): Promise<Jar> => {
    const { email, password } = accounts[role];
    const jar: Jar = {};
    const l = await call(jar, "POST", "/api/auth/login", {
      email,
      password,
    });
    assert.equal(l.status, 200);
    const login = jsonObject(l.json);
    jar.csrf = jsonString(login.csrf);
    if (login.stage === "enroll")
      keys[role] = await enrollPasskey(call, jar, origin);
    return jar;
  };
  return {
    ...built,
    cfg,
    db,
    scenario,
    admin,
    auditor,
    P,
    call,
    signin,
    keys,
    origin,
  };
}

test("session stages: password alone cannot reach data; MFA enrolment unlocks it; CSRF is required", async () => {
  const e = await env();
  const reviewerEmail = e.scenario.emails.reviewerOne;
  const jar: Jar = {};
  const l = await e.call(jar, "POST", "/api/auth/login", {
    email: reviewerEmail,
    password: e.scenario.password,
  });
  assert.equal(l.status, 200);
  const login = jsonObject(l.json);
  assert.equal(login.stage, "enroll");
  jar.csrf = jsonString(login.csrf);
  assert.match(String(l.headers["set-cookie"]), /HttpOnly/i);
  assert.match(String(l.headers["set-cookie"]), /SameSite=Strict/i);
  assert.equal(
    jsonObject((await e.call(jar, "GET", "/api/cases")).json).error,
    "mfa_required",
  );
  assert.equal((await e.call({}, "GET", "/api/cases")).status, 401);
  const noCsrf = await e.call(
    { cookie: jar.cookie },
    "POST",
    "/api/auth/mfa/totp/enroll/start",
  );
  assert.equal(noCsrf.status, 403);
  assert.equal(jsonObject(noCsrf.json).error, "csrf");
  // Only the login route itself is exempt. A longer address that starts with the same text still needs the token.
  const lookalike = await e.call(
    { cookie: jar.cookie },
    "POST",
    "/api/auth/login-lookalike",
  );
  assert.equal(lookalike.status, 403);
  assert.equal(jsonObject(lookalike.json).error, "csrf");
  // App codes are refused by default (NIST SP 800-63B-4 sec. 2.2.2); a passkey unlocks the data.
  const s = await e.call(jar, "POST", "/api/auth/mfa/totp/enroll/start");
  assert.equal(s.status, 403);
  assert.equal(jsonObject(s.json).error, "phishing_resistant_required");
  await enrollPasskey(e.call, jar, e.origin);
  const me = await e.call(jar, "GET", "/api/auth/me");
  const meBody = jsonObject(me.json);
  assert.equal(meBody.aal, 2);
  assert.equal(meBody.stage, "full");
  assert.equal((await e.call(jar, "GET", "/api/cases")).status, 200);
  assert.ok(e.cfg.auth.session.cookie);
  assert.equal(me.headers["x-frame-options"], "DENY");
  assert.match(
    String(me.headers["content-security-policy"]),
    /default-src 'self'/,
  );
});

test("the local agency code (380.A.LAC) is set on a case by the person who works it; a code that is not three digits is refused", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const jar = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const row = (
    await e.db.query<{ id: string }>(
      "SELECT id FROM cases WHERE agency_id=$1 AND reviewer_id=$2 ORDER BY id LIMIT 1",
      [e.cfg.agencyId, scenario.ids.reviewerOne],
    )
  ).rows[0];
  const bad = await e.call(jar, "PATCH", `/api/cases/${row.id}`, {
    version: 0,
    localAgencyCode: "47",
  });
  assert.equal(bad.status, 400);
  const ok = await e.call(jar, "PATCH", `/api/cases/${row.id}`, {
    version: 0,
    localAgencyCode: "047",
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const [{ local_agency_code }] = (
    await e.db.query<{ local_agency_code: string }>(
      "SELECT local_agency_code FROM cases WHERE id=$1",
      [row.id],
    )
  ).rows;
  assert.equal(local_agency_code, "047");
});

test("API keys: adapter can ingest but not read; reviewer sees only own cases; admin sees no cases but can manage users; auditor verifies chain", async () => {
  const e = await env();
  const key = await e.auth.createApiKey(
    e.scenario.adapterId,
    "test",
    e.admin.id,
  );
  const c = {
    reviewNo: "990099",
    caseNumber: "TST-API-99",
    type: "Active",
    sampleMonth: "2025-10",
    office: "Test County",
    face: {
      head: "Test API household",
      hh: 1,
      program: "SNAP",
      participation: "Participating",
      address: "199 Test Avenue, Test City",
    },
    ew: {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    },
    authorized: { cents: 19_800 },
  };
  const ok = await e.call({}, "POST", "/api/intake", c, {
    authorization: `Bearer ${key}`,
  });
  assert.equal(ok.status, 200);
  assert.equal(
    (
      await e.call({}, "POST", "/api/intake", c, {
        authorization: `Bearer ${key}`,
      })
    ).status,
    409,
  );
  for (const badOffice of ["=CMD|'/C calc'!A0", "+SUM(1,1)", "A".repeat(61)]) {
    assert.equal(
      (
        await e.call(
          {},
          "POST",
          "/api/intake",
          { ...c, reviewNo: `R-bad-${badOffice.length}`, office: badOffice },
          { authorization: `Bearer ${key}` },
        )
      ).status,
      400,
    );
  }
  assert.equal(
    jsonArray(
      (
        await e.call({}, "GET", "/api/cases", undefined, {
          authorization: `Bearer ${key}`,
        })
      ).json,
    ).length,
    0,
  );
  assert.equal(
    (
      await e.call({}, "POST", "/api/intake", c, {
        authorization: "Bearer qcp_wrong",
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await e.call(
        {},
        "POST",
        "/api/transmittals",
        { fiscalYear: 2026 },
        { authorization: `Bearer ${key}` },
      )
    ).status,
    403,
  );

  const rev = await e.signin("reviewerOne");
  const mine = jsonArray((await e.call(rev, "GET", "/api/cases")).json);
  assert.ok(
    mine.length > 0 &&
      mine.every(
        (x) => jsonObject(x).reviewerId === e.scenario.ids.reviewerOne,
      ),
  );
  const theirs = jsonObject(
    jsonArray(
      (await e.call(await e.signin("reviewerTwo"), "GET", "/api/cases")).json,
    )[0],
  );
  const theirCaseId = jsonString(theirs.id);
  assert.equal(
    (await e.call(rev, "GET", `/api/cases/${theirCaseId}`)).status,
    403,
  );
  assert.equal((await e.call(rev, "GET", "/api/admin/users")).status, 403);
  assert.equal((await e.call(rev, "GET", "/api/audit")).status, 403);

  const adm = await e.signin("admin");
  assert.equal(
    jsonArray((await e.call(adm, "GET", "/api/cases")).json).length,
    0,
  );
  assert.equal(
    jsonArray((await e.call(adm, "GET", "/api/admin/users")).json).length,
    7,
    "only the seven identities explicitly created for this test exist",
  );
  assert.equal(
    (await e.call(adm, "GET", "/api/audit")).status,
    403,
    "admins cannot read the audit log",
  );
  const aud = await e.signin("auditor");
  assert.equal(
    jsonObject((await e.call(aud, "GET", "/api/audit/verify")).json).ok,
    true,
  );
  assert.ok(
    jsonArray(
      jsonObject((await e.call(aud, "GET", "/api/audit")).json).rows,
    ).some((row) => jsonObject(row).actor_name),
    "audit rows carry the name of the person who acted",
  );
  assert.equal(
    jsonArray((await e.call(aud, "GET", "/api/cases")).json).length,
    0,
  );
});

test("step-up: supervisor must re-confirm with a passkey before clearing", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  const sup = await e.signin("supervisor");
  const me = jsonObject((await e.call(sup, "GET", "/api/auth/me")).json);
  assert.equal(me.stepUpValid, true);
  // age the session's MFA time beyond the window
  await e.db.query("UPDATE sessions SET mfa_at = now() - interval '1 hour'");
  const stale = jsonObject((await e.call(sup, "GET", "/api/auth/me")).json);
  assert.equal(stale.stepUpValid, false);
  const cases = jsonArray((await e.call(rev, "GET", "/api/cases")).json).map(
    jsonObject,
  );
  // Work the case to supervisory review: clearing checks every earlier step again.
  await workCase(
    e.svc,
    await e.auth.principalOf(e.scenario.ids.reviewerOne, 2, new Date()),
    jsonString(cases[0].id),
  );
  const caseId = jsonString(cases[0].id);
  const r = await e.call(sup, "POST", `/api/cases/${caseId}/clearance`, {
    decision: "cleared",
  });
  assert.equal(r.status, 401);
  assert.equal(jsonObject(r.json).error, "step_up_required");
  const supervisorPasskey = e.keys.supervisor;
  assert.ok(supervisorPasskey);
  assert.equal(await usePasskey(e.call, sup, supervisorPasskey, "stepup"), 200);
  const ok = await e.call(sup, "POST", `/api/cases/${caseId}/clearance`, {
    decision: "cleared",
  });
  assert.equal(ok.status, 200);
});

test("variance exclusions over HTTP: the reference lists them with plain names, a save takes an exclusion and the negative case fields, and clearing answers 409 exclusion_not_met with each failed check", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  const sup = await e.signin("supervisor");
  const ref = (await e.call(rev, "GET", "/api/reference")).json as {
    EXCLUSIONS: { rule: string; label: string; citation: string }[];
    SAVE_EXCLUSION: Record<string, string>;
    NOT_COMPLETE_REASONS: Record<string, string>;
  };
  assert.deepEqual(
    ref.EXCLUSIONS.map((x) => x.rule),
    Object.keys(EXCLUSIONS),
  );
  assert.ok(ref.EXCLUSIONS.every((x) => x.label === EXCLUSION_LABELS[x.rule]));
  assert.deepEqual(ref.SAVE_EXCLUSION, SAVE_EXCLUSION_QUESTIONS);
  assert.deepEqual(ref.NOT_COMPLETE_REASONS, NOT_COMPLETE_REASONS);

  const cases = (await e.call(rev, "GET", "/api/cases")).json as {
    id: string;
  }[];
  const id = cases[0].id;
  const read = async () =>
    (await e.call(rev, "GET", `/api/cases/${id}`)).json as {
      summary: { version: number };
    };
  const rule = "qc.variance_excl.federal_source_info";
  const finding = {
    elem: 311,
    nature: 38,
    cause: 8,
    finding: 2,
    amount: 4000,
    discovery: 4,
    verified: 4,
    occurrence: 2,
  };
  const facts = {
    "v.info_from_appropriate_federal_source": true,
    "v.correctly_processed_timely": false,
  };
  const save = async (patch: unknown) =>
    e.call(rev, "PATCH", `/api/cases/${id}`, {
      version: (await read()).summary.version,
      patch,
    });
  // More answers than the exclusion has questions are refused before anything is stored.
  const many = await save({
    findings: [
      { ...finding, exclusion: { rule, facts: { ...facts, "v.extra": true } } },
    ],
  });
  assert.equal(many.status, 400);
  assert.match(
    String((many.json as { message?: string }).message),
    /Answer only the questions on the screen for this exclusion\./,
  );
  assert.equal(
    (await save({ findings: [{ ...finding, exclusion: { rule, facts } }] }))
      .status,
    200,
  );
  // The negative case fields: an allowed reason saves, "unable to process" is refused with what to do.
  await e.db.query("UPDATE cases SET case_type='Negative' WHERE id=$1", [
    cases[1].id,
  ]);
  const neg = async (negativeReview: unknown) =>
    e.call(rev, "PATCH", `/api/cases/${cases[1].id}`, {
      version: (
        (await e.call(rev, "GET", `/api/cases/${cases[1].id}`)).json as {
          summary: { version: number };
        }
      ).summary.version,
      patch: { negativeReview },
    });
  assert.equal(
    (
      await neg({
        notCompleteReason: "record_not_found",
        saveExclusion: { "v.save_properly_used": true },
      })
    ).status,
    200,
  );
  const bad = await neg({ notCompleteReason: "unable_to_process" });
  assert.equal(bad.status, 400);
  assert.match(
    String((bad.json as { message?: string }).message),
    /^A negative case is reported not complete for only two reasons/,
  );
  // Clearing re-runs the test: the facts do not meet 7 CFR 275.12(d)(2)(v), so the supervisor gets 409 with the failed check.
  await e.db.query("UPDATE cases SET stage=4 WHERE id=$1", [id]);
  const r = await e.call(sup, "POST", `/api/cases/${id}/clearance`, {
    decision: "cleared",
  });
  assert.equal(r.status, 409);
  assert.deepEqual(r.json, {
    error: "exclusion_not_met",
    message:
      "Return the case to the reviewer: a recorded exclusion does not meet its test",
    detail: [
      {
        ok: false,
        text: `Finding 1: the facts do not meet the exclusion in ${ref.EXCLUSIONS.find((x) => x.rule === rule)!.citation}. Fix the facts if they are wrong, or remove the exclusion so the variance counts in the error`,
      },
    ],
  });
});

test("OIDC: authorization code + PKCE against a mock IdP; JIT provisioning by group; local MFA still required", async () => {
  const { OAuth2Server } = await import("oauth2-mock-server");
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate("RS256");
  await idp.start(0, "127.0.0.1");
  const issuer = idp.issuer.url!;
  idp.service.on(
    "beforeTokenSigning",
    (tok: { payload: Record<string, unknown> }) => {
      tok.payload.email = "newsup@state.example";
      tok.payload.name = "New Supervisor";
      tok.payload.groups = ["qc-sups"];
    },
  );
  const e = await env((c) => {
    c.auth.oidc.providers.push({
      id: "mock",
      label: "State SSO",
      issuer,
      clientId: "qc",
      clientSecret: "secret",
      allowInsecureHttp: true,
      jitProvision: true,
      trustIdpMfa: false,
    });
    c.auth.idpRoleMapping.map = { "qc-sups": ["qc_supervisor"] };
    // X-21.1: the mock provider is the only host this deployment may call.
    c.outboundHosts = [new URL(issuer).host];
  });
  try {
    // The same browser starts and finishes the round trip (RFC 9700 sec. 4.7.1): the start sets the round-trip cookie.
    const jar: Jar = {};
    const start = await e.call(jar, "GET", "/api/auth/oidc/mock/start");
    assert.equal(start.status, 302);
    const loc = String(start.headers.location);
    assert.match(loc, /code_challenge=/);
    assert.match(loc, /code_challenge_method=S256/);
    assert.match(loc, /nonce=/);
    const authz = await fetch(loc, { redirect: "manual" });
    const cb = new URL(String(authz.headers.get("location")));
    const done = await e.call(jar, "GET", cb.pathname + cb.search);
    assert.equal(done.status, 302, done.body);
    assert.equal(done.headers.location, "/");
    const me = jsonObject((await e.call(jar, "GET", "/api/auth/me")).json);
    assert.equal(
      me.stage,
      "enroll",
      "federated login still needs a local second factor unless the IdP is trusted for MFA",
    );
    assert.deepEqual(jsonArray(jsonObject(me.user).roles), ["qc_supervisor"]);
    // tampered state is rejected
    const bad = await e.call({}, "GET", cb.pathname + "?code=abc&state=nope");
    assert.equal(bad.status, 302);
    assert.equal(bad.headers.location, "/?signin=bad_state");
  } finally {
    await idp.stop();
  }
});

test("OIDC: the role claim can be a path inside an object claim", async () => {
  const { OAuth2Server } = await import("oauth2-mock-server");
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate("RS256");
  await idp.start(0, "127.0.0.1");
  const issuer = idp.issuer.url!;
  idp.service.on(
    "beforeTokenSigning",
    (tok: { payload: Record<string, unknown> }) => {
      tok.payload.email = "nested-claim-supervisor@state.example";
      tok.payload.name = "Nested Claim Supervisor";
      tok.payload.public_metadata = { groups: ["qc-sups"] };
    },
  );
  const e = await env((c) => {
    c.auth.oidc.providers.push({
      id: "mock",
      label: "State SSO",
      issuer,
      clientId: "qc",
      clientSecret: "secret",
      allowInsecureHttp: true,
      jitProvision: true,
      trustIdpMfa: false,
    });
    c.auth.idpRoleMapping.claim = "public_metadata.groups";
    c.auth.idpRoleMapping.map = { "qc-sups": ["qc_supervisor"] };
    c.outboundHosts = [new URL(issuer).host];
  });
  try {
    const jar: Jar = {};
    const start = await e.call(jar, "GET", "/api/auth/oidc/mock/start");
    assert.equal(start.status, 302);
    const authz = await fetch(String(start.headers.location), {
      redirect: "manual",
    });
    const cb = new URL(String(authz.headers.get("location")));
    const done = await e.call(jar, "GET", cb.pathname + cb.search);
    assert.equal(done.status, 302, done.body);
    const me = jsonObject((await e.call(jar, "GET", "/api/auth/me")).json);
    assert.deepEqual(jsonArray(jsonObject(me.user).roles), ["qc_supervisor"]);
  } finally {
    await idp.stop();
  }
});

/** Signs in once through a mock OIDC provider with trustIdpMfa on; `claims` go into the ID token. Returns the session and what the platform asked for. */
async function trustedOidc(
  claims: Record<string, unknown>,
  mut?: (c: ReturnType<typeof loadStateConfig>) => void,
  afterSignIn?: (
    environment: Awaited<ReturnType<typeof env>>,
    idp: OAuth2Server,
    jar: Jar,
  ) => Promise<void>,
) {
  const { OAuth2Server } = await import("oauth2-mock-server");
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate("RS256");
  await idp.start(0, "127.0.0.1");
  const issuer = idp.issuer.url!;
  idp.service.on(
    "beforeTokenSigning",
    (tok: { payload: Record<string, unknown> }) => {
      tok.payload.email = "trusted@state.example";
      tok.payload.name = "Trusted Reviewer";
      tok.payload.groups = ["qc-revs"];
      tok.payload.auth_time = Math.floor(Date.now() / 1000);
      Object.assign(tok.payload, claims);
    },
  );
  try {
    const e = await env((c) => {
      c.auth.oidc.providers.push({
        id: "mock",
        label: "State SSO",
        issuer,
        clientId: "qc",
        clientSecret: "secret",
        allowInsecureHttp: true,
        jitProvision: true,
        trustIdpMfa: true,
      });
      c.auth.idpRoleMapping.map = { "qc-revs": ["qc_reviewer"] };
      c.outboundHosts = [new URL(issuer).host];
      mut?.(c);
    });
    const jar: Jar = {};
    const start = await e.call(jar, "GET", "/api/auth/oidc/mock/start");
    const asked = new URL(String(start.headers.location));
    const authz = await fetch(asked, { redirect: "manual" });
    const cb = new URL(String(authz.headers.get("location")));
    const done = await e.call(jar, "GET", cb.pathname + cb.search);
    assert.equal(done.status, 302, done.body);
    const me = jsonObject((await e.call(jar, "GET", "/api/auth/me")).json);
    await afterSignIn?.(e, idp, jar);
    return { e, me, asked };
  } finally {
    await idp.stop();
  }
}

test("agency sign-in: a trusted provider is asked for acr phr, and an ID token with acr phr counts as the second factor", async () => {
  const { me, asked, e } = await trustedOidc({ acr: "phr" });
  assert.equal(asked.searchParams.get("acr_values"), "phr");
  assert.equal(me.stage, "full");
  assert.equal(me.aal, 2);
  const row = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='auth.federated' AND outcome='success'",
    )
  ).rows[0];
  assert.equal(JSON.parse(String(row.detail)).secondFactor, "acr");
  const hw = await trustedOidc({ acr: "phrh" });
  assert.equal(hw.me.stage, "full", "phrh (hardware protected) counts too");
});

test("agency sign-in requires a QC factor when provider freshness is missing or stale", async () => {
  for (const authTime of [Math.floor(Date.now() / 1000) - 10 * 60, undefined]) {
    const { me, asked } = await trustedOidc({
      acr: "phr",
      auth_time: authTime,
    });
    assert.equal(asked.searchParams.get("max_age"), null);
    assert.equal(me.authenticated, true);
    assert.equal(me.stage, "enroll");
    assert.equal(me.aal, 1);
  }
});

test("trusted OIDC step-up reauthenticates the same account, refreshes only that session, and rotates its token", async () => {
  await trustedOidc({ acr: "phr" }, undefined, async (e, _idp, jar) => {
    const originalSession = jar.cookie;
    assert.ok(originalSession);
    await e.db.query(
      "UPDATE sessions SET mfa_at=now()-interval '10 minutes' WHERE user_id=(SELECT id FROM users WHERE agency_id=$1 AND email=$2)",
      [e.cfg.agencyId, "trusted@state.example"],
    );
    assert.equal(
      jsonObject((await e.call(jar, "GET", "/api/auth/me")).json).stepUpValid,
      false,
    );

    const start = await e.call(
      jar,
      "GET",
      "/api/auth/oidc/mock/step-up?return=%2F",
    );
    assert.equal(start.status, 302);
    assert.ok(start.headers.location);
    const authorizationUrl = new URL(start.headers.location);
    assert.equal(authorizationUrl.searchParams.get("acr_values"), "phr");
    assert.equal(authorizationUrl.searchParams.get("max_age"), "300");
    const authorization = await fetch(authorizationUrl, {
      redirect: "manual",
    });
    const callback = new URL(String(authorization.headers.get("location")));
    const completed = await e.call(
      jar,
      "GET",
      callback.pathname + callback.search,
    );
    assert.equal(completed.status, 302);
    assert.equal(
      jsonObject((await e.call(jar, "GET", "/api/auth/me")).json).stepUpValid,
      true,
    );
    assert.notEqual(jar.cookie, originalSession);
    assert.equal(
      jsonObject(
        (await e.call({ cookie: originalSession }, "GET", "/api/auth/me")).json,
      ).authenticated,
      false,
      "the session token used before reauthentication no longer works",
    );
    const audit = await e.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE action='auth.mfa.stepup'",
    );
    assert.equal(audit.rows.length, 1);
  });
});

test("trusted OIDC step-up refuses weak assurance and a different identity without refreshing the original session", async () => {
  await trustedOidc({ acr: "phr" }, undefined, async (e, idp, jar) => {
    const originalSession = jar.cookie;
    assert.ok(originalSession);
    await e.db.query("UPDATE sessions SET mfa_at=now()-interval '10 minutes'");
    for (const claims of [
      { acr: "weak", amr: ["pwd"] },
      { sub: "different-subject", email: "different@state.example" },
    ]) {
      const alterAssertion = (token: { payload: Record<string, unknown> }) =>
        Object.assign(token.payload, claims);
      idp.service.on("beforeTokenSigning", alterAssertion);
      const start = await e.call(jar, "GET", "/api/auth/oidc/mock/step-up");
      const authorization = await fetch(String(start.headers.location), {
        redirect: "manual",
      });
      const callback = new URL(String(authorization.headers.get("location")));
      const result = await e.call(
        jar,
        "GET",
        callback.pathname + callback.search,
      );
      idp.service.off("beforeTokenSigning", alterAssertion);
      assert.equal(
        result.headers.location,
        `/?signin=${"sub" in claims ? "step_up_identity_changed" : "step_up_assurance_required"}`,
      );
      const original = await e.call(
        { cookie: originalSession },
        "GET",
        "/api/auth/me",
      );
      const originalBody = jsonObject(original.json);
      assert.equal(originalBody.authenticated, true);
      assert.equal(originalBody.stepUpValid, false);
      jar.cookie = originalSession;
    }
    assert.equal(
      (
        await e.db.query(
          "SELECT id FROM users WHERE email='different@state.example'",
        )
      ).rows.length,
      0,
      "a rejected step-up cannot provision a different account",
    );
  });
});

test("trusted OIDC rejects an ID token with an invalid signature", async () => {
  await trustedOidc({ acr: "phr" }, undefined, async (e, idp, jar) => {
    await e.call(jar, "POST", "/api/auth/logout", {});
    idp.service.once(
      "beforeResponse",
      (response: { body: Record<string, unknown> }) => {
        assert.equal(typeof response.body.id_token, "string");
        const parts = (response.body.id_token as string).split(".");
        const signature = Buffer.from(parts[2], "base64url");
        signature[0] ^= 1;
        parts[2] = signature.toString("base64url");
        response.body.id_token = parts.join(".");
      },
    );
    const start = await e.call(jar, "GET", "/api/auth/oidc/mock/start");
    const response = await fetch(String(start.headers.location), {
      redirect: "manual",
    });
    const callback = new URL(String(response.headers.get("location")));
    const result = await e.call(
      jar,
      "GET",
      callback.pathname + callback.search,
    );
    assert.equal(result.headers.location, "/?signin=idp_refused");
    assert.equal(
      jsonObject((await e.call(jar, "GET", "/api/auth/me")).json).authenticated,
      false,
    );
  });
});

test("agency sign-in: amr mfa alone does not count, unless every role may use app codes", async () => {
  const { me } = await trustedOidc({ amr: ["mfa", "otp"] });
  assert.equal(me.stage, "enroll", "amr mfa without acr phr needs a local key");
  assert.equal(me.keyOnly, true);
  const listed = await trustedOidc({ amr: ["mfa"] }, (c) => {
    c.auth.mfa.appCodeRoles = ["qc_reviewer"];
    c.auth.mfa.appCodeReason = "Test: reviewers may use app codes";
  });
  assert.equal(listed.me.stage, "full", "amr mfa counts for an app-code role");
});

test("agency sign-in: a provider not trusted for MFA is not asked for acr and acr phr does not count", async () => {
  const { OAuth2Server } = await import("oauth2-mock-server");
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate("RS256");
  await idp.start(0, "127.0.0.1");
  const issuer = idp.issuer.url!;
  idp.service.on(
    "beforeTokenSigning",
    (tok: { payload: Record<string, unknown> }) => {
      tok.payload.email = "untrusted@state.example";
      tok.payload.groups = ["qc-revs"];
      tok.payload.acr = "phr";
    },
  );
  try {
    const e = await env((c) => {
      c.auth.oidc.providers.push({
        id: "mock",
        label: "State SSO",
        issuer,
        clientId: "qc",
        clientSecret: "secret",
        allowInsecureHttp: true,
        jitProvision: true,
        trustIdpMfa: false,
      });
      c.auth.idpRoleMapping.map = { "qc-revs": ["qc_reviewer"] };
      c.outboundHosts = [new URL(issuer).host];
    });
    const jar: Jar = {};
    const start = await e.call(jar, "GET", "/api/auth/oidc/mock/start");
    const asked = new URL(String(start.headers.location));
    assert.equal(asked.searchParams.get("acr_values"), null);
    const authz = await fetch(asked, { redirect: "manual" });
    const cb = new URL(String(authz.headers.get("location")));
    await e.call(jar, "GET", cb.pathname + cb.search);
    assert.equal(
      jsonObject((await e.call(jar, "GET", "/api/auth/me")).json).stage,
      "enroll",
    );
  } finally {
    await idp.stop();
  }
});

test("Saving a case returns its new version, so two saves in a row both land; a save on an old version is refused", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  interface CaseRow {
    id: string;
    stage: number;
  }
  interface CaseRecord {
    summary: { version: number };
    data: { narrE: string; narrF: string };
  }
  interface Saved {
    ok: true;
    version: number;
  }
  const list = (await e.call(rev, "GET", "/api/cases")).json as CaseRow[];
  const mine = list.find((x) => x.stage < 99);
  assert.ok(mine, "reviewer1 has an open case");
  const url = `/api/cases/${mine.id}`;
  const read = async () => (await e.call(rev, "GET", url)).json as CaseRecord;
  const before = (await read()).summary.version;
  const first = await e.call(rev, "PATCH", url, {
    version: before,
    patch: { narrE: "Interviewed the household by phone." },
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const firstVersion = (first.json as Saved).version;
  assert.equal(firstVersion, before + 1);
  const second = await e.call(rev, "PATCH", url, {
    version: firstVersion,
    patch: { narrF: "Computation matches the agency figure." },
  });
  assert.equal(second.status, 200, JSON.stringify(second.json));
  const stale = await e.call(rev, "PATCH", url, {
    version: before,
    patch: { narrF: "Typed on an old copy." },
  });
  assert.equal(stale.status, 409);
  const after = await read();
  assert.equal(after.summary.version, (second.json as Saved).version);
  assert.equal(after.data.narrE, "Interviewed the household by phone.");
  assert.equal(after.data.narrF, "Computation matches the agency figure.");
});

test("the audit log names what each entry is about, and a passkey registration is not called an authenticator app (walkthrough F15, F16)", async () => {
  const e = await env();
  const adm = await e.signin("admin");
  const target = (
    (await e.call(adm, "GET", "/api/admin/users")).json as {
      id: string;
      email: string;
      display_name: string;
    }[]
  ).find((u) => u.email === e.scenario.emails.reviewerOne)!;
  assert.equal(
    (
      await e.call(adm, "POST", `/api/admin/users/${target.id}/disable`, {
        reason: "Left the unit",
      })
    ).status,
    200,
  );
  const aud = await e.signin("auditor");
  const rows = (
    (await e.call(aud, "GET", "/api/audit")).json as {
      rows: { action: string; resource_name: string | null; detail: string }[];
    }
  ).rows;
  const off = rows.find((r) => r.action === "user.disable")!;
  assert.equal(off.resource_name, target.display_name);
  // signin() registers a passkey, logged with method webauthn.
  const enroll = rows.find(
    (r) => r.action === "auth.mfa.enroll" && r.detail.includes("webauthn"),
  )!;
  assert.equal(
    actionName(enroll.action, enroll.detail),
    "Registered a passkey or security key",
  );
  assert.equal(
    actionName("auth.mfa.enroll", '{"method":"totp"}'),
    "Set up an authenticator app",
  );
  const role = e.cfg.accountManagement.privilegedRoles[0];
  assert.deepEqual(
    detailFields(JSON.stringify({ decision: "approve", roles: [role] }), (r) =>
      roleName(e.cfg, r),
    ),
    [
      { label: "Decision", value: "Approved" },
      { label: "Roles", value: roleName(e.cfg, role) },
    ],
  );
});

test("QC figures start as copies of the agency figure: no result, no acceptance and no leaving Determination until each is entered or confirmed; Filed needs a document on the case", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  interface Row {
    id: string;
    stage: number;
    type: string;
  }
  interface Rec {
    summary: { version: number; stage: number };
    data: {
      sq: Record<string, number | boolean>;
      sqCopied?: string[];
      tasks: { st: string }[];
      docs: { elem: number; label: string; st: string }[];
    };
    gate: { items: { ok: boolean; text: string }[] };
  }
  const list = (await e.call(rev, "GET", "/api/cases")).json as Row[];
  const row = list.find((x) => x.type === "Active" && x.stage === 0);
  assert.ok(row, "reviewer1 has an active case not yet begun");
  const url = `/api/cases/${row.id}`;
  const read = async () => (await e.call(rev, "GET", url)).json as Rec;
  const save = async (patch: object) =>
    e.call(rev, "PATCH", url, {
      version: (await read()).summary.version,
      patch,
    });
  const advance = async () =>
    e.call(rev, "POST", `${url}/advance`, {
      version: (await read()).summary.version,
    });
  /** The error code and message of a refused call. */
  const why = (r: { json: unknown }) =>
    r.json as { error: string; message: string };
  let c = await read();
  assert.equal(c.data.sqCopied?.length, 11);
  // Filed needs a document on the case.
  const filed = c.data.docs.map((d, i) => (i ? d : { ...d, st: "Filed" }));
  const refused = await save({ docs: filed });
  assert.equal(refused.status, 400);
  assert.equal(why(refused).error, "document_needed");
  assert.match(why(refused).message, /Documents and income tab/);
  const up = await e.call(rev, "POST", `${url}/documents`, {
    docType: "PAYSTUB",
    title: "Pay stub",
    fileName: "stub.pdf",
    mediaType: "application/pdf",
    contentBase64: Buffer.from("%PDF-1.4 a").toString("base64"),
    periodEnd: "2026-10-01",
  });
  assert.equal(up.status, 200, JSON.stringify(up.json));
  assert.equal((await save({ docs: filed })).status, 200);
  // Begin review and finish field investigation.
  assert.equal((await advance()).status, 200);
  c = await read();
  await save({ tasks: c.data.tasks.map((t) => ({ ...t, st: "Done" })) });
  const hitl = (await e.call(rev, "GET", "/api/hitl")).json as {
    id: string;
    caseId?: string;
    status: string;
  }[];
  for (const t of hitl.filter((x) => x.status === "open"))
    await e.call(rev, "POST", `/api/hitl/${t.id}/decide`, {
      accept: false,
      reason: "Reviewed; not needed for this case",
    });
  assert.equal((await advance()).status, 200);
  c = await read();
  const copiedItem = c.gate.items.find((i) => i.text.includes("QC figure"));
  assert.equal(copiedItem?.ok, false);
  assert.match(copiedItem.text, /Still the agency figure: Household size/);
  assert.ok(
    !c.gate.items.some((i) => i.text.includes("threshold")),
    "no variance result is checked while figures are copies",
  );
  const accept = await save({ compReviewed: true });
  assert.equal(accept.status, 400);
  assert.equal(why(accept).error, "qc_figures_copied");
  const leave = await advance();
  assert.equal(leave.status, 409);
  assert.equal(why(leave).error, "gate_open");
  // Entering a different figure takes it off the list; it cannot go back on.
  const earned = Number(c.data.sq.earned) + 100;
  assert.equal((await save({ sq: { ...c.data.sq, earned } })).status, 200);
  c = await read();
  assert.equal(c.data.sqCopied?.length, 10);
  assert.ok(!c.data.sqCopied?.includes("earned"));
  const back = await save({ sqCopied: [...(c.data.sqCopied ?? []), "earned"] });
  assert.equal(back.status, 400);
  // Confirming the rest lets the reviewer accept the computation.
  assert.equal((await save({ sqCopied: [] })).status, 200);
  assert.equal((await save({ compReviewed: true })).status, 200);
  c = await read();
  assert.equal(
    c.gate.items.find((i) => i.text.includes("QC figures entered"))?.ok,
    true,
  );
});

test("a supervisor return needs a comment that says what to reconsider, and the reviewer sees the comment on the returned case", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  const sup = await e.signin("supervisor");
  interface Row {
    id: string;
    reviewerId?: string;
    returnComment?: string | null;
  }
  const mine = ((await e.call(rev, "GET", "/api/cases")).json as Row[])[0];
  await e.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    mine.id,
    stageMarks(e.cfg).supervisory_review,
  ]);
  const url = `/api/cases/${mine.id}/clearance`;
  const bare = await e.call(sup, "POST", url, { decision: "returned" });
  assert.equal(bare.status, 400);
  const why = bare.json as { error: string; message: string };
  assert.equal(why.error, "comment_required");
  assert.match(why.message, /^Enter a comment/);
  const comment = "Check the wage stub dates against the sample month.";
  const ok = await e.call(sup, "POST", url, { decision: "returned", comment });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const back = ((await e.call(rev, "GET", "/api/cases")).json as Row[]).find(
    (x) => x.id === mine.id,
  );
  assert.equal(back?.returnComment, comment);
});

test("a case cleared after its due date stays listed with how many days late, and the supervisor who cleared it is named", async () => {
  const e = await env();
  const rev = await e.signin("reviewerOne");
  const sup = await e.signin("supervisor");
  interface Row {
    id: string;
    due: string;
    clearedDaysLate?: number | null;
    clearedByName?: string | null;
  }
  const [first, second] = (await e.call(rev, "GET", "/api/cases"))
    .json as Row[];
  const supId = (
    await e.db.query<{ id: string; display_name: string }>(
      "SELECT id, display_name FROM users WHERE email=$1",
      [e.scenario.emails.supervisor],
    )
  ).rows[0];
  const cleared = stageMarks(e.cfg).cleared;
  // Cleared 3 days after the due date, and a second case cleared on the day it was due.
  await e.db.query(
    "UPDATE cases SET stage=$2, cleared_by=$3, cleared_at=(due_date + 3) + time '12:00' WHERE id=$1",
    [first.id, cleared, supId.id],
  );
  await e.db.query(
    "UPDATE cases SET stage=$2, cleared_by=$3, cleared_at=due_date + time '12:00' WHERE id=$1",
    [second.id, cleared, supId.id],
  );
  const rows = (await e.call(sup, "GET", "/api/cases")).json as Row[];
  const late = rows.find((x) => x.id === first.id);
  assert.equal(late?.clearedDaysLate, 3);
  assert.equal(late?.clearedByName, supId.display_name);
  assert.equal(rows.find((x) => x.id === second.id)?.clearedDaysLate, 0);
  const rec = (await e.call(sup, "GET", `/api/cases/${first.id}/record`))
    .json as { record: { cleared_by_name: string | null } };
  assert.equal(rec.record.cleared_by_name, supId.display_name);
});

test("the Federal upload file names the reviewer and supervisor by staff reference number, refuses in plain words when one has none, and ends with the jurisdiction name from settings", async () => {
  const e = await env();
  const P = e.P;
  const rev = await P("reviewerOne");
  const caseId = (await e.svc.list(rev)).find((c) => c.stage === 0)!.id;
  await workCase(e.svc, rev, caseId);
  await e.svc.clearance(await P("supervisor"), caseId, {
    decision: "cleared",
  });
  const dir = await e.signin("director");
  const refOf = async (role: keyof typeof e.scenario.ids) =>
    (
      await e.db.query<{ staff_ref: string }>(
        "SELECT staff_ref FROM users WHERE id=$1",
        [e.scenario.ids[role]],
      )
    ).rows[0].staff_ref;
  const revRef = await refOf("reviewerOne");
  const supRef = await refOf("supervisor");
  await e.db.query("UPDATE users SET staff_ref=NULL WHERE id=$1", [rev.id]);
  const refused = await e.call(dir, "POST", "/api/transmittals", {
    fiscalYear: 2026,
  });
  assert.equal(refused.status, 409);
  const why = refused.json as { error: string; message: string };
  assert.equal(why.error, "staff_ref_missing");
  assert.match(why.message, /Test Reviewer One \(reviewer on review \d+\)/);
  await e.db.query("UPDATE users SET staff_ref=$2 WHERE id=$1", [
    rev.id,
    revRef,
  ]);
  const made = await e.call(dir, "POST", "/api/transmittals", {
    fiscalYear: 2026,
  });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const id = (made.json as { id: string }).id;
  const file = (
    (await e.call(dir, "GET", `/api/transmittals/${id}`)).json as {
      file: string;
    }
  ).file;
  assert.ok(file.includes(`{380.A.Reviewer}${revRef}`));
  assert.ok(file.includes(`{380.A.Supervisor}${supRef}`));
  assert.ok(!file.includes(rev.id), "no internal user id in the file");
  const trailer = file.trimEnd().split("\n").at(-1) ?? "";
  assert.ok(
    trailer.includes(`$${e.cfg.brand.jurisdictionName}$`),
    "the trailer names the jurisdiction from settings",
  );
});

test("the Federal upload file takes {380.A.LAC} from each case local agency code, refuses a case without one by review number, and never derives it from the office name", async () => {
  const e = await env();
  const P = e.P;
  const rev = await P("reviewerOne");
  const caseRow = (await e.svc.list(rev)).find((c) => c.stage === 0)!;
  await workCase(e.svc, rev, caseRow.id);
  await e.svc.clearance(await P("supervisor"), caseRow.id, {
    decision: "cleared",
  });
  const dir = await e.signin("director");
  const reviewNo = (
    await e.db.query<{ review_no: string }>(
      "SELECT review_no FROM cases WHERE id=$1",
      [caseRow.id],
    )
  ).rows[0].review_no;
  await e.db.query("UPDATE cases SET local_agency_code=NULL WHERE id=$1", [
    caseRow.id,
  ]);
  const refused = await e.call(dir, "POST", "/api/transmittals", {
    fiscalYear: 2026,
  });
  assert.equal(refused.status, 409);
  const why = refused.json as { error: string; message: string };
  assert.equal(why.error, "no_local_agency_code");
  assert.ok(
    why.message.includes(reviewNo),
    "the refusal names the review number",
  );
  await e.db.query("UPDATE cases SET local_agency_code=$2 WHERE id=$1", [
    caseRow.id,
    "047",
  ]);
  const made = await e.call(dir, "POST", "/api/transmittals", {
    fiscalYear: 2026,
  });
  assert.equal(made.status, 200, JSON.stringify(made.json));
  const file = (
    (
      await e.call(
        dir,
        "GET",
        `/api/transmittals/${(made.json as { id: string }).id}`,
      )
    ).json as { file: string }
  ).file;
  assert.ok(file.includes("{380.A.LAC}047"), "the file carries the case code");
  assert.ok(
    !file.includes("{380.A.LAC}000"),
    "the code is not derived from the office name, which has no digits",
  );
});

test("error counts use completed reviews only: a case coded 2 to 4 (FNS-380-1 item 7) stores no item 8 or item 10 and is not counted", async () => {
  const e = await env();
  const P = e.P;
  const rev = await P("reviewerOne");
  const open = (await e.svc.list(rev)).filter(
    (c) => c.stage === 0 && c.type === "Active",
  );
  assert.ok(open.length >= 2, "reviewer1 has two active cases not begun");
  const [done, notDone] = open;
  await workCase(e.svc, rev, done.id, true, "1");
  await workCase(e.svc, rev, notDone.id, true, "2");
  const stored = async (id: string) =>
    (
      await e.db.query<{ item8: number | null; error_amount: string | null }>(
        "SELECT item8, error_amount FROM cases WHERE id=$1",
        [id],
      )
    ).rows[0];
  assert.notEqual((await stored(done.id)).item8, null);
  assert.deepEqual(await stored(notDone.id), {
    item8: null,
    error_amount: null,
  });
  const sup = await e.signin("supervisor");
  const a = (await e.call(sup, "GET", "/api/analytics")).json as {
    cases: number;
  };
  assert.equal(a.cases, 1, "only the complete review is counted");
});

test("a case moved past Determination by hand cannot be cleared: the earlier stage checks run again before the result is frozen", async () => {
  const e = await env();
  const rev = await e.auth.principalOf(
    e.scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const sup = await e.signin("supervisor");
  const c = (await e.svc.list(rev)).find(
    (x) => x.stage === 0 && x.type === "Active",
  )!;
  const marks = stageMarks(e.cfg);
  const moved = await e.call(sup, "POST", `/api/cases/${c.id}/move-stage`, {
    toStage: marks.file_assembly,
    reason: "Moved forward to test the checks",
    version: c.version,
  });
  assert.equal(moved.status, 200, JSON.stringify(moved.json));
  let g = await e.svc.get(rev, c.id);
  const words = "The reviewer wrote the case and worksheet narratives.";
  await e.svc.update(
    rev,
    c.id,
    {
      narrE: words,
      narrF: words,
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await e.svc.get(rev, c.id);
  await e.svc.advance(rev, c.id, g.summary.version);
  const r = await e.call(sup, "POST", `/api/cases/${c.id}/clearance`, {
    decision: "cleared",
  });
  assert.equal(r.status, 409);
  const why = r.json as { error: string; message: string };
  assert.equal(why.error, "gate_open");
  assert.match(why.message, /earlier steps are finished/);
  assert.match(why.message, /Computation sheet reviewed and accepted/);
  const frozen = await e.db.query(
    "SELECT 1 FROM case_results WHERE case_id=$1",
    [c.id],
  );
  assert.equal(frozen.rows.length, 0, "nothing is frozen");
});

test("sending a case to supervisory review on an old version is refused and leaves no open supervisory review task", async () => {
  const e = await env();
  const rev = await e.auth.principalOf(
    e.scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const c = (await e.svc.list(rev)).find(
    (x) => x.stage === 0 && x.type === "Active",
  )!;
  await workCase(e.svc, rev, c.id, false);
  const old = (await e.svc.get(rev, c.id)).summary.version;
  await e.svc.update(
    rev,
    c.id,
    { narrE: "One more line from the reviewer." },
    old,
  );
  const jar = await e.signin("reviewerOne");
  const r = await e.call(jar, "POST", `/api/cases/${c.id}/advance`, {
    version: old,
  });
  assert.equal(r.status, 409);
  const tasks = await e.db.query(
    "SELECT 1 FROM hitl_tasks WHERE case_id=$1 AND gate_id='HG-3'",
    [c.id],
  );
  assert.equal(tasks.rows.length, 0, "no task is left behind");
  const now = (await e.svc.get(rev, c.id)).summary.version;
  assert.equal(
    (await e.call(jar, "POST", `/api/cases/${c.id}/advance`, { version: now }))
      .status,
    200,
  );
  const after = await e.db.query(
    "SELECT 1 FROM hitl_tasks WHERE case_id=$1 AND gate_id='HG-3' AND status='open'",
    [c.id],
  );
  assert.equal(after.rows.length, 1);
});

test("an initial-month case cannot leave Determination until the application day is entered, then the proration item is met", async () => {
  const e = await env();
  const rev = await e.auth.principalOf(
    e.scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const c = (await e.svc.list(rev)).find(
    (x) => x.stage === 0 && x.type === "Active",
  )!;
  await workCaseToDetermination(e.svc, rev, c.id);
  const jar = await e.signin("reviewerOne");
  const url = `/api/cases/${c.id}`;
  interface Rec {
    summary: { version: number };
    data: { sq: Record<string, unknown> };
    gate: { items: { ok: boolean; text: string }[] };
  }
  let g = (await e.call(jar, "GET", url)).json as Rec;
  assert.ok(
    g.gate.items.every((i) => i.ok),
    "ready to leave before the change",
  );
  const saved = await e.call(jar, "PATCH", url, {
    version: g.summary.version,
    patch: { sq: { ...g.data.sq, initial: true } },
  });
  assert.equal(saved.status, 200, JSON.stringify(saved.json));
  g = (await e.call(jar, "GET", url)).json as Rec;
  let item = g.gate.items.find((i) => i.text.includes("prorated"));
  assert.equal(item?.ok, false);
  assert.match(item.text, /enter the day of the month the household applied/);
  const leave = await e.call(jar, "POST", `${url}/advance`, {
    version: g.summary.version,
  });
  assert.equal(leave.status, 409);
  const day = await e.call(jar, "PATCH", url, {
    version: g.summary.version,
    patch: { sq: { ...g.data.sq, initial: true, applicationDay: 16 } },
  });
  assert.equal(day.status, 200, JSON.stringify(day.json));
  g = (await e.call(jar, "GET", url)).json as Rec;
  item = g.gate.items.find((i) => i.text.includes("prorated"));
  assert.equal(item?.ok, true);
  assert.match(item.text, /prorated from day 16/);
});
