// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the budget scenarios (hand-worked State shares from the stored rules), their spreadsheet export (negative dollars stay numbers, formula text is guarded), and the SNAP-QCS export validation that names the review and field, including the FNS-380-1 item 7 disposition.
 * @module cost_scenarios.verify.test
 * @remarks
 * Data handled: isolated test dollar figures and invented review numbers.
 * Access: none - runs in an in-memory test database as the demo director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";
import { workCase } from "./case_work_fixture.js";
import {
  scenariosCsv,
  type ScenarioResult,
} from "../server/domain/cost_scenarios.js";
import {
  buildUpload,
  validateExport,
  type ExportCase,
} from "../server/export/snapqcs.js";
import {
  DISP_CODES,
  DISP_COMPLETE,
  DISP_WORDS,
} from "../server/domain/codes.js";

const BASE = {
  fiscalYear: 2030,
  benefitCosts: 10_000_000_000,
  adminCosts: 2_000_000_000,
};

async function directorEnvironment() {
  const e = await apiEnv();
  const needed = new Set([
    "snap.cost_share.tiers",
    "snap.admin.federal_share_pct",
  ]);
  const rules = readRuleFiles()
    .map(({ rule }) => rule)
    .filter((rule) => needed.has(rule.id));
  assert.equal(
    new Set(rules.map((rule) => rule.id)).size,
    needed.size,
    "both dated cost-share rules must come from the source inventory",
  );
  await installRuleFixture(e, rules);
  const director = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  return { e, jar: await director.signIn() };
}

