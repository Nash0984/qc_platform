// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-13.1, X-13.2, X-13.3 and X-13.5: letter summary first and reading grade, language tagline and fair hearing text, address check outcomes, and interpreter booking on the contact log. Also proves the PDF browser is shut in: a letter that names an outside picture still prints and makes no outside request, and the browser process holds no secret from the server's environment. Language choices, interpreter requests and call-center callbacks follow the case's own access, and their lists leave out other cases before the row limit and never show a case from another agency.
 * @module letters.verify.test
 * @see X-13.1; X-13.2; X-13.3; X-13.5
 * @remarks
 * Data handled: isolated test records with fabricated names and mailing addresses in merged letters.
 * Access: enforced by the application under test; the tests run as supervisor, policy staff and reviewer roles.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { LetterService } from "../server/domain/letters.js";
import {
  browserEnv,
  closePdfBrowser,
  printHtmlPdfs,
} from "../server/domain/letters_pdf.js";
import { createServer } from "node:http";
import { readdirSync, readFileSync } from "node:fs";
import { AgencyConfigSchema, loadStateConfig } from "../server/config.js";
import { LanguageAccessService } from "../server/domain/language_access.js";
import { WhiteLabelService } from "../server/domain/white_label.js";
import { NoticeClockService } from "../server/domain/notice_clocks.js";
import { AlertService } from "../server/domain/alerts.js";
import { CallCenterService } from "../server/domain/callcenter.js";
import {
  Policy,
  readableCaseIds,
  type Principal,
} from "../server/policy/permissions.js";
import type { AgencyConfig } from "../server/config.js";
import type { Queryable } from "../server/db/client.js";

// The batch makes PDFs in a shared Chromium; close it so the test process can exit.
after(closePdfBrowser);

/** Turns on English with its tagline and fair hearing section, as the supervisor. */
async function addEnglish(lang: LanguageAccessService, sup: Principal) {
  await lang.setLanguage(sup, "en", {
    label: "English",
    tagline: "EN tagline: free help in other languages.",
    enabled: true,
  });
  await lang.setSection(sup, "en", "fair_hearing", {
    title: "Your right to a fair hearing",
    content: "EN hearing text: you may ask for a hearing.",
    source: "Test stand-in",
    sortOrder: 1,
    enabled: true,
  });
}
/** Writes a mailing address into the case's stored data. */
async function setCaseAddress(db: Queryable, caseId: string, address: string) {
  const row = (await db.query("SELECT data FROM cases WHERE id=$1", [caseId]))
    .rows[0] as { data: unknown };
  const d = (
    typeof row.data === "string" ? JSON.parse(row.data) : row.data
  ) as { face: { address: string } };
  d.face.address = address;
  await db.query("UPDATE cases SET data=$2 WHERE id=$1", [
    caseId,
    JSON.stringify(d),
  ]);
}

/** Writes a verification request template (with any fields replaced) as policy staff, and the supervisor approves it; a template not in English is reviewed first. */
async function approveLetter(
  letters: LetterService,
  by: { policy: Principal; sup: Principal },
  over: Record<string, unknown>,
) {
  const t = await letters.createTemplate(by.policy, {
    kind: "verification_request",
    language: "en",
    title: "Verification request",
    summary: "We need papers from you for review {{review_no}}.",
    body: "Dear {{household_head}}, please send your pay stubs by {{response_due}}. Call {{contact_number}} if you need help.",
    ...over,
  });
  if (String(over.language ?? "en") !== "en")
    await letters.reviewTranslation(by.sup, t.id);
  await letters.approveTemplate(by.sup, t.id);
  return t;
}

