// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the Regional Office records request clock (7 CFR 275.21(b)(3)): the due date comes from the rule record and follows a change to it, recording and answering need the permission, a request takes one answer, the list gives each status, the alert opens near the due date and closes on the answer, and a missing rule record is refused.
 * @module regional_record_requests.test
 * @see 7 CFR 275.21(b)(3)
 * @remarks
 * Data handled: synthetic test data only (invented request text and case references).
 * Access: enforced by the application under test; the tests sign in as director and reviewer, and run the alert service as a system administrator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, agencyDay } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { AlertService } from "../server/domain/alerts.js";
import { readRuleFiles, ruleKey } from "../server/rules/store.js";
import { stageMarks } from "../server/domain/stages.js";

const RULE_ID = "qc.report.records_to_regional_office_days";

interface Listed {
  id: string;
  receivedDate: string;
  requestText: string;
  dueDate: string;
  daysLeft: number;
  status: string;
  suppliedDate: string | null;
}

async function world() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env);
  const director = await env.signin(
    scenario.emails.director,
    scenario.password,
  );
  const reviewer = await env.signin(
    scenario.emails.reviewerOne,
    scenario.password,
  );
  const [caseA, caseB] = scenario.caseIds;
  const url = (caseId: string, rest = "") =>
    `/api/cases/${caseId}/regional-record-requests${rest}`;
  const record = (
    caseId: string,
    receivedDate: string,
    jar = director,
    extra: Record<string, unknown> = {},
  ) =>
    env.call(jar, "POST", url(caseId), {
      receivedDate,
      requestText: "Case record and Forms FNS-380 and FNS-245 for the review",
      ...extra,
    });
  const answer = (
    caseId: string,
    requestId: string,
    suppliedDate: string,
    jar = director,
  ) =>
    env.call(jar, "POST", url(caseId, `/${requestId}/answer`), {
      suppliedDate,
      suppliedNote: "Sent the case record and forms by secure mail",
    });
  const list = async (caseId: string) =>
    (await env.call(director, "GET", url(caseId))).json as Listed[];
  return {
    env,
    scenario,
    director,
    reviewer,
    caseA,
    caseB,
    record,
    answer,
    list,
  };
}

test("the due date is the received date plus the days in the rule record, and follows a change to it", async () => {
  const w = await world();
  const rule = readRuleFiles().find((r) => r.rule.id === RULE_ID)!.rule;
  assert.equal(rule.kind, "parameter");
  const days = rule.value as number;
  const received = agencyDay(-2);
  const r = await w.record(w.caseA, received);
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal((r.json as { dueDate: string }).dueDate, agencyDay(-2 + days));
  assert.equal(
    (await w.list(w.caseA))[0].dueDate,
    agencyDay(-2 + days),
    "the list gives the same due date",
  );
  // A later record of the same rule with 15 days governs requests received on or after its start.
  const changed = {
    ...rule,
    value: 15,
    effective: { from: agencyDay(-1) },
  };
  await w.env.db.query(
    "INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,record) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
    [
      ruleKey(changed),
      changed.id,
      changed.jurisdiction,
      changed.program,
      changed.kind,
      changed.status,
      changed.source.tier,
      changed.effective.from,
      JSON.stringify(changed),
    ],
  );
  await w.env.qc.reload(w.env.db);
  const later = await w.record(w.caseB, agencyDay(0));
  assert.equal((later.json as { dueDate: string }).dueDate, agencyDay(15));
  const earlier = await w.record(w.caseB, received);
  assert.equal(
    (earlier.json as { dueDate: string }).dueDate,
    agencyDay(-2 + days),
    "a request received before the change keeps the earlier rule",
  );
});

test("a request is allowed at any case stage, and it is added to the case history", async () => {
  const w = await world();
  const released = stageMarks(w.env.cfg).released;
  await w.env.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
    w.caseB,
    released,
  ]);
  assert.equal((await w.record(w.caseA, agencyDay(0))).status, 200);
  assert.equal((await w.record(w.caseB, agencyDay(0))).status, 200);
  const events = (
    await w.env.db.query<{ to_value: string; reason: string }>(
      "SELECT to_value, reason FROM case_events WHERE case_id=$1 AND kind='regional_office'",
      [w.caseB],
    )
  ).rows;
  assert.deepEqual(
    events.map((e) => e.to_value),
    ["records_requested"],
  );
  assert.match(events[0].reason, /^Regional Office asked for case records/);
  const audit = await w.env.db.query(
    "SELECT 1 FROM audit_log WHERE action='regional.records_request' AND outcome='success' AND resource_id=$1",
    [w.caseB],
  );
  assert.equal(audit.rows.length, 1);
});

