// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises AI governance authorization, tenant boundaries, version history, human decisions, evidence links, and due-event routing.
 * @module ai_governance.test
 * @remarks Tests use only records and staff identities created in a disposable database.
 * Data handled: temporary governance metadata and test staff accounts in a disposable database.
 * Access: run by the test suite; no shared database records or credentials.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  apiEnv,
  agencyDay,
  jsonArray,
  jsonObject,
  jsonString,
} from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { AlertService } from "../server/domain/alerts.js";

const useCase = (overrides: Record<string, unknown> = {}) => ({
  name: "Policy response assistant",
  purpose: "Help agency policy staff find source passages for a question.",
  owner: "Policy operations",
  systemName: "Policy response workspace",
  modelName: "Agency language model",
  provider: "Agency provider",
  providerVersion: "2026.1",
  dataUseSummary:
    "Receives policy questions and retrieves approved source passages.",
  affectedGroups: ["Public-benefit participants"],
  intendedUsers: ["Agency policy staff"],
  lifecycleStatus: "active",
  sourceReferences: [],
  evidenceLinks: [],
  nextReviewOn: null,
  ...overrides,
});

async function actors(e: Awaited<ReturnType<typeof apiEnv>>) {
  const admin = await createTestActor(e, {
    name: "Governance administrator",
    roles: ["system_admin"],
  });
  const director = await createTestActor(e, {
    name: "Governance director",
    roles: ["qc_director"],
  });
  const staff = await createTestActor(e, {
    name: "Policy staff",
    roles: ["policy_staff"],
  });
  return {
    admin,
    director,
    staff,
    adminSession: await admin.signIn(),
    directorSession: await director.signIn(),
    staffSession: await staff.signIn(),
  };
}

