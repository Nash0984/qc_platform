// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Application tests for Delaware's mailings: templates are approved by someone other than the author, merged into letters, batched into print and mail-house files, written to each case's contact record, and returned mail is logged.
 * @module delaware.letters.test
 * @see DE-4.1 to DE-4.6
 * @remarks
 * Data handled: isolated test records with fabricated names and mailing addresses in merged letters.
 * Access: enforced by the application under test; the tests run as administrator, supervisor and reviewer roles.
 */
// Letters cannot be dated before today, so these tests mail on 14 October 2037, a fixed future day on the same weekdays as 14 October 2026.
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { LetterService } from "../server/domain/letters.js";
import { closePdfBrowser, pdfHash } from "../server/domain/letters_pdf.js";
import { PDFDocument, PDFName } from "pdf-lib";
import { LanguageAccessService } from "../server/domain/language_access.js";
import { NoticeClockService } from "../server/domain/notice_clocks.js";
import { AlertService } from "../server/domain/alerts.js";
import type { Principal } from "../server/policy/permissions.js";

after(closePdfBrowser);

async function world() {
  const e = await apiEnv((c) => {
    c.workflow.stateHolidays = ["2037-10-26"];
  });
  const scenario = await createCaseEligibilityScenario(e);
  await e.svc.assign(
    await e.auth.principalOf(scenario.ids.supervisor, 2, new Date()),
    scenario.caseIds[1],
    scenario.ids.reviewerOne,
    "Assign the second test case to the same reviewer",
  );
  const policy = await createTestActor(e, {
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const admin = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  const ids = {
    policy: policy.id,
    admin: admin.id,
    supervisor: scenario.ids.supervisor,
    reviewerOne: scenario.ids.reviewerOne,
  };
  const P = (role: keyof typeof ids): Promise<Principal> =>
    e.auth.principalOf(ids[role], 2, new Date());
  const lang = new LanguageAccessService(e.db, e.cfg, e.audit);
  const alerts = new AlertService(e.db, e.cfg, e.audit);
  const letters = new LetterService(
    e.db,
    e.cfg,
    e.audit,
    lang,
    new NoticeClockService(e.db, e.cfg, e.audit),
    alerts,
  );
  // The State enters its own language wording; the tests use plain stand-in text.
  await lang.setLanguage(await P("supervisor"), "en", {
    label: "English",
    tagline: "Test tagline: free help in other languages.",
    enabled: true,
  });
  await lang.setSection(await P("supervisor"), "en", "fair_hearing", {
    title: "Your right to a fair hearing",
    content: "Test fair hearing text.",
    source: "Test stand-in",
    sortOrder: 1,
    enabled: true,
  });
  return { letters, lang, svc: e.svc, db: e.db, P, alerts };
}
const BODY =
  "Dear {{household_head}},\n\nReview {{review_no}} (case {{case_number}}, sample month {{sample_month}}). Sent {{sent_on}}. Please reply by {{response_due}} or call {{contact_number}}.";
const tmpl = (over: Record<string, unknown> = {}) => ({
  kind: "verification_request",
  language: "en",
  title: "Verification request",
  summary: "We need papers from you for review {{review_no}}.",
  body: BODY,
  ...over,
});

test("letters: only an approved template is used, never by its author, and each letter names the version it was sent from", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne");
  const mine = (await w.svc.list(r1)).map((c) => c.id);
  assert.ok(mine.length >= 3);

  await assert.rejects(
    w.letters.createTemplate(r1, tmpl()),
    "a reviewer cannot write templates",
  );
  await assert.rejects(
    w.letters.createTemplate(
      policy,
      tmpl({
        body: "Dear {{household_head}}, your SSN is {{ssn}}, reply soon.",
      }),
    ),
    /Unknown merge field/,
  );
  const v1 = await w.letters.createTemplate(policy, tmpl());
  const before = await w.letters.generate(r1, {
    items: [{ caseId: mine[0], kind: "verification_request" }],
    sentOn: "2037-10-14",
  });
  assert.equal(before.letterIds.length, 0);
  assert.match(
    before.skipped[0].reason,
    /no approved/i,
    "a draft template cannot be used",
  );

  await assert.rejects(
    w.letters.approveTemplate(
      { ...policy, roles: [...policy.roles, ...sup.roles] },
      v1.id,
    ),
    /author cannot approve/,
  );
  await w.letters.approveTemplate(sup, v1.id);
  await assert.rejects(
    w.letters.editDraft(policy, v1.id, {
      title: "Changed",
      summary: "Changed summary",
      body: BODY,
    }),
    { code: "wrong_state" },
  );

  const first = await w.letters.generate(r1, {
    items: mine.slice(0, 3).map((caseId: string) => ({
      caseId,
      kind: "verification_request" as const,
    })),
    sentOn: "2037-10-14",
  });
  assert.equal(
    first.letterIds.length,
    3,
    "three cases give three letters in one run",
  );

  // A new approved version replaces the old one; letters made afterwards say v2, earlier ones keep v1.
  const v2 = await w.letters.createTemplate(
    policy,
    tmpl({ body: BODY + "\n\nSecond version." }),
  );
  assert.equal(v2.version, 2);
  await w.letters.approveTemplate(sup, v2.id);
  const second = await w.letters.generate(r1, {
    items: [{ caseId: mine[3] ?? mine[0], kind: "verification_request" }],
    sentOn: "2037-10-14",
  });
  const vers = await w.db.query<{ id: string; v: number; rendered: string }>(
    "SELECT id, template_version AS v, rendered FROM letters ORDER BY created_at",
  );
  const byId = new Map(vers.rows.map((r) => [r.id, r]));
  assert.deepEqual(
    first.letterIds.map((id: string) => byId.get(id)!.v),
    [1, 1, 1],
  );
  assert.equal(byId.get(second.letterIds[0])!.v, 2);
  assert.match(byId.get(second.letterIds[0])!.rendered, /Second version/);
});

test("letters: merged content is right, the due date skips weekends and state holidays, a batch gives print and mail-house files and writes the contact record", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne");
  const id = (await w.letters.createTemplate(policy, tmpl())).id;
  await w.letters.approveTemplate(sup, id);
  const cases = (await w.svc.list(r1)).slice(0, 2);
  const prev = await w.letters.preview(
    r1,
    cases[0].id,
    "verification_request",
    "en",
    "2037-10-14",
  );
  // 14 Oct 2037 + 10 days = Saturday 24 Oct; Monday 26 Oct is a configured holiday; so Tuesday 27 Oct.
  assert.equal(prev.responseDue, "2037-10-27");
  assert.ok(prev.text.includes(`Review ${cases[0].reviewNo} `), prev.text);
  assert.match(prev.text, /Test household|household,/);
  assert.match(prev.text, /October 2026|2026/);
  assert.match(prev.text, /call 555-0100/);
  assert.doesNotMatch(prev.text, /\{\{/, "no merge field is left unfilled");

  const made = await w.letters.generate(r1, {
    items: cases.map((c) => ({
      caseId: c.id,
      kind: "verification_request" as const,
    })),
    sentOn: "2037-10-14",
  });
  const out = await w.letters.createBatch(r1, made.letterIds);
  assert.equal(
    out.printHtml.split('class="l"').length - 1,
    2,
    "one printed page per letter",
  );
  const rows = out.mailHouseCsv.trim().split("\n");
  assert.equal(rows.length, 3, "header plus one row per letter");
  assert.match(rows[1], /2037-10-27/);
  const contacts = await w.db.query<{
    case_id: string;
    kind: string;
    outcome: string;
  }>("SELECT case_id, kind, outcome FROM contacts WHERE kind='Letter sent'");
  assert.equal(
    contacts.rows.length,
    2,
    "each letter is written to its case contact record",
  );
  assert.match(
    contacts.rows[0].outcome,
    /template v1, sent 2037-10-14, response due 2037-10-27/,
  );
  await assert.rejects(
    w.letters.createBatch(r1, made.letterIds),
    "the same letters cannot be batched twice",
  );
});

test("letters: A-62 a batch saves one PDF per letter that never changes; a letter outside a batch gives a fresh preview; the batch PDF joins the saved ones", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne");
  const tid = (await w.letters.createTemplate(policy, tmpl())).id;
  await w.letters.approveTemplate(sup, tid);
  const cases = (await w.svc.list(r1)).slice(0, 2);
  const made = await w.letters.generate(r1, {
    items: cases.map((c) => ({
      caseId: c.id,
      kind: "verification_request" as const,
    })),
    sentOn: "2037-10-14",
  });
  const [first, second] = made.letterIds;
  // Before the batch: a fresh PDF, nothing saved.
  const preview = await w.letters.letterPdf(r1, first);
  assert.equal(Buffer.from(preview).subarray(0, 5).toString(), "%PDF-");
  assert.equal(
    (await w.db.query("SELECT 1 FROM letter_pdfs")).rows.length,
    0,
    "a preview is not saved",
  );
  await w.letters.createBatch(r1, made.letterIds);
  const saved = (
    await w.db.query<{ letter_id: string; pdf: Uint8Array; sha256: string }>(
      "SELECT letter_id, pdf, sha256 FROM letter_pdfs",
    )
  ).rows;
  assert.equal(saved.length, 2, "one saved PDF per letter");
  for (const row of saved)
    assert.equal(
      row.sha256,
      pdfHash(row.pdf),
      "the saved fingerprint matches the bytes",
    );
  // After the batch: the saved bytes, every time.
  const again = await w.letters.letterPdf(r1, first);
  assert.equal(
    pdfHash(again),
    saved.find((x) => x.letter_id === first)!.sha256,
    "a batched letter gives the PDF saved with the batch",
  );
  // The PDF is tagged (reading order for screen readers), names its language and carries the PDF/UA-1 metadata block.
  const doc = await PDFDocument.load(again);
  assert.equal(doc.getPageCount(), 1);
  assert.ok(doc.catalog.get(PDFName.of("StructTreeRoot")), "tagged PDF");
  assert.ok(doc.catalog.get(PDFName.of("Metadata")), "PDF/UA-1 metadata");
  assert.match(String(doc.catalog.get(PDFName.of("Lang"))), /en/);
  const batchId = (
    await w.db.query<{ batch_id: string | null }>(
      "SELECT batch_id FROM letters WHERE id=$1",
      [second],
    )
  ).rows[0].batch_id;
  const all = await PDFDocument.load(await w.letters.batchPdf(r1, batchId!));
  assert.equal(all.getPageCount(), 2, "the batch PDF has one page per letter");
  // Saved PDFs cannot be changed or removed.
  await assert.rejects(
    w.db.query("UPDATE letter_pdfs SET pdf='\\x00'::bytea WHERE letter_id=$1", [
      first,
    ]),
  );
  await assert.rejects(
    w.db.query("DELETE FROM letter_pdfs WHERE letter_id=$1", [first]),
  );
  // Without letter:send nothing opens.
  await assert.rejects(w.letters.letterPdf(await w.P("policy"), first));
});

test("letters: returned mail is recorded against the case; a case without an address is reported, not dropped", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne");
  const t = (await w.letters.createTemplate(policy, tmpl())).id;
  await w.letters.approveTemplate(sup, t);
  const cs = await w.svc.list(r1);
  // Remove the address from one case's data: the run must say so.
  const noAddr = cs[0].id;
  await w.db
    .query(
      "UPDATE cases SET data = jsonb_set(data::jsonb, '{face}', (data::jsonb->'face') - 'address')::text WHERE id=$1",
      [noAddr],
    )
    .catch(async () => {
      const row = (
        await w.db.query<{ data: string }>(
          "SELECT data FROM cases WHERE id=$1",
          [noAddr],
        )
      ).rows[0];
      const d = JSON.parse(row.data);
      delete d.face.address;
      await w.db.query("UPDATE cases SET data=$2 WHERE id=$1", [
        noAddr,
        JSON.stringify(d),
      ]);
    });
  const run = await w.letters.generate(r1, {
    items: [noAddr, cs[1].id].map((caseId: string) => ({
      caseId,
      kind: "verification_request" as const,
    })),
    sentOn: "2037-10-14",
  });
  assert.equal(run.letterIds.length, 1);
  assert.deepEqual(
    run.skipped.map((s) => s.reason),
    ["no mailing address"],
  );

  await assert.rejects(
    w.letters.recordCertifiedMail(r1, run.letterIds[0], {
      trackingNumber: "9407 1000 0000 0000 0000 00",
    }),
    /has been mailed/,
    "an unmailed letter cannot have certified mail recorded",
  );
  const batch = await w.letters.createBatch(r1, run.letterIds);
  await assert.rejects(
    w.letters.recordCertifiedMail(r1, run.letterIds[0], {
      returnReceiptOn: "2037-10-20",
    }),
    /tracking number/,
    "a return receipt needs the tracking number first",
  );
  await w.letters.recordCertifiedMail(r1, run.letterIds[0], {
    trackingNumber: "9407 1000 0000 0000 0000 00",
  });
  await w.letters.recordCertifiedMail(r1, run.letterIds[0], {
    returnReceiptOn: "2037-10-20",
  });
  const mailed = await w.letters.listMailed(r1);
  assert.equal(mailed.length, 1, "only the mailed letter is listed");
  assert.equal(mailed[0].status, "batched");
  assert.equal(
    mailed[0].certifiedTrackingNumber,
    "9407 1000 0000 0000 0000 00",
  );
  assert.equal(mailed[0].returnReceiptOn, "2037-10-20");
  assert.equal(
    "reviewer_id" in mailed[0],
    false,
    "case access columns stay private",
  );
  const cm = await w.db.query(
    "SELECT certified_tracking_number, return_receipt_on FROM letters WHERE id=$1",
    [run.letterIds[0]],
  );
  assert.equal(
    cm.rows[0].certified_tracking_number,
    "9407 1000 0000 0000 0000 00",
  );
  assert.ok(cm.rows[0].return_receipt_on);
  await assert.rejects(
    w.letters.markReturned(r1, run.letterIds[0], {
      returnedOn: "2037-11-02",
      reason: "x",
    }),
    "a reason is required",
  );
  await w.letters.markReturned(r1, run.letterIds[0], {
    returnedOn: "2037-11-02",
    reason: "Moved, no forwarding address",
  });
  const c = await w.db.query<{ outcome: string }>(
    "SELECT outcome FROM contacts WHERE kind='Letter returned'",
  );
  assert.equal(c.rows.length, 1);
  assert.match(c.rows[0].outcome, /Moved, no forwarding address/);
  assert.ok(batch.batchId);
});