async function world(mut?: (c: AgencyConfig) => void) {
  const e = await apiEnv((c) => {
    c.workflow.stateHolidays = [];
    mut?.(c);
  });
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 6 });
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const admin = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  const ids = { ...scenario.ids, policy: policy.id, admin: admin.id };
  const P = (role: keyof typeof ids): Promise<Principal> =>
    e.auth.principalOf(ids[role], 2, new Date());
  const lang = new LanguageAccessService(e.db, e.cfg, e.audit);
  const letters = new LetterService(
    e.db,
    e.cfg,
    e.audit,
    lang,
    new NoticeClockService(e.db, e.cfg, e.audit),
    new AlertService(e.db, e.cfg, e.audit),
  );
  const sup = await P("supervisor");
  await addEnglish(lang, sup);
  await lang.setOption(sup, "service_type", "phone", {
    label: "Phone interpretation",
    enabled: true,
    sortOrder: 1,
  });
  await lang.setOption(sup, "context", "interview", {
    label: "Interview",
    enabled: true,
    sortOrder: 1,
  });
  const policyPrincipal = await P("policy");
  const r1 = await P("reviewerOne");
  const cases = await e.svc.list(r1);
  const approve = (over: Record<string, unknown> = {}) =>
    approveLetter(letters, { policy: policyPrincipal, sup }, over);
  const setAddress = (caseId: string, address: string) =>
    setCaseAddress(e.db, caseId, address);
  return {
    letters,
    lang,
    svc: e.svc,
    db: e.db,
    P,
    sup,
    policy: policyPrincipal,
    r1,
    cases,
    approve,
    setAddress,
    cfg: e.cfg,
    audit: e.audit,
  };
}
/** Letters cannot be dated before today, so these tests use a fixed future day. */
const LETTER_DAY = "2037-10-14";
const ADDR_OK = "100 Test Street, Testville, DE 19999";
/** A refusal of case access: 403 with the forbidden code. */
const forbidden = (e: { code?: string; status?: number }) =>
  e.code === "forbidden" && e.status === 403;

test("X-13.1: a letter opens with its plain-language summary and a plain letter scores at or below the State's grade", async () => {
  const w = await world();
  const t = await w.approve();
  assert.ok(
    (t.readingGrade ?? 99) <= 8,
    `plain template scored ${t.readingGrade}, limit is 8`,
  );
  const made = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  assert.equal(made.letterIds.length, 1);
  const l = (
    await w.db.query<{ rendered: string }>(
      "SELECT rendered FROM letters WHERE id=$1",
      [made.letterIds[0]],
    )
  ).rows[0];
  assert.ok(
    l.rendered.startsWith(
      `We need papers from you for review ${w.cases[0].reviewNo}.\n\nDear `,
    ),
    "the summary is the first line of the letter, before the body",
  );
  assert.doesNotMatch(
    l.rendered,
    /\d{4}-\d{2}-\d{2}/,
    "dates in a letter are written out, never as YYYY-MM-DD",
  );
  assert.match(
    l.rendered,
    /by (January|February|March|April|May|June|July|August|September|October|November|December) \d{1,2}, 2037\./,
    "the answer-by date reads as month, day and year",
  );
  const chk = (
    await w.db.query<{ grade: number | null; max_grade: number }>(
      "SELECT grade, max_grade FROM letter_checks WHERE letter_id=$1",
      [made.letterIds[0]],
    )
  ).rows[0];
  assert.equal(
    Number(chk.max_grade),
    8,
    "the default reading limit is grade 8",
  );
  assert.ok(
    Number(chk.grade) <= 8,
    "the saved letter grade is within the limit",
  );
});

test("an agency branding override appears in the generated notice and printed return address", async () => {
  const w = await world();
  const admin = await w.P("admin");
  const whiteLabel = new WhiteLabelService(w.db, w.cfg, w.audit);
  const saved = await whiteLabel.branding();
  await whiteLabel.updateBranding(admin, {
    ...saved.savedOverrides,
    agency: "North County Benefits Office",
    returnAddress: "100 Civic Plaza\nNorth City, ST 12345",
  });
  await w.approve({
    summary: "We need papers from you for review {{review_no}}.",
    body: "{{agency_name}}\n{{return_address}}\nDear {{household_head}}, please send your pay stubs by {{response_due}}.",
  });
  await w.setAddress(w.cases[0].id, ADDR_OK);
  const made = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  assert.equal(made.letterIds.length, 1);
  const rendered = (
    await w.db.query<{ rendered: string }>(
      "SELECT rendered FROM letters WHERE id=$1",
      [made.letterIds[0]],
    )
  ).rows[0].rendered;
  assert.match(rendered, /North County Benefits Office/);
  assert.match(rendered, /100 Civic Plaza\nNorth City, ST 12345/);
});

