// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-14.1: a State-set trigger flags a test case, and an overdue corrective action plan alerts its owner, supervisor and a manager and escalates.
 * @module alerts.verify.test
 * @see X-14.1
 * @remarks
 * Data handled: synthetic test data only (invented case references and plan titles).
 * Access: enforced by the application under test; the tests run as administrator, policy staff, reviewer and director roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, agencyDay } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { AlertService } from "../server/domain/alerts.js";
import { CorrectiveActionService } from "../server/domain/corrective_actions.js";
import type { Db } from "../server/db/client.js";
import type { Principal } from "../server/policy/permissions.js";

async function world(qaLeadRoles?: string[]) {
  const env = await apiEnv((cfg) => {
    if (qaLeadRoles) cfg.roleFunctions.qaLead = qaLeadRoles;
  });
  const scenario = await createCaseEligibilityScenario(env);
  const admin = await createTestActor(env, {
    email: "alerts.admin@example.test",
    name: "Test alerts administrator",
    roles: ["system_admin"],
  });
  const policy = await createTestActor(env, {
    email: "alerts.policy@example.test",
    name: "Test policy staff",
    roles: ["policy_staff"],
  });
  const ids = { ...scenario.ids, admin: admin.id, policy: policy.id };
  const P = (person: keyof typeof ids): Promise<Principal> =>
    env.auth.principalOf(ids[person], 2, new Date());
  return {
    alerts: new AlertService(env.db, env.cfg, env.audit),
    plans: new CorrectiveActionService(env.db, env.cfg, env.audit),
    svc: env.svc,
    db: env.db,
    P,
    ids,
  };
}
const rows = async (w: { db: Db }, sql: string, args: unknown[] = []) =>
  (await w.db.query(sql, args)).rows;

test("X-14.1: a deadline trigger the State sets flags a test case, and only that case", async () => {
  const w = await world();
  const admin = await w.P("admin");
  const r1 = await w.P("reviewerOne");
  const cs = await w.svc.list(r1);
  assert.ok(cs.length >= 2);
  await w.db.query("UPDATE cases SET due_date=$2 WHERE id=$1", [
    cs[0].id,
    "2026-11-01",
  ]);
  await w.db.query("UPDATE cases SET due_date=$2 WHERE id=$1", [
    cs[1].id,
    "2027-06-01",
  ]);
  // Every other case is far from its deadline.
  await w.db.query("UPDATE cases SET due_date='2027-06-01' WHERE id <> $1", [
    cs[0].id,
  ]);
  const none = await w.alerts.evaluate(new Date("2026-10-20T12:00:00Z"));
  assert.equal(none.created, 0, "no rule is on, so nothing is flagged");
  await w.alerts.createRule(admin, {
    name: "Deadline within 14 days",
    trigger: "days_to_deadline",
    threshold: 14,
    recipients: ["reviewer"],
    channels: ["in_app"],
  });
  const r = await w.alerts.evaluate(new Date("2026-10-20T12:00:00Z"));
  assert.equal(r.created, 1);
  const flagged = await rows(
    w,
    "SELECT case_id, case_ref, recipient_id, message FROM alerts",
  );
  assert.equal(flagged.length, 1);
  assert.equal(flagged[0].case_id, cs[0].id);
  assert.equal(
    flagged[0].message,
    `Case ${cs[0].reviewNo} is due in 12 day(s).`,
  );
  assert.equal(
    flagged[0].recipient_id,
    (await rows(w, "SELECT reviewer_id FROM cases WHERE id=$1", [cs[0].id]))[0]
      .reviewer_id,
  );
  assert.equal(
    (await w.alerts.evaluate(new Date("2026-10-20T13:00:00Z"))).created,
    0,
    "the same case is not flagged twice",
  );
});

test("QA-lead alerts go only to the agency-mapped QA-lead role", async () => {
  const w = await world(["qc_supervisor"]);
  const admin = await w.P("admin");
  await w.alerts.createRule(admin, {
    name: "Model accuracy review",
    trigger: "model_accuracy",
    threshold: null,
    recipients: ["qa_lead"],
    channels: ["in_app"],
  });
  assert.equal(
    await w.alerts.raiseModel("model-test", "2026-08", "Review the results"),
    1,
  );
  const recipients = await rows(
    w,
    "SELECT recipient_id FROM alerts WHERE agency_id=(SELECT agency_id FROM users WHERE id=$1) AND subject_kind='model'",
    [w.ids.admin],
  );
  assert.deepEqual(
    recipients.map((row) => row.recipient_id),
    [w.ids.supervisor],
  );
});

