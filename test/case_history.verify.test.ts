// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verification tests for the workload view, the full stage history of a closed case, and the live board with its subscription.
 * @module case_history.verify.test
 * @see DE-1.6; DE-2.1; DE-2.3
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); nothing real.
 * Access: enforced by the application under test; the tests run as supervisor, director and reviewer roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, bootWorld, agencyDay } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { StaffService } from "../server/domain/staff.js";
import type { Principal } from "../server/policy/permissions.js";

async function world(count = 0) {
  const w = await bootWorld();
  const scenario = await createCaseEligibilityScenario(w, { caseCount: count });
  const P = (role: keyof typeof scenario.ids): Promise<Principal> =>
    w.auth.principalOf(scenario.ids[role], 2, new Date());
  const adapter = w.auth.principalOf(scenario.adapterId);
  let n = 0;
  const newCase = async (
    over: Partial<Parameters<typeof w.svc.intake>[1]> = {},
  ) => {
    n++;
    return w.svc.intake(await adapter, {
      reviewNo: String(410000 + n),
      caseNumber: `TST-HISTORY-${n}`,
      type: "Active",
      sampleMonth: "2026-10",
      office: "Test County",
      face: {
        head: `Test household ${n}`,
        program: "SNAP",
        hh: 1,
        participation: "Participating",
        address: `${100 + n} Test Avenue, Test City`,
      },
      ew: {
        hh: 1,
        ed: false,
        cat: false,
        earned: 0,
        unearned: 0,
        medical: 0,
        depcare: 0,
        child: 0,
        rent: 0,
        util: 0,
        homeless: false,
      },
      authorized: { cents: 19_800 },
      ...over,
    });
  };
  return { ...w, scenario, P, newCase };
}

test("DE-1.6: one reviewer holding ten cases in five stages sees all ten, two in each stage", async () => {
  const w = await world();
  const sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne"),
    r2 = await w.P("reviewerTwo");
  const ids: string[] = [];
  for (let i = 0; i < 10; i++) {
    const id = await w.newCase({ type: "Active" });
    await w.svc.assign(sup, id, r1.id);
    ids.push(id);
  }
  // Two cases in each of the first five stages.
  for (let i = 0; i < ids.length; i++)
    await w.db.query("UPDATE cases SET stage=$2 WHERE id=$1", [
      ids[i],
      Math.floor(i / 2),
    ]);
  const stages = w.cfg.workflow.stages;
  const view = (await new StaffService(w.db, w.cfg, w.audit).workload(sup)) as {
    id: string;
    open: number;
    byStage: Record<string, number>;
  }[];
  const mine = view.find((r) => r.id === r1.id)!;
  assert.equal(mine.open, 10);
  assert.deepEqual(mine.byStage, {
    [stages[0]]: 2,
    [stages[1]]: 2,
    [stages[2]]: 2,
    [stages[3]]: 2,
    [stages[4]]: 2,
  });
  assert.equal(Object.keys(mine.byStage).length, 5);
  // The board shows the same ten to the reviewer who holds them, and none to a colleague.
  const board = await w.svc.board(r1);
  assert.equal(board.cases.length, 10);
  assert.deepEqual(
    board.cases.map((c) => c.stage).sort(),
    [0, 0, 1, 1, 2, 2, 3, 3, 4, 4],
  );
  assert.equal((await w.svc.board(r2)).cases.length, 0);
  assert.equal(view.find((r) => r.id === r2.id)!.open, 0);
});

test("DE-2.1: the history of a closed case lists every stage change in order, with who, when and why, through release and Regional Office approval", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: "2026-09",
    authorizedCents: 19_800,
    localAgencyCode: "047",
    includeStaffReferences: true,
  });
  const P = (id: string) => e.auth.principalOf(id, 2, new Date());
  const rev = await P(scenario.ids.reviewerOne),
    sup = await P(scenario.ids.supervisor),
    dir = await P(scenario.ids.director);
  const mine = (await e.svc.list(rev)).find((c) => c.stage === 0)!;
  const caseId = mine.id;
  await workCase(e.svc, rev, caseId);
  await e.svc.clearance(sup, caseId, { decision: "cleared" });
  const t = await e.svc.draftTransmittal(dir, 2026);
  await e.svc.approveTransmittal(dir, t.id);
  await e.svc.recordTransmittalSent(dir, t.id);
  const ev = (await e.svc.events(sup, caseId)).filter(
    (x) => x.kind === "stage",
  );
  assert.deepEqual(
    ev.map((x) => [x.from, x.to]),
    [
      [null, "Assigned"],
      ["Assigned", "Field investigation"],
      ["Field investigation", "Determination"],
      ["Determination", "Reporting of review findings"],
      ["Reporting of review findings", "Supervisory review"],
      ["Supervisory review", "Cleared"],
      ["Cleared", "Transmitted"],
    ],
  );
  // Who: the reviewer moved the work, the supervisor cleared, the director released.
  assert.deepEqual(
    ev.map((x) => x.byName),
    [
      "Test eligibility extract",
      "Test Reviewer One",
      "Test Reviewer One",
      "Test Reviewer One",
      "Test Reviewer One",
      "Test Supervisor",
      "Test Director",
    ],
  );
  // Why: the system and supervisory review moves carry a reason.
  assert.equal(ev[0].reason, "Case received from the sample list");
  assert.equal(ev[5].reason, "A supervisor cleared the case");
  assert.equal(
    ev[6].reason,
    "State QC staff recorded sending this upload to SNAP-QCS",
  );
  // When: every row has a time and the times do not go backwards.
  const times = ev.map((x) => new Date(x.at).getTime());
  assert.ok(times.every((n) => Number.isFinite(n)));
  assert.deepEqual(
    times,
    [...times].sort((a, b) => a - b),
  );
  // The current stage is the last one in the history.
  assert.equal((await e.svc.get(sup, caseId)).summary.stageName, "Transmitted");
  // The Regional Office approval is its own record, listed with the case and in its history; it adds no stage change.
  const dirJar = await e.signin(scenario.emails.director, scenario.password);
  const ro = await e.call(
    dirJar,
    "POST",
    `/api/cases/${caseId}/regional-outcomes`,
    {
      outcome: "approved",
      letterDate: "2026-10-01",
      note: "Regional letter dated 1 October, see file",
    },
  );
  assert.equal(ro.status, 200, JSON.stringify(ro.json));
  const outcomes = (
    await e.call(dirJar, "GET", `/api/cases/${caseId}/regional-outcomes`)
  ).json as { outcome: string }[];
  assert.deepEqual(
    outcomes.map((o) => o.outcome),
    ["approved"],
  );
  const all = (await e.svc.events(sup, caseId)) as unknown as {
    kind: string;
    to: string;
    byName: string;
    reason: string;
    at: string;
  }[];
  assert.equal(all.filter((x) => x.kind === "stage").length, 7);
  // The history runs through the Regional Office approval: it is the last entry, after release, with who and why.
  const last = all[all.length - 1];
  assert.deepEqual(
    [last.kind, last.to, last.byName],
    ["regional_office", "approved", "Test Director"],
  );
  assert.match(last.reason, /Regional letter dated 1 October/);
  assert.ok(
    new Date(last.at).getTime() >= times[times.length - 1],
    "the approval comes after release",
  );
  // Negative: a reviewer who does not hold the case cannot read its history.
  const other = await P(scenario.ids.reviewerTwo);
  await assert.rejects(
    e.svc.events(other, caseId),
    (x: { status?: number }) => x.status === 403,
  );
});

