// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies persisted incoming mail, urgent routing, scanner failure and SNAP clocks through authenticated routes.
 * @module mailroom.test
 * @remarks Data handled: only fabricated documents, agencies and sessions.
 * Access: the application's test sign-in, transfer keys and agency roles are exercised.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { connect, createServer } from "node:net";
import { once } from "node:events";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";
import { PDFDocument } from "pdf-lib";
import { apiEnv } from "./support.js";
import {
  imageOnlyMailPdf,
  filing,
  mailManifest,
  mailPdf,
  RECEIPT,
  RESCAN,
  SCANNED,
  type MailAcknowledgment,
  type MailHandoff,
} from "./mailroom_fixture.js";
import { MailroomService } from "../server/domain/mailroom/service.js";
import { DocumentService } from "../server/domain/documents/service.js";
import { Audit } from "../server/audit/chain.js";

const SETTINGS = {
  priority: "Expedited desk",
  matching: "Index desk",
  general: "Receiving",
  escalation: "On-duty supervisor",
  priorityMinutes: 60,
  matchingMinutes: 120,
};
const HANDOFF = {
  docType: "OTHER",
  verifiedGroupingAndQuality: true,
  reason: "Verified authorized case and quality",
};
type Work = Awaited<ReturnType<MailroomService["detail"]>>;
type Worklist = Awaited<ReturnType<MailroomService["list"]>>;
type Evidence = Awaited<ReturnType<MailroomService["evidence"]>>;
type Settings = Awaited<ReturnType<MailroomService["queueSettings"]>>;
type History = Awaited<ReturnType<MailroomService["settingsHistory"]>>;
interface ScanContent {
  contentBase64: string;
}
interface Response {
  status: number;
  json: unknown;
}
async function ok<T = unknown>(pending: Promise<Response>) {
  const r = await pending;
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r.json as T;
}
const errorCode = (r: Response) => (r.json as { error?: string })?.error;

async function configureTestQueue(
  e: Awaited<ReturnType<typeof apiEnv>>,
  adminActor: Awaited<ReturnType<typeof createTestActor>>,
) {
  const admin = await adminActor.signIn();
  const result = await e.call(admin, "PUT", "/api/mailroom/settings", {
    settings: SETTINGS,
    revision: 0,
    reason: "Configure this test mailroom queue",
  });
  assert.equal(result.status, 200, JSON.stringify(result.json));
}

async function installSnapMailRules(e: Awaited<ReturnType<typeof apiEnv>>) {
  const requiredIds = new Set([
    "snap.mail.filing",
    "snap.mail.after_hours",
    "snap.mail.institutional_release",
    "snap.mail.screen_at_filing",
    "snap.mail.late_discovery",
    "snap.exp.issue_days",
  ]);
  const rules = readRuleFiles()
    .map(({ rule }) => rule)
    .filter((rule) => requiredIds.has(rule.id));
  assert.deepEqual(
    new Set(rules.map((rule) => rule.id)),
    requiredIds,
    "source records for each SNAP mailing rule must be present",
  );
  await installRuleFixture(e, rules);
}

