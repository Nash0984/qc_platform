// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Checks the director start page helpers: monthly case error rates with a Wilson range, the forecast passed through unchanged, the y-axis steps, the payment error rate or the reason there is none, error elements ranked with count and share, corrective action plans by status, the Federal upload file status, the fiscal year, and the next step for an upload file that waits for approval. Each chart's table is checked against the same numbers as its bars.
 * @module director_start.test
 * @remarks Data handled: invented counts, months and plan statuses only.
 * Access: pure computation test; no database or user records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { wilson } from "../shared/wilson.js";
import { PLAN_STATUSES } from "../server/domain/corrective_actions.js";
import {
  ELEMENT_LIMIT,
  RATE_MONTHS,
  elementChart,
  forecastPoint,
  latestPublished,
  needsEarlierRates,
  BAD_COUNTS,
  NO_COUNT_FORECAST,
  NO_REVIEWS,
  SHARE_NOTE,
  monthlyRates,
  paymentRateView,
  planChart,
  rateAxis,
  rateChart,
  shortMonth,
  uploadView,
  type ForecastIn,
  type TextEnv,
} from "../portal/lib/director_start.js";
import { fiscalYearOn, formatRate } from "../portal/lib/rates.js";
import {
  OPEN_PLAN_STATUSES,
  PLAN_STATUS,
  PLAN_STATUS_ORDER,
  UPLOAD_STATUS,
} from "../portal/lib/status_labels.js";
import {
  ENTER_ACTIVE_CASES,
  nextStep,
  type NextStepData,
  type NextStepEnv,
} from "../portal/lib/next_step.js";

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const env: TextEnv = { plural, month: (ym) => `M${ym}` };
const near = (a: number | null, b: number, digits = 6) =>
  assert.ok(a !== null && Math.abs(a - b) < 10 ** -digits, `${a} is not ${b}`);

test("the Wilson range matches worked values", () => {
  // Computed by hand from the Wilson 1927 formula with z = 1.96.
  const one = wilson(1, 10);
  near(one.low, 0.01787574951572113);
  near(one.high, 0.4041563854975721);
  const none = wilson(0, 25);
  assert.equal(none.low, 0);
  near(none.high, 0.13319649395317873);
  assert.deepEqual(wilson(0, 0), {
    estimate: null,
    low: null,
    high: null,
    n: 0,
  });
  assert.throws(() => wilson(3, 2), RangeError);
});

test("monthly rates add the county offices, sort by month and carry the Wilson range", () => {
  const points = monthlyRates([
    { month: "2026-02", cases: 25, errorCases: 0 },
    { month: "2026-01", cases: 6, errorCases: 1 },
    { month: "2026-01", cases: 4, errorCases: 0 },
  ]);
  assert.deepEqual(
    points.map((p) => [p.month, p.cases, p.errors]),
    [
      ["2026-01", 10, 1],
      ["2026-02", 25, 0],
    ],
  );
  assert.equal(points[0].rate, 0.1);
  assert.equal(points[0].low, wilson(1, 10).low);
  assert.equal(points[0].high, wilson(1, 10).high);
  // A month with no errors has a rate of zero and a range above zero: zero cases is the only month with no rate.
  assert.equal(points[1].rate, 0);
  assert.equal(points[1].low, 0);
  near(points[1].high, 0.13319649395317873);
});

test("a month with impossible counts has no rate and no range", () => {
  const [p] = monthlyRates([{ month: "2026-03", cases: 2, errorCases: 3 }]);
  assert.deepEqual([p.rate, p.low, p.high], [null, null, null]);
  const [z] = monthlyRates([{ month: "2026-04", cases: 0, errorCases: 0 }]);
  assert.deepEqual([z.rate, z.low, z.high], [null, null, null]);
  assert.deepEqual(monthlyRates([]), []);
});

const FORECAST: ForecastIn = {
  forMonth: "2026-03",
  rate: 0.0833,
  range: { low: 0.0214, high: 0.2 },
  methodLabel: "Same as last month",
  evidence: "weak",
  evidenceNote:
    "Weak evidence: the method was checked on only 3 past month(s).",
  thinMonths: ["2026-01"],
};

