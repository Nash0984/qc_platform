// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves X-15.1 and X-15.2: the state review results report and the federal agreement report over synthetic finished reviews, through the API.
 * @module state_reports.verify.test
 * @see X-15.1; X-15.2
 * @remarks
 * Data handled: synthetic test data only (invented months, offices and dollar amounts).
 * Access: enforced by the application under test; the tests sign in as director, administrator and reviewer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { apiEnv } from "./support.js";
import { stageMarks } from "../server/domain/stages.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { reviewResultsCsv } from "../server/domain/state_review_report.js";

/** Four synthetic reviews with known months, offices and error amounts (cents). The fourth is not finished, so no report may count it. */
async function world() {
  const env = await apiEnv();
  const scenario = await createCaseEligibilityScenario(env, { caseCount: 4 });
  const { db, cfg } = env;
  const released = stageMarks(cfg).released;
  const ids = scenario.caseIds;
  assert.equal(ids.length, 4);
  const set = async (
    id: string,
    month: string,
    office: string,
    amount: number,
    stage: number,
    found: number[] = [],
  ) => {
    const row = (
      await db.query<{ data: string }>("SELECT data FROM cases WHERE id=$1", [
        id,
      ])
    ).rows[0];
    const d = JSON.parse(row.data);
    d.findings = found.map((elem) => ({ elem }));
    await db.query("UPDATE cases SET data=$2 WHERE id=$1", [
      id,
      JSON.stringify(d),
    ]);
    await db.query(
      "UPDATE cases SET disposition='1', sample_month=$2, office=$3, item8=2, error_amount=$4, case_type='Active', stage=$5 WHERE id=$1",
      [id, month, office, amount, stage],
    );
  };
  await set(ids[0], "2026-05", "Summit County", 10000, released, [311]);
  await set(ids[1], "2026-05", "Riverside County", 1300, released);
  await set(ids[2], "2026-06", "Lakeview County", 20000, released);
  await set(ids[3], "2026-06", "Lakeview County", 50000, 4);
  const outcome = (
    caseId: string,
    kind: "approved" | "returned" | "disagreement",
    elements: number[],
  ) =>
    db.query(
      "INSERT INTO regional_outcomes (id,agency_id,case_id,outcome,letter_date,note,elements,recorded_by) VALUES ($1,$2,$3,$4,'2026-10-01','Test letter',$5,'test')",
      [randomUUID(), cfg.agencyId, caseId, kind, JSON.stringify(elements)],
    );
  const signInDirector = () =>
    env.signin(scenario.emails.director, scenario.password);
  return { ...env, ids, outcome, scenario, signInDirector };
}

test("X-15.1: the review results report counts finished reviews by month and office, and its totals equal the analytics totals", async () => {
  const w = await world();
  const jar = await w.signInDirector();
  const rep = await w.call(jar, "GET", "/api/reports/review-results");
  assert.equal(rep.status, 200);
  const r = rep.json;
  assert.deepEqual(
    r.rows.map(
      (x: {
        month: string;
        office: string;
        cases: number;
        errorCases: number;
        errorDollars: number;
      }) => [x.month, x.office, x.cases, x.errorCases, x.errorDollars],
    ),
    [
      ["2026-05", "Riverside County", 1, 0, 0],
      ["2026-05", "Summit County", 1, 1, 10000],
      ["2026-06", "Lakeview County", 1, 1, 20000],
    ],
    "the unfinished review is not counted",
  );
  assert.equal(r.total.cases, 3);
  assert.equal(r.total.errorCases, 2);
  assert.equal(r.total.errorDollars, 30000);
  assert.equal(r.total.caseErrorRatePct, 66.67);
  assert.equal(r.rows[1].caseErrorRatePct, 100);
  assert.equal(r.rows[0].caseErrorRatePct, 0);
  // The same finished cases through the analytics service.
  const p = await w.auth.principalOf(
    (
      await w.db.query<{ id: string }>("SELECT id FROM users WHERE id=$1", [
        w.scenario.ids.director,
      ])
    ).rows[0].id,
    2,
    new Date(),
  );
  const a = await w.svc.analytics(p, { releasedOnly: true });
  assert.equal(r.total.cases, a.cases);
  assert.equal(r.total.errorCases, a.errors);
  assert.equal(r.total.issuedDollars, a.issuedDollars);
  assert.equal(r.total.errorDollars, a.errorDollars);
  assert.equal(r.total.overissuedDollars, a.overissuedDollars);
  assert.equal(r.total.underissuedDollars, a.underissuedDollars);
  assert.equal(
    r.rows.reduce(
      (t: number, x: { issuedDollars: number }) => t + x.issuedDollars,
      0,
    ),
    a.issuedDollars,
    "the rows add up to the total",
  );
});

