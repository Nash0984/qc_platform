// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests QA error handling: error rates by office, unit and worker with a trend (X-2.3), correction by a due date that keeps an error open until logged (X-2.4), the cause list and its report (X-2.5), and the owner and age view of open actions (X-2.7).
 * @module qa_errors.verify.test
 * @see X-2.3; X-2.4; X-2.5; X-2.7
 * @remarks
 * Data handled: isolated test accounts, fabricated case numbers and findings only.
 * Access: the tests run as supervisor, eligibility worker, eligibility supervisor and reviewer through the services under test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { apiEnv } from "./support.js";
import { startQaReview } from "./qa_review_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { QaSamplingService } from "../server/domain/qa_sampling.js";
import { QaReviewService } from "../server/domain/qa_reviews.js";
import { QaErrorService } from "../server/domain/qa_errors.js";
import { QaReportService } from "../server/domain/qa_reports.js";
import { stageMarks } from "../server/domain/stages.js";
import { one, q } from "../server/db/client.js";

const KEY = "66".repeat(32);
const MONTH = "2026-08";
const FINDING = {
  elem: 311,
  nature: 38,
  cause: 1,
  finding: 2,
  amount: 4500,
  discovery: 4,
  verified: 4,
  occurrence: 2,
};

/**
 * Four QA reviews are drawn and started. The explicitly created DEMO-W1 worker (under DEMO-S1) has A1 and A2 in North.
 * Worker W9 has no staff record and has B1 and B2 in South. A1 has two findings, B1 has one, A2 has none, and B2 is assigned but not worked.
 */
async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 4 });
  const workerId = await e.auth.createUser({
    email: "test-worker@example.test",
    name: "Test Eligibility Worker",
    roles: ["iee_worker"],
    staffRef: "DEMO-W1",
    viaIdp: true,
    password: randomBytes(32).toString("base64url"),
  });
  const eligibilitySupervisorId = await e.auth.createUser({
    email: "test-eligibility-supervisor@example.test",
    name: "Test Eligibility Supervisor",
    roles: ["iee_supervisor"],
    staffRef: "DEMO-S1",
    viaIdp: true,
    password: randomBytes(32).toString("base64url"),
  });
  await e.db.query("UPDATE users SET staff_manager_ref=$2 WHERE id=$1", [
    workerId,
    "DEMO-S1",
  ]);
  const P = (
    role: "supervisor" | "reviewerTwo" | "worker" | "eligibilitySupervisor",
  ) => {
    const id =
      role === "worker"
        ? workerId
        : role === "eligibilitySupervisor"
          ? eligibilitySupervisorId
          : scenario.ids[role];
    return e.auth.principalOf(id, 2, new Date());
  };
  const qa = new QaSamplingService(e.db, e.cfg, e.audit, () => KEY);
  const reviews = new QaReviewService(e.db, e.cfg, e.audit, e.svc, () => KEY);
  const errors = new QaErrorService(e.db, e.cfg, e.audit);
  const reports = new QaReportService(e.db, e.cfg, e.audit);
  const sup = await P("supervisor");
  for (const cause of ["Policy", "Process", "Technology", "Worker"])
    await errors.addCause(sup, cause);
  await qa.setCount(sup, 2);
  const row = (caseNumber: string, workerRef: string, office: string) => ({
    caseNumber,
    workerRef,
    office,
  });
  await qa.loadPool(sup, {
    period: MONTH,
    rows: [
      row("A1", "DEMO-W1", "North"),
      row("A2", "DEMO-W1", "North"),
      row("B1", "W9", "South"),
      row("B2", "W9", "South"),
    ],
  });
  await qa.draw(sup, { period: MONTH, source: "upload" });
  const ids = {
    worker: workerId,
    eligibilitySupervisor: eligibilitySupervisorId,
  };
  const w = {
    P,
    qa,
    reviews,
    scenario,
    reviewerId: scenario.ids.reviewerOne,
    ids,
    db: e.db,
    cfg: e.cfg,
  };
  const start: Record<string, { caseId: string; reviewId: string }> = {};
  for (const [ref, office] of [
    ["A1", "North"],
    ["A2", "North"],
    ["B1", "South"],
    ["B2", "South"],
  ])
    start[ref] = await startQaReview(w, MONTH, ref, office);
  const cleared = stageMarks(e.cfg).cleared;
  const finish = async (ref: string, findings: number) => {
    const { data } = (await one<{ data: string }>(
      e.db,
      "SELECT data FROM cases WHERE id=$1",
      [start[ref].caseId],
    ))!;
    const d = JSON.parse(data);
    d.findings = Array.from({ length: findings }, () => ({ ...FINDING }));
    await e.db.query("UPDATE cases SET stage=$2, data=$3 WHERE id=$1", [
      start[ref].caseId,
      cleared,
      JSON.stringify(d),
    ]);
  };
  await finish("A1", 2);
  await finish("A2", 0);
  await finish("B1", 1);
  return { ...w, audit: e.audit, errors, reports, sup, start };
}
type W = Awaited<ReturnType<typeof world>>;
const causeId = async (w: W, name: string) =>
  ((await w.errors.causes(w.sup)) as { id: string; name: string }[]).find(
    (c) => c.name === name,
  )!.id;