test("mailroom keeps independent flags, reconciles scans, and hands off the ordered pages under one document ID", async (t) => {
  const e = await apiEnv();
  const adminActor = await createTestActor(e, {
    email: "admin@example.test",
    name: "Test mailroom administrator",
    roles: ["system_admin"],
  });
  const scenario = await createCaseEligibilityScenario(e);
  const staff = await e.signin(scenario.emails.supervisor, scenario.password);
  const admin = await adminActor.signIn();
  const reviewer = await e.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const method = (m: string, path: string, data?: unknown) =>
    e.call(staff, m, `/api/mailroom${path}`, data);
  const cases = (
    await e.db.query<{ id: string; review_no: string; reviewer_id: string }>(
      "SELECT id,review_no,reviewer_id FROM cases WHERE agency_id=$1 AND reviewer_id IS NOT NULL ORDER BY review_no",
      [e.cfg.agencyId],
    )
  ).rows;
  const mine = cases.find((c) => c.reviewer_id === scenario.ids.reviewerOne)!;
  const other = cases.find((c) => c.reviewer_id !== mine.reviewer_id)!;
  assert.ok(mine && other);
  assert.equal((await e.call({}, "GET", "/api/mailroom/work")).status, 401);
  for (const [method, path] of [
    ["POST", "/batches"],
    ["PUT", "/batches/not-a-batch/scans/not-a-file"],
    ["GET", "/batches/not-a-batch"],
  ]) {
    for (const headers of [
      undefined,
      { authorization: "Bearer qcp_invalidtestkey" },
    ]) {
      const result = await e.call(
        {},
        method,
        `/api/mailroom${path}`,
        method === "GET" ? undefined : {},
        headers,
      );
      assert.equal(
        result.status,
        401,
        `${method} ${path} must require authentication before validating input`,
      );
    }
  }
  assert.equal(
    (await e.call(reviewer, "GET", "/api/mailroom/work")).status,
    403,
  );
  assert.equal((await e.call(admin, "GET", "/api/mailroom/work")).status, 403);
  assert.equal(
    (
      await method("PUT", "/settings", {
        settings: SETTINGS,
        revision: 0,
        reason: "No authority",
      })
    ).status,
    403,
  );
  const setting = await ok<Settings>(
    e.call(admin, "PUT", "/api/mailroom/settings", {
      settings: SETTINGS,
      revision: 0,
      reason: "Establish internal routing",
    }),
  );
  assert.equal(setting.revision, 1);
  assert.equal(
    (
      await e.call(admin, "PUT", "/api/mailroom/settings", {
        settings: { ...SETTINGS, statutoryDays: 20 },
        revision: 1,
        reason: "Invalid legal setting",
      })
    ).status,
    400,
  );

  const transferUser = await e.auth.createUser({
    email: "transfer@demo.example",
    name: "Test scan transfer",
    roles: ["scan_center_transfer"],
    kind: "service",
  });
  const authorization = `Bearer ${await e.auth.createApiKey(transferUser, "Isolated test key", adminActor.id)}`;
  const send = (m: string, path: string, body?: unknown) =>
    e.call({}, m, `/api/mailroom${path}`, body, { authorization });
  const manifest = mailManifest(other.review_no);
  const accepted = await ok<MailAcknowledgment>(
    send("POST", "/batches", manifest),
  );
  const batch = accepted.batchId;
  const byKey = (key: string) =>
    accepted.documents.find((d) => d.key === key)!.id;
  const [snap, wage, unknown, late] = [
    "snap",
    "wages",
    "unreadable",
    "late",
  ].map(byKey);
  const detail = (id: string) => ok<Work>(method("GET", `/work/${id}`));
  const act = async (id: string, action: string, fields: object) =>
    method("POST", `/work/${id}/${action}`, {
      revision: (await detail(id)).revision,
      ...fields,
    });
  assert.match(accepted.notice, /not an applicant filing acknowledgment/);
  assert.equal((await send("GET", "/work")).status, 403);
  assert.equal((await send("GET", `/work/${snap}`)).status, 403);
  assert.equal(
    (await send("GET", `/batches/${batch}/scans/mixed.pdf`)).status,
    403,
  );
  assert.equal((await send("POST", `/work/${snap}/route`, {})).status, 403);
  assert.equal(
    (await ok<MailAcknowledgment>(send("POST", "/batches", manifest))).batchId,
    batch,
  );
  assert.equal(
    (
      await send("POST", "/batches", {
        ...manifest,
        source: "Changed delivery",
      })
    ).status,
    409,
  );

  const mixed = await mailPdf(601, 602, 603, 604, 605, 606);
  const scanned = {
    contentBase64: mixed.toString("base64"),
    scannedAt: SCANNED,
  };
  const ack = await ok<MailAcknowledgment>(
    send("PUT", `/batches/${batch}/scans/mixed.pdf`, scanned),
  );
  assert.deepEqual(
    new Set(
      ack.documents
        .filter((d: { status: string }) => d.status === "accepted")
        .map((d: { id: string }) => d.id),
    ),
    new Set([snap, late]),
  );
  assert.match(
    ack.documents.find((d) => d.id === wage)!.problems.join(" "),
    /Expected 2/,
  );
  assert.ok(ack.unassigned.some((p: { page: number }) => p.page === 5));
  assert.equal(
    (
      await ok<MailAcknowledgment>(
        send("PUT", `/batches/${batch}/scans/mixed.pdf`, scanned),
      )
    ).batchId,
    batch,
  );
  assert.equal(
    (
      await send("PUT", `/batches/${batch}/scans/mixed.pdf`, {
        ...scanned,
        contentBase64: "AAAA",
      })
    ).status,
    409,
  );
  const original = await ok<ScanContent>(
    method("GET", `/batches/${batch}/scans/mixed.pdf`),
  );
  assert.equal(original.contentBase64, scanned.contentBase64);

  const expectedUrgent = new Set([snap, unknown, late]);
  const actualUrgent = new Set(
    (await ok<Worklist>(method("GET", "/work?filter=urgent"))).items.map(
      (i: { id: string }) => i.id,
    ),
  );
  const missedUrgent = [...expectedUrgent].filter(
    (id) => !actualUrgent.has(id),
  ).length;
  assert.equal(missedUrgent, 0);
  const urgent = await detail(snap);
  assert.equal(urgent.urgent, true);
  assert.equal(urgent.uncertain, true);
  assert.equal(urgent.caseId, null);
  assert.equal(urgent.screeningSource?.citation, "7 CFR 273.2(i)(2)");
  assert.equal(urgent.destination, SETTINGS.escalation);
  assert.equal((await act(snap, "handoff", HANDOFF)).status, 409);
  assert.equal(
    (
      await act(snap, "resolve", {
        disposition: "no_case_link_needed",
        reason: "Unreadable fields are not negative evidence",
      })
    ).status,
    409,
  );
  const unreadable = {
    program: "SNAP",
    kind: "application",
    outcome: "needs_screening",
    screenedAt: SCANNED,
    reason: "Several fields unreadable; refer for immediate prescreen",
  };
  await ok(act(snap, "screen", unreadable));
  assert.equal((await detail(snap)).triagedAt, null);
  await ok(
    act(snap, "route", {
      queue: "escalation",
      assignTo: "self",
      reason: "Urgent manual screening while case is unknown",
    }),
  );
  assert.equal((await detail(snap)).assignedTo, scenario.ids.supervisor);
  assert.equal((await detail(snap)).caseId, null);

  const prior = {
    program: "SNAP",
    kind: "application",
    outcome: "not_identified",
    screenedAt: SCANNED,
    filing,
    reason: "Recorded original completed prescreen; no expedited determination",
  };
  const discoveredAt = "2026-10-14T16:00:00.000Z";
  const discovery = {
    ...prior,
    outcome: "urgent",
    screenedAt: discoveredAt,
    lateDiscovery: {
      discoveredAt,
      evidence: "Agency resolved entitlement through follow-up record",
    },
    reason: "Agency identified expedited service from new information",
  };
  assert.equal(
    (await act(late, "screen", discovery)).status,
    422,
    "an upload delay is not a qualified late discovery",
  );
  await ok(act(late, "screen", prior));
  await ok(act(late, "screen", discovery));
  const later = (await detail(late)).screening;
  assert.ok(later?.timing && later.firstScreen);
  assert.equal(later.timing.filingDate, "2026-10-07");
  assert.equal(later.timing.originalDeliveryDue, "2026-10-14");
  assert.equal(later.timing.deliveryDue, "2026-10-21");
  assert.equal(later.timing.screeningDelayCalendarDays, 5);
  assert.equal(later.firstScreen.at, SCANNED);
  await ok(
    act(snap, "screen", {
      ...prior,
      outcome: "urgent",
      reason: "Manual confirmed expedited determination after delayed scanning",
    }),
  );
  assert.equal(
    (await detail(snap)).screening?.timing?.deliveryDue,
    "2026-10-14",
  );

  await ok(
    act(wage, "match", {
      caseReference: other.review_no,
      reason: "Confirmed initial lead before reconciling pages",
    }),
  );
  assert.equal((await act(wage, "handoff", HANDOFF)).status, 409);
  const replacement = await mailPdf(701, 702);
  await ok(
    method("PUT", `/batches/${batch}/scans/rescan.pdf`, {
      contentBase64: replacement.toString("base64"),
      scannedAt: RESCAN,
      reason: "Replace missing and misgrouped payroll pages",
    }),
  );
  await ok(
    act(wage, "pages", {
      reason: "Clerk checked the missing payroll pages and their order",
      grouping: {
        expectedPages: 2,
        pages: [
          { file: "rescan.pdf", page: 2 },
          { file: "rescan.pdf", page: 1 },
        ],
        envelopePages: [],
      },
    }),
  );
  assert.deepEqual((await detail(wage)).receipt, RECEIPT);
  assert.equal((await detail(wage)).caseId, null);
  await ok(
    act(wage, "match", {
      caseReference: mine.review_no,
      reason: "Corrected the suggested case from the original evidence",
    }),
  );
  assert.equal(
    (await detail(wage)).uncertain,
    true,
    "case reference alone does not confirm routing",
  );
  assert.equal(
    (await e.db.query("SELECT id FROM case_documents WHERE id=$1", [wage])).rows
      .length,
    0,
  );
  await ok(
    act(wage, "screen", {
      program: "other",
      kind: "other",
      outcome: "no_urgency_identified",
      screenedAt: RESCAN,
      reason: "Readable ordinary wages; not a SNAP application",
    }),
  );
  const handoff = await ok<MailHandoff>(act(wage, "handoff", HANDOFF));
  assert.equal(handoff.documentId, wage);
  const evidence = await ok<Evidence>(
    e.call(reviewer, "GET", `/api/cases/${mine.id}/mailroom-evidence`),
  );
  const incorrectMatches = Number(
    evidence.length !== 1 ||
      evidence[0].documentId !== wage ||
      handoff.caseId !== mine.id,
  );
  assert.equal(incorrectMatches, 0);
  assert.equal(evidence[0].screening?.timing, null);
  const version = await ok<ScanContent>(
    e.call(reviewer, "GET", `/api/documents/${wage}/content?version=1`),
  );
  const handoffPdf = await PDFDocument.load(
    Buffer.from(version.contentBase64, "base64"),
  );
  assert.deepEqual(
    handoffPdf.getPages().map((p) => p.getWidth()),
    [702, 701],
  );
  assert.equal(
    (await ok<ScanContent>(method("GET", `/batches/${batch}/scans/mixed.pdf`)))
      .contentBase64,
    scanned.contentBase64,
  );
  assert.equal(
    (
      await e.db.query(
        "SELECT id FROM case_documents WHERE id=$1 AND case_id=$2",
        [wage, other.id],
      )
    ).rows.length,
    0,
  );
  assert.equal(
    (await ok<MailHandoff>(act(wage, "handoff", HANDOFF))).documentId,
    wage,
  );
  await ok(
    act(wage, "resolve", {
      disposition: "handed_off",
      reason: "Document and receiving evidence available in case",
    }),
  );
  assert.ok(
    (await ok<Worklist>(method("GET", "/work?mode=resolved"))).items.some(
      (i: { id: string }) => i.id === wage,
    ),
  );
  const final = await detail(wage);
  assert.ok(final.triagedAt);
  const minutes =
    (+new Date(final.triagedAt) - +new Date(final.intakeAt)) / 60000;
  assert.ok(
    minutes >= 0 && minutes < 5,
    "operator response measured from software intake",
  );
  t.diagnostic(
    `Mixed batch: ${missedUrgent}/${expectedUrgent.size} missed urgent flags; ${incorrectMatches}/1 wrong case handoffs; one completed handoff took ${Math.round(minutes * 60)} seconds to triage. Fixture results, not agency error rates.`,
  );

  const after = await ok<Settings>(
    e.call(admin, "PUT", "/api/mailroom/settings", {
      revision: 1,
      settings: { ...SETTINGS, priorityMinutes: 1440 },
      reason: "New intake target only",
    }),
  );
  assert.equal(after.revision, 2);
  assert.equal(
    (await detail(late)).screening?.timing?.deliveryDue,
    "2026-10-21",
  );
  assert.equal(
    (await detail(snap)).dueAt,
    urgent.dueAt,
    "settings do not move established review targets",
  );
  const history = await ok<History>(
    e.call(admin, "GET", "/api/mailroom/settings/history"),
  );
  assert.equal(history[0].before?.priorityMinutes, 60);
  assert.equal(history[0].after?.priorityMinutes, 1440);
  assert.deepEqual(
    new Set(final.history.map((h: { action: string }) => h.action)),
    new Set([
      "mailroom.pages.correct",
      "mailroom.match",
      "mailroom.screen",
      "mailroom.handoff",
      "mailroom.resolve",
    ]),
  );
  assert.ok(
    (
      await e.db.query("SELECT * FROM mailroom_originals WHERE batch_id=$1", [
        batch,
      ])
    ).rows.length === 2,
  );
  const isolated = { ...e.cfg, agencyId: "different-agency" };
  const audit = new Audit(e.db, isolated.agencyId);
  const service = new MailroomService(
    e.db,
    isolated,
    audit,
    new DocumentService(e.db, isolated, audit, () => "2026-10-14"),
  );
  const person = await e.auth.principalOf(
    scenario.ids.supervisor,
    2,
    new Date(),
  );
  await assert.rejects(
    service.list(person, "open", 0, "all"),
    /do not have access/,
  );
  const foreignStaff = { ...person, id: "other-agency-staff" };
  await e.db.query(
    "INSERT INTO users (id,agency_id,email,display_name,kind) VALUES ($1,$2,'mail@other.example','Other agency staff','human')",
    [foreignStaff.id, isolated.agencyId],
  );
  await e.db.query(
    "INSERT INTO mailroom_queue_settings (agency_id,settings,revision) VALUES ($1,$2,1)",
    [isolated.agencyId, SETTINGS],
  );
  assert.deepEqual(
    (await service.list(foreignStaff, "open", 0, "all")).items,
    [],
  );
  await assert.rejects(service.status(foreignStaff, batch), /not found/i);
  await assert.rejects(
    service.original(foreignStaff, batch, "mixed.pdf"),
    /not found/i,
  );
  await assert.rejects(service.detail(foreignStaff, snap), /not found/i);
  await assert.rejects(service.evidence(foreignStaff, mine.id), /not found/i);
});