test("X-13.2: a Spanish letter carries the Spanish fair hearing text and tagline, then the other taglines", async () => {
  const w = await world();
  await w.lang.setLanguage(w.sup, "es", {
    label: "Spanish",
    tagline: "ES tagline: ayuda gratis en otros idiomas.",
    enabled: true,
  });
  await w.lang.setSection(w.sup, "es", "fair_hearing", {
    title: "Su derecho a una audiencia",
    content: "ES hearing text: puede pedir una audiencia.",
    source: "Test stand-in",
    sortOrder: 1,
    enabled: true,
  });
  await w.approve({
    language: "es",
    summary: "Necesitamos sus papeles para la revision {{review_no}}.",
    body: "Estimado {{household_head}}, envie sus talones de pago antes del {{response_due}}. Llame al {{contact_number}} si necesita ayuda.",
  });
  // No written language is recorded, so English is the household's choice; Spanish needs a reason.
  const noReason = await w.letters.generate(w.r1, {
    items: [
      { caseId: w.cases[0].id, kind: "verification_request", language: "es" },
    ],
    sentOn: LETTER_DAY,
  });
  assert.equal(noReason.letterIds.length, 0);
  assert.match(noReason.skipped[0].reason, /Say why this letter is in es/);
  const made = await w.letters.generate(w.r1, {
    items: [
      {
        caseId: w.cases[0].id,
        kind: "verification_request",
        language: "es",
        languageReason: "The household asked by phone for Spanish.",
      },
    ],
    sentOn: LETTER_DAY,
  });
  assert.equal(made.letterIds.length, 1);
  const logged = await w.db.query<{ detail: string }>(
    "SELECT detail::text AS detail FROM audit_log WHERE action='letter.generate' ORDER BY seq DESC LIMIT 1",
  );
  assert.match(logged.rows[0].detail, /asked by phone for Spanish/);
  const text: string = (
    await w.db.query<{ rendered: string }>(
      "SELECT rendered FROM letters WHERE id=$1",
      [made.letterIds[0]],
    )
  ).rows[0].rendered;
  assert.match(
    text,
    /antes del \d{1,2} de [a-z]+ de 2037\./,
    "a Spanish letter writes its dates in Spanish",
  );
  const iHear = text.indexOf("Su derecho a una audiencia\nES hearing text");
  const iEs = text.indexOf("ES tagline: ayuda gratis");
  const iEn = text.indexOf("EN tagline: free help");
  assert.ok(iHear > 0, "Spanish fair hearing text is present");
  assert.ok(iEs > iHear, "own tagline follows the hearing text");
  assert.ok(iEn > iEs, "the other language's tagline comes last");
  assert.ok(
    !text.includes("EN hearing text"),
    "English hearing text is not mixed in",
  );
});

test("X-13.3: a moved address is flagged with the corrected one, and the letter waits for a person", async () => {
  const w = await world((c) => {
    c.environment = "test";
    c.letters!.addressCheck = { provider: "test-addresses", timeoutSeconds: 2 };
  });
  await w.approve();
  await w.setAddress(
    w.cases[0].id,
    `${ADDR_OK} [MOVED: 200 New Road, Newtown, DE 19888]`,
  );
  const run = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  assert.equal(run.letterIds.length, 1);
  assert.equal(run.held.length, 1);
  assert.equal(run.held[0].check, "moved");
  assert.equal(run.held[0].suggestedAddress, "200 New Road, Newtown, DE 19888");
  await assert.rejects(
    w.letters.createBatch(w.r1, run.letterIds),
    (e: { code?: string }) => e.code === "address_review",
    "not mailed before a person decides",
  );
  await w.letters.reviewAddress(w.r1, run.letterIds[0], {
    decision: "use_corrected",
  });
  const batch = await w.letters.createBatch(w.r1, run.letterIds);
  assert.match(batch.mailHouseCsv, /200 New Road, Newtown, DE 19888/);
  assert.doesNotMatch(batch.mailHouseCsv, /100 Test Street/);
});

test("X-13.3: an undeliverable address holds the letter until a person keeps or replaces it", async () => {
  const w = await world((c) => {
    c.environment = "test";
    c.letters!.addressCheck = { provider: "test-addresses", timeoutSeconds: 2 };
  });
  await w.approve();
  await w.setAddress(w.cases[0].id, `${ADDR_OK} [UNDELIVERABLE]`);
  const run = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  assert.equal(run.held.length, 1);
  assert.equal(run.held[0].check, "undeliverable");
  assert.equal(run.held[0].suggestedAddress, null);
  await assert.rejects(
    w.letters.createBatch(w.r1, run.letterIds),
    (e: { code?: string }) => e.code === "address_review",
  );
  await assert.rejects(
    w.letters.reviewAddress(w.r1, run.letterIds[0], {
      decision: "use_corrected",
    }),
    "there is no corrected address to use",
  );
  await w.letters.reviewAddress(w.r1, run.letterIds[0], {
    decision: "replace",
    address: "300 Verified Lane, Dover, DE 19901",
  });
  const batch = await w.letters.createBatch(w.r1, run.letterIds);
  assert.match(batch.mailHouseCsv, /300 Verified Lane/);
});