test("X-2.5: a State with no causes starts with policy, process, technology and worker, and may add its own", async () => {
  const w = await world();
  const names = async (retired = false) =>
    (await w.errors.causes(w.sup, retired)).map((c) => c.name);
  assert.deepEqual(await names(), [
    "Policy",
    "Process",
    "Technology",
    "Worker",
  ]);
  await w.errors.addCause(w.sup, "Training");
  assert.deepEqual(await names(), [
    "Policy",
    "Process",
    "Technology",
    "Worker",
    "Training",
  ]);
  // The starting set is not put back once the State has its own list.
  await w.errors.setCauseActive(w.sup, await causeId(w, "Process"), false);
  assert.deepEqual(await names(), [
    "Policy",
    "Technology",
    "Worker",
    "Training",
  ]);
  assert.equal((await names(true)).length, 5);
  // The same name twice and a worker who is not a QA lead are refused.
  await assert.rejects(
    () => w.errors.addCause(w.sup, "Training"),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "duplicate" && e.status === 409,
  );
  await assert.rejects(
    () => w.errors.addCause(w.sup, "x"),
    (e: { name?: string; status?: number }) => e.name === "ZodError",
  );
  const rev2 = await w.P("reviewerTwo");
  await assert.rejects(
    () => w.errors.addCause(rev2, "Not allowed"),
    (e: { status?: number }) => e.status === 403,
  );
});

test("X-2.5: each error carries a cause from the list, and the report groups errors by cause, keeping a retired cause", async () => {
  const w = await world();
  const policy = await causeId(w, "Policy");
  const worker = await causeId(w, "Worker");
  const rec = (ref: string, i: number, cause: string) =>
    w.errors.record(w.sup, w.start[ref].reviewId, {
      findingIndex: i,
      causeId: cause,
      due: "2026-09-15",
    });
  // A cause outside the list is refused and nothing is stored for it.
  await assert.rejects(
    () =>
      w.errors.record(w.sup, w.start.A1.reviewId, {
        findingIndex: 0,
        causeId: "not-a-cause",
        due: "2026-09-15",
      }),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "bad_cause" && e.status === 400,
  );
  await rec("A1", 0, policy);
  await rec("A1", 1, worker);
  // A finding is recorded once.
  await assert.rejects(
    () => rec("A1", 0, worker),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "already_recorded" && e.status === 409,
  );
  assert.deepEqual((await w.reports.report(w.sup, {})).byCause, [
    { cause: "Policy", n: 1 },
    { cause: "Worker", n: 1 },
  ]);
  // Retiring a cause hides it from new errors and keeps it in the past report.
  await w.errors.setCauseActive(w.sup, worker, false);
  await assert.rejects(
    () => rec("B1", 0, worker),
    (e: { code?: string }) => e.code === "bad_cause",
  );
  await rec("B1", 0, policy);
  assert.deepEqual((await w.reports.report(w.sup, {})).byCause, [
    { cause: "Policy", n: 2 },
    { cause: "Worker", n: 1 },
  ]);
});