test("letters: DE-4.6 marking a letter returned raises an alert to the reviewer when a returned-mail rule is on, and none when it is off", async () => {
  const w = await world();
  const policy = await w.P("policy"),
    sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne"),
    admin = await w.P("admin");
  const t = (await w.letters.createTemplate(policy, tmpl())).id;
  await w.letters.approveTemplate(sup, t);
  const cs = await w.svc.list(r1);
  const run = await w.letters.generate(r1, {
    items: cs.slice(0, 2).map((c) => ({
      caseId: c.id,
      kind: "verification_request" as const,
    })),
    sentOn: "2037-10-14",
  });
  await w.letters.createBatch(r1, run.letterIds);
  const count = async () =>
    Number(
      (
        await w.db.query(
          "SELECT count(*)::int AS n FROM alerts a JOIN alert_rules r ON r.id=a.rule_id WHERE r.trigger='returned_mail'",
        )
      ).rows[0].n,
    );

  await w.letters.markReturned(r1, run.letterIds[0], {
    returnedOn: "2037-11-02",
    reason: "Moved, no forwarding address",
  });
  assert.equal(await count(), 0, "no rule is on, so no alert");

  await w.alerts.createRule(admin, {
    name: "Returned mail (reviewer)",
    trigger: "returned_mail",
    threshold: null,
    recipients: ["reviewer"],
    channels: ["in_app"],
  });
  await w.letters.markReturned(r1, run.letterIds[1], {
    returnedOn: "2037-11-03",
    reason: "Not at this address",
  });
  assert.equal(
    await count(),
    1,
    "the rule is on, so the reviewer gets one alert",
  );
  const a = (
    await w.db.query<{ message: string; recipient_id: string }>(
      "SELECT a.message, a.recipient_id FROM alerts a JOIN alert_rules r ON r.id=a.rule_id WHERE r.trigger='returned_mail'",
    )
  ).rows[0];
  assert.match(a.message, /Not at this address/);
  assert.equal(a.recipient_id, r1.id);
});