test("X-13.3: a forced outage of the address check still allows the mailing, and an ok address is not held", async () => {
  const w = await world((c) => {
    c.environment = "test";
    c.letters!.addressCheck = { provider: "test-addresses", timeoutSeconds: 2 };
  });
  await w.approve();
  await w.setAddress(w.cases[0].id, `${ADDR_OK} [OUTAGE]`);
  await w.setAddress(w.cases[1].id, ADDR_OK);
  const run = await w.letters.generate(w.r1, {
    items: [
      { caseId: w.cases[0].id, kind: "verification_request" },
      { caseId: w.cases[1].id, kind: "verification_request" },
    ],
    sentOn: LETTER_DAY,
  });
  assert.equal(run.letterIds.length, 2);
  assert.equal(run.held.length, 0, "an outage and an ok address hold nothing");
  const rows = (
    await w.db.query("SELECT address_check FROM letters ORDER BY address_check")
  ).rows.map((r) => r.address_check);
  assert.deepEqual(rows, ["ok", "unavailable"]);
  const batch = await w.letters.createBatch(w.r1, run.letterIds);
  assert.equal(
    batch.mailHouseCsv.split("\r\n").length,
    3,
    "both letters mailed",
  );
});

test("letters.pdfEnabled is on by default and off for the training agency; with it off, a batch and an unsaved letter PDF are refused in plain words and the letter stays as text; a value that is not true or false is refused", async () => {
  assert.equal(loadStateConfig("demo").letters?.pdfEnabled, true);
  assert.equal(loadStateConfig("training").letters?.pdfEnabled, false);
  const setting = AgencyConfigSchema.shape.letters.unwrap().shape.pdfEnabled;
  assert.equal(setting.safeParse("no").success, false);
  const w = await world((c) => {
    c.letters!.pdfEnabled = false;
  });
  await w.approve();
  await w.setAddress(w.cases[0].id, ADDR_OK);
  const run = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  const refused = (e: { code?: string; message?: string }) =>
    e.code === "pdf_off" &&
    e.message ===
      "Letter PDFs are turned off for this agency. The letter text is still on the screen.";
  await assert.rejects(w.letters.createBatch(w.r1, run.letterIds), refused);
  await assert.rejects(w.letters.letterPdf(w.r1, run.letterIds[0]), refused);
  const rows = (await w.db.query("SELECT status FROM letters")).rows;
  assert.ok(rows.length > 0 && rows.every((r) => r.status !== "batched"));
});

test("a batch and its print and mail-house files follow case access, and the address block has the head name and the date: a person who cannot read a case gets none of its letters, and each read is logged (CWE-639)", async () => {
  const w = await world();
  await w.approve();
  await w.setAddress(w.cases[0].id, ADDR_OK);
  await w.setAddress(w.cases[1].id, ADDR_OK);
  const r2 = await w.P("reviewerTwo");
  const run = await w.letters.generate(w.r1, {
    items: [
      { caseId: w.cases[0].id, kind: "verification_request" },
      { caseId: w.cases[1].id, kind: "verification_request" },
    ],
    sentOn: LETTER_DAY,
  });
  assert.equal(run.letterIds.length, 2);
  await assert.rejects(
    () => w.letters.createBatch(r2, run.letterIds),
    forbidden,
  );
  const contacts = await w.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM contacts WHERE kind='Letter sent'",
  );
  assert.equal(contacts.rows[0].n, 0, "a refused batch writes no contact");
  const batch = await w.letters.createBatch(w.r1, run.letterIds);
  // The address block names the household head and carries the letter's date.
  const head = (w.cases[0] as { head: string }).head;
  assert.ok(
    batch.printHtml.includes(
      `<div>October 14, 2037</div><br><div>${head}</div><div>${ADDR_OK}</div>`,
    ),
    batch.printHtml.slice(0, 600),
  );
  await assert.rejects(
    () => w.letters.files(r2, batch.batchId),
    (e: { status?: number }) => e.status === 404,
  );
  const reads = await w.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM audit_log WHERE action='letter.files' AND resource_id=$1 AND outcome='success'",
    [batch.batchId],
  );
  assert.equal(reads.rows[0].n, 1, "the files read is logged");
});