test("the forecast is passed through with its range unchanged", () => {
  assert.deepEqual(forecastPoint(FORECAST), {
    month: "2026-03",
    rate: 0.0833,
    low: 0.0214,
    high: 0.2,
    methodLabel: "Same as last month",
    evidence: "weak",
    evidenceNote: FORECAST.evidenceNote,
    thinMonths: 1,
  });
});

test("no forecast is drawn when the server made none", () => {
  assert.equal(forecastPoint(null), null);
  assert.equal(forecastPoint({ ...FORECAST, rate: null }), null);
  assert.equal(forecastPoint({ ...FORECAST, range: null }), null);
  assert.equal(forecastPoint({ ...FORECAST, evidence: "none" }), null);
  assert.equal(forecastPoint({ ...FORECAST, forMonth: null }), null);
  assert.equal(
    forecastPoint({ ...FORECAST, range: { low: null, high: 0.2 } }),
    null,
  );
});

test("the y-axis tops at a clean step that holds the highest range", () => {
  assert.deepEqual(rateAxis(0.1407), {
    max: 0.15,
    ticks: [0, 0.05, 0.1, 0.15],
  });
  assert.deepEqual(rateAxis(0.4041), {
    max: 0.5,
    ticks: [0, 0.1, 0.2, 0.3, 0.4, 0.5],
  });
  assert.deepEqual(rateAxis(0.0), { max: 0.01, ticks: [0, 0.01] });
  assert.equal(rateAxis(0.99).max, 1);
  assert.equal(rateAxis(3).max, 1);
  for (const top of [0.03, 0.07, 0.12, 0.26, 0.31, 0.62, 0.8]) {
    const a = rateAxis(top);
    assert.ok(a.max >= top, `${top} fits under ${a.max}`);
    assert.ok(a.ticks.length <= 6, `${top} has at most 5 intervals`);
    assert.equal(a.ticks[0], 0);
    assert.equal(a.ticks.at(-1), a.max);
  }
});

test("the rate chart has the months, the forecast and a table of the same numbers", () => {
  const chart = rateChart(
    monthlyRates([
      { month: "2026-01", cases: 10, errorCases: 1 },
      { month: "2026-02", cases: 40, errorCases: 2 },
    ]),
    forecastPoint(FORECAST),
    env,
  );
  assert.equal(chart.observed, 2);
  assert.equal(chart.cases, 50);
  assert.deepEqual(
    chart.marks.map((m) => [m.month, m.forecast, m.cases, m.errors]),
    [
      ["2026-01", false, 10, 1],
      ["2026-02", false, 40, 2],
      ["2026-03", true, null, null],
    ],
  );
  const feb = wilson(2, 40);
  assert.deepEqual(chart.table.rows, [
    [
      "M2026-01",
      "10",
      "1",
      "10.0%",
      `${formatRate(wilson(1, 10).low)} to ${formatRate(wilson(1, 10).high)}`,
    ],
    [
      "M2026-02",
      "40",
      "2",
      "5.0%",
      `${formatRate(feb.low)} to ${formatRate(feb.high)}`,
    ],
    [
      "M2026-03 (forecast)",
      NO_COUNT_FORECAST,
      NO_COUNT_FORECAST,
      "8.3%",
      "2.1% to 20.0%",
    ],
  ]);
  assert.equal(
    chart.summary,
    "2 months with a rate, 50 finished reviews in all. M2026-02: the rate of finished reviews with an error was 5.0% (2 of 40). M2026-03 is a forecast of 8.3%, probably between 2.1% and 20.0%.",
  );
  assert.ok(chart.axis.max >= 0.2, "the axis holds the forecast range");
});