test("recording and answering are refused without the permission, and for a future received date", async () => {
  const w = await world();
  const denied = await w.record(w.caseA, agencyDay(0), w.reviewer);
  assert.equal(denied.status, 403);
  const created = await w.record(w.caseA, agencyDay(0));
  const id = (created.json as { id: string }).id;
  assert.equal(
    (await w.answer(w.caseA, id, agencyDay(0), w.reviewer)).status,
    403,
  );
  assert.equal(
    (
      await w.env.call(
        w.reviewer,
        "GET",
        `/api/cases/${w.caseA}/regional-record-requests`,
      )
    ).status,
    403,
    "a reviewer without the read permissions cannot list",
  );
  const future = await w.record(w.caseA, agencyDay(1));
  assert.equal(future.status, 400);
  assert.match(
    (future.json as { message: string }).message,
    /cannot be in the future/,
  );
  const unknown = await w.record("no-such-case", agencyDay(0));
  assert.equal(unknown.status, 404);
  const short = await w.record(w.caseA, agencyDay(0), w.director, {
    requestText: "abc",
  });
  assert.equal(short.status, 400);
  assert.equal(
    (await w.list(w.caseA)).length,
    1,
    "only the first request stands",
  );
});

test("a request takes one answer, and not one dated before it was received or in the future", async () => {
  const w = await world();
  const created = await w.record(w.caseA, agencyDay(-5));
  const id = (created.json as { id: string }).id;
  const before = await w.answer(w.caseA, id, agencyDay(-6));
  assert.equal(before.status, 400);
  assert.match((before.json as { message: string }).message, /before the date/);
  assert.equal((await w.answer(w.caseA, id, agencyDay(1))).status, 400);
  assert.equal((await w.answer(w.caseA, id, agencyDay(-1))).status, 200);
  const second = await w.answer(w.caseA, id, agencyDay(0));
  assert.equal(second.status, 409);
  const [row] = await w.list(w.caseA);
  assert.equal(row.suppliedDate, agencyDay(-1), "the first answer stands");
  assert.equal(
    (await w.answer(w.caseB, id, agencyDay(0))).status,
    404,
    "the request belongs to its own case",
  );
  await assert.rejects(
    w.env.db.query(
      "UPDATE regional_record_requests SET supplied_note='Changed note here' WHERE id=$1",
      [id],
    ),
    /already has its answer/,
  );
  await assert.rejects(
    w.env.db.query("DELETE FROM regional_record_requests WHERE id=$1", [id]),
    /cannot be removed/,
  );
});

test("the list gives open, supplied, supplied_late and overdue with the days left", async () => {
  const w = await world();
  const days = readRuleFiles().find((r) => r.rule.id === RULE_ID)!.rule
    .value as number;
  const mk = async (receivedOffset: number) =>
    (
      (await w.record(w.caseA, agencyDay(receivedOffset))).json as {
        id: string;
      }
    ).id;
  const open = await mk(-3);
  const overdue = await mk(-(days + 4));
  const onTime = await mk(-6);
  const late = await mk(-(days + 6));
  assert.equal((await w.answer(w.caseA, onTime, agencyDay(-1))).status, 200);
  const lateAnswer = await w.answer(w.caseA, late, agencyDay(-1));
  assert.equal((lateAnswer.json as { status: string }).status, "supplied_late");
  const rows = new Map((await w.list(w.caseA)).map((r) => [r.id, r]));
  assert.equal(rows.get(open)!.status, "open");
  assert.equal(rows.get(open)!.daysLeft, days - 3);
  assert.equal(rows.get(overdue)!.status, "overdue");
  assert.equal(rows.get(overdue)!.daysLeft, -4);
  assert.equal(rows.get(onTime)!.status, "supplied");
  assert.equal(rows.get(onTime)!.daysLeft, days - 5);
  assert.equal(rows.get(late)!.status, "supplied_late");
  assert.ok(rows.get(late)!.daysLeft < 0);
});

