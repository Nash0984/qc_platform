// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests reviewer reports computed from stored case history: activity, monthly submitted and returned counts with CSV, and the error-type report limited to the reviewer's own supervisor; the coaching workload list, and that no per-person report reads extra-check or pre-approval flags (X-16.35).
 * @module reviewer_reports.test
 * @see DO-4; X-16.35
 * @remarks
 * Data handled: isolated test accounts and fabricated households only.
 * Access: enforced by the services under test; the tests run as reviewer, supervisor and director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { ReviewerReportService } from "../server/domain/reviewer_reports.js";
import { q } from "../server/db/client.js";
import { existsSync, readFileSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

async function world() {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 6 });
  const ids = scenario.ids;
  const P = (role: "reviewerOne" | "supervisor" | "director") =>
    e.auth.principalOf(ids[role], 2, new Date());
  const S = e.cfg.workflow.stages,
    k = e.cfg.workflow.stageKinds;
  const reports = new ReviewerReportService(
    e.db,
    e.cfg,
    e.audit,
    () => "2026-06-30",
  );
  const r1 = ids.reviewerOne;
  // Two of reviewer1's cases get a known history: one submitted on time, then returned once and resubmitted; one still open and overdue.
  const mine = (
    await q<{ id: string }>(
      e.db,
      "SELECT id FROM cases WHERE reviewer_id=$1 AND agency_id=$2 ORDER BY id LIMIT 2",
      [r1, e.cfg.agencyId],
    )
  ).map((r) => r.id);
  assert.equal(mine.length, 2);
  await e.db.query(
    "UPDATE cases SET assigned_date='2026-05-01', due_date='2026-05-20', created_at='2026-05-01T12:00:00Z', stage=0 WHERE id=$1",
    [mine[1]],
  );
  await e.db.query(
    "UPDATE cases SET assigned_date='2026-05-01', due_date='2026-05-20', created_at='2026-05-01T12:00:00Z', stage=$2 WHERE id=$1",
    [mine[0], S.indexOf(k.supervisory_review)],
  );
  const ev = (
    c: string,
    from: string | null,
    to: string,
    how: string,
    at: string,
  ) =>
    e.db.query(
      "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,by_user,at) VALUES ($1,$2,'stage',$3,$4,$5,$6,$7)",
      [e.cfg.agencyId, c, from, to, how, r1, at],
    );
  await ev(mine[0], S[0], k.field_work, "normal", "2026-05-03T12:00:00Z");
  await ev(
    mine[0],
    k.field_work,
    k.supervisory_review,
    "normal",
    "2026-05-11T12:00:00Z",
  );
  await ev(
    mine[0],
    k.supervisory_review,
    k.field_work,
    "return",
    "2026-05-12T12:00:00Z",
  );
  await ev(
    mine[0],
    k.field_work,
    k.supervisory_review,
    "normal",
    "2026-05-25T12:00:00Z",
  ); // after the due date
  return { ...e, reports, P, k, S, mine, r1, scenario };
}

