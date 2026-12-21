// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the case evidence API, scanner boundary, save history, and computation inputs.
 * @module case_evidence_review.test
 * @remarks
 * Data handled: fabricated case and wage documents, isolated staff accounts and audit events.
 * Access: exercises authentication and agency and case permissions in an isolated service.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { workCase } from "./case_work_fixture.js";
import {
  caseEvidenceFixture,
  payImage,
  proposeWageRule,
  type ApplyReply,
  type CaseReply,
  type DecisionReply,
  type EvidenceSheet,
  type ExtractReply,
  type UploadReply,
  errorCode,
} from "./case_evidence_fixture.js";
import { parseWagePage } from "../server/domain/documents/wage_extraction.js";
import {
  readEvidenceReview,
  type StoredEvidenceReview,
} from "../server/domain/documents/evidence_rules.js";

const fact = (amountCents: number) => ({
  amountCents,
  unit: "cents/month",
  periodStart: "2026-10-01",
  periodEnd: "2026-10-31",
});

test("the original single-document history keeps its reviewed payment and document version", () => {
  const source = {
    kind: "document" as const,
    documentId: randomUUID(),
    version: 3,
    contentHash: "original-content-hash",
    title: "Historical pay record",
    declaredPeriodStart: "2026-09-26",
    declaredPeriodEnd: "2026-10-09",
  };
  const observation = {
    unit: "cents/payment" as const,
    grossPayCents: 23500,
    paidOn: "2026-10-16",
  };
  const monthly = { ...fact(66000), unit: "cents/month" as const };
  const prior: StoredEvidenceReview = {
    id: randomUUID(),
    case_version: 2,
    rule_id: "snap.qc.evidence.wages",
    rule_version: {
      id: "snap.qc.evidence.wages",
      title: "Verify wages",
      jurisdiction: "US",
      effective: { from: "2026-10-01" },
      digest: "e".repeat(64),
      citation: "FNA Handbook 310 §1021.1",
      quote: "Obtain verification from the employer or examine pay stubs.",
      target: "case.sq.earned",
      acceptedDocumentTypes: ["PAYSTUB"],
      allowEmployerVerification: true,
      instructions: "Verify the amount and frequency.",
    },
    source,
    outcome: "confirmed",
    reason: "Verified the monthly amount.",
    reviewed_by: "prior-verifier",
    reviewed_at: "2026-10-29T12:00:00Z",
    fact: { ...monthly, payment: observation },
  };
  const history = readEvidenceReview(prior);
  assert.deepEqual(history.sources, [{ ...source, observation }]);
  assert.deepEqual(history.fact, monthly);
  assert.deepEqual(prior.fact?.payment, observation);
});

test("OCR refuses low-confidence, incomplete, and contradictory pay fields", () => {
  const row = (line: number, text: string, confidence = 96) =>
    [5, 1, 1, 1, line, 1, 0, 0, 0, 0, confidence, text].join("\t");
  const gross = row(1, "Gross Pay: $2,400.00");
  const date = row(2, "Pay Date: 10/16/2026");
  assert.deepEqual(parseWagePage(`${gross}\n${date}`), {
    page: 1,
    grossPayCents: 240000,
    paidOn: "2026-10-16",
    confidence: 96,
  });
  assert.equal(parseWagePage(gross), null);
  assert.equal(
    parseWagePage(`${gross}\n${row(2, "Pay Date: 10/16/2026", 55)}`),
    null,
  );
  assert.equal(
    parseWagePage(`${gross}\n${date}\n${row(3, "Gross Pay: $240.00")}`),
    null,
  );
  assert.equal(
    parseWagePage(`${gross}\n${row(2, "Pay Date: 02/30/2026")}`),
    null,
  );
});