test("X-14.1: an overdue plan nobody acknowledges escalates to a manager after the rule's hours, and not before", async () => {
  const w = await world();
  const admin = await w.P("admin");
  const pol = await w.P("policy");
  const r1 = await w.P("reviewerOne");
  await w.alerts.createRule(admin, {
    name: "Plan overdue",
    trigger: "plan_overdue",
    threshold: null,
    recipients: ["owner"],
    channels: ["in_app"],
    escalateAfterHours: 24,
  });
  await w.plans.create(pol, {
    title: "Fix income checks",
    due: agencyDay(-46),
    ownerUserId: r1.id,
  });
  await w.alerts.evaluate(new Date());
  const director = await w.P("director");
  assert.equal((await w.alerts.inbox(director)).length, 0);
  assert.equal((await w.alerts.inbox(r1)).length, 1);
  await w.alerts.evaluate(new Date(Date.now() + 2 * 3600_000));
  assert.equal(
    (await w.alerts.inbox(director)).length,
    0,
    "2 hours is too early to escalate",
  );
  await w.alerts.evaluate(new Date(Date.now() + 26 * 3600_000));
  const boss = await w.alerts.inbox(director);
  assert.equal(boss.length, 1);
  assert.equal(
    boss[0].message,
    'Escalated: Corrective action plan "Fix income checks" is 46 day(s) past its due date.',
  );
  const esc = await rows(w, "SELECT status FROM alerts WHERE recipient_id=$1", [
    r1.id,
  ]);
  assert.equal(esc[0].status, "escalated");
});

test("arbitration: the State QC director is told before a dispute's request is due, once, and not after the request is in", async () => {
  const w = await world();
  const admin = await w.P("admin");
  const c = (
    await rows(
      w,
      "SELECT id, review_no, agency_id FROM cases ORDER BY id LIMIT 1",
    )
  )[0] as { id: string; review_no: string; agency_id: string };
  const disputeId = "dispute-arb-1";
  await w.db.query(
    "INSERT INTO disputes (id, agency_id, case_id, status, letter_received, finding, disposed_on, last_day, created_by) VALUES ($1,$2,$3,'Informal resolution','2026-10-21','Regional finding upheld','2026-10-21','2026-11-10',$4)",
    [disputeId, c.agency_id, c.id, admin.id],
  );
  await w.alerts.createRule(admin, {
    name: "Arbitration request due within 5 days",
    trigger: "dispute_arbitration_due",
    threshold: 5,
    recipients: ["decider"],
    channels: ["in_app"],
  });
  const directors = (
    await rows(
      w,
      "SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id WHERE u.status='active' AND ur.role_id='qc_director'",
    )
  ).map((r) => (r as { id: string }).id);
  assert.ok(directors.length > 0, "the demo has an active State QC director");

  const early = await w.alerts.evaluate(new Date("2026-11-03T12:00:00Z"));
  assert.equal(early.created, 0, "7 days out is outside the 5-day threshold");

  const due = await w.alerts.evaluate(new Date("2026-11-05T12:00:00Z"));
  assert.equal(due.created, directors.length);
  const flagged = (await rows(
    w,
    "SELECT subject_kind, case_id, recipient_id, message, status FROM alerts WHERE subject_kind='dispute'",
  )) as {
    subject_kind: string;
    case_id: string;
    recipient_id: string;
    message: string;
    status: string;
  }[];
  assert.deepEqual(
    flagged.map((f) => f.recipient_id).sort(),
    [...directors].sort(),
  );
  assert.equal(flagged[0].case_id, disputeId);
  assert.equal(
    flagged[0].message,
    `The last day to request arbitration for case ${c.review_no} is in 5 day(s).`,
  );
  assert.equal(
    (await w.alerts.evaluate(new Date("2026-11-05T13:00:00Z"))).created,
    0,
    "the same dispute is not flagged twice",
  );

  await w.db.query(
    "UPDATE disputes SET status='Arbitration requested', request_date='2026-11-05', request_basis='postmark' WHERE id=$1",
    [disputeId],
  );
  await w.alerts.evaluate(new Date("2026-11-06T12:00:00Z"));
  const open = await rows(
    w,
    "SELECT count(*)::int AS n FROM alerts WHERE subject_kind='dispute' AND resolved_at IS NULL",
  );
  assert.equal(
    (open[0] as { n: number }).n,
    0,
    "a request in stops the alerts",
  );
});