test("the agency inventory starts empty and read-only staff cannot create or decide", async () => {
  const e = await apiEnv();
  const a = await actors(e);
  assert.deepEqual(
    jsonArray((await e.call(a.staffSession, "GET", "/api/ai-governance")).json),
    [],
  );
  assert.equal(
    (await e.call(a.staffSession, "POST", "/api/ai-governance", useCase()))
      .status,
    403,
  );
  assert.equal(
    (
      await e.call(
        a.staffSession,
        "POST",
        "/api/ai-governance/unknown/determinations",
        {
          status: "accepted",
          nistApplicability: "undetermined",
          ombM2521Applicability: "undetermined",
          assessmentId: null,
          rationale: "Not authorized to make this determination.",
          residualRisk: "Unreviewed residual risk.",
          acceptanceRationale: "Not authorized to accept risk.",
        },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(
        a.adminSession,
        "POST",
        "/api/ai-governance",
        useCase({
          dataUseSummary: "A case number C-12345 was included by mistake.",
        }),
      )
    ).status,
    400,
  );
  assert.equal(
    (
      await e.call(
        a.adminSession,
        "POST",
        "/api/ai-governance",
        useCase({
          nextReviewOn: "2026-02-31",
        }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await e.call(a.adminSession, "POST", "/api/ai-governance", useCase()))
      .status,
    200,
  );
  assert.equal(
    jsonArray((await e.call(a.staffSession, "GET", "/api/ai-governance")).json)
      .length,
    1,
  );
});

test("use-case and assessment versions are append-only and incomplete evidence stays incomplete", async () => {
  const e = await apiEnv();
  const a = await actors(e);
  const created = await e.call(
    a.adminSession,
    "POST",
    "/api/ai-governance",
    useCase(),
  );
  assert.equal(created.status, 200);
  const createdBody = jsonObject(created.json);
  const id = jsonString(createdBody.id);
  assert.ok(jsonString(createdBody.versionId).length > 0);

  const assessment = await e.call(
    a.adminSession,
    "POST",
    `/api/ai-governance/${id}/assessments`,
    {},
  );
  assert.equal(assessment.status, 200);
  const assessmentId = jsonString(jsonObject(assessment.json).id);

  const detail = await e.call(
    a.staffSession,
    "GET",
    `/api/ai-governance/${id}`,
  );
  assert.equal(detail.status, 200);
  const readiness = jsonObject(jsonObject(detail.json).readiness);
  assert.equal(readiness.status, "incomplete");
  assert.ok(jsonArray(readiness.missing).length > 0);
  assert.equal(readiness.reviewed, false);

  await assert.rejects(
    () =>
      e.db.query(
        "UPDATE ai_governance_assessments SET content=$1::jsonb WHERE id=$2",
        ["{}", assessmentId],
      ),
    /append-only/,
  );
  await assert.rejects(
    () =>
      e.db.query("DELETE FROM ai_governance_assessments WHERE id=$1", [
        assessmentId,
      ]),
    /append-only/,
  );

  const updated = await e.call(
    a.adminSession,
    "PUT",
    `/api/ai-governance/${id}`,
    {
      ...useCase({ name: "Policy response assistant v2" }),
      expectedVersion: 1,
    },
  );
  assert.equal(updated.status, 200);
  const history = await e.call(
    a.staffSession,
    "GET",
    `/api/ai-governance/${id}`,
  );
  const historyBody = jsonObject(history.json);
  assert.deepEqual(
    jsonArray(historyBody.useCaseVersions).map(
      (version) => jsonObject(version).version,
    ),
    [2, 1],
  );
  assert.equal(jsonArray(historyBody.assessmentVersions).length, 1);
});

test("only a separate human reviewer and authorized director can review and accept", async () => {
  const e = await apiEnv();
  const a = await actors(e);
  const created = await e.call(
    a.adminSession,
    "POST",
    "/api/ai-governance",
    useCase(),
  );
  const id = jsonString(jsonObject(created.json).id);
  const assessment = await e.call(
    a.adminSession,
    "POST",
    `/api/ai-governance/${id}/assessments`,
    {},
  );
  const assessmentId = jsonString(jsonObject(assessment.json).id);

  const ownReview = await e.call(
    a.adminSession,
    "POST",
    `/api/ai-governance/${id}/independent-reviews`,
    {
      assessmentId,
      outcome: "no_concerns",
      scope: "Review the assessment structure.",
      findings: "The author cannot provide the independent review.",
    },
  );
  assert.equal(ownReview.status, 409);

  const reviewed = await e.call(
    a.directorSession,
    "POST",
    `/api/ai-governance/${id}/independent-reviews`,
    {
      assessmentId,
      outcome: "incomplete",
      scope: "Review the assessment structure.",
      findings: "Evidence remains incomplete.",
    },
  );
  assert.equal(reviewed.status, 200);

  const accepted = await e.call(
    a.directorSession,
    "POST",
    `/api/ai-governance/${id}/determinations`,
    {
      status: "accepted",
      nistApplicability: "undetermined",
      ombM2521Applicability: "undetermined",
      assessmentId,
      rationale:
        "A human records this status while the evidence remains incomplete.",
      residualRisk: "Some evidence fields remain unresolved.",
      acceptanceRationale:
        "The director is explicitly recording the remaining risk.",
    },
  );
  assert.equal(accepted.status, 200);
  const detail = await e.call(
    a.staffSession,
    "GET",
    `/api/ai-governance/${id}`,
  );
  const detailBody = jsonObject(detail.json);
  const useCaseRecord = jsonObject(detailBody.useCase);
  const determination = jsonObject(useCaseRecord.determination);
  assert.equal(determination.status, "accepted");
  assert.equal(jsonObject(detailBody.readiness).status, "incomplete");
  assert.equal(jsonArray(detailBody.riskAcceptances).length, 1);
});

test("evidence links, feedback, schedules, reminders, and event updates stay agency-scoped", async () => {
  const e = await apiEnv();
  const a = await actors(e);
  const alerts = new AlertService(e.db, e.cfg, e.audit);
  assert.equal(
    (
      await e.call(a.adminSession, "POST", "/api/alert-rules", {
        name: "AI governance work needs attention",
        trigger: "ai_governance_action",
        threshold: null,
        recipients: ["ai_governance_reviewer", "ai_governance_decider"],
        channels: ["in_app"],
        escalateAfterHours: 1,
      })
    ).status,
    200,
  );
  const caseReviewer = await createTestActor(e, {
    name: "Case reviewer without governance permissions",
    roles: ["qc_reviewer"],
  });
  e.cfg.roles.qc_reviewer.permissions.push("alert:manager");
  assert.equal(
    (
      await e.call(a.adminSession, "POST", "/api/alert-rules", {
        name: "Governance alert with wrong recipients",
        trigger: "ai_governance_action",
        threshold: null,
        recipients: ["manager"],
        channels: ["in_app"],
      })
    ).status,
    400,
  );
  const source = await e.call(a.directorSession, "POST", "/api/model-sources", {
    basis: "open_license",
    name: "Agency-approved policy model",
    licenseId: "Apache-2.0",
    termsUrl: "https://www.apache.org/licenses/LICENSE-2.0",
  });
  assert.equal(source.status, 200);
  const sourceId = jsonString(jsonObject(source.json).id);
  const due = agencyDay(-1);
  const created = await e.call(
    a.adminSession,
    "POST",
    "/api/ai-governance",
    useCase({
      evidenceLinks: [{ kind: "model_source", recordId: sourceId }],
      nextReviewOn: due,
    }),
  );
  assert.equal(created.status, 200);
  const id = jsonString(jsonObject(created.json).id);

  const foreignId = "foreign-agency-ai-record";
  await e.db.query(
    "INSERT INTO ai_governance_use_cases (id,agency_id,created_by) VALUES ($1,$2,$3)",
    [foreignId, "another-agency", a.admin.id],
  );
  await e.db.query(
    `INSERT INTO ai_governance_use_case_versions
     (id,agency_id,use_case_id,version,name,purpose,owner,system_name,model_name,
      provider,provider_version,data_use_summary,affected_groups,intended_users,
      lifecycle_status,source_references,evidence_links,created_by)
     VALUES ($1,$2,$3,1,'Foreign record','Foreign agency record purpose','Foreign owner',
      'Foreign system','Foreign model','Foreign provider','1','Foreign data summary',
      '[]'::jsonb,'[]'::jsonb,'active','[]'::jsonb,'[]'::jsonb,$4)`,
    ["foreign-version", "another-agency", foreignId, a.admin.id],
  );
  const inventory = await e.call(a.staffSession, "GET", "/api/ai-governance");
  assert.equal(
    jsonArray(inventory.json).some((row) => jsonObject(row).id === foreignId),
    false,
  );
  assert.equal(
    (await e.call(a.staffSession, "GET", `/api/ai-governance/${foreignId}`))
      .status,
    404,
  );

  const schedule = await e.call(
    a.adminSession,
    "POST",
    `/api/ai-governance/${id}/monitoring-schedules`,
    {
      status: "active",
      cadenceDays: 30,
      nextReviewOn: due,
      owner: "Policy operations",
    },
  );
  assert.equal(schedule.status, 200);
  const feedback = await e.call(
    a.staffSession,
    "POST",
    `/api/ai-governance/${id}/events`,
    {
      eventType: "staff_feedback",
      category: "usability",
      urgency: "routine",
      summary: "Staff need a clearer way to compare source records.",
      observedOn: due,
    },
  );
  assert.equal(feedback.status, 200);
  assert.equal(
    (
      await e.call(a.staffSession, "POST", `/api/ai-governance/${id}/events`, {
        eventType: "incident",
        category: "unexpected_use",
        urgency: "prompt",
        summary: "This write requires management permission.",
        observedOn: due,
      })
    ).status,
    403,
  );

  const reminders = await e.aiGovernance.sweepDue(agencyDay());
  assert.equal(reminders, 2);
  assert.equal(await e.aiGovernance.sweepDue(agencyDay()), 0);
  assert.equal((await alerts.evaluate()).created, 6);
  assert.equal((await alerts.evaluate()).created, 0);

  const alertRows = await e.db.query<{
    recipient_id: string;
    message: string;
    event_type: string;
    trigger: string;
  }>(
    `SELECT a.recipient_id,a.message,e.event_type,r.trigger
     FROM alerts a
     JOIN alert_rules r ON r.id=a.rule_id
     JOIN ai_governance_events e ON e.id=a.case_id AND e.agency_id=a.agency_id
     WHERE a.agency_id=$1 AND a.subject_kind='ai_governance'`,
    [e.cfg.agencyId],
  );
  assert.equal(alertRows.rows.length, 6);
  assert.deepEqual(
    [...new Set(alertRows.rows.map((row) => row.event_type))].sort(),
    ["monitoring_due", "review_due", "staff_feedback"],
  );
  assert.ok(
    alertRows.rows.every((row) => row.trigger === "ai_governance_action"),
  );
  assert.ok(
    alertRows.rows.every(
      (row) =>
        !row.message.includes(
          "Staff need a clearer way to compare source records.",
        ),
    ),
  );
  assert.deepEqual(
    [...new Set(alertRows.rows.map((row) => row.recipient_id))].sort(),
    [a.admin.id, a.director.id].sort(),
  );
  assert.equal(
    alertRows.rows.some((row) => row.recipient_id === caseReviewer.id),
    false,
  );
  assert.equal(
    jsonArray((await e.call(a.adminSession, "GET", "/api/alerts")).json).length,
    3,
  );
  assert.equal(
    jsonArray((await e.call(a.directorSession, "GET", "/api/alerts")).json)
      .length,
    3,
  );
  assert.equal(
    alertRows.rows.some((row) => row.recipient_id === a.staff.id),
    false,
  );
  assert.equal(
    (await alerts.evaluate(new Date(Date.now() + 2 * 60 * 60_000))).created,
    0,
  );
  const directorInbox = await e.call(a.directorSession, "GET", "/api/alerts");
  const firstAlertId = jsonString(
    jsonObject(jsonArray(directorInbox.json)[0]).id,
  );
  const manualEscalation = await e.call(
    a.directorSession,
    "POST",
    `/api/alerts/${firstAlertId}/escalate`,
    { note: "Route this open governance item to another reviewer." },
  );
  assert.equal(manualEscalation.status, 200);
  const escalationTarget = await e.db.query<{ escalated_to: string }>(
    "SELECT escalated_to FROM alerts WHERE id=$1",
    [firstAlertId],
  );
  assert.equal(escalationTarget.rows[0].escalated_to, a.admin.id);

  const queue = await e.call(
    a.staffSession,
    "GET",
    "/api/ai-governance/action-queue",
  );
  assert.equal(queue.status, 200);
  const queueItems = jsonArray(queue.json);
  assert.equal(queueItems.length, 3);
  assert.ok(
    queueItems.some(
      (event) => jsonObject(event).eventType === "staff_feedback",
    ),
  );
  assert.ok(
    queueItems.some((event) => jsonObject(event).eventType === "review_due"),
  );
  const reminderAudit = await e.db.query(
    "SELECT count(*)::int AS count FROM audit_log WHERE agency_id=$1 AND action='ai_governance.reminder.create'",
    [e.cfg.agencyId],
  );
  assert.equal(reminderAudit.rows[0].count, 2);

  const before = await e.call(
    a.staffSession,
    "GET",
    `/api/ai-governance/${id}`,
  );
  const beforeBody = jsonObject(before.json);
  const linked = jsonObject(jsonObject(beforeBody.evidence).linked);
  const linkedSources = jsonArray(linked.modelSources).map(jsonObject);
  assert.equal(linkedSources.length, 1);
  assert.equal(linkedSources[0].id, sourceId);
  assert.ok(
    jsonArray(beforeBody.events).some(
      (event) => jsonObject(event).eventType === "review_due",
    ),
  );
  assert.ok(
    jsonArray(beforeBody.events).some(
      (event) => jsonObject(event).eventType === "monitoring_due",
    ),
  );

  const update = await e.call(
    a.directorSession,
    "POST",
    `/api/ai-governance/${id}/events/${jsonString(jsonObject(feedback.json).id)}/updates`,
    {
      status: "resolved",
      note: "Assigned follow-up to the policy operations team.",
      assignedTo: a.staff.id,
    },
  );
  assert.equal(update.status, 200);
  const after = await e.call(a.staffSession, "GET", `/api/ai-governance/${id}`);
  const feedbackId = jsonString(jsonObject(feedback.json).id);
  assert.equal(
    jsonArray(jsonObject(after.json).events)
      .map(jsonObject)
      .find((event) => event.id === feedbackId)?.status,
    "resolved",
  );
  assert.equal(await alerts.evaluateAiGovernance(), 0);
  const resolvedFeedbackAlerts = await e.db.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM alerts
     WHERE agency_id=$1 AND subject_kind='ai_governance' AND case_id=$2
       AND resolved_at IS NOT NULL`,
    [e.cfg.agencyId, feedbackId],
  );
  assert.equal(resolvedFeedbackAlerts.rows[0].count, 2);
  const remaining = await e.call(
    a.staffSession,
    "GET",
    "/api/ai-governance/action-queue",
  );
  assert.equal(jsonArray(remaining.json).length, 2);
});