const EICAR =
  "X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*";

test("replacement pages invalidate a completed negative screening and cannot close without fresh review", async () => {
  const e = await apiEnv();
  await installSnapMailRules(e);
  const staffActor = await createTestActor(e, {
    email: "mailroom.supervisor@example.test",
    name: "Test mailroom supervisor",
    roles: ["qc_supervisor"],
  });
  const adminActor = await createTestActor(e, {
    email: "mailroom.admin@example.test",
    name: "Test mailroom administrator",
    roles: ["system_admin"],
  });
  await configureTestQueue(e, adminActor);
  const staff = await staffActor.signIn();
  const draft = mailManifest("untrusted lead");
  const manifest = {
    ...draft,
    deliveryId: "replace-screened-mail",
    files: [draft.files[0]],
    documents: [
      {
        ...draft.documents[0],
        program: "SNAP",
        kind: "application",
        expectedPages: 1,
        pages: [{ file: "mixed.pdf", page: 1 }],
        envelopePages: [],
        receipt: { ...draft.documents[0].receipt, envelopePolicy: undefined },
      },
    ],
  };
  const ack = await ok<MailAcknowledgment>(
    e.call(staff, "POST", "/api/mailroom/batches", manifest),
  );
  const scanPath = `/api/mailroom/batches/${ack.batchId}/scans`;
  const original = (await imageOnlyMailPdf("CASE UPDATE")).toString("base64");
  await ok(
    e.call(staff, "PUT", `${scanPath}/mixed.pdf`, {
      scannedAt: SCANNED,
      contentBase64: original,
    }),
  );
  const id = ack.documents[0].id;
  const path = `/api/mailroom/work/${id}`;
  const read = () => ok<Work>(e.call(staff, "GET", path));
  const action = async (name: string, data: object) =>
    e.call(staff, "POST", `${path}/${name}`, {
      revision: (await read()).revision,
      ...data,
    });
  await ok(
    action("screen", {
      program: "SNAP",
      kind: "application",
      outcome: "not_identified",
      screenedAt: SCANNED,
      filing,
      reason: "The available pages did not identify expedited service.",
    }),
  );
  const screened = await read();
  assert.equal(screened.urgent, false);
  assert.ok(screened.triagedAt);
  assert.equal(screened.screening?.timing?.screeningDelayCalendarDays, 5);

  await ok(
    e.call(staff, "PUT", `${scanPath}/rescan.pdf`, {
      scannedAt: RESCAN,
      contentBase64: (await imageOnlyMailPdf("SNAP APPLICATION")).toString(
        "base64",
      ),
      reason: "Received a replacement page for this mail item.",
    }),
  );
  await ok(
    action("pages", {
      reason: "Replaced the previously screened page with the corrected scan.",
      grouping: {
        expectedPages: 1,
        pages: [{ file: "rescan.pdf", page: 1 }],
        envelopePages: [],
      },
    }),
  );
  const corrected = await read();
  assert.equal(corrected.urgent, true);
  assert.equal(corrected.uncertain, true);
  assert.equal(corrected.screening, null);
  assert.equal(corrected.triagedAt, null);
  assert.equal(corrected.caseId, null);
  assert.equal(corrected.intakeAt, screened.intakeAt);
  assert.deepEqual(corrected.receipt, screened.receipt);
  assert.deepEqual(
    corrected.history[0].supersededScreening,
    screened.screening,
  );
  assert.ok(
    corrected.dueAt <= screened.dueAt,
    "the correction must not move the review target later",
  );
  const urgent = await ok<Worklist>(
    e.call(staff, "GET", "/api/mailroom/work?filter=urgent"),
  );
  assert.ok(urgent.items.some((i) => i.id === id));
  const close = () =>
    action("resolve", {
      disposition: "no_case_link_needed",
      reason: "Attempt to close based on the previous screening.",
    });
  assert.equal((await close()).status, 409);
  if (process.env.QCP_MAILROOM_TEST_OCR) {
    const reading = await ok<NonNullable<Work["reading"]>>(
      action("read-scan", {}),
    );
    assert.deepEqual(reading.heading?.page, { file: "rescan.pdf", page: 1 });
    assert.equal(reading.source?.citation, "7 CFR 273.2(i)(2)");
    assert.equal((await close()).status, 409);
  }
  assert.equal((await read()).resolvedAt, null);
  assert.equal(
    (await ok<ScanContent>(e.call(staff, "GET", `${scanPath}/mixed.pdf`)))
      .contentBase64,
    original,
  );
  await ok(
    action("screen", {
      program: "SNAP",
      kind: "application",
      outcome: "urgent",
      screenedAt: RESCAN,
      filing,
      reason: "Human screened and verified the replacement application.",
    }),
  );
  const fresh = await read();
  assert.equal(fresh.screening?.timing?.filingDate, "2026-10-07");
  assert.equal(fresh.screening?.timing?.deliveryDue, "2026-10-14");
  assert.equal(
    fresh.history.find((event) => !!event.supersededScreening)
      ?.supersededScreening?.timing?.screeningDelayCalendarDays,
    5,
  );
});

