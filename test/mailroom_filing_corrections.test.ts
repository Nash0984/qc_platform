// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises wrong-case withdrawal and authorized refiling across case, mailroom and records staff.
 * @module mailroom_filing_corrections.test
 * @remarks
 * Data handled: none - fabricated scans and demo staff accounts in isolated storage.
 * Access: none - test; signs in as demo case, mailroom and records staff.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import {
  caseEvidenceFixture,
  errorCode,
  proposeWageRule,
  type EvidenceSheet,
} from "./case_evidence_fixture.js";
import {
  mailManifest,
  mailPdf,
  SCANNED,
  type MailAcknowledgment,
  type MailHandoff,
} from "./mailroom_fixture.js";
import type { MailroomService } from "../server/domain/mailroom/service.js";
import type { DocumentService } from "../server/domain/documents/service.js";

type Work = Awaited<ReturnType<MailroomService["detail"]>>;
type Evidence = Awaited<ReturnType<MailroomService["evidence"]>>;
type Documents = Awaited<ReturnType<DocumentService["list"]>>;
const QUEUE_SETTINGS = {
  priority: "Expedited desk",
  matching: "Index desk",
  general: "Receiving",
  escalation: "On-duty supervisor",
  priorityMinutes: 60,
  matchingMinutes: 120,
};

async function configureMailroom(
  e: Awaited<ReturnType<typeof apiEnv>>,
  admin: Awaited<ReturnType<typeof createTestActor>>,
) {
  const response = await e.call(
    await admin.signIn(),
    "PUT",
    "/api/mailroom/settings",
    {
      settings: QUEUE_SETTINGS,
      revision: 0,
      reason: "Configure the isolated test queue.",
    },
  );
  assert.equal(response.status, 200, JSON.stringify(response.json));
}