test("a letter cannot be dated before today, a letter left unmailed past its date must be prepared again, and a notice of a cut needs its effective date and earlier amount (7 CFR 273.13(a), 273.15(k)(1))", async () => {
  const w = await world();
  await w.approve();
  await w.setAddress(w.cases[0].id, ADDR_OK);
  await assert.rejects(
    () =>
      w.letters.generate(w.r1, {
        items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
        sentOn: "2026-01-02",
      }),
    (e: { status?: number; message: string }) =>
      e.status === 400 && e.message.includes("cannot be dated before today"),
  );
  const made = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
  });
  assert.equal(made.letterIds.length, 1);
  // The letter waited (for an address decision, say) and the mailing day passed.
  await w.db.query(
    "UPDATE letters SET sent_on = sent_on - interval '3 days' WHERE id=$1",
    [made.letterIds[0]],
  );
  await assert.rejects(
    () => w.letters.createBatch(w.r1, made.letterIds),
    (e: { code?: string }) => e.code === "stale_date",
  );
  const cut = await w.letters.generate(w.r1, {
    items: [
      {
        caseId: w.cases[0].id,
        kind: "adverse_action",
        effectiveDate: "2037-11-30",
      },
    ],
    sentOn: LETTER_DAY,
  });
  assert.equal(cut.letterIds.length, 0);
  assert.match(cut.skipped[0].reason, /monthly benefit before the change/);
});

test("X-13.5: a booked interpreter appears on the contact log with language, service, place, date and reference", async () => {
  const w = await world((c) => {
    c.environment = "test";
    c.interpreters = { provider: "test-interpreters", timeoutSeconds: 2 };
  });
  const out = await w.lang.createRequest(w.r1, {
    caseId: w.cases[0].id,
    language: "es",
    serviceType: "phone",
    context: "interview",
    neededOn: "2026-11-05",
  });
  assert.equal(out.booking, "booked");
  assert.equal(out.bookingReference, "TEST-es-phone");
  const log = (
    await w.db.query(
      "SELECT outcome FROM contacts WHERE case_id=$1 AND kind='Interpreter request'",
      [w.cases[0].id],
    )
  ).rows;
  assert.equal(log.length, 1);
  assert.equal(
    log[0].outcome,
    "Interpreter booked: es, phone, interview, on 2026-11-05. Reference TEST-es-phone.",
  );
  const req = (await w.lang.requests(w.r1)).find((r) => r.id === out.id)!;
  assert.equal(req.status, "confirmed");
  assert.equal(req.language, "es");
});

test("an interpreter request takes the review number staff know and keeps the case id; an unknown number is refused with what to check", async () => {
  const w = await world();
  const c = w.cases[0] as { id: string; reviewNo: string };
  const out = await w.lang.createRequest(w.r1, {
    caseId: c.reviewNo,
    language: "es",
    serviceType: "phone",
    context: "interview",
  });
  const row = await w.db.query<{ case_id: string }>(
    "SELECT case_id FROM interpreter_requests WHERE id=$1",
    [out.id],
  );
  assert.equal(row.rows[0].case_id, c.id);
  await assert.rejects(
    w.lang.createRequest(w.r1, {
      caseId: "999999",
      language: "es",
      serviceType: "phone",
      context: "interview",
    }),
    (e: { status?: number; message: string }) =>
      e.status === 404 && e.message.includes("review number or case number"),
  );
});

test("language choices and interpreter requests follow the case's own access: other staff are refused and logged, and the list leaves out their cases (F3, CWE-639)", async () => {
  const w = await world();
  const own = w.cases[0].id;
  const r2 = await w.P("reviewerTwo");
  const pref = {
    writtenLanguage: "es",
    needsInterpreter: true,
    source: "worker_entered",
  };
  await w.lang.setPreference(w.r1, own, pref);
  assert.equal((await w.lang.preference(w.r1, own))?.writtenLanguage, "es");
  await assert.rejects(() => w.lang.preference(r2, own), forbidden);
  await assert.rejects(() => w.lang.preference(w.policy, own), forbidden);
  await assert.rejects(
    () => w.lang.setPreference(r2, own, { ...pref, writtenLanguage: "en" }),
    forbidden,
  );
  const ask = { language: "es", serviceType: "phone", context: "interview" };
  await assert.rejects(
    () => w.lang.createRequest(r2, { ...ask, caseId: own }),
    forbidden,
  );
  const onCase = await w.lang.createRequest(w.r1, { ...ask, caseId: own });
  const noCase = await w.lang.createRequest(r2, ask);
  await assert.rejects(
    () => w.lang.setRequestStatus(r2, onCase.id, "cancelled"),
    forbidden,
  );
  const seen = async (p: Principal) =>
    (await w.lang.requests(p)).map((r) => r.id).sort();
  assert.deepEqual(await seen(r2), [noCase.id]);
  assert.deepEqual(await seen(w.r1), [onCase.id, noCase.id].sort());
  // Nothing r2 tried changed the household's choice or wrote to the case.
  assert.equal((await w.lang.preference(w.r1, own))?.writtenLanguage, "es");
  const denies = (
    await w.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE resource_type='case' AND resource_id=$1 AND outcome='deny' ORDER BY seq",
      [own],
    )
  ).rows.map((r) => r.action);
  assert.deepEqual(denies, [
    "language.pref.get",
    "language.pref.get",
    "language.pref.set",
    "language.interpreter.create",
    "language.interpreter.status",
  ]);
});