test(
  "local neural reading and sourced SNAP rules raise urgency without confirming a match or clock",
  {
    skip:
      !process.env.QCP_MAILROOM_TEST_OCR &&
      "requires local Tesseract and Poppler",
  },
  async (t) => {
    const e = await apiEnv();
    await installSnapMailRules(e);
    const staffActor = await createTestActor(e, {
      email: "mailroom.supervisor@example.test",
      name: "Test mailroom supervisor",
      roles: ["qc_supervisor"],
    });
    const adminActor = await createTestActor(e, {
      email: "mailroom.admin@example.test",
      name: "Test mailroom administrator",
      roles: ["system_admin"],
    });
    await configureTestQueue(e, adminActor);
    const reviewerActor = await createTestActor(e, {
      email: "reviewer@example.test",
      name: "Test mailroom reviewer",
      roles: ["qc_reviewer"],
    });
    const staff = await staffActor.signIn();
    const reviewer = await reviewerActor.signIn();
    const draft = mailManifest("untrusted lead");
    const results = [];
    for (const [title, signal] of [
      ["SNAP APPLICATION", "none"],
      ["CASE UPDATE", "none"],
      ["blank", "unreadable"],
    ] as const) {
      const manifest = {
        ...draft,
        deliveryId: `ocr-${title.replaceAll(" ", "-").toLowerCase()}`,
        files: [draft.files[0]],
        documents: [
          {
            ...draft.documents[0],
            title,
            program: "other",
            kind: "other",
            urgencySignal: signal,
            expectedPages: 1,
            pages: [{ file: "mixed.pdf", page: 1 }],
            envelopePages: [],
            receipt: {
              ...draft.documents[0].receipt,
              envelopePolicy: undefined,
            },
          },
        ],
      };
      const ack = await ok<MailAcknowledgment>(
        e.call(staff, "POST", "/api/mailroom/batches", manifest),
      );
      await ok<MailAcknowledgment>(
        e.call(
          staff,
          "PUT",
          `/api/mailroom/batches/${ack.batchId}/scans/mixed.pdf`,
          {
            scannedAt: SCANNED,
            contentBase64: (await imageOnlyMailPdf(title)).toString("base64"),
          },
        ),
      );
      const path = `/api/mailroom/work/${ack.documents[0].id}`;
      const before = await ok<Work>(e.call(staff, "GET", path));
      assert.equal(before.urgent, signal === "unreadable");
      assert.equal(
        (
          await e.call(reviewer, "POST", `${path}/read-scan`, {
            revision: before.revision,
          })
        ).status,
        403,
      );
      const reading = await ok<NonNullable<Work["reading"]>>(
        e.call(staff, "POST", `${path}/read-scan`, {
          revision: before.revision,
        }),
      );
      const after = await ok<Work>(e.call(staff, "GET", path));
      assert.deepEqual(after.reading, reading);
      assert.equal(after.uncertain, true);
      assert.equal(after.caseId, null);
      assert.equal(after.documentId, null);
      assert.equal(after.screening, null);
      assert.equal(after.history[0].action, "mailroom.read_scan");
      results.push({
        detected: !!reading.heading,
        expected: title === "SNAP APPLICATION",
      });
      if (title === "SNAP APPLICATION") {
        assert.equal(reading.status, "heading_found");
        assert.equal(reading.source?.citation, "7 CFR 273.2(i)(2)");
        assert.deepEqual(reading.heading?.page, { file: "mixed.pdf", page: 1 });
        assert.equal(after.urgent, true);
        await ok(
          e.call(staff, "POST", `${path}/pages`, {
            revision: after.revision,
            grouping: after.grouping,
            reason: "Checked source pages manually after advisory reading.",
          }),
        );
        const corrected = await ok<Work>(e.call(staff, "GET", path));
        assert.equal(corrected.reading, null);
        assert.equal(corrected.urgent, true);
      } else {
        assert.equal(reading.status, "manual_review");
        assert.equal(after.urgent, signal === "unreadable");
      }
    }
    const missed = results.filter((r) => r.expected && !r.detected).length;
    const spurious = results.filter((r) => !r.expected && r.detected).length;
    assert.equal(missed + spurious, 0);
    t.diagnostic(
      `Image-only mail exercise: ${missed}/1 missed recognized headings; ${spurious}/2 false headings. Not a live accuracy estimate.`,
    );
  },
);