test("withdrawal blocks access immediately, preserves decisions for audit, and refiles the exact scan once", async (t) => {
  const e = await apiEnv((cfg) => {
    cfg.roles.qc_reviewer.permissions.push("mailroom:work");
  });
  t.after(() => e.app.close());
  const scenario = await createCaseEligibilityScenario(e);
  const { reviewer, supervisor, okay, caseId, path } =
    await caseEvidenceFixture(e, scenario);
  const director = await e.signin(scenario.emails.director, scenario.password);
  const readOnlyActor = await createTestActor(e, {
    name: "Test FNA reviewer",
    roles: ["fna_reviewer"],
  });
  const adminActor = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const readOnly = await readOnlyActor.signIn();
  const admin = await adminActor.signIn();
  await configureMailroom(e, adminActor);
  const dest = await caseEvidenceFixture(e, scenario, 2);
  const otherReviewer = dest.reviewer;
  const destination = dest.caseId;
  const caseUrl = `/api/cases/${caseId}`;
  const destUrl = `/api/cases/${destination}`;
  const batch = await okay<MailAcknowledgment>(
    reviewer,
    "POST",
    "/api/mailroom/batches",
    mailManifest(caseId),
  );
  const id = batch.documents.find((record) => record.key === "wages")!.id;
  const workUrl = `/api/mailroom/work/${id}`;
  const docUrl = `/api/documents/${id}`;
  const contentUrl = `${docUrl}/content?version=1`;
  const readWork = () => okay<Work>(reviewer, "GET", workUrl);
  const act = async (action: string, body: object) =>
    okay<MailHandoff>(reviewer, "POST", `${workUrl}/${action}`, {
      ...body,
      revision: (await readWork()).revision,
    });
  const scan = (await mailPdf(601, 602, 603, 604, 605, 606)).toString("base64");
  const originalUrl = `/api/mailroom/batches/${batch.batchId}/scans/mixed.pdf`;
  await okay(reviewer, "PUT", originalUrl, {
    scannedAt: SCANNED,
    contentBase64: scan,
  });
  await act("pages", {
    grouping: {
      expectedPages: 2,
      pages: [5, 4].map((page) => ({ file: "mixed.pdf", page })),
      envelopePages: [],
    },
    reason: "Reviewed both pages against the batch.",
  });
  await act("match", {
    caseReference: caseId,
    reason: "Initial staff case match.",
  });
  await act("screen", {
    program: "other",
    kind: "other",
    outcome: "no_urgency_identified",
    screenedAt: SCANNED,
    reason: "Reviewed both wage pages for urgency.",
  });
  assert.equal(
    (
      await act("handoff", {
        docType: "PAYSTUB",
        verifiedGroupingAndQuality: true,
        reason: "Reviewed scan and selection.",
      })
    ).documentId,
    id,
  );
  await act("resolve", {
    disposition: "handed_off",
    reason: "The receiving case showed the scan.",
  });
  const filed = (
    await okay<Evidence>(reviewer, "GET", `${caseUrl}/mailroom-evidence`)
  )[0];
  const originalFiling = await okay<{
    contentHash: string;
    contentBase64: string;
  }>(reviewer, "GET", contentUrl);
  const approval = await proposeWageRule(e, scenario);
  await approval();
  const sheet = await okay<EvidenceSheet>(supervisor, "GET", path);
  const rule = sheet.requirements[0];
  const fact = {
    amountCents: 98_500,
    unit: "cents/month",
    periodStart: "2026-10-01",
    periodEnd: "2026-10-31",
  };
  const decision = {
    ruleId: rule.id,
    ruleDigest: rule.digest,
    caseVersion: sheet.caseVersion,
    previousReviewId: null,
    outcome: "confirmed",
    reason: "Historical note about the prior evidence.",
    sources: [
      {
        kind: "document",
        documentId: id,
        version: 1,
        employerName: "Prior employer reference",
        payFrequency: "monthly",
        observation: fact,
      },
    ],
    fact,
  };
  const review = await okay<{ id: string }>(
    supervisor,
    "POST",
    `${path}/decisions`,
    decision,
  );
  const requirement = "TEST.FILING";
  await e.db.query(
    `INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,status,authored_by)
     VALUES (gen_random_uuid(),$1,$2,'income','Fixture pay standard','Review the pay record.',ARRAY['PAYSTUB'],'approved','test')`,
    [e.cfg.agencyId, requirement],
  );
  const verify = {
    requirementCode: requirement,
    documentId: id,
    outcome: "verified",
  };
  await okay(supervisor, "POST", `${caseUrl}/document-verifications`, verify);
  await okay(supervisor, "POST", `${docUrl}/retention`, {
    category: "case evidence",
    until: "2020-02-01",
  });
  await okay(supervisor, "POST", "/api/document-retention/sweep");
  const proposal = await okay<{ id: string }>(
    supervisor,
    "POST",
    `${docUrl}/dispose`,
    { reason: "Scheduled and submitted for retention review." },
  );

  const withdraw = `${caseUrl}/mailroom-evidence/${id}/withdraw`;
  const reason = "Staff confirmed the attachment was filed on the wrong case.";
  for (const [actor, status] of [
    [{}, 401],
    [readOnly, 403],
    [admin, 403],
    [otherReviewer, 403],
  ] as const)
    assert.equal(
      (
        await e.call(actor, "POST", withdraw, {
          revision: filed.revision,
          reason,
        })
      ).status,
      status,
    );
  assert.equal(
    (
      await e.call(reviewer, "POST", withdraw, {
        revision: filed.revision - 1,
        reason,
      })
    ).status,
    409,
  );
  await okay(reviewer, "POST", withdraw, { revision: filed.revision, reason });
  assert.equal(
    (
      await e.call(reviewer, "POST", withdraw, {
        revision: filed.revision,
        reason,
      })
    ).status,
    409,
  );
  assert.deepEqual(
    await okay(reviewer, "GET", `${caseUrl}/mailroom-evidence`),
    [],
  );
  assert.deepEqual(await okay(reviewer, "GET", `${caseUrl}/documents`), []);
  assert.equal((await e.call(supervisor, "GET", contentUrl)).status, 404);
  assert.equal(
    (await e.call(supervisor, "GET", `${docUrl}/content`)).status,
    404,
  );
  assert.equal(
    (
      await e.call(
        supervisor,
        "POST",
        `${caseUrl}/document-verifications`,
        verify,
      )
    ).status,
    404,
  );
  const list = await okay<{ items: { status: string }[] }>(
    reviewer,
    "GET",
    `${caseUrl}/document-checklist?codes=${requirement}`,
  );
  assert.equal(list.items[0].status, "missing");
  const noticePath = `${caseUrl}/mailroom-filing-notices`;
  const notice = (
    await okay<{ pending: boolean; reference: string; withdrawnAt: string }[]>(
      readOnly,
      "GET",
      noticePath,
    )
  )[0];
  assert.equal(notice.pending, true);
  assert.deepEqual(Object.keys(notice).sort(), [
    "pending",
    "reference",
    "withdrawnAt",
  ]);
  const invalidated = await okay<EvidenceSheet>(reviewer, "GET", path);
  assert.equal(invalidated.reviews[0].id, review.id);
  assert.equal(invalidated.reviews[0].withdrawnSource, true);
  assert.deepEqual(invalidated.reviews[0].sources, []);
  assert.equal(invalidated.reviews[0].fact, null);
  assert.equal(invalidated.reviews[0].reason, "");
  assert.equal(
    (
      await e.call(reviewer, "POST", `${path}/apply`, {
        reviewId: review.id,
        caseVersion: sheet.caseVersion,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await e.call(supervisor, "POST", `${path}/decisions`, {
        ...decision,
        previousReviewId: review.id,
        sources: [{ kind: "carried", sourceIndex: 0 }],
      })
    ).status,
    404,
  );
  assert.equal(
    (
      await e.call(
        director,
        "POST",
        `/api/document-disposals/${proposal.id}/decide`,
        { approve: true },
      )
    ).status,
    409,
  );
  assert.ok(
    !(
      await okay<{ marked: string[] }>(
        director,
        "POST",
        "/api/document-retention/sweep",
      )
    ).marked.includes(id),
  );
  assert.equal(
    (
      await e.call(supervisor, "POST", `${docUrl}/dispose`, {
        reason: "Do not allow this while the correction is pending.",
      })
    ).status,
    409,
  );
  await okay(director, "POST", `${docUrl}/hold`, {
    reason: "Records review is pending.",
  });

  const pending = await readWork();
  assert.equal(pending.correctionPending, true);
  assert.equal(pending.documentId, null);
  assert.equal(pending.resolvedAt, null);
  const withdrawnUrl = `${workUrl}/withdrawn-scan`;
  assert.equal((await e.call(reviewer, "GET", withdrawnUrl)).status, 403);
  assert.equal(
    (await okay<typeof originalFiling>(supervisor, "GET", withdrawnUrl))
      .contentBase64,
    originalFiling.contentBase64,
  );
  const queued = await okay<{ items: Work[] }>(
    supervisor,
    "GET",
    "/api/mailroom/work?destination=escalation",
  );
  assert.ok(
    queued.items.some((item) => item.id === id && item.correctionPending),
  );
  const reassign = `${workUrl}/filing-reassignment`;
  const request = {
    revision: pending.revision,
    caseReference: destination,
    verifiedCaseAndPages: true,
    reason: "Reviewed both original pages against the receiving case.",
  };
  assert.equal((await e.call(reviewer, "POST", reassign, request)).status, 403);
  assert.equal(
    (
      await e.call(supervisor, "POST", reassign, {
        ...request,
        verifiedCaseAndPages: false,
      })
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(supervisor, "POST", reassign, {
        ...request,
        caseReference: caseId,
      })
    ).status,
    409,
  );
  await e.db.query("UPDATE users SET supervisor_id=NULL WHERE id=$1", [
    scenario.ids.reviewerTwo,
  ]);
  assert.equal(
    (await e.call(supervisor, "POST", reassign, request)).status,
    403,
  );
  await e.db.query("UPDATE users SET supervisor_id=$2 WHERE id=$1", [
    scenario.ids.reviewerTwo,
    scenario.ids.supervisor,
  ]);
  const attempts = await Promise.all([
    e.call(supervisor, "POST", reassign, request),
    e.call(supervisor, "POST", reassign, request),
  ]);
  assert.deepEqual(
    attempts.map((attempt) => attempt.status).sort(),
    [200, 409],
  );
  const corrected = attempts.find((attempt) => attempt.status === 200)!
    .json as MailHandoff;
  assert.notEqual(corrected.documentId, id);
  assert.equal(corrected.caseId, destination);
  assert.equal((await e.call(supervisor, "GET", withdrawnUrl)).status, 404);
  assert.equal(
    (
      await e.call(
        reviewer,
        "GET",
        `/api/documents/${corrected.documentId}/content`,
      )
    ).status,
    403,
  );
  const refiled = (
    await okay<Evidence>(otherReviewer, "GET", `${destUrl}/mailroom-evidence`)
  )[0];
  assert.equal(refiled.corrected, true);
  for (const field of ["receipt", "intakeAt", "screening"] as const)
    assert.deepEqual(refiled[field], filed[field]);
  const copies = await okay<Documents>(
    otherReviewer,
    "GET",
    `${destUrl}/documents`,
  );
  assert.equal(copies.length, 1);
  assert.equal(copies[0].state, "received");
  assert.equal(copies[0].hold, true);
  assert.equal(copies[0].keepUntil, "2020-02-01");
  assert.equal(copies[0].versions.length, 1);
  const correctedBytes = await okay<typeof originalFiling>(
    otherReviewer,
    "GET",
    `/api/documents/${corrected.documentId}/content`,
  );
  assert.equal(correctedBytes.contentHash, originalFiling.contentHash);
  assert.equal(correctedBytes.contentBase64, originalFiling.contentBase64);
  assert.equal(
    (await okay<typeof originalFiling>(supervisor, "GET", originalUrl))
      .contentBase64,
    scan,
  );
  assert.equal(
    (await okay<(typeof notice)[]>(reviewer, "GET", noticePath))[0].pending,
    false,
  );
  assert.equal(
    (
      await e.db.query(
        "SELECT 1 FROM document_verifications WHERE document_id=$1",
        [id],
      )
    ).rows.length,
    1,
  );
  assert.equal(
    (
      await e.db.query(
        "SELECT 1 FROM case_evidence_reviews WHERE id=$1 AND fact IS NOT NULL",
        [review.id],
      )
    ).rows.length,
    1,
  );
  assert.deepEqual(
    (
      await e.db.query<{ action: string }>(
        "SELECT action FROM audit_log WHERE resource_id=$1 AND action IN ('mailroom.handoff','mailroom.filing.withdraw','mailroom.filing.reassign') ORDER BY seq",
        [id],
      )
    ).rows.map((row) => row.action),
    [
      "mailroom.handoff",
      "mailroom.filing.withdraw",
      "mailroom.filing.reassign",
    ],
  );
  assert.equal((await e.audit.verify()).ok, true);
});

test("staff can withdraw an already disposed scan but cannot restore it from the batch", async (t) => {
  const e = await apiEnv();
  t.after(() => e.app.close());
  const adminActor = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  await configureMailroom(e, adminActor);
  const scenario = await createCaseEligibilityScenario(e);
  const { reviewer, supervisor, okay, caseId } = await caseEvidenceFixture(
    e,
    scenario,
  );
  const { caseId: destination } = await caseEvidenceFixture(e, scenario, 2);
  const director = await e.signin(scenario.emails.director, scenario.password);
  const manifest = mailManifest(caseId);
  manifest.documents = manifest.documents.filter((doc) => doc.key === "late");
  const batch = await okay<MailAcknowledgment>(
    supervisor,
    "POST",
    "/api/mailroom/batches",
    manifest,
  );
  const id = batch.documents[0].id;
  const workUrl = `/api/mailroom/work/${id}`;
  const docUrl = `/api/documents/${id}`;
  const caseUrl = `/api/cases/${caseId}`;
  const originalUrl = `/api/mailroom/batches/${batch.batchId}/scans/mixed.pdf`;
  const scan = (await mailPdf(601, 602, 603, 604, 605, 606)).toString("base64");
  await okay(supervisor, "PUT", originalUrl, {
    contentBase64: scan,
    scannedAt: SCANNED,
  });
  const readWork = () => okay<Work>(supervisor, "GET", workUrl);
  await okay(supervisor, "POST", `${workUrl}/match`, {
    revision: (await readWork()).revision,
    caseReference: caseId,
    reason: "Recorded the initial case match.",
  });
  await okay(supervisor, "POST", `${workUrl}/handoff`, {
    revision: (await readWork()).revision,
    docType: "OTHER",
    verifiedGroupingAndQuality: true,
    reason: "Handed off the intact page selection.",
  });
  await okay(supervisor, "POST", `${docUrl}/retention`, {
    category: "case record",
    until: "2020-02-01",
  });
  await okay(supervisor, "POST", "/api/document-retention/sweep");
  const disposal = await okay<{ id: string }>(
    supervisor,
    "POST",
    `${docUrl}/dispose`,
    { reason: "Due after records review." },
  );
  await okay(
    director,
    "POST",
    `/api/document-disposals/${disposal.id}/decide`,
    { approve: true },
  );
  const filed = (
    await okay<Evidence>(reviewer, "GET", `${caseUrl}/mailroom-evidence`)
  )[0];
  await okay(reviewer, "POST", `${caseUrl}/mailroom-evidence/${id}/withdraw`, {
    revision: filed.revision,
    reason: "Wrong filing identified during case review.",
  });
  const withdrawn = await readWork();
  assert.equal(withdrawn.disposedFiling, true);
  const request = {
    revision: withdrawn.revision,
    reason: "Recorded the already approved disposal.",
  };
  const res = await e.call(
    supervisor,
    "POST",
    `${workUrl}/filing-reassignment`,
    {
      ...request,
      caseReference: destination,
      verifiedCaseAndPages: true,
    },
  );
  assert.equal(res.status, 409);
  assert.equal(errorCode(res), "mailroom_evidence_unavailable");
  await okay(supervisor, "POST", `${workUrl}/close-disposed-filing`, request);
  assert.equal((await readWork()).disposition, "withdrawn_disposed");
  assert.deepEqual(
    await okay(supervisor, "GET", `/api/cases/${destination}/documents`),
    [],
  );
  assert.deepEqual(
    (
      await e.db.query(
        "SELECT state, content IS NULL AS disposed FROM case_documents d JOIN case_document_versions v ON v.document_id=d.id WHERE d.id=$1",
        [id],
      )
    ).rows,
    [{ state: "disposed", disposed: true }],
  );
  assert.equal(
    (await okay<{ contentBase64: string }>(supervisor, "GET", originalUrl))
      .contentBase64,
    scan,
  );
});