test("DE-2.3: the board shows each case's stage, hours in stage and days left to its deadline", async () => {
  const w = await world(2);
  const sup = await w.P("supervisor");
  const rows = (await w.svc.list(sup)).map((c) => c.id);
  assert.equal(rows.length, 2);
  // The board counts days from the agency's date, so the test sets deadlines from the agency's date too.
  await w.db.query(
    "UPDATE cases SET due_date = $2::date, stage_entered_at = now() - interval '5 hours' WHERE id=$1",
    [rows[0], agencyDay(10)],
  );
  // A trigger restarts the stage clock on a stage change, so the stage moves first and the clock is set after.
  await w.db.query("UPDATE cases SET stage=2 WHERE id=$1", [rows[1]]);
  await w.db.query(
    "UPDATE cases SET due_date = $2::date, stage_entered_at = now() - interval '49 hours' WHERE id=$1",
    [rows[1], agencyDay(-3)],
  );
  const b = await w.svc.board(sup);
  assert.deepEqual(b.stages, [
    "Assigned",
    "Field investigation",
    "Determination",
    "Reporting of review findings",
    "Supervisory review",
    "Cleared",
    "Transmitted",
  ]);
  assert.equal(b.cases.length, 2);
  const a = b.cases.find((c) => c.id === rows[0])!,
    o = b.cases.find((c) => c.id === rows[1])!;
  assert.deepEqual(
    [a.stageName, a.hoursInStage, a.daysLeft],
    ["Assigned", 5, 10],
  );
  assert.deepEqual(
    [o.stageName, o.hoursInStage, o.daysLeft],
    ["Determination", 49, -3],
    "an overdue case shows negative days left",
  );
  assert.equal(b.cases[0].id, rows[1], "the nearest deadline comes first");
});

test("DE-2.3: a stage change reaches every signed-in board that may see the case, at once, and no other", async () => {
  const w = await world(2);
  const sup = await w.P("supervisor"),
    r1 = await w.P("reviewerOne"),
    r2 = await w.P("reviewerTwo");
  const mine = (await w.svc.list(r1))[0];
  interface Ev {
    caseId: string;
    stage: number;
    stageName: string;
    at: string;
  }
  const seen = { sup: [] as Ev[], r1: [] as Ev[], r2: [] as Ev[] };
  const offSup = w.svc.subscribe(sup, (e) => seen.sup.push(e));
  w.svc.subscribe(r1, (e) => seen.r1.push(e));
  w.svc.subscribe(r2, (e) => seen.r2.push(e));
  const t0 = Date.now();
  await w.svc.advance(r1, mine.id, mine.version);
  assert.ok(Date.now() - t0 < 5000, "delivered inside the call, no reload");
  for (const k of ["sup", "r1"] as const) {
    assert.equal(seen[k].length, 1, k);
    assert.equal(seen[k][0].caseId, mine.id);
    assert.equal(seen[k][0].stage, 1);
    assert.equal(seen[k][0].stageName, "Field investigation");
  }
  assert.deepEqual(
    seen.r2,
    [],
    "a reviewer who cannot read the case hears nothing",
  );
  assert.deepEqual(Object.keys(seen.sup[0]).sort(), [
    "at",
    "caseId",
    "stage",
    "stageName",
  ]);
  // After unsubscribing, the board hears no more.
  offSup();
  const g = await w.svc.get(r1, mine.id);
  await w.svc.update(
    r1,
    mine.id,
    { tasks: g.data.tasks.map((x) => ({ ...x, st: "Done" as const })) },
    g.summary.version,
  );
  assert.equal(seen.sup.length, 1);
  // A service account cannot subscribe.
  const adapter = await w.auth.principalOf(w.scenario.adapterId);
  assert.throws(
    () => w.svc.subscribe(adapter, () => {}),
    /Sign in as a person/,
  );
});