test("the interpreter request list leaves out other people's cases before its row limit, so a page of them never hides a request the person may see (F3 review, CWE-639)", async () => {
  const w = await world();
  const own = w.cases[0].id;
  const r2 = await w.P("reviewerTwo");
  const ask = { language: "es", serviceType: "phone", context: "interview" };
  const mine = await w.lang.createRequest(r2, ask);
  // More newer requests on reviewer1's case than the list returns in one page.
  await w.db.query(
    "INSERT INTO interpreter_requests (id, agency_id, case_id, language, service_type, context, requested_by, created_at) SELECT gen_random_uuid(), $1, $2, 'es', 'phone', 'interview', $3, now() + interval '1 minute' FROM generate_series(1, 250)",
    [w.cfg.agencyId, own, w.r1.id],
  );
  assert.deepEqual(
    (await w.lang.requests(r2)).map((r) => r.id),
    [mine.id],
  );
});

/** A world with the call center on, and the client on reviewer1's first case agreeing to voice callbacks. */
async function callbackWorld(t: { after: (fn: () => void) => void }) {
  const key = process.env.CALL_HASH_KEY;
  process.env.CALL_HASH_KEY = "test-only-call-hash-key";
  t.after(() => {
    if (key === undefined) delete process.env.CALL_HASH_KEY;
    else process.env.CALL_HASH_KEY = key;
  });
  const w = await world((c) => {
    if (c.deploymentProfile) {
      c.deploymentProfile.availableModules = [
        ...new Set([
          ...c.deploymentProfile.availableModules,
          "call-center" as const,
        ]),
      ];
      c.deploymentProfile.defaultModules = [
        ...new Set([
          ...c.deploymentProfile.defaultModules,
          "call-center" as const,
        ]),
      ];
      c.deploymentProfile.editableModules = [
        ...new Set([
          ...c.deploymentProfile.editableModules,
          "call-center" as const,
        ]),
      ];
    }
  });
  const calls = new CallCenterService(w.db, w.cfg, w.audit);
  const own = w.cases[0];
  await w.db.query(
    "INSERT INTO contact_preferences (agency_id, case_ref, channel, address, consent, consented_at, source, language, timezone) VALUES ($1,$2,'voice','+13025550100','granted',now(),'test',$3,$4)",
    [
      w.cfg.agencyId,
      own.reviewNo,
      w.cfg.callCenter!.languages[0].code,
      w.cfg.accountManagement.workHours.timeZone,
    ],
  );
  const listed = async (p: Principal) =>
    ((await calls.callbacks(p)) as { id: string }[]).map((r) => r.id);
  return { ...w, calls, own, listed };
}

test("callbacks follow the case's own access: other call staff cannot queue, claim or close one, the list leaves out their cases, and each refusal is logged (F3 review, CWE-639)", async (t) => {
  const w = await callbackWorld(t);
  const { calls, own, listed } = w;
  const r2 = await w.P("reviewerTwo");
  await assert.rejects(
    () => calls.requestCallback(r2, { caseId: own.id }),
    forbidden,
  );
  const cb = await calls.requestCallback(w.r1, { caseId: own.id });
  assert.deepEqual(await listed(r2), []);
  assert.deepEqual(await listed(w.r1), [cb.id]);
  await assert.rejects(() => calls.claimCallback(r2, cb.id), forbidden);
  await calls.claimCallback(w.r1, cb.id);
  await assert.rejects(
    () => calls.finishCallback(r2, cb.id, "reached the household"),
    forbidden,
  );
  const denies = (
    await w.db.query<{ action: string }>(
      "SELECT action FROM audit_log WHERE resource_type='case' AND resource_id=$1 AND outcome='deny' ORDER BY seq",
      [own.id],
    )
  ).rows.map((r) => r.action);
  assert.deepEqual(denies, ["call.callback", "call.claim", "call.finish"]);
  await calls.finishCallback(w.r1, cb.id, "reached the household");
});