test("scanner rejection and outage do not store unapproved mail, erase the receipt or suppress urgency", async () => {
  const s = createServer((socket) =>
    socket.once("data", () =>
      socket.end("stream: Eicar-Test-Signature FOUND\0"),
    ),
  );
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  s.unref();
  const { port } = s.address() as { port: number };
  const e = await apiEnv((cfg) => {
    cfg.documents.virusScan = {
      url: `tcp://127.0.0.1:${port}`,
      timeoutMs: 3000,
    };
    cfg.outboundHosts.push(`127.0.0.1:${port}`);
  });
  try {
    const supervisor = await createTestActor(e, {
      email: "mailroom.supervisor@example.test",
      name: "Test mailroom supervisor",
      roles: ["qc_supervisor"],
    });
    const adminActor = await createTestActor(e, {
      email: "mailroom.admin@example.test",
      name: "Test mailroom administrator",
      roles: ["system_admin"],
    });
    await configureTestQueue(e, adminActor);
    const person = await supervisor.signIn();
    const m = mailManifest("unknown");
    const intake = await ok<MailAcknowledgment>(
      e.call(person, "POST", "/api/mailroom/batches", m),
    );
    const url = `/api/mailroom/batches/${intake.batchId}/scans/mixed.pdf`;
    const refuse = await e.call(person, "PUT", url, {
      scannedAt: SCANNED,
      contentBase64: Buffer.from(`%PDF-1.4\n${EICAR}`).toString("base64"),
    });
    assert.equal(refuse.status, 422);
    assert.equal(errorCode(refuse), "virus_found");
    assert.equal((await e.call(person, "GET", url)).status, 404);
    await new Promise<void>((resolve) => s.close(() => resolve()));
    const outage = await e.call(person, "PUT", url, {
      scannedAt: SCANNED,
      contentBase64: (await mailPdf(600)).toString("base64"),
    });
    assert.equal(outage.status, 503);
    assert.equal(errorCode(outage), "scan_unavailable");
    const ack = await ok<MailAcknowledgment>(
      e.call(person, "GET", `/api/mailroom/batches/${intake.batchId}`),
    );
    assert.equal(
      ack.files[1]?.exception?.code ?? ack.files[0]?.exception?.code,
      "scan_unavailable",
    );
    assert.equal(
      (await e.db.query("SELECT * FROM mailroom_originals")).rows.length,
      0,
    );
    const urgent = await ok<Work>(
      e.call(
        person,
        "GET",
        `/api/mailroom/work/${intake.documents.find((d) => d.key === "snap")!.id}`,
      ),
    );
    assert.equal(urgent.urgent, true);
    assert.equal(urgent.uncertain, true);
    assert.deepEqual(urgent.receipt, m.documents[0].receipt);
  } finally {
    if (s.listening)
      await new Promise<void>((resolve) => s.close(() => resolve()));
  }
});

