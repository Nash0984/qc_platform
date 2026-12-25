// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests income verification end to end through the API: method, date and standard per line, the four flags, consent-based employer requests and answers, the consent rules (use and disclose kept apart, the consent wording copied onto each consent from the agency's text or the IRS default, the end date and its one-year default, and which consents allow an employer request, including the employer matching the recipient), the wage-data threshold flag, and the IRS and SSA gate.
 * @module income.verify.test
 * @remarks
 * Data handled: synthetic households, amounts and consent names; no real data.
 * Access: none - runs in an in-memory test database as the demo supervisor and director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { agencyDay, apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { sourcesDir, loadSourceManifest } from "../server/rules/sources.js";

/** The day a test consent was given: counted back from today, because a consent ends after one year. */
const CONSENT_DAY = agencyDay(-60);

type W = Awaited<ReturnType<typeof world>>;

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const rev = await e.signin(scenario.emails.supervisor, scenario.password);
  const dir = await e.signin(scenario.emails.director, scenario.password);
  const caseId = scenario.caseIds[0];
  return { e, rev, dir, caseId };
}
async function addLine(
  w: W,
  label: string,
  amountCents: number,
  extra: Record<string, unknown> = {},
) {
  const r = await w.e.call(w.rev, "POST", `/api/cases/${w.caseId}/income`, {
    label,
    kind: "earned",
    amountCents,
    ...extra,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json.id as string;
}
const verify = (w: W, id: string, body: Record<string, unknown>) =>
  w.e.call(
    w.rev,
    "POST",
    `/api/cases/${w.caseId}/income/${id}/verification`,
    body,
  );
interface Line {
  id: string;
  flags: { code: string; reason: string }[];
  verification: {
    method: string;
    methodLabel: string;
    verifiedOn: string;
    standardCode: string;
    standard: string;
  };
}
const lines = async (w: W, rulesInForceOn: string) => {
  const r = await w.e.call(
    w.rev,
    "GET",
    `/api/cases/${w.caseId}/income?rulesInForceOn=${rulesInForceOn}`,
  );
  assert.equal(r.status, 200);
  return r.json.lines as Line[];
};
async function standard(w: W) {
  await w.e.db.query(
    "INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,max_age_days,status,authored_by) VALUES ($1,$2,'INC.TEST','income','Pay stubs for the last 30 days','Recent pay stubs','{PAYSTUB}',30,'approved','test')",
    [randomUUID(), w.e.cfg.agencyId],
  );
}
const setSettings = (w: W, over: object) =>
  w.e.call(w.dir, "PUT", "/api/income-settings", {
    selfAttestationAllowed: true,
    defaultWindowDays: null,
    conflictToleranceCents: 0,
    consentVerificationOffered: false,
    consentLetterWording: "",
    wageThresholdCents: null,
    ...over,
  });
const caseNumber = async (w: W) =>
  (
    await w.e.db.query<{ case_number: string }>(
      "SELECT case_number FROM cases WHERE id=$1",
      [w.caseId],
    )
  ).rows[0].case_number;

test("X-6.1: each income line shows method, date and the standard it meets", async () => {
  const w = await world();
  await standard(w);
  const id = await addLine(w, "Wages at Acme", 120000);
  const v = await verify(w, id, {
    method: "data_match",
    verifiedOn: "2026-09-01",
    requirementCode: "INC.TEST",
    matchedAmountCents: 120000,
  });
  assert.equal(v.status, 200, JSON.stringify(v.json));
  const [l] = await lines(w, "2026-09-10");
  assert.equal(l.verification.method, "data_match");
  assert.equal(l.verification.methodLabel, "Data match");
  assert.equal(l.verification.verifiedOn, "2026-09-01");
  assert.equal(l.verification.standardCode, "INC.TEST");
  assert.equal(l.verification.standard, "Pay stubs for the last 30 days");
  assert.deepEqual(l.flags, []);
});

test("X-6.2: unverified, stale, self statement and conflict flags each fire, and a clean line has none", async () => {
  const w = await world();
  await standard(w);
  assert.equal(
    (
      await setSettings(w, {
        selfAttestationAllowed: false,
        conflictToleranceCents: 500,
      })
    ).status,
    200,
  );

  const unv = await addLine(w, "Unverified", 100000);
  const stale = await addLine(w, "Stale", 100000);
  const self = await addLine(w, "Self", 100000);
  const conf = await addLine(w, "Conflict", 100000);
  const near = await addLine(w, "Within tolerance", 100000);
  const clean = await addLine(w, "Clean", 100000);

  await verify(w, stale, {
    method: "collateral_contact",
    verifiedOn: "2026-06-01",
    requirementCode: "INC.TEST",
  });
  await verify(w, self, {
    method: "client_statement",
    verifiedOn: "2026-09-20",
  });
  await verify(w, conf, {
    method: "data_match",
    verifiedOn: "2026-09-20",
    matchedAmountCents: 150000,
  });
  await verify(w, near, {
    method: "data_match",
    verifiedOn: "2026-09-20",
    matchedAmountCents: 100400,
  });
  await verify(w, clean, {
    method: "data_match",
    verifiedOn: "2026-09-20",
    requirementCode: "INC.TEST",
    matchedAmountCents: 100000,
  });

  const by = new Map((await lines(w, "2026-10-01")).map((l) => [l.id, l]));
  const codes = (id: string) => by.get(id)!.flags.map((f) => f.code);
  assert.deepEqual(codes(unv), ["unverified"]);
  assert.deepEqual(codes(stale), ["out_of_date"]);
  assert.equal(
    by.get(stale)!.flags[0].reason,
    "The last verification is 122 days old. The limit is 30 days.",
  );
  assert.deepEqual(codes(self), ["self_statement"]);
  assert.deepEqual(codes(conf), ["conflict"]);
  assert.equal(
    by.get(conf)!.flags[0].reason,
    "A data match showed $1,500, but the case has $1,000.",
  );
  assert.deepEqual(
    codes(near),
    [],
    "a difference inside the tolerance is not a conflict",
  );
  assert.deepEqual(codes(clean), []);
});

test("X-6.3: a consent produces a logged request and a logged result that feeds the income line", async () => {
  const w = await world();
  const base = `/api/cases/${w.caseId}/employer-verification`;
  const id = await addLine(w, "Wages at Acme", 100000);
  const off = await w.e.call(w.rev, "POST", base + "/consents", {
    personName: "Pat Example",
    kind: "disclose",
    purpose: "Check the pay for the income line",
    recipient: "Acme Corp",
    method: "written",
    givenOn: CONSENT_DAY,
  });
  assert.equal(off.status, 409, "refused while the State has not offered it");
  assert.equal(off.json.error, "not_offered");

  assert.equal(
    (
      await setSettings(w, {
        consentVerificationOffered: true,
        consentLetterWording:
          "To {employer}: {person} agreed on {consent_date} that you may tell us the pay for {income}.",
      })
    ).status,
    200,
  );
  const c = await w.e.call(w.rev, "POST", base + "/consents", {
    personName: "Pat Example",
    kind: "disclose",
    purpose: "Check the pay for the income line",
    recipient: "Acme Corp",
    method: "written",
    givenOn: CONSENT_DAY,
  });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const draft = await w.e.call(w.rev, "POST", base + "/draft", {
    incomeId: id,
    consentId: c.json.id,
    employerName: "Acme Corp",
  });
  assert.equal(
    draft.json.body,
    `To Acme Corp: Pat Example agreed on ${CONSENT_DAY} that you may tell us the pay for Wages at Acme.`,
  );
  const rq = await w.e.call(w.rev, "POST", base + "/requests", {
    incomeId: id,
    consentId: c.json.id,
    employerName: "Acme Corp",
    channel: "mail",
    sentOn: "2026-09-02",
    letterBody: draft.json.body,
  });
  assert.equal(rq.status, 200, JSON.stringify(rq.json));
  let st = (await w.e.call(w.rev, "GET", base)).json;
  assert.equal(st.requests.length, 1);
  assert.equal(st.requests[0].status, "sent");
  assert.equal(st.requests[0].employerName, "Acme Corp");
  assert.equal(st.requests[0].sentOn, "2026-09-02");
  assert.equal(st.consents[0].status, "active");

  const ans = await w.e.call(
    w.rev,
    "POST",
    `${base}/requests/${rq.json.id}/response`,
    { answeredOn: "2026-09-10", amountCents: 150000 },
  );
  assert.equal(ans.status, 200, JSON.stringify(ans.json));
  st = (await w.e.call(w.rev, "GET", base)).json;
  assert.equal(st.requests[0].status, "answered");
  assert.equal(st.requests[0].responseAmountCents, 150000);
  assert.equal(st.requests[0].answeredOn, "2026-09-10");
  const [l] = await lines(w, "2026-09-12");
  assert.equal(l.verification.method, "employer_payroll");
  assert.equal(l.verification.verifiedOn, "2026-09-10");
  assert.deepEqual(
    l.flags.map((f) => f.code),
    ["conflict"],
  );
  const again = await w.e.call(
    w.rev,
    "POST",
    `${base}/requests/${rq.json.id}/response`,
    { answeredOn: "2026-09-11", amountCents: 1 },
  );
  assert.equal(again.status, 409, "one answer per request");
});

/** What these consent calls answer: an id on success, an error code and message on refusal. */
interface Reply {
  id: string;
  error: string;
  message: string;
}
/** A call as the reviewer whose answer has the shape `T`. */
const send = async <T = Reply>(
  w: W,
  method: string,
  url: string,
  body?: unknown,
) => {
  const r = await w.e.call(w.rev, method, url, body);
  return { status: r.status, json: r.json as T };
};
/** Consent-based verification turned on, with request wording, and one income line. */
async function consentWorld(over: object = {}) {
  const w = await world();
  const base = `/api/cases/${w.caseId}/employer-verification`;
  const r = await setSettings(w, {
    consentVerificationOffered: true,
    consentLetterWording: "To {employer}: {person} agreed on {consent_date}.",
    ...over,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const incomeId = await addLine(w, "Wages at Acme", 100000);
  return { w, base, incomeId };
}
const useConsent = {
  personName: "Pat Example",
  kind: "use",
  purpose: "Check the pay for the income line",
  method: "written",
  givenOn: CONSENT_DAY,
};
const discloseConsent = {
  ...useConsent,
  kind: "disclose",
  recipient: "Acme Corp",
};
const rowOf = async (w: W, id: string) =>
  (
    await w.e.db.query<{
      kind: string;
      purpose: string;
      recipient: string | null;
      wording: string;
    }>(
      "SELECT kind, purpose, recipient, wording FROM income_consents WHERE id=$1",
      [id],
    )
  ).rows[0];

test("CON: each check on income_consents refuses a bad row", async () => {
  const w = await world();
  const insert = (over: Record<string, unknown>) => {
    const r: Record<string, unknown> = {
      kind: "disclose",
      purpose: "Check pay",
      recipient: "Acme Corp",
      wording: "Agreed text",
      given_on: CONSENT_DAY,
      expires_on: agencyDay(300),
      ...over,
    };
    return w.e.db.query(
      "INSERT INTO income_consents (id,agency_id,case_id,person_name,kind,purpose,recipient,wording,method,given_on,expires_on,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)",
      [
        randomUUID(),
        w.e.cfg.agencyId,
        w.caseId,
        "Pat Example",
        r.kind,
        r.purpose,
        r.recipient,
        r.wording,
        "written",
        r.given_on,
        r.expires_on,
        "test",
      ],
    );
  };
  await insert({});
  await insert({ kind: "use", recipient: null });
  await insert({ expires_on: agencyDay(-59) });
  await assert.rejects(
    insert({ expires_on: null }),
    "refuses a consent with no end date stored",
  );
  for (const [why, over] of [
    ["a kind other than use or disclose", { kind: "share" }],
    ["a consent to disclose with no recipient", { recipient: null }],
    ["a consent to disclose with a blank recipient", { recipient: "  " }],
    ["a consent to use with a recipient", { kind: "use" }],
    ["no purpose", { purpose: null }],
    ["no wording", { wording: null }],
    ["an expiry on the day given", { expires_on: CONSENT_DAY }],
    ["an expiry before the day given", { expires_on: agencyDay(-61) }],
  ] as [string, Record<string, unknown>][])
    await assert.rejects(insert(over), `refuses ${why}`);
});

test("CON: the default consent wording is the IRS statements read from the stored Rev. Proc. 2013-14", async () => {
  const { w, base } = await consentWorld();
  const s = (
    (await w.e.call(w.dir, "GET", "/api/income-settings")) as {
      json: {
        consentUseWording: string;
        consentDiscloseWording: string;
        consentWordingDefaults: { use: string; disclose: string };
      };
    }
  ).json;
  assert.equal(s.consentUseWording, "");
  assert.equal(s.consentDiscloseWording, "");
  const doc = loadSourceManifest().find((d) => d.id === "irs-rev-proc-2013-14");
  const text = readFileSync(join(sourcesDir(), doc!.file!), "utf8");
  const at = (head: string) => text.indexOf("\n" + head + " ");
  const { use, disclose } = s.consentWordingDefaults;
  // 5.04(1)(a): both paragraphs, word for word, between headings (a) and (b).
  assert.equal(disclose.split("\n\n").length, 2);
  assert.ok(text.indexOf(disclose) > at("(a)"));
  assert.ok(text.indexOf(disclose) < at("(b)"));
  // 5.04(1)(c): the consent to use, between headings (c) and (d).
  assert.equal(use.split("\n\n").length, 2);
  assert.ok(text.indexOf(use) > at("(c)"));
  assert.ok(text.indexOf(use) < at("(d)"));

  const d = await send(w, "POST", base + "/consents", discloseConsent);
  assert.equal(d.status, 200, JSON.stringify(d.json));
  const u = await send(w, "POST", base + "/consents", useConsent);
  assert.equal(u.status, 200, JSON.stringify(u.json));
  assert.equal((await rowOf(w, d.json.id)).wording, disclose);
  assert.equal((await rowOf(w, u.json.id)).wording, use);
  const st = (
    await send<{
      consentWording: { use: string; disclose: string };
      consents: { kind: string; purpose: string }[];
    }>(w, "GET", base)
  ).json;
  assert.deepEqual(st.consentWording, { use, disclose });
  assert.deepEqual(
    st.consents.map((c) => [c.kind, c.purpose]),
    [
      ["disclose", discloseConsent.purpose],
      ["use", useConsent.purpose],
    ],
  );
  const audit = (
    await w.e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='employer.consent' AND resource_id=$1",
      [d.json.id],
    )
  ).rows[0];
  assert.equal((JSON.parse(audit.detail) as { kind: string }).kind, "disclose");
});

test("CON: the agency's own consent wording is copied onto the consent and kept when the setting changes", async () => {
  const { w, base } = await consentWorld({
    consentUseWording: "Agency text for a consent to use.",
    consentDiscloseWording: "Agency text for a consent to disclose.",
  });
  const d = await send(w, "POST", base + "/consents", discloseConsent);
  const u = await send(w, "POST", base + "/consents", useConsent);
  const dRow = await rowOf(w, d.json.id);
  assert.equal(dRow.wording, "Agency text for a consent to disclose.");
  assert.equal(dRow.recipient, "Acme Corp");
  assert.equal(
    (await rowOf(w, u.json.id)).wording,
    "Agency text for a consent to use.",
  );
  assert.equal(
    (
      await setSettings(w, {
        consentVerificationOffered: true,
        consentDiscloseWording: "Newer agency text.",
      })
    ).status,
    200,
  );
  assert.equal(
    (await rowOf(w, d.json.id)).wording,
    "Agency text for a consent to disclose.",
    "a recorded consent keeps the text the person agreed to",
  );
});

test("CON: a consent needs a recipient only to disclose, and must run out after the day it was given", async () => {
  const { w, base } = await consentWorld();
  const post = (b: object) => send(w, "POST", base + "/consents", b);
  const noRecipient = await post({ ...discloseConsent, recipient: undefined });
  assert.equal(noRecipient.status, 422);
  assert.match(noRecipient.json.message, /name the recipient/);
  const useWithRecipient = await post({
    ...useConsent,
    recipient: "Acme Corp",
  });
  assert.equal(useWithRecipient.status, 422);
  assert.match(useWithRecipient.json.message, /Leave the recipient empty/);
  const sameDay = await post({ ...discloseConsent, expiresOn: CONSENT_DAY });
  assert.equal(sameDay.status, 422, "an expiry on the day given is refused");
  assert.match(sameDay.json.message, /must be after the date it was given/);
  assert.equal(
    (await post({ ...discloseConsent, expiresOn: agencyDay(-59) })).status,
    200,
  );
});

test("CON: an employer request needs an active consent to disclose that has not run out", async () => {
  const { w, base, incomeId } = await consentWorld();
  const post = async (b: object) => {
    const r = await send(w, "POST", base + "/consents", b);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json.id;
  };
  const ask = async (consentId: string) => {
    const draft = await send(w, "POST", base + "/draft", {
      incomeId,
      consentId,
      employerName: "Acme Corp",
    });
    const sent = await send(w, "POST", base + "/requests", {
      incomeId,
      consentId,
      employerName: "Acme Corp",
      channel: "mail",
      sentOn: agencyDay(),
    });
    return [draft, sent];
  };
  for (const r of await ask(await post(useConsent))) {
    assert.equal(r.status, 409, "a consent to use does not allow a request");
    assert.equal(r.json.error, "no_consent");
    assert.match(r.json.message, /record a consent to disclose/);
  }
  const expired = await post({
    ...discloseConsent,
    givenOn: agencyDay(-30),
    expiresOn: agencyDay(-1),
  });
  for (const r of await ask(expired)) {
    assert.equal(r.status, 409, "an expired consent does not allow a request");
    assert.equal(r.json.error, "no_consent");
    assert.match(r.json.message, /run out/);
  }
  const withdrawn = await post(discloseConsent);
  assert.equal(
    (
      await w.e.call(w.rev, "POST", `${base}/consents/${withdrawn}/withdraw`, {
        note: "The person asked to stop",
      })
    ).status,
    200,
  );
  for (const r of await ask(withdrawn)) {
    assert.equal(r.status, 409, "a withdrawn consent does not allow a request");
    assert.equal(r.json.error, "no_consent");
    assert.match(r.json.message, /withdrawn/);
  }
  for (const r of await ask(await post(discloseConsent)))
    assert.equal(r.status, 200, JSON.stringify(r.json));
});

test("CON: a consent with no end date ends one year after the date given, and staff may set an earlier date", async () => {
  const { w, base, incomeId } = await consentWorld();
  const post = async (b: object) => {
    const r = await send(w, "POST", base + "/consents", b);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json.id;
  };
  const list = async () =>
    (
      await send<{
        consents: { id: string; expiresOn: string; expired: boolean }[];
      }>(w, "GET", base)
    ).json.consents;
  const plain = await post({ ...discloseConsent, givenOn: "2026-09-01" });
  const leap = await post({ ...discloseConsent, givenOn: "2024-02-29" });
  const early = await post({
    ...discloseConsent,
    givenOn: "2026-09-01",
    expiresOn: "2026-10-01",
  });
  const byId = new Map((await list()).map((c) => [c.id, c]));
  assert.equal(byId.get(plain)!.expiresOn, "2027-09-01");
  assert.equal(byId.get(leap)!.expiresOn, "2025-02-28");
  assert.equal(byId.get(early)!.expiresOn, "2026-10-01");

  // Given 400 days ago with no end date: it ran out after one year.
  const old = await post({ ...discloseConsent, givenOn: agencyDay(-400) });
  assert.equal((await list()).find((c) => c.id === old)!.expired, true);
  const r = await send(w, "POST", base + "/requests", {
    incomeId,
    consentId: old,
    employerName: "Acme Corp",
    channel: "mail",
    sentOn: agencyDay(),
  });
  assert.equal(r.status, 409, "an undated consent past one year is refused");
  assert.equal(r.json.error, "no_consent");
  assert.match(r.json.message, /run out/);
});

test("CON: an employer request is refused when the employer is not the consent recipient", async () => {
  const { w, base, incomeId } = await consentWorld();
  const c = await send(w, "POST", base + "/consents", {
    ...discloseConsent,
    recipient: "Acme   Corp",
  });
  assert.equal(c.status, 200, JSON.stringify(c.json));
  const ask = async (employerName: string) => [
    await send(w, "POST", base + "/draft", {
      incomeId,
      consentId: c.json.id,
      employerName,
    }),
    await send(w, "POST", base + "/requests", {
      incomeId,
      consentId: c.json.id,
      employerName,
      channel: "mail",
      sentOn: agencyDay(),
    }),
  ];
  for (const r of await ask("Other Company")) {
    assert.equal(r.status, 409, "another employer is refused");
    assert.equal(r.json.error, "no_consent");
    assert.match(
      r.json.message,
      /Record a consent to disclose that names Other Company/,
    );
  }
  for (const r of await ask("  acme corp "))
    assert.equal(r.status, 200, "case and extra spaces are ignored");
});

test("X-6.4: a planted wage difference above the threshold is flagged and one at the threshold is not", async () => {
  const w = await world();
  const url = `/api/cases/${w.caseId}/wage-data`;
  const wage = (amountCents: number) =>
    w.e.call(w.rev, "POST", url, {
      employer: "Acme Corp",
      periodMonth: "2026-09",
      amountCents,
    });
  await addLine(w, "Wages at Acme", 100000);
  assert.equal((await wage(130000)).status, 200);
  let c = (await w.e.call(w.rev, "GET", url)).json.comparison;
  assert.equal(c.differenceCents, 30000);
  assert.equal(c.thresholdSet, false);
  assert.equal(c.flagged, false, "no threshold set, nothing flagged");

  await setSettings(w, { wageThresholdCents: 30000 });
  c = (await w.e.call(w.rev, "GET", url)).json.comparison;
  assert.equal(
    c.flagged,
    false,
    "a difference equal to the threshold is not above it",
  );
  await wage(130001);
  c = (await w.e.call(w.rev, "GET", url)).json.comparison;
  assert.equal(c.differenceCents, 30001);
  assert.equal(c.thresholdCents, 30000);
  assert.equal(c.flagged, true);
  await wage(70000);
  c = (await w.e.call(w.rev, "GET", url)).json.comparison;
  assert.equal(c.differenceCents, 30000);
  assert.equal(c.flagged, false);
});

test("X-6.5: IRS and SSA income cannot be entered or loaded while the setting is off", async () => {
  const w = await world();
  const cn = await caseNumber(w);
  assert.equal(
    (await w.e.call(w.dir, "GET", "/api/income-settings")).json
      .restrictedIncomeAllowed,
    false,
  );

  for (const src of ["irs", "ssa"]) {
    const r = await w.e.call(w.rev, "POST", `/api/cases/${w.caseId}/income`, {
      label: "From " + src,
      kind: "unearned",
      amountCents: 5000,
      dataSource: src,
    });
    assert.equal(r.status, 409);
    assert.equal(r.json.error, "restricted_off");
    const wg = await w.e.call(
      w.rev,
      "POST",
      `/api/cases/${w.caseId}/wage-data`,
      {
        employer: "Acme Corp",
        periodMonth: "2026-09",
        amountCents: 1,
        dataSource: src,
      },
    );
    assert.equal(wg.status, 409);
    assert.equal(wg.json.error, "restricted_off");
  }
  const ld = await w.e.call(w.rev, "POST", "/api/wage-data/load", {
    rows: [
      {
        caseNumber: cn,
        employer: "Acme Corp",
        periodMonth: "2026-09",
        amountCents: 1,
        dataSource: "irs",
      },
      {
        caseNumber: cn,
        employer: "Beta Inc",
        periodMonth: "2026-09",
        amountCents: 2,
        dataSource: "ssa",
      },
      {
        caseNumber: cn,
        employer: "Gamma LLC",
        periodMonth: "2026-09",
        amountCents: 3,
      },
    ],
  });
  assert.equal(ld.json.loaded, 1);
  assert.equal(ld.json.rejects.length, 2);
  assert.equal(
    ld.json.rejects[0].reason,
    "IRS or SSA data is blocked until the agency confirms how it is handled",
  );
  assert.equal(
    (
      await w.e.db.query(
        "SELECT 1 FROM wage_records WHERE data_source <> 'case'",
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (
      await w.e.db.query(
        "SELECT 1 FROM income_sources WHERE data_source <> 'case'",
      )
    ).rows.length,
    0,
  );
});