test("the callback list uses the same rule as claim and finish, so a grade read lists no callback the reviewer would be refused (PR #89 second review, item 3; DQ-1)", async (t) => {
  const w = await callbackWorld(t);
  // Grades from the agency's own settings: the higher grade reads the lower one.
  const [upper, reads] = Object.entries(w.cfg.gradeReads)[0];
  await w.db.query("UPDATE users SET grade=$2 WHERE email=$1", [
    "reviewer.one@example.test",
    reads[0],
  ]);
  await w.db.query("UPDATE users SET grade=$2 WHERE email=$1", [
    "reviewer.two@example.test",
    upper,
  ]);
  const r2 = await w.P("reviewerTwo");
  const cb = await w.calls.requestCallback(w.r1, { caseId: w.own.id });
  // The grade read is on: reviewer2 may view the household's language choice on the case.
  await w.lang.preference(r2, w.own.id);
  await assert.rejects(() => w.calls.claimCallback(r2, cb.id), forbidden);
  assert.deepEqual(await w.listed(r2), [], "nothing listed that claim refuses");
  assert.deepEqual(await w.listed(w.r1), [cb.id]);
});

test("a statewide reader's request list needs no case filter and shows every request; a unit reader sees only its unit's (PR #89 second review, item 2)", async () => {
  const w = await world();
  const dir = await w.P("director");
  const all = (
    await w.db.query<{ id: string; email: string }>(
      "SELECT c.id, u.email FROM cases c JOIN users u ON u.id=c.reviewer_id WHERE c.agency_id=$1",
      [w.cfg.agencyId],
    )
  ).rows;
  const ask = { language: "es", serviceType: "phone", context: "interview" };
  const made: { id: string; email: string | null }[] = [
    { id: (await w.lang.createRequest(dir, ask)).id, email: null },
  ];
  for (const c of all)
    made.push({
      id: (await w.lang.createRequest(dir, { ...ask, caseId: c.id })).id,
      email: c.email,
    });
  // reviewer2 leaves the supervisor's unit, so their cases are outside it.
  await w.db.query("UPDATE users SET supervisor_id=NULL WHERE email=$1", [
    "reviewer.two@example.test",
  ]);
  const ctx = { db: w.db, agencyId: w.cfg.agencyId, policy: new Policy(w.cfg) };
  assert.equal(await readableCaseIds(ctx, dir), null, "no case list is read");
  const seen = async (p: Principal) =>
    (await w.lang.requests(p)).map((r) => r.id).sort();
  const ids = (keep: (e: string | null) => boolean) =>
    made
      .filter((m) => keep(m.email))
      .map((m) => m.id)
      .sort();
  assert.deepEqual(
    await seen(dir),
    ids(() => true),
  );
  assert.deepEqual(
    await seen(w.sup),
    ids((e) => e !== "reviewer.two@example.test"),
  );
});

test("an agency-wide reader's interpreter request and callback lists never show a case from another agency (PR #89 third review, item 2)", async (t) => {
  const w = await callbackWorld(t);
  // An agency-wide reader who takes calls: the roles come from the agency's settings.
  const holds = (perm: string) =>
    Object.keys(w.cfg.roles).find((r) =>
      w.cfg.roles[r].permissions.includes(perm),
    )!;
  const dir = await w.P("director");
  const p = { ...dir, roles: [...dir.roles, holds("call:handle")] };
  assert.equal(w.calls.policy.readsEveryCase(p), true);
  // A copy of one of this agency's cases, filed under another agency, with a request and a callback in this agency that name it.
  const far = "far-" + w.own.id;
  await w.db.query(
    "INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, due_date, data) SELECT $2, 'other-agency', review_no, case_number, case_type, sample_month, office, due_date, data FROM cases WHERE id=$1",
    [w.own.id, far],
  );
  await w.db.query(
    "INSERT INTO interpreter_requests (id, agency_id, case_id, language, service_type, context, requested_by) VALUES (gen_random_uuid(), $1, $2, 'es', 'phone', 'interview', $3)",
    [w.cfg.agencyId, far, dir.id],
  );
  await w.db.query(
    "INSERT INTO callback_requests (id, agency_id, case_id, language, due_at, created_by) VALUES (gen_random_uuid(), $1, $2, $3, now(), $4)",
    [w.cfg.agencyId, far, w.cfg.callCenter!.languages[0].code, dir.id],
  );
  const mine = await w.calls.requestCallback(w.r1, { caseId: w.own.id });
  assert.deepEqual(await w.listed(p), [mine.id]);
  assert.deepEqual(
    (await w.lang.requests(p)).map((r) => r.caseId),
    [],
  );
});