test("the rate chart keeps the latest months, and says so when no month has a rate", () => {
  const rows = Array.from({ length: RATE_MONTHS + 3 }, (_, i) => ({
    month: `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
    cases: 20,
    errorCases: 2,
  }));
  const chart = rateChart(monthlyRates(rows), null, env);
  assert.equal(chart.observed, RATE_MONTHS);
  assert.equal(chart.marks[0].month, "2025-04");
  assert.equal(chart.cases, RATE_MONTHS * 20);
  const empty = rateChart([], null, env);
  assert.equal(empty.observed, 0);
  assert.deepEqual(empty.table.rows, []);
  assert.equal(empty.summary, "No month has a rate yet.");
});

const paymentIn = {
  fiscalYear: 2027,
  computed: { rate: null, overRate: 0, underRate: 0, completed: 0 } as {
    rate: number | null;
    overRate: number;
    underRate: number;
    completed: number;
    missingFrames?: string[];
  },
  published: {},
};

test("with no frame count the payment error rate says why and shows no zero", () => {
  const v = paymentRateView(
    {
      ...paymentIn,
      computed: {
        ...paymentIn.computed,
        completed: 7,
        missingFrames: ["2026-10", "2026-11"],
      },
    },
    env,
  );
  assert.equal(v.value, "No rate yet");
  assert.equal(v.hasRate, false);
  assert.match(
    v.note,
    /^The count of active cases is missing for M2026-10, M2026-11\./,
  );
  assert.equal(v.reason, v.note);
  assert.equal(v.publishedLabel, "Published jurisdiction rate");
  assert.equal(v.published, "Not published");
  assert.equal(
    v.publishedNote,
    "None for fiscal year 2027 or the 3 years before it. National not published",
  );
  const none = paymentRateView(paymentIn, env);
  assert.equal(
    none.note,
    "No finished reviews with benefits issued are on file for this fiscal year.",
  );
});

test("a payment error rate shows with its review count and the published rates", () => {
  const v = paymentRateView(
    {
      fiscalYear: 2027,
      computed: {
        rate: 0.0612,
        overRate: 0.05,
        underRate: 0.0112,
        completed: 1,
        missingFrames: [],
      },
      published: { state: { pct: 9.5 }, national: { pct: 10.9 } },
    },
    env,
  );
  assert.equal(v.value, "6.12%");
  assert.equal(v.note, "1 finished review. Not the official rate.");
  assert.equal(v.hasRate, true);
  assert.equal(v.reason, "");
  assert.equal(
    v.publishedLabel,
    "Published jurisdiction rate, fiscal year 2027",
  );
  assert.equal(v.published, "9.5%");
  assert.equal(v.publishedNote, "National 10.9%");
});

const published = (
  fiscalYear: number,
  state: number | null,
  national: number | null,
) => ({
  ...paymentIn,
  fiscalYear,
  published: {
    state: state === null ? null : { pct: state },
    national: national === null ? null : { pct: national },
  },
});

test("the published rate is the newest year that has one, and its fiscal year is named", () => {
  // FNA publishes a year after it ends: 2027 and 2026 have none, 2025 has both, 2024 is older.
  const years = [
    published(2027, null, null),
    published(2026, null, null),
    published(2025, 9.5, 10.9),
    published(2024, 8.1, 9.9),
  ];
  assert.deepEqual(latestPublished(years), {
    state: { pct: 9.5, fiscalYear: 2025 },
    national: { pct: 10.9, fiscalYear: 2025 },
  });
  const v = paymentRateView(years[0], env, years.slice(1));
  assert.equal(
    v.publishedLabel,
    "Published jurisdiction rate, fiscal year 2025",
  );
  assert.equal(v.published, "9.5%");
  assert.equal(v.publishedNote, "National 10.9%");
});

test("a national rate from another year than the state rate names its year", () => {
  const years = [published(2026, null, 10.4), published(2025, 9.5, null)];
  const v = paymentRateView(years[0], env, years.slice(1));
  assert.equal(
    v.publishedLabel,
    "Published jurisdiction rate, fiscal year 2025",
  );
  assert.equal(v.published, "9.5%");
  assert.equal(v.publishedNote, "National 10.4% (fiscal year 2026)");
});

test("the page looks back for earlier years only while a published rate is missing", () => {
  assert.equal(needsEarlierRates([published(2027, null, null)]), true);
  assert.equal(needsEarlierRates([published(2027, 9.5, null)]), true);
  assert.equal(needsEarlierRates([published(2027, 9.5, 10.9)]), false);
  assert.equal(
    needsEarlierRates([
      published(2027, null, null),
      published(2025, 9.5, 10.9),
    ]),
    false,
  );
});

const names = new Map([
  ["311", "Wages and salaries"],
  ["363", "Shelter costs"],
  ["520", "Household composition"],
]);
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

test("error elements rank by count, then error dollars, then code, with the share of all found", () => {
  const chart = elementChart(
    {
      "520": { n: 2, dollars: 5000 },
      "311": { n: 5, dollars: 100 },
      "363": { n: 2, dollars: 9000 },
      "999": { n: 1, dollars: 0 },
      "000": { n: 0, dollars: 0 },
    },
    names,
    { errorCases: 6, cases: 40 },
    money,
    env,
  );
  assert.deepEqual(
    chart.bars.map((b) => [b.key, b.value, b.valueText]),
    [
      ["311", 5, "5 (50%)"],
      ["363", 2, "2 (20%)"],
      ["520", 2, "2 (20%)"],
      ["999", 1, "1 (10%)"],
    ],
  );
  assert.equal(chart.bars[0].label, "311 Wages and salaries");
  assert.equal(chart.bars[3].label, "999", "an unnamed code shows alone");
  assert.equal(chart.max, 5);
  assert.deepEqual(chart.table.rows, [
    ["311 Wages and salaries", "5", "50%", "$1.00"],
    ["363 Shelter costs", "2", "20%", "$90.00"],
    ["520 Household composition", "2", "20%", "$50.00"],
    ["999", "1", "10%", "$0.00"],
  ]);
  assert.equal(
    chart.summary,
    "311 Wages and salaries was found most often: 5 times, 50% of 10 elements found, in 6 of 40 finished reviews with an error.",
  );
  assert.equal(chart.more, 0);
});

test("only the first elements are drawn, the share counts every element, and the rest are counted", () => {
  const byElem = Object.fromEntries(
    Array.from({ length: ELEMENT_LIMIT + 3 }, (_, i) => [
      String(100 + i),
      { n: 20 - i, dollars: 0 },
    ]),
  );
  const chart = elementChart(
    byElem,
    names,
    { errorCases: 30, cases: 90 },
    money,
    env,
  );
  assert.equal(chart.bars.length, ELEMENT_LIMIT);
  assert.equal(chart.table.rows.length, ELEMENT_LIMIT);
  assert.equal(chart.more, 3);
  const total = Object.values(byElem).reduce((t, v) => t + v.n, 0);
  assert.equal(
    chart.bars[0].valueText,
    `20 (${Math.round((20 / total) * 100)}%)`,
  );
});

test("with no error elements the chart is empty and says so", () => {
  const chart = elementChart(
    {},
    names,
    { errorCases: 0, cases: 0 },
    money,
    env,
  );
  assert.deepEqual(chart.bars, []);
  assert.equal(chart.summary, "No error elements are on file yet.");
  assert.equal(chart.max, 1);
});

test("plan statuses here are the server statuses in the same order, each with a label", () => {
  assert.deepEqual([...PLAN_STATUS_ORDER], [...PLAN_STATUSES]);
  for (const s of PLAN_STATUSES) assert.ok(PLAN_STATUS[s], `${s} has a label`);
  assert.deepEqual(OPEN_PLAN_STATUSES, [
    "draft",
    "submitted",
    "approved",
    "in_progress",
  ]);
  assert.deepEqual(Object.keys(UPLOAD_STATUS), [
    "drafted",
    "approved",
    "released",
    "withdrawn",
  ]);
});

test("plans count by status in plan order, closed and withdrawn plans are never open or past due", () => {
  const chart = planChart(
    [
      { status: "in_progress", flag: "overdue" },
      { status: "in_progress", flag: "due_soon" },
      { status: "draft", flag: null },
      { status: "closed", flag: "overdue" },
      { status: "withdrawn", flag: null },
      { status: "closed", flag: null },
    ],
    env,
  );
  assert.deepEqual(
    chart.bars.map((b) => [b.label, b.value]),
    [
      ["Draft", 1],
      ["Waiting for approval", 0],
      ["Approved", 0],
      ["In progress", 2],
      ["Closed", 2],
      ["Withdrawn", 1],
    ],
  );
  assert.equal(chart.total, 6);
  assert.equal(chart.open, 3);
  assert.equal(chart.overdue, 1);
  assert.deepEqual(
    chart.table.rows,
    chart.bars.map((b) => [b.label, String(b.value)]),
  );
  assert.equal(
    chart.summary,
    "6 plans in all. 3 are open and 1 is past the due date.",
  );
  assert.equal(chart.max, 2);
});

test("a status the page does not know is still counted and shown by its own name", () => {
  const chart = planChart([{ status: "paused", flag: null }], env);
  assert.deepEqual(chart.bars.at(-1), {
    key: "paused",
    label: "paused",
    value: 1,
    valueText: "1",
  });
  assert.equal(chart.open, 0);
  const none = planChart([], env);
  assert.equal(none.total, 0);
  assert.equal(none.summary, "No corrective action plan is on file yet.");
});

test("the fiscal year starts on October 1", () => {
  assert.equal(fiscalYearOn("2026-09-30"), 2026);
  assert.equal(fiscalYearOn("2026-10-01"), 2027);
  assert.equal(fiscalYearOn("2026-12-01"), 2027);
  assert.equal(fiscalYearOn("2027-01-15"), 2027);
});

test('a short month reads "Oct 2026" and anything else comes back unchanged', () => {
  assert.equal(shortMonth("2026-10"), "Oct 2026");
  assert.equal(shortMonth("Total"), "Total");
});

test("with no upload file made, each case type says so and nothing is invented", () => {
  const v = uploadView([], 2027, { plural });
  assert.equal(v.waiting, 0);
  assert.deepEqual(
    v.lines.map((l) => [l.caseType, l.status, l.text]),
    [
      ["Active", "none", "No upload file is made for fiscal year 2027."],
      ["Negative", "none", "No upload file is made for fiscal year 2027."],
    ],
  );
});

test("the newest file for the fiscal year and case type shows, a withdrawn file only when it is the only one", () => {
  const v = uploadView(
    [
      {
        fiscal_year: 2027,
        case_type: "Active",
        review_count: 1,
        status: "withdrawn",
      },
      {
        fiscal_year: 2027,
        case_type: "Active",
        review_count: 12,
        status: "drafted",
      },
      {
        fiscal_year: 2027,
        case_type: "Active",
        review_count: 9,
        status: "released",
      },
      {
        fiscal_year: 2026,
        case_type: "Negative",
        review_count: 4,
        status: "released",
      },
      {
        fiscal_year: 2027,
        case_type: "Negative",
        review_count: 3,
        status: "withdrawn",
      },
    ],
    2027,
    { plural },
  );
  assert.deepEqual(
    v.lines.map((l) => [l.caseType, l.status, l.text]),
    [
      ["Active", "drafted", "Waiting for approval. 12 reviews in the file."],
      [
        "Negative",
        "withdrawn",
        "Withdrawn because a case in it was reopened. 3 reviews in the file.",
      ],
    ],
  );
  assert.equal(v.waiting, 1);
});

const stepEnv = (permissions: string[]): NextStepEnv => ({
  userId: "director",
  clearedStage: 6,
  has: (p) => permissions.includes(p),
  fmtD: (iso) => iso,
  daysLeft: () => 10,
  dueSoonDays: 14,
  dispositionDays: 115,
  soloApproval: false,
  isQaLead: false,
  reviewStage: "supervisory review",
  uploadFile: "Federal upload file",
  plural,
});
const none: NextStepData = {
  open: [],
  work: [],
  roleRequests: 0,
  isOwner: false,
  waiting: 0,
  canRules: false,
  canCases: true,
  ruleChanges: 0,
};

test("next step asks the approver to approve a Federal upload file that waits", () => {
  const step = nextStep(
    { ...none, uploadWaiting: 2 },
    stepEnv(["transmit:approve"]),
  );
  assert.equal(step?.text, "2 Federal upload files are waiting for approval");
  assert.equal(step?.to, "/transmittal");
  assert.equal(step?.label, "Open Federal upload file");
  assert.equal(
    nextStep({ ...none, uploadWaiting: 1 }, stepEnv(["transmit:approve"]))
      ?.text,
    "1 Federal upload file is waiting for approval",
  );
});

test("a missing active case count comes before the QA reviews, only for a person who can enter it", () => {
  const data = { ...none, countsMissing: ["November 2026"] };
  const lead = (permissions: string[]) => ({
    ...stepEnv(permissions),
    isQaLead: true,
  });
  const step = nextStep(data, lead(["sample:manage"]));
  assert.equal(step?.to, ENTER_ACTIVE_CASES);
  assert.match(step?.text ?? "", /November 2026$/);
  assert.equal(nextStep(data, lead([]))?.to, "/qa-reviews");
  assert.equal(
    nextStep({ ...none, countsMissing: [] }, lead(["sample:manage"]))?.to,
    "/qa-reviews",
  );
});

test("next step leaves out upload files without transmit:approve or when none wait", () => {
  assert.equal(nextStep({ ...none, uploadWaiting: 2 }, stepEnv([])), null);
  assert.equal(
    nextStep({ ...none, uploadWaiting: 0 }, stepEnv(["transmit:approve"])),
    null,
  );
  assert.equal(nextStep({ ...none }, stepEnv(["transmit:approve"])), null);
});

test("a share rounds to the nearest whole percent", () => {
  const chart = elementChart(
    {
      "311": { n: 12, dollars: 0 },
      "363": { n: 5, dollars: 0 },
      "520": { n: 5, dollars: 0 },
    },
    names,
    { errorCases: 22, cases: 190 },
    money,
    env,
  );
  assert.deepEqual(
    chart.bars.map((b) => b.valueText),
    ["12 (55%)", "5 (23%)", "5 (23%)"],
  );
});

test("a month with no rows between two months with rows is a gap that says why", () => {
  const points = monthlyRates([
    { month: "2026-01", cases: 20, errorCases: 2 },
    { month: "2026-04", cases: 20, errorCases: 4 },
  ]);
  assert.deepEqual(
    points.map((p) => [p.month, p.rate, p.why]),
    [
      ["2026-01", 0.1, null],
      ["2026-02", null, NO_REVIEWS],
      ["2026-03", null, NO_REVIEWS],
      ["2026-04", 0.2, null],
    ],
  );
  const wrap = monthlyRates([
    { month: "2025-12", cases: 5, errorCases: 0 },
    { month: "2026-02", cases: 5, errorCases: 0 },
  ]);
  assert.deepEqual(
    wrap.map((p) => p.month),
    ["2025-12", "2026-01", "2026-02"],
  );
});

test('a gap stays in the chart and the table with "No rate" and its reason, and the line has nothing to join across it', () => {
  const chart = rateChart(
    monthlyRates([
      { month: "2026-01", cases: 20, errorCases: 2 },
      { month: "2026-02", cases: 2, errorCases: 3 },
      { month: "2026-04", cases: 20, errorCases: 4 },
    ]),
    null,
    env,
  );
  assert.equal(chart.observed, 2);
  assert.equal(chart.gaps, 2);
  assert.deepEqual(
    chart.marks.map((m) => [m.month, m.rate === null]),
    [
      ["2026-01", false],
      ["2026-02", true],
      ["2026-03", true],
      ["2026-04", false],
    ],
  );
  assert.deepEqual(chart.table.rows[1], [
    "M2026-02",
    "2",
    "3",
    "No rate",
    BAD_COUNTS,
  ]);
  assert.deepEqual(chart.table.rows[2], [
    "M2026-03",
    "0",
    "0",
    "No rate",
    NO_REVIEWS,
  ]);
  assert.match(chart.summary, /2 months in the chart have no rate\./);
  assert.equal(chart.cases, 42);
});

test("the element note says shares are rounded", () => {
  const chart = elementChart(
    { "311": { n: 1, dollars: 0 } },
    names,
    { errorCases: 1, cases: 1 },
    money,
    env,
  );
  assert.equal(chart.note, SHARE_NOTE);
  assert.match(SHARE_NOTE, /rounded/);
});