test(
  "weekly and biweekly wage records and employer contacts support one monthly QC figure and require re-verification when a source changes",
  { timeout: 90_000 },
  async (t) => {
    const e = await apiEnv();
    t.after(async () => {
      await e.app.close();
      await e.db.close();
    });
    const scenario = await createCaseEligibilityScenario(e);
    const { caseId, path, okay, reviewer, supervisor } =
      await caseEvidenceFixture(e, scenario);
    const earlier = await caseEvidenceFixture(e, scenario, 2, "2026-09");
    const other = await e.signin(
      scenario.emails.reviewerTwo,
      scenario.password,
    );
    const approval = await proposeWageRule(e, scenario);
    assert.deepEqual(
      (await okay<EvidenceSheet>(reviewer, "GET", path)).requirements,
      [],
      "pending policy is not in force",
    );
    await approval();
    assert.deepEqual(
      (await okay<EvidenceSheet>(earlier.reviewer, "GET", earlier.path))
        .requirements,
      [],
      "the case date controls",
    );
    assert.equal((await e.call({}, "GET", path)).status, 401);
    assert.equal((await e.call(other, "GET", path)).status, 403);
    const foreignId = scenario.caseIds[1];
    await e.db.query("UPDATE cases SET agency_id=$1 WHERE id=$2", [
      "second-fixture-agency",
      foreignId,
    ]);
    assert.equal(
      (
        await e.call(
          supervisor,
          "GET",
          `/api/cases/${foreignId}/evidence-review`,
        )
      ).status,
      404,
    );
    assert.equal(
      (
        await e.call(
          supervisor,
          "POST",
          `/api/cases/${foreignId}/evidence-review/extract`,
          {},
        )
      ).status,
      404,
    );
    const sheet = await okay<EvidenceSheet>(reviewer, "GET", path);
    assert.equal(sheet.scope.rulesInForceOn, "2026-10-01");
    assert.equal(sheet.requirements.length, 1);
    const rule = sheet.requirements[0];
    assert.match(rule.citation, /1021\.1/);
    const selector = { ruleId: rule.id, ruleDigest: rule.digest };
    const before = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    const original = {
      docType: "PAYSTUB",
      title: "Test pay image",
      fileName: "pay.png",
      mediaType: "image/png",
      contentBase64: (await payImage()).toString("base64"),
    };
    const uploadPath = `/api/cases/${caseId}/documents`;
    const scanner = e.cfg.documents.virusScan;
    e.cfg.documents.virusScan = undefined;
    const noScan = await e.call(reviewer, "POST", uploadPath, original);
    assert.equal(noScan.status, 503);
    assert.equal(errorCode(noScan), "scan_unavailable");
    const refused = createServer((socket) =>
      socket.on("data", () => socket.end("stream: Test.File FOUND\0")),
    );
    refused.listen(0, "127.0.0.1");
    await once(refused, "listening");
    t.after(() => {
      refused.close();
    });
    e.cfg.documents.virusScan = {
      url: `tcp://127.0.0.1:${(refused.address() as { port: number }).port}`,
      timeoutMs: 2000,
    };
    const malicious = await e.call(reviewer, "POST", uploadPath, original);
    assert.equal(malicious.status, 422);
    assert.equal(errorCode(malicious), "virus_found");
    assert.deepEqual(await okay(reviewer, "GET", uploadPath), []);
    e.cfg.documents.virusScan = scanner;
    const manualDoc = await okay<UploadReply>(
      supervisor,
      "POST",
      uploadPath,
      original,
    );
    const manual = {
      ...selector,
      caseVersion: sheet.caseVersion,
      previousReviewId: null,
      outcome: "confirmed",
      reason:
        "Independently verified the full monthly wage through the payroll record.",
      sources: [
        {
          kind: "employer",
          reference: "Test payroll call record",
          observedOn: "2026-10-26",
          employerName: "Harbor Grocery",
          payFrequency: "monthly",
          observation: fact(66000),
        },
      ],
      fact: fact(66000),
    };
    const decisionPath = `${path}/decisions`;
    assert.equal(
      (await e.call(reviewer, "POST", decisionPath, manual)).status,
      403,
    );
    assert.equal(
      errorCode(
        await e.call(supervisor, "POST", decisionPath, {
          ...manual,
          sources: [
            ...manual.sources,
            {
              kind: "document",
              documentId: manualDoc.documentId,
              version: 1,
            },
          ],
        }),
      ),
      "own_upload",
    );
    assert.equal(
      errorCode(
        await e.call(supervisor, "POST", decisionPath, {
          ...manual,
          fact: { ...fact(66000), periodEnd: "2026-10-16" },
        }),
      ),
      "wrong_period",
    );
    const manualReview = await okay<DecisionReply>(
      supervisor,
      "POST",
      decisionPath,
      manual,
    );
    assert.equal(
      (await okay<CaseReply>(reviewer, "GET", `/api/cases/${caseId}`)).data.sq
        .earned,
      before.data.sq.earned,
    );
    assert.equal(
      (
        await e.call(supervisor, "POST", `${path}/apply`, {
          reviewId: manualReview.id,
          caseVersion: sheet.caseVersion,
        })
      ).status,
      403,
    );
    const m = await okay<ApplyReply>(reviewer, "POST", `${path}/apply`, {
      reviewId: manualReview.id,
      caseVersion: sheet.caseVersion,
    });
    assert.equal(
      (await okay<CaseReply>(reviewer, "GET", `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      66000,
    );
    const doc = await okay<UploadReply>(reviewer, "POST", uploadPath, original);
    const earlierPay = await okay<UploadReply>(reviewer, "POST", uploadPath, {
      ...original,
      title: "Previous biweekly pay record",
      fileName: "october-2.png",
      periodStart: "2026-09-14",
      periodEnd: "2026-09-27",
      contentBase64: (
        await payImage(["Gross Pay: $238.00", "Pay Date: 10/02/2026"])
      ).toString("base64"),
    });
    const extractionRequest = {
      ...selector,
      documentId: doc.documentId,
      version: 1,
    };
    const duplicate = await okay<UploadReply>(reviewer, "POST", uploadPath, {
      ...original,
      title: "Ambiguous image",
      contentBase64: (
        await payImage([
          "Gross Pay: $240.00",
          "Pay Date: 10/16/2026",
          "Gross Pay: $250.00",
        ])
      ).toString("base64"),
    });
    const unclear = await okay<ExtractReply>(
      supervisor,
      "POST",
      `${path}/extract`,
      {
        ...extractionRequest,
        documentId: duplicate.documentId,
      },
    );
    assert.equal(unclear.status, "unconfirmed", JSON.stringify(unclear));
    assert.equal(unclear.suggestion, undefined);
    const unscanned = await okay<UploadReply>(
      reviewer,
      "POST",
      uploadPath,
      original,
    );
    // Keep the pending version and its scanner job in the same test transaction.
    const scanReference = randomUUID();
    await e.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO case_document_versions
          (id,document_id,agency_id,version,file_name,media_type,size_bytes,content_hash,content,uploaded_by,
           scan_status,scan_provider,scan_reference)
         SELECT $1,document_id,agency_id,2,file_name,media_type,size_bytes,content_hash,content,uploaded_by,
           'pending','test-pending',$3
         FROM case_document_versions WHERE document_id=$2 AND version=1`,
        [randomUUID(), unscanned.documentId, scanReference],
      );
      await tx.query(
        `INSERT INTO document_scan_jobs
          (id,agency_id,document_id,version,provider_id,provider_reference)
         SELECT $1,agency_id,document_id,2,'test-pending',$3
         FROM case_document_versions WHERE document_id=$2 AND version=2`,
        [randomUUID(), unscanned.documentId, scanReference],
      );
    });
    const noReceipt = await okay<ExtractReply>(
      supervisor,
      "POST",
      `${path}/extract`,
      {
        ...extractionRequest,
        documentId: unscanned.documentId,
        version: 2,
      },
    );
    assert.equal(noReceipt.status, "no_scan_receipt");
    const extracted = await okay<ExtractReply>(
      supervisor,
      "POST",
      `${path}/extract`,
      extractionRequest,
    );
    assert.equal(extracted.status, "suggestion", JSON.stringify(extracted));
    assert.equal(extracted.suggestion.page, 1);
    assert.equal(extracted.suggestion.grossPayCents, 24000);
    assert.equal(
      (await okay<CaseReply>(reviewer, "GET", `/api/cases/${caseId}`)).data.sq
        .earned,
      66000,
    );
    assert.equal(
      (
        await e.call(reviewer, "POST", `${path}/apply`, {
          reviewId: extracted.extractionId,
          caseVersion: m.version,
        })
      ).status,
      409,
    );
    const source = {
      kind: "document",
      reviewed: true,
      documentId: doc.documentId,
      version: 1,
      page: 1,
      extractionId: extracted.extractionId,
      employerName: "Harbor Grocery",
      payFrequency: "biweekly",
      observation: {
        paidOn: "2026-10-16",
        grossPayCents: 24200,
        unit: "cents/payment",
        periodStart: "2026-09-28",
        periodEnd: "2026-10-11",
      },
    };
    const earlierSource = {
      kind: "document",
      reviewed: true,
      documentId: earlierPay.documentId,
      version: 1,
      employerName: "Harbor Grocery",
      payFrequency: "biweekly",
      observation: {
        paidOn: "2026-10-02",
        grossPayCents: 23800,
        unit: "cents/payment",
        periodStart: "2026-09-14",
        periodEnd: "2026-09-27",
      },
    };
    const otherEmployer = {
      kind: "employer",
      employerName: "Maple Studio",
      payFrequency: "weekly",
      reference: "Weekly payroll summary 41",
      observedOn: "2026-11-03",
      observation: fact(24000),
    };
    const contact = {
      kind: "employer",
      employerName: "Harbor Grocery",
      payFrequency: "biweekly",
      reference: "Payroll reconciliation 12",
      observedOn: "2026-11-02",
    };
    const corrected = {
      ...manual,
      caseVersion: m.version,
      previousReviewId: manualReview.id,
      sources: [
        source,
        earlierSource,
        { ...otherEmployer, reviewed: true },
        { ...contact, reviewed: true },
      ],
      reason:
        "For this case the payroll reconciliation confirms the two October grocery payments are the full amount budgeted. The second employer confirmed $240 for the month across its weekly payroll.",
      fact: fact(72000),
    };
    const postDecision = (body: unknown) =>
      e.call(supervisor, "POST", decisionPath, body);
    assert.equal(
      (await postDecision({ ...corrected, sources: [] })).status,
      400,
    );
    assert.equal(
      (
        await postDecision({
          ...corrected,
          sources: [
            source,
            {
              ...earlierSource,
              observation: {
                ...earlierSource.observation,
                periodStart: "2026-10-02",
              },
            },
          ],
        })
      ).status,
      400,
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          sources: [source, earlierSource, source],
        }),
      ),
      "duplicate_source",
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          sources: [
            source,
            { ...contact, reviewed: true },
            { ...contact, reviewed: true },
          ],
        }),
      ),
      "duplicate_source",
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          sources: [
            source,
            { ...earlierSource, extractionId: extracted.extractionId },
          ],
        }),
      ),
      "wrong_extraction",
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          sources: [{ ...source, observation: undefined }, earlierSource],
        }),
      ),
      "payment_review_required",
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          sources: [{ ...contact, reviewed: true }],
        }),
      ),
      "wage_source_details_required",
    );
    const confirmed = await okay<DecisionReply>(
      supervisor,
      "POST",
      decisionPath,
      corrected,
    );
    assert.equal(
      (
        await e.call(reviewer, "POST", `${path}/apply`, {
          reviewId: confirmed.id,
          caseVersion: sheet.caseVersion,
        })
      ).status,
      409,
    );
    const applied = await okay<ApplyReply>(reviewer, "POST", `${path}/apply`, {
      reviewId: confirmed.id,
      caseVersion: m.version,
    });
    const after = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    assert.equal(after.variance?.b.L[1], 72000);
    assert.equal(after.summary.disposition, before.summary.disposition);
    assert.equal(after.summary.stage, before.summary.stage);
    assert.equal(after.data.compReviewed, false);
    assert.equal(after.data.wageEvidenceReviewId, confirmed.id);
    const history = await okay<EvidenceSheet>(reviewer, "GET", path);
    const recorded = history.reviews[0];
    assert.equal(recorded.sources.length, 4);
    const [first, second, third, fourth] = recorded.sources;
    assert.equal(first.kind, "document");
    assert.match(first.contentHash, /^[a-f0-9]{64}$/);
    assert.equal(first.extraction?.suggestion.grossPayCents, 24000);
    assert.deepEqual(first.observation, source.observation);
    assert.equal(second.kind, "document");
    assert.equal(second.version, 1);
    assert.equal(second.declaredPeriodStart, "2026-09-14");
    assert.equal(second.declaredPeriodEnd, "2026-09-27");
    assert.deepEqual(second.observation, earlierSource.observation);
    assert.deepEqual(third, otherEmployer);
    assert.deepEqual(fourth, contact);
    assert.equal(history.reviews[0].rule_version.digest, rule.digest);
    assert.equal(history.applications[0].case_version, applied.version);
    assert.equal(history.applications[0].calculation.result.b.L[1], 72000);
    assert.ok(
      history.applications[0].calculation.ruleVersions.some(
        (line: { id: string; digest: string }) =>
          line.id === "snap.l1" && /^[a-f0-9]{64}$/.test(line.digest),
      ),
    );
    assert.ok(history.applications[0].calculation.proofs.length);
    const replacement = await okay<UploadReply>(reviewer, "POST", uploadPath, {
      documentId: earlierPay.documentId,
      mediaType: original.mediaType,
      fileName: "corrected.png",
      periodStart: "2026-09-15",
      contentBase64: (
        await payImage(["Gross Pay: $258.00", "Pay Date: 10/02/2026"])
      ).toString("base64"),
    });
    assert.equal(replacement.version, 2);
    assert.equal(
      errorCode(
        await e.call(supervisor, "POST", decisionPath, {
          ...corrected,
          caseVersion: applied.version,
          previousReviewId: confirmed.id,
        }),
      ),
      "evidence_version_changed",
    );
    const stale = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    assert.equal(stale.variance, null);
    assert.match(stale.calculationBlocked ?? "", /Re-verify/);
    assert.equal(
      errorCode(
        await e.call(reviewer, "POST", `${path}/apply`, {
          reviewId: confirmed.id,
          caseVersion: applied.version,
        }),
      ),
      "evidence_reverification_required",
    );
    assert.equal(
      errorCode(
        await e.call(reviewer, "PATCH", `/api/cases/${caseId}`, {
          version: applied.version,
          patch: { compReviewed: true },
        }),
      ),
      "evidence_reverification_required",
    );
    const revisedSources = [
      source,
      {
        ...earlierSource,
        version: 2,
        observation: {
          ...earlierSource.observation,
          grossPayCents: 25800,
          periodStart: "2026-09-15",
        },
      },
      { ...otherEmployer, reviewed: true },
      { ...contact, reviewed: true },
    ];
    const revision = {
      ...corrected,
      caseVersion: applied.version,
      previousReviewId: confirmed.id,
      fact: fact(74000),
    };
    const carry = (sourceIndex: number) => ({ kind: "carried", sourceIndex });
    assert.equal(
      errorCode(
        await postDecision({ ...revision, sources: [carry(0), carry(1)] }),
      ),
      "evidence_version_changed",
      "a replacement cannot be passed off as the old reviewed version",
    );
    assert.equal(
      errorCode(await postDecision({ ...revision, sources: [carry(4)] })),
      "wage_source_not_current",
      "carry references resolve only against the latest decision",
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...revision,
          sources: [carry(0), { ...revisedSources[1], reviewed: undefined }],
        }),
      ),
      "wage_source_review_required",
      "new sources must be inspected even when another source was already reviewed",
    );
    assert.equal(
      (
        await postDecision({
          ...revision,
          sources: [carry(0)],
          fact: undefined,
        })
      ).status,
      400,
      "carrying sources never carries the prior confirmed amount",
    );
    const reverified = await okay<DecisionReply>(
      supervisor,
      "POST",
      decisionPath,
      {
        ...revision,
        sources: [carry(0), revisedSources[1], carry(2), carry(3)],
      },
    );
    await okay<ApplyReply>(reviewer, "POST", `${path}/apply`, {
      reviewId: reverified.id,
      caseVersion: applied.version,
    });
    assert.equal(
      (await okay<CaseReply>(reviewer, "GET", `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      74000,
    );
    const beforeConflict = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    const conflict = await okay<DecisionReply>(
      supervisor,
      "POST",
      decisionPath,
      {
        ...corrected,
        caseVersion: beforeConflict.summary.version,
        previousReviewId: reverified.id,
        outcome: "contradictory",
        fact: undefined,
        reason:
          "Maple Studio called back to correct its prior payroll summary. Its October figure no longer agrees with the source used in the confirmation.",
        sources: [
          {
            ...otherEmployer,
            reviewed: true,
            observedOn: "2026-11-09",
            observation: fact(30000),
          },
        ],
      },
    );
    assert.equal(
      errorCode(
        await postDecision({
          ...corrected,
          caseVersion: beforeConflict.summary.version,
          previousReviewId: reverified.id,
        }),
      ),
      "evidence_decision_changed",
      "a stale decision form cannot overwrite a recorded contact correction",
    );
    const timeline = await okay<EvidenceSheet>(reviewer, "GET", path);
    assert.equal(timeline.reviews[0].sources[0].kind, "employer");
    assert.deepEqual(timeline.reviews[0].sources[0].observation, fact(30000));
    assert.deepEqual(
      timeline.reviews.find((r) => r.id === confirmed.id)?.sources,
      recorded.sources,
    );
    const priorFile = await okay<{ contentBase64: string }>(
      reviewer,
      "GET",
      `/api/documents/${earlierPay.documentId}/content?version=1`,
    );
    assert.equal(
      priorFile.contentBase64,
      (await payImage(["Gross Pay: $238.00", "Pay Date: 10/02/2026"])).toString(
        "base64",
      ),
    );
    assert.equal(
      errorCode(
        await e.call(reviewer, "POST", `${path}/apply`, {
          reviewId: conflict.id,
          caseVersion: beforeConflict.summary.version,
        }),
      ),
      "evidence_reverification_required",
    );
    const unresolved = await okay<CaseReply>(
      reviewer,
      "GET",
      `/api/cases/${caseId}`,
    );
    assert.equal(unresolved.variance, null);
    assert.equal(unresolved.summary.disposition, before.summary.disposition);
    assert.equal(unresolved.summary.stage, before.summary.stage);
    assert.equal(unresolved.data.sq.earned, 74000);
    const confirmedContact = {
      ...otherEmployer,
      observedOn: "2026-11-12",
      observation: fact(30000),
    };
    const resolved = await okay<DecisionReply>(
      supervisor,
      "POST",
      decisionPath,
      {
        ...corrected,
        previousReviewId: conflict.id,
        caseVersion: unresolved.summary.version,
        sources: [
          revisedSources[0],
          revisedSources[1],
          { ...confirmedContact, reviewed: true },
          { ...contact, reviewed: true },
        ],
        fact: fact(80000),
        reason:
          "Compared both corrected grocery records with the October reconciliation and separately resolved the weekly employer’s corrected monthly total.",
      },
    );
    await okay<ApplyReply>(reviewer, "POST", `${path}/apply`, {
      reviewId: resolved.id,
      caseVersion: unresolved.summary.version,
    });
    await workCase(
      e.svc,
      await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date()),
      caseId,
    );
    await okay(supervisor, "POST", `/api/cases/${caseId}/clearance`, {
      decision: "cleared",
    });
    const cleared = await okay<EvidenceSheet>(reviewer, "GET", path);
    assert.equal(cleared.canVerify, false);
    assert.equal(cleared.appliedReviewId, resolved.id);
    assert.deepEqual(cleared.reviews[0].sources[2], confirmedContact);
    const frozen = cleared.applications.find(
      (a) => a.review_id === resolved.id,
    )?.frozen_rounds;
    assert.equal(frozen?.length, 1);
    assert.equal(frozen[0].calculation.result.b.L[1], 80000);
    const audit = await e.db.query<{ action: string; detail: string }>(
      "SELECT action,detail FROM audit_log WHERE resource_id=$1 AND action LIKE $2 ORDER BY seq",
      [caseId, "case.evidence.%"],
    );
    assert.ok(
      audit.rows.some(
        (r) =>
          r.action === "case.evidence.apply" && r.detail.includes(confirmed.id),
      ),
    );
    assert.equal(JSON.stringify(audit.rows).includes(corrected.reason), false);
    assert.doesNotMatch(
      JSON.stringify(audit.rows),
      /grossPayCents|amountCents/,
    );
    assert.equal((await e.audit.verify()).ok, true);
  },
);