test("X-15.2: the federal agreement report matches the comparison data for a test period", async () => {
  const w = await world();
  // Case 0: Regional Office approved. Case 1: Regional Office disagreed on element 311. Case 2: not compared yet. Case 3 is unfinished and must not count.
  await w.outcome(w.ids[0], "approved", []);
  await w.outcome(w.ids[1], "disagreement", [311]);
  await w.outcome(w.ids[3], "disagreement", [311]);
  const jar = await w.signInDirector();
  const rep = await w.call(jar, "GET", "/api/reports/federal-agreement");
  assert.equal(rep.status, 200);
  const r = rep.json;
  const pick = (x: {
    month: string;
    element: number | null;
    compared: number;
    agreed: number;
    differed: number;
    agreementPct: number | null;
    returned: number;
  }) => ({
    month: x.month,
    element: x.element,
    compared: x.compared,
    agreed: x.agreed,
    differed: x.differed,
    agreementPct: x.agreementPct,
    returned: x.returned,
  });
  assert.deepEqual(r.rows.map(pick), [
    {
      month: "2026-05",
      element: null,
      compared: 2,
      agreed: 1,
      differed: 1,
      agreementPct: 50,
      returned: 1,
    },
    {
      month: "2026-05",
      element: 311,
      compared: 2,
      agreed: 1,
      differed: 1,
      agreementPct: 50,
      returned: 1,
    },
  ]);
  assert.deepEqual(pick(r.total), {
    month: "Total",
    element: null,
    compared: 2,
    agreed: 1,
    differed: 1,
    agreementPct: 50,
    returned: 1,
  });
  assert.deepEqual(r.notCompared, [{ month: "2026-06", cases: 1 }]);
  const ranged = await w.call(
    jar,
    "GET",
    "/api/reports/federal-agreement?from=2026-06",
  );
  assert.deepEqual(ranged.json.rows, []);
  assert.equal(ranged.json.total.compared, 0);
  assert.equal(ranged.json.total.agreementPct, null);
  const lines = (r.csv as string).split("\n");
  assert.match(
    lines[0],
    /^Sample month,Element,Compared,Agreed,Differed,Agreement \(%\),/,
  );
  assert.equal(lines[1], "2026-05,All elements,2,1,1,50,0,0,0,0,1");
  assert.equal(lines[3], "Total,All elements,2,1,1,50,0,0,0,0,1");
});
test("reviewResultsCsv neutralizes formula injection in string cells", () => {
  const base = {
    month: "2026-05",
    cases: 1,
    errorCases: 0,
    caseErrorRatePct: -1,
    issuedDollars: 10000,
    overissuedDollars: 0,
    underissuedDollars: 0,
    errorDollars: 0,
    dollarErrorRatePct: 0,
  };
  const csv = reviewResultsCsv({
    rows: [
      { ...base, office: "=cmd()" },
      { ...base, office: "+1+1" },
      { ...base, office: "-2" },
      { ...base, office: "@sum(A1)" },
    ],
    total: { ...base, office: "All offices" },
    unrated: [],
  });
  const lines = csv.split("\n");
  assert.equal(lines[1], "2026-05,'=cmd(),1,0,-1,100.00,0.00,0.00,0.00,0");
  assert.equal(lines[2], "2026-05,'+1+1,1,0,-1,100.00,0.00,0.00,0.00,0");
  assert.equal(lines[3], "2026-05,'-2,1,0,-1,100.00,0.00,0.00,0.00,0");
  assert.equal(lines[4], "2026-05,'@sum(A1),1,0,-1,100.00,0.00,0.00,0.00,0");
});