test("X-7.4: the admin share follows the dated rule, and the route reads the real rules by fiscal year", async () => {
  const { e, jar: dir } = await directorEnvironment();
  const ok = await e.call(dir, "POST", "/api/cost-share/scenarios", {
    scenarios: [
      { name: "Base", perPercent: 9, ...BASE },
      { name: "Lower rate", perPercent: 5, ...BASE },
    ],
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  assert.equal(ok.json.rows[0].stateAdminSharePct, 75);
  assert.equal(ok.json.rows[0].stateTotal, 2_500_000_000);
  assert.equal(ok.json.rows[1].stateTotal, 1_500_000_000);
  assert.equal(ok.json.rows[1].changeFromFirst, -1_000_000_000);
});

test("X-7.5: scenarios export as a spreadsheet file with dollar values", async () => {
  const { e, jar: dir } = await directorEnvironment();
  const r = await e.call(dir, "POST", "/api/cost-share/scenarios", {
    scenarios: [
      { name: "Base", perPercent: 9, ...BASE },
      { name: "Higher rate", perPercent: 11, ...BASE },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const lines = (r.json.csv as string).split("\r\n");
  assert.equal(
    lines[0],
    '"Scenario","Fiscal year","Payment error rate (%)","Benefit costs ($)","Benefit cost share (%)","Tier","State benefit cost ($)","Administrative costs ($)","State administrative share (%)","State administrative cost ($)","State total ($)","Change from first scenario ($)"',
  );
  assert.equal(
    lines[1],
    '"Base","2030","9","100000000.00","10","8% to below 10%","10000000.00","20000000.00","75","15000000.00","25000000.00","0.00"',
  );
  assert.equal(
    lines[2],
    '"Higher rate","2030","11","100000000.00","15","10% or more","15000000.00","20000000.00","75","15000000.00","30000000.00","5000000.00"',
  );
  assert.equal(lines.length, 3);
});

test("X-7.5: a negative dollar change stays a number the sheet can add up", async () => {
  const { e, jar: dir } = await directorEnvironment();
  const r = await e.call(dir, "POST", "/api/cost-share/scenarios", {
    scenarios: [
      { name: "Base", perPercent: 9, ...BASE },
      { name: "Lower rate", perPercent: 5, ...BASE },
    ],
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  const last = (r.json.csv as string).split("\r\n")[2].split(",").at(-1);
  assert.equal(last, '"-10000000.00"');
});

test("X-7.5: text that a sheet would run as a formula still gets a leading apostrophe", () => {
  const row = (name: string): ScenarioResult => ({
    name,
    fiscalYear: 2030,
    perPercent: 9,
    benefitCosts: 0,
    benefitSharePct: 0,
    tier: "",
    stateBenefitCost: 0,
    adminCosts: 0,
    stateAdminSharePct: 75,
    stateAdminCost: 0,
    stateTotal: 0,
    changeFromFirst: 0,
  });
  const first = (name: string) =>
    scenariosCsv([row(name)])
      .split("\r\n")[1]
      .split('","')[0];
  assert.equal(first("-1+cmd"), "\"'-1+cmd");
  assert.equal(first("=SUM(A1:A9)"), "\"'=SUM(A1:A9)");
  assert.equal(first("+1"), "\"'+1");
  assert.equal(first("@x"), "\"'@x");
  assert.equal(first("-10-cmd"), "\"'-10-cmd");
  assert.equal(first("-12.50"), '"-12.50');
});

const GOOD: ExportCase = {
  reviewNo: "100001",
  caseNumber: "C-1001",
  lac: "012",
  sampleMonth: "102026",
  reviewer: "Reviewer One",
  supervisor: "Supervisor One",
  assignedDate: "2026-10-02",
  completedDate: "2026-10-09",
  clearedDate: "2026-10-10",
  disposition: "1",
  item8: 2,
  allotment: 500,
  errorAmount: 120,
};
const one = (over: Partial<ExportCase>) =>
  validateExport([{ ...GOOD, ...over }], 2027, "24");

test("X-8.2: an invalid record is refused with the review and the field named", () => {
  assert.deepEqual(one({ reviewNo: "12" }), [
    "Review 12: review number must be 6 digits",
  ]);
  assert.deepEqual(one({ clearedDate: "" }), ["Review 100001: not cleared"]);
  assert.deepEqual(one({ sampleMonth: "2026-10" }), [
    "Review 100001: sample month must be MMYYYY",
  ]);
  assert.deepEqual(one({ item8: 7 }), ["Review 100001: finding must be 1-4"]);
  assert.deepEqual(one({ allotment: 10000 }), [
    "Review 100001: dollar amounts exceed the 4-digit field",
  ]);
  assert.deepEqual(one({ errorAmount: 10000 }), [
    "Review 100001: dollar amounts exceed the 4-digit field",
  ]);
  assert.deepEqual(validateExport([GOOD], 2027, "4"), [
    "Jurisdiction FIPS code must be two digits",
  ]);
  assert.deepEqual(validateExport([GOOD], 1999, "24"), [
    "Fiscal year is invalid",
  ]);
  assert.deepEqual(validateExport([GOOD, { ...GOOD }], 2027, "24"), [
    "Review 100001: duplicate review number",
  ]);
});

test("X-8.2: a text field longer than its SNAP-QCS field is refused with the review and the field named", () => {
  assert.deepEqual(one({ caseNumber: "C-123456789" }), [
    "Review 100001: case number is longer than 10 characters",
  ]);
  // Format and field width are independent checks: short malformed values
  // fail the format check; overlong values report both problems.
  assert.deepEqual(one({ lac: "01" }), [
    "Review 100001: local agency code must be three digits",
  ]);
  assert.deepEqual(one({ lac: "0123" }), [
    "Review 100001: local agency code must be three digits",
    "Review 100001: local agency code is longer than 3 characters",
  ]);
  assert.deepEqual(one({ reviewer: "R".repeat(51) }), [
    "Review 100001: reviewer staff reference number is longer than 50 characters",
  ]);
  assert.deepEqual(one({ supervisor: "S".repeat(51) }), [
    "Review 100001: supervisor staff reference number is longer than 50 characters",
  ]);
  // At the limit is fine, and a missing value is left out rather than failing.
  assert.deepEqual(
    one({ caseNumber: "C-12345678", lac: "012", reviewer: "R".repeat(50) }),
    [],
  );
  assert.deepEqual(one({ supervisor: undefined }), []);
  assert.doesNotThrow(() =>
    buildUpload([{ ...GOOD, supervisor: null as unknown as string }], {
      caseType: "Active",
      fy: 2027,
      jurisdictionFips: "24",
      jurisdictionName: "Maryland",
    }),
  );
});

test("X-8.2: a case number too long for SNAP-QCS stops the transmittal with the 422 list, not a server error", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    includeStaffReferences: true,
  });
  await installEligibilityExample(e.db, [{ id: scenario.caseIds[0] }]);
  const rev = await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const dir = await e.auth.principalOf(scenario.ids.director, 2, new Date());
  const c = (await e.svc.list(rev)).find((x) => x.stage === 0)!;
  await e.svc.setLocalAgencyCode(rev, c.id, "012");
  await workCase(e.svc, rev, c.id);
  await e.svc.clearance(sup, c.id, { decision: "cleared" });
  await e.db.query("UPDATE cases SET case_number=$2 WHERE id=$1", [
    c.id,
    "C-123456789",
  ]);
  const reviewNo = (
    await e.db.query<{ review_no: string }>(
      "SELECT review_no FROM cases WHERE id=$1",
      [c.id],
    )
  ).rows[0].review_no;
  await assert.rejects(
    e.svc.draftTransmittal(dir, 2027),
    (x: { code?: string; status?: number; extra?: string[] }) =>
      x.code === "export_invalid" &&
      x.status === 422 &&
      x.extra!.includes(
        `Review ${reviewNo}: case number is longer than 10 characters`,
      ),
  );
});

test("X-8.2: no file is produced for an invalid record", () => {
  assert.throws(
    () =>
      buildUpload([{ ...GOOD, item8: 9 }], {
        caseType: "Active",
        fy: 2027,
        jurisdictionFips: "24",
        jurisdictionName: "Maryland",
      }),
    /^Error: Export blocked:\nReview 100001: finding must be 1-4$/,
  );
});

test("X-8.2: the export takes only an FNS-380-1 item 7 code, and a review that is not complete carries no finding or error amount", () => {
  assert.deepEqual(one({ disposition: "9" }), [
    `Review 100001: disposition must be one of ${DISP_WORDS}`,
  ]);
  const notComplete = DISP_CODES.filter((c) => c !== DISP_COMPLETE);
  for (const d of notComplete) {
    assert.deepEqual(one({ disposition: d }), [
      "Review 100001: a review that is not complete has no finding or error amount",
    ]);
    assert.deepEqual(
      one({ disposition: d, item8: null, errorAmount: null }),
      [],
    );
    const file = buildUpload(
      [{ ...GOOD, disposition: d, item8: null, errorAmount: null }],
      {
        caseType: "Active",
        fy: 2027,
        jurisdictionFips: "24",
        jurisdictionName: "Maryland",
      },
    );
    assert.ok(file.includes(`{380.D.Disposition}${d}\n`));
    assert.ok(!file.includes("{380.D.Finding}"));
    assert.ok(!file.includes("{380.D.ErrorAmount}"));
    assert.ok(file.includes("{380.D.Allotment}500\n"));
  }
  assert.deepEqual(one({ item8: null }), [
    "Review 100001: finding must be 1-4",
  ]);
});

test("DB-5.1: before October 1, 2029 the answer is that no cost share is in force, not that a rule is missing", async () => {
  const { e, jar: dir } = await directorEnvironment();
  // Fiscal year 2029 ends on September 30, 2029, the last day before the State share starts.
  const one = await e.call(
    dir,
    "GET",
    "/api/cost-share?per=9&benefitCosts=100&fiscalYear=2029",
  );
  const many = await e.call(dir, "POST", "/api/cost-share/scenarios", {
    scenarios: [{ name: "Base", perPercent: 9, ...BASE, fiscalYear: 2029 }],
  });
  for (const r of [one, many]) {
    assert.equal(r.status, 422, JSON.stringify(r.json));
    const body = r.json as { error: string; message: string };
    assert.equal(body.error, "cost_share_not_in_effect");
    assert.match(body.message, /October 1, 2029/);
  }
});

test("a person with no analytics access cannot run cost scenarios", async () => {
  const { e } = await directorEnvironment();
  const admin = await createTestActor(e, {
    name: "Test system administrator",
    roles: ["system_admin"],
  });
  const r = await e.call(
    await admin.signIn(),
    "POST",
    "/api/cost-share/scenarios",
    { scenarios: [{ name: "Base", perPercent: 9, ...BASE }] },
  );
  assert.equal(r.status, 403);
});