test("X-2.3: error rates by office, unit, worker and month match the finished QA reviews on the case list", async () => {
  const w = await world();
  const policy = await causeId(w, "Policy");
  for (const [ref, i] of [
    ["A1", 0],
    ["A1", 1],
    ["B1", 0],
  ] as const)
    await w.errors.record(w.sup, w.start[ref].reviewId, {
      findingIndex: i,
      causeId: policy,
      due: "2026-09-15",
    });
  const rep = await w.reports.report(w.sup, {});
  // The case list shows three finished reviews (A1, A2, B1) and one not yet started (B2).
  const list = (await w.qa.reviews(w.sup, MONTH)).reviews;
  assert.deepEqual(
    list.map((r) => [r.caseRef, r.status]),
    [
      ["A1", "done"],
      ["A2", "done"],
      ["B1", "done"],
      ["B2", "assigned"],
    ],
  );
  assert.deepEqual(rep.overall, {
    key: "All",
    reviews: 3,
    withError: 2,
    errors: 3,
    rate: 2 / 3,
  });
  assert.deepEqual(rep.byOffice, [
    { key: "North", reviews: 2, withError: 1, errors: 2, rate: 0.5 },
    { key: "South", reviews: 1, withError: 1, errors: 1, rate: 1 },
  ]);
  assert.deepEqual(rep.byWorker, [
    { key: "DEMO-W1", reviews: 2, withError: 1, errors: 2, rate: 0.5 },
    { key: "W9", reviews: 1, withError: 1, errors: 1, rate: 1 },
  ]);
  assert.deepEqual(rep.byUnit, [
    {
      key: "Test Supervisor",
      reviews: 3,
      withError: 2,
      errors: 3,
      rate: 2 / 3,
    },
  ]);
  assert.deepEqual(rep.trend, [
    { key: MONTH, reviews: 3, withError: 2, errors: 3, rate: 2 / 3 },
  ]);
  // A range with no reviews in it reports nothing, never a zero rate.
  const none = await w.reports.report(w.sup, {
    from: "2026-09",
    to: "2026-12",
  });
  assert.equal(none.overall, null);
  assert.deepEqual(none.byOffice, []);
  // A reviewer cannot read the report.
  await assert.rejects(
    async () => w.reports.report(await w.P("reviewerTwo"), {}),
    (e: { status?: number }) => e.status === 403,
  );
});

test("X-2.4: a found error goes to the worker and supervisor with a due date and stays open until a correction is logged", async () => {
  const w = await world();
  const policy = await causeId(w, "Policy");
  const worker = await w.P("worker");
  const boss = await w.P("eligibilitySupervisor");
  const rev2 = await w.P("reviewerTwo");
  const rec = await w.errors.record(w.sup, w.start.A1.reviewId, {
    findingIndex: 0,
    causeId: policy,
    due: "2026-09-15",
  });
  assert.equal(rec.workerFound, true);
  const open = await w.errors.list(w.sup, "open");
  assert.equal(open.length, 1);
  assert.equal(open[0].due, "2026-09-15");
  assert.equal(open[0].status, "open");
  assert.equal(open[0].workerRef, "DEMO-W1");
  assert.equal(open[0].workerUserId, w.ids.worker);
  assert.equal(open[0].supervisorId, w.ids.eligibilitySupervisor);
  // The worker and the supervisor each see it; a person it was not sent to sees none.
  assert.equal((await w.errors.mine(worker)).length, 1);
  assert.equal((await w.errors.mine(boss)).length, 1);
  assert.deepEqual(await w.errors.mine(rev2).catch((e) => e.status), 403);

  // A correction with no real text is refused and the error stays open.
  await assert.rejects(
    () => w.errors.correct(worker, rec.id, "ok"),
    (e: { name?: string; status?: number }) => e.name === "ZodError",
  );
  // Someone who is neither the worker, the supervisor nor a QA lead cannot log it.
  await assert.rejects(
    () => w.errors.correct(rev2, rec.id, "Fixed the income on the case"),
    (e: { status?: number }) => e.status === 403,
  );
  assert.equal((await w.errors.list(w.sup, "open")).length, 1);

  // The worker logs what was done; the error closes with the text, who and when.
  await w.errors.correct(
    worker,
    rec.id,
    "Reissued the notice with the right income",
  );
  assert.equal((await w.errors.list(w.sup, "open")).length, 0);
  const done = await w.errors.list(w.sup, "corrected");
  assert.equal(done.length, 1);
  assert.equal(done[0].correction, "Reissued the notice with the right income");
  assert.ok(done[0].correctedAt);
  const by = await one<{ corrected_by: string }>(
    w.db,
    "SELECT corrected_by FROM qa_errors WHERE id=$1",
    [rec.id],
  );
  assert.equal(by!.corrected_by, w.ids.worker);
  // A second correction is refused and the first text stays.
  await assert.rejects(
    () => w.errors.correct(boss, rec.id, "A different correction text"),
    (e: { status?: number; code?: string; message?: string }) =>
      e.code === "already_corrected" && e.status === 409,
  );
  assert.equal(
    (await w.errors.list(w.sup, "corrected"))[0].correction,
    "Reissued the notice with the right income",
  );
});