test(
  "approved ClamAV over trusted TLS rejects a PDF carrying the harmless EICAR attachment, and outage blocks handoff",
  {
    skip:
      !process.env.QCP_MAILROOM_TEST_APPROVED_TLS_PORT &&
      "requires isolated local ClamAV and its TLS certificate",
  },
  async () => {
    const host = "127.0.0.1";
    const approvedPort = Number(
      process.env.QCP_MAILROOM_TEST_APPROVED_TLS_PORT,
    );
    assert.ok(
      Number.isInteger(approvedPort) &&
        approvedPort > 1024 &&
        approvedPort <= 65535,
    );
    assert.ok(
      process.env.NODE_EXTRA_CA_CERTS,
      "test scanner certificate must be trusted",
    );
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((k) => !process.env[k]),
    );
    const relay = createServer((socket) => {
      const upstream = connect(approvedPort, host);
      socket.pipe(upstream).pipe(socket);
      for (const event of ["error", "close"] as const) {
        socket.on(event, () => upstream.destroy());
        upstream.on(event, () => socket.destroy());
      }
    }).listen(0, host);
    await once(relay, "listening");
    relay.unref();
    const address = `${host}:${(relay.address() as { port: number }).port}`;
    try {
      const e = await apiEnv((cfg) => {
        cfg.documents.virusScan = { url: `tls://${address}`, timeoutMs: 5000 };
        cfg.outboundHosts.push(address);
      });
      const supervisor = await createTestActor(e, {
        email: "mailroom.supervisor@example.test",
        name: "Test mailroom supervisor",
        roles: ["qc_supervisor"],
      });
      const adminActor = await createTestActor(e, {
        email: "mailroom.admin@example.test",
        name: "Test mailroom administrator",
        roles: ["system_admin"],
      });
      await configureTestQueue(e, adminActor);
      const scenario = await createCaseEligibilityScenario(e);
      const person = await supervisor.signIn();
      const manifest = mailManifest("unknown");
      const intake = await ok<MailAcknowledgment>(
        e.call(person, "POST", "/api/mailroom/batches", manifest),
      );
      const batch = intake.batchId;
      const scan = `/api/mailroom/batches/${batch}/scans/mixed.pdf`;
      const testPdf = await PDFDocument.create();
      testPdf.addPage();
      await testPdf.attach(Buffer.from(EICAR), "eicar.txt", {
        mimeType: "text/plain",
      });
      const refused = await e.call(person, "PUT", scan, {
        scannedAt: SCANNED,
        contentBase64: Buffer.from(
          await testPdf.save({ useObjectStreams: false }),
        ).toString("base64"),
      });
      assert.equal(refused.status, 422);
      assert.equal(errorCode(refused), "virus_found");
      assert.equal(
        (await e.db.query("SELECT 1 FROM mailroom_originals")).rows.length,
        0,
      );
      const clean = await e.call(person, "PUT", scan, {
        scannedAt: SCANNED,
        contentBase64: (await mailPdf(601, 602, 603, 604, 605, 606)).toString(
          "base64",
        ),
      });
      assert.equal(clean.status, 200);
      const caseId = (
        await e.db.query<{ id: string }>(
          "SELECT id FROM cases WHERE agency_id=$1 AND reviewer_id=$2 LIMIT 1",
          [e.cfg.agencyId, scenario.ids.reviewerOne],
        )
      ).rows[0].id;
      const id = intake.documents.find((d) => d.key === "snap")!.id;
      const route = `/api/mailroom/work/${id}`;
      const match = await e.call(person, "POST", `${route}/match`, {
        revision: 1,
        caseReference: caseId,
        reason: "Case manually verified for this test",
      });
      assert.equal(match.status, 200);
      await new Promise<void>((resolve) => relay.close(() => resolve()));
      const blocked = await e.call(person, "POST", `${route}/handoff`, {
        ...HANDOFF,
        revision: 2,
      });
      assert.equal(blocked.status, 503);
      assert.equal(errorCode(blocked), "scan_unavailable");
      assert.equal(
        (await e.db.query("SELECT 1 FROM case_documents WHERE id=$1", [id]))
          .rows.length,
        0,
      );
      assert.equal(
        (
          await e.db.query(
            "SELECT 1 FROM mailroom_originals WHERE batch_id=$1",
            [batch],
          )
        ).rows.length,
        1,
      );
    } finally {
      if (relay.listening)
        await new Promise<void>((resolve) => relay.close(() => resolve()));
    }
  },
);