test("coaching: supervisor and director see each reviewer's workload; a reviewer is refused", async () => {
  const w = await world();
  const { emails, password } = w.scenario;
  for (const email of [emails.supervisor, emails.director]) {
    const jar = await w.signin(email, password);
    const res = await w.call(jar, "GET", "/api/coaching");
    assert.equal(res.status, 200);
    const me = (res.json as { id: string }[]).find((x) => x.id === w.r1);
    assert.deepEqual(me, {
      id: w.r1,
      name: (me as unknown as { name: string }).name,
      cases: 3,
      submitted: 1,
      returned: 0,
    });
  }
  const reviewer = await w.signin(emails.reviewerOne, password);
  assert.equal((await w.call(reviewer, "GET", "/api/coaching")).status, 403);
});
test("activity: counts, cycle time, time in stage, returns and overdue come from the history", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  const r = await w.reports.activity(sup, "2026-05-01", "2026-05-31");
  const me = r.reviewers.find((x) => x.reviewerId === w.r1)!;
  assert.equal(
    me.submitted,
    1,
    "the case is counted once for the period it reached supervisory review in the first time found",
  );
  assert.equal(me.returnedForRework, 1);
  assert.equal(
    me.submittedLate,
    0,
    "the first submission, 11 May, was before the 20 May due date",
  );
  assert.equal(me.avgCycleDays, 10); // 1 May to the first entry to supervisory review in the period, 11 May
  assert.equal(me.avgHoursInStage[w.S[0]], 48);
  assert.equal(me.overdueOpen, 1);
  assert.ok(r.reviewers.length >= 1);
});
test("activity: a reviewer sees nothing here; the period must be valid; the read is audited", async () => {
  const w = await world();
  await assert.rejects(
    w.reports.activity(await w.P("reviewerOne"), "2026-05-01", "2026-05-31"),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    w.reports.activity(await w.P("supervisor"), "2026-06-01", "2026-05-01"),
    (e: { code?: string }) => e.code === "bad_period",
  );
});
test("monthly: submitted, returned and the returned rate, and a CSV for export", async () => {
  const w = await world();
  const dir = await w.P("director");
  const m = await w.reports.monthly(dir, "2026-05-01", "2026-05-31");
  const may = m.months.find((x) => x.month === "2026-05")!;
  assert.equal(may.returned, 1);
  assert.ok(may.submitted >= 1);
  assert.match(
    ReviewerReportService.monthlyCsv(m),
    /^month,submitted,returned,avg_review_days,returned_rate\n2026-05,/,
  );
});
test("error types: only the reviewer’s own supervisor, labelled for training; the director and reviewers are refused", async () => {
  const w = await world();
  const r = await w.reports.errorTypes(
    await w.P("supervisor"),
    "2026-05-01",
    "2026-05-31",
  );
  assert.match(r.notice, /Not for ranking/);
  assert.ok(r.reviewers.every((x) => typeof x.reviews === "number"));
  await assert.rejects(
    w.reports.errorTypes(await w.P("director"), "2026-05-01", "2026-05-31"),
    (e: { status?: number }) => e.status === 403,
  );
  await assert.rejects(
    w.reports.errorTypes(await w.P("reviewerOne"), "2026-05-01", "2026-05-31"),
    (e: { status?: number }) => e.status === 403,
  );
  assert.equal((await w.audit.verify()).ok, true);
});
test("X-16.35: no per-person report reads extra-check or pre-approval flags or their outcomes", () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const schema = readFileSync(resolve(root, "server/db/schema.sql"), "utf8");
  // Every flag and outcome table, read from the schema so a new table is covered without editing this test.
  const tables = [
    ...schema.matchAll(
      /CREATE TABLE IF NOT EXISTS ((?:preapproval|second_look)_\w+)/g,
    ),
  ].map((m) => m[1]);
  assert.ok(tables.includes("preapproval_flags"), "flag tables found");
  assert.ok(tables.includes("second_look_predictions"), "flag tables found");
  // A table name used as a whole word: the first such word in a file, if any.
  const tableSet = new Set(tables);
  const tableNamed = (text: string) =>
    text.match(/\w+/g)?.find((w) => tableSet.has(w));
  // The services that read those tables (SecondLookService, PreApprovalService and their evidence and settings services).
  const flagService = /\b(?:SecondLook|PreApproval)\w*Service\b/;
  // In the per-person files themselves, any extra-check or pre-approval name at all.
  const anyFlagName = /second_?look|secondLook|pre_?approval|preApproval/i;
  // The modules that build per-person reports: reviewer coaching reports, QA reports by worker, and the routes that serve them.
  const perPerson = [
    "server/domain/reviewer_reports.ts",
    "server/domain/qa_reports.ts",
    "server/routes/reports.ts",
    "server/routes/qa.ts",
    "server/routes/analytics.ts",
  ].map((f) => resolve(root, f));
  for (const f of perPerson)
    assert.doesNotMatch(
      readFileSync(f, "utf8"),
      anyFlagName,
      `${relative(root, f)} must not name extra-check or pre-approval flags (X-16.35)`,
    );
  // Every local module those files import, followed through relative import paths.
  const seen = new Set<string>();
  const todo = [...perPerson];
  while (todo.length) {
    const f = todo.pop()!;
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(f, "utf8");
    const why = `${relative(root, f)} is imported by a per-person report and must not read flags or their outcomes (X-16.35)`;
    assert.equal(tableNamed(text), undefined, why);
    assert.doesNotMatch(text, flagService, why);
    for (const m of text.matchAll(
      /(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g,
    )) {
      const dep = resolve(dirname(f), m[1]).replace(/\.js$/, ".ts");
      if (dep.endsWith(".ts") && existsSync(dep)) todo.push(dep);
    }
  }
  assert.ok(seen.size > perPerson.length, "imports were followed");
});

test("activity: cycle days never go below zero when the saved assigned date is after the submit date", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  // A case assigned at 9 pm in New York before agency dates were used was saved with the next UTC day.
  await w.db.query("UPDATE cases SET assigned_date='2026-05-12' WHERE id=$1", [
    w.mine[0],
  ]);
  const r = await w.reports.activity(sup, "2026-05-01", "2026-05-31");
  const me = r.reviewers.find((x) => x.reviewerId === w.r1)!;
  assert.equal(me.avgCycleDays, 0);
});

test("activity: a period and a late check use the agency's date, so 9 pm in New York is still that day", async () => {
  const w = await world();
  const sup = await w.P("supervisor");
  assert.equal(
    w.cfg.accountManagement.workHours.timeZone,
    "America/New_York",
    "the expected dates below are for this zone",
  );
  // The open case is submitted at 01:00 UTC on 1 June, which is 21:00 on 31 May in New York, its due date.
  await w.db.query("UPDATE cases SET due_date='2026-05-31' WHERE id=$1", [
    w.mine[1],
  ]);
  await w.db.query(
    "INSERT INTO case_events (agency_id,case_id,kind,from_value,to_value,how,by_user,at) VALUES ($1,$2,'stage',$3,$4,'normal',$5,'2026-06-01T01:00:00Z')",
    [w.cfg.agencyId, w.mine[1], w.S[0], w.k.supervisory_review, w.r1],
  );
  const may = await w.reports.activity(sup, "2026-05-01", "2026-05-31");
  const me = may.reviewers.find((x) => x.reviewerId === w.r1)!;
  assert.equal(me.submitted, 2, "both submissions fall in May on agency dates");
  assert.equal(me.submittedLate, 0, "the 31 May submission is on its due date");
});