test("X-2.7: management sees each open correction and plan by owner with its age, and closed work drops off", async () => {
  const w = await world();
  const policy = await causeId(w, "Policy");
  const worker = await w.P("worker");
  const due = (ref: string, i: number, d: string) =>
    w.errors.record(w.sup, w.start[ref].reviewId, {
      findingIndex: i,
      causeId: policy,
      due: d,
    });
  const e1 = await due("A1", 0, "2026-09-15");
  await due("A1", 1, "2026-10-01");
  await due("B1", 0, "2026-09-10");
  await w.db.query("UPDATE qa_errors SET created_at='2026-09-01T12:00:00Z'");
  const plan = (
    id: string,
    title: string,
    status: string,
    owner: string | null,
    ownerUser: string | null,
    due: string | null,
  ) =>
    w.db.query(
      "INSERT INTO corrective_actions (id,agency_id,title,status,owner,owner_user_id,due,created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,'2026-08-31T12:00:00Z')",
      [id, w.cfg.agencyId, title, status, owner, ownerUser, due],
    );
  await plan(
    "p1",
    "Retrain North unit",
    "in_progress",
    null,
    w.ids.worker,
    "2026-09-30",
  );
  await plan("p3", "Old plan", "closed", "Someone", null, "2026-08-01");

  const v = await w.errors.accountability(w.sup, "2026-09-20");
  assert.deepEqual(v.corrections, [
    { owner: "Test Eligibility Worker", open: 2, late: 1, oldestDays: 19 },
    { owner: "W9", open: 1, late: 1, oldestDays: 19 },
  ]);
  assert.deepEqual(
    v.plans.map((p) => [p.id, p.owner, p.status, p.ageDays, p.late]),
    [["p1", "Test Eligibility Worker", "in_progress", 20, false]],
  );
  // Logging the late correction takes it off the late count.
  await w.errors.correct(
    worker,
    e1.id,
    "Reissued the notice with the right income",
  );
  const after = await w.errors.accountability(w.sup, "2026-09-20");
  assert.deepEqual(after.corrections, [
    { owner: "W9", open: 1, late: 1, oldestDays: 19 },
    { owner: "Test Eligibility Worker", open: 1, late: 0, oldestDays: 19 },
  ]);
  // An eligibility worker cannot read the view.
  await assert.rejects(
    () => w.errors.accountability(worker, "2026-09-20"),
    (e: { status?: number }) => e.status === 403,
  );
  assert.equal(
    (
      await q<{ n: number }>(
        w.db,
        "SELECT count(*)::int AS n FROM qa_errors WHERE status='open'",
      )
    )[0].n,
    2,
  );
});

// A plan made before owners were required has none; the view says so in words instead of a blank.
test("X-2.7: every open plan in the view names an owner", async () => {
  const w = await world();
  await w.db.query(
    "INSERT INTO corrective_actions (id,agency_id,title,status,created_at) VALUES ('p9',$1,'Fix the income screen','approved','2026-08-31T12:00:00Z')",
    [w.cfg.agencyId],
  );
  const v = await w.errors.accountability(w.sup, "2026-09-20");
  assert.equal(v.plans.length, 1);
  assert.ok(v.plans[0].owner, "owner is named");
  assert.equal(v.plans[0].owner, "No owner named");
});