test("the alert opens within the threshold, once, and resolves when the request is answered", async () => {
  const w = await world();
  const { env, scenario } = w;
  const admin = await createTestActor(env, {
    email: "records.admin@example.test",
    name: "Test records administrator",
    roles: ["system_admin"],
  });
  const alerts = new AlertService(env.db, env.cfg, env.audit);
  const adminP = await env.auth.principalOf(admin.id, 2, new Date());
  await env.db.query("UPDATE cases SET reviewer_id=$2 WHERE id = ANY($1)", [
    [w.caseA, w.caseB],
    scenario.ids.reviewerOne,
  ]);
  const days = readRuleFiles().find((r) => r.rule.id === RULE_ID)!.rule
    .value as number;
  await w.record(w.caseA, agencyDay(0));
  const near = await w.record(w.caseB, agencyDay(-(days - 2)));
  assert.equal(
    (await alerts.evaluate(new Date())).created,
    0,
    "no alert rule is on",
  );
  await alerts.createRule(adminP, {
    name: "Records request due within 3 days",
    trigger: "regional_records_due",
    threshold: 3,
    recipients: ["reviewer"],
    channels: ["in_app"],
  });
  assert.equal((await alerts.evaluate(new Date())).created, 1);
  const flagged = (
    await env.db.query<{
      case_id: string;
      recipient_id: string;
      message: string;
      status: string;
    }>(
      "SELECT case_id, recipient_id, message, status FROM alerts WHERE subject_kind='case'",
    )
  ).rows;
  assert.equal(flagged.length, 1);
  assert.equal(flagged[0].case_id, w.caseB);
  assert.equal(flagged[0].recipient_id, scenario.ids.reviewerOne);
  assert.match(
    flagged[0].message,
    /^The Regional Office request for case records on case .+ is due in 2 day\(s\)\.$/,
  );
  assert.equal(
    (await alerts.evaluate(new Date())).created,
    0,
    "the same request is not flagged twice",
  );
  const id = (near.json as { id: string }).id;
  assert.equal((await w.answer(w.caseB, id, agencyDay(0))).status, 200);
  await alerts.evaluate(new Date());
  const after = (
    await env.db.query<{ status: string }>(
      "SELECT status FROM alerts WHERE case_id=$1 AND subject_kind='case'",
      [w.caseB],
    )
  ).rows;
  assert.deepEqual(
    after.map((a) => a.status),
    ["resolved"],
  );
});

test("a late request alerts with how many days late, and a missing rule record is refused with what to fix", async () => {
  const w = await world();
  const { env } = w;
  const admin = await createTestActor(env, {
    email: "records.admin2@example.test",
    name: "Test records administrator two",
    roles: ["system_admin"],
  });
  const alerts = new AlertService(env.db, env.cfg, env.audit);
  await env.db.query("UPDATE cases SET reviewer_id=$2 WHERE id=$1", [
    w.caseA,
    w.scenario.ids.reviewerOne,
  ]);
  const days = readRuleFiles().find((r) => r.rule.id === RULE_ID)!.rule
    .value as number;
  await w.record(w.caseA, agencyDay(-(days + 3)));
  await alerts.createRule(await env.auth.principalOf(admin.id, 2, new Date()), {
    name: "Records request due within 1 day",
    trigger: "regional_records_due",
    threshold: 1,
    recipients: ["reviewer"],
    channels: ["in_app"],
  });
  await alerts.evaluate(new Date());
  const msg = (
    await env.db.query<{ message: string }>(
      "SELECT message FROM alerts WHERE subject_kind='case'",
    )
  ).rows[0].message;
  assert.match(msg, /was due 3 day\(s\) ago\.$/);

  await env.db.query("DELETE FROM rule_records WHERE id=$1", [RULE_ID]);
  await env.qc.reload(env.db);
  const refused = await w.record(w.caseB, agencyDay(0));
  assert.equal(refused.status, 409);
  const body = refused.json as { error: string; message: string };
  assert.equal(body.error, "records_days_missing");
  assert.match(body.message, new RegExp(`load rule ${RULE_ID}`));
  assert.equal(
    (await w.list(w.caseB)).length,
    0,
    "no request was stored with a guessed due date",
  );
});