test("a letter that names an outside picture, style sheet and font still prints, and the browser asks for none of them", async () => {
  const asked: string[] = [];
  const server = createServer((req, res) => {
    asked.push(req.url ?? "");
    res.end("");
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  const out = `http://127.0.0.1:${port}`;
  try {
    const [pdf] = await printHtmlPdfs([
      `<!doctype html><html lang="en"><meta charset="utf-8"><title>Letter</title><link rel="stylesheet" href="${out}/a.css"><style>@font-face{font-family:X;src:url(${out}/x.woff2)}body{font-family:X}</style><body><p>Your letter</p><img src="${out}/logo.png" alt=""><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt=""></body></html>`,
    ]);
    assert.equal(Buffer.from(pdf.subarray(0, 5)).toString("latin1"), "%PDF-");
    assert.deepEqual(asked, []);
  } finally {
    server.close();
  }
});

/** The environment of each browser process this test process started, read from /proc (Linux). */
function childEnvs(): string[][] {
  const parent = new Map<number, number>();
  for (const d of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const stat = readFileSync(`/proc/${d}/stat`, "utf8");
      parent.set(
        Number(d),
        Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]),
      );
    } catch {
      // The process ended while the list was read.
    }
  }
  const mine = (pid: number): boolean => {
    for (let p = parent.get(pid); p && p > 1; p = parent.get(p))
      if (p === process.pid) return true;
    return false;
  };
  return [...parent.keys()].filter(mine).flatMap((pid) => {
    try {
      const processName = readFileSync(`/proc/${pid}/comm`, "utf8").trim();
      if (!/^(chrome|chromium)([-\s]|$)/i.test(processName)) return [];
      return [
        readFileSync(`/proc/${pid}/environ`, "utf8")
          .split("\0")
          .map((e) => e.split("=")[0]),
      ];
    } catch {
      return [];
    }
  });
}

test("the PDF browser gets only the environment it needs: no data key, token or database address", async () => {
  const scimToken = AgencyConfigSchema.shape.auth.shape.scim
    .unwrap()
    .parse({ provider: "idp" }).tokenEnv;
  const secrets = [
    "QCP_DATA_KEY",
    scimToken,
    "DATABASE_URL",
    "SIEM_TOKEN",
    "NOTIFY_INBOUND_SECRET",
    "CALL_HASH_KEY",
  ];
  const saved = Object.fromEntries(secrets.map((k) => [k, process.env[k]]));
  for (const k of secrets) process.env[k] = "not-for-the-browser";
  try {
    for (const k of secrets) assert.equal(browserEnv()[k], undefined, k);
    assert.equal(browserEnv().PATH, process.env.PATH);
    await closePdfBrowser();
    await printHtmlPdfs(["<!doctype html><title>Letter</title><p>Hello</p>"]);
    const envs = childEnvs();
    assert.ok(envs.length > 0, "the browser processes were found");
    for (const names of envs)
      for (const k of secrets) assert.ok(!names.includes(k), k);
  } finally {
    for (const k of secrets)
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
  }
});

test("with no approved template the refusal names who writes it and who approves it, from the roles that hold those permissions", async () => {
  const w = await world();
  await w.setAddress(w.cases[0].id, ADDR_OK);
  const run = await w.letters.generate(w.r1, {
    items: [{ caseId: w.cases[0].id, kind: "verification_request" }],
    sentOn: LETTER_DAY,
  });
  assert.equal(run.letterIds.length, 0);
  const writer = w.letters.policy.roleNamesHolding("letter:edit")!;
  const approver = w.letters.policy.roleNamesHolding("letter:approve")!;
  assert.ok(
    run.skipped[0].reason.includes(`Someone with the ${writer} role writes it`),
    run.skipped[0].reason,
  );
  assert.ok(
    run.skipped[0].reason.includes(
      `a different person with the ${approver} role approves it`,
    ),
    run.skipped[0].reason,
  );
});
