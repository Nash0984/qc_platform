// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the policy staff start page helpers: rules in force grouped by program with the rules that cite the Code of Federal Regulations first, the rules that end soon and the rules that ended with no later version (checked against the server's own rule lookup on the delivered rule files), the empty states, the rule changes that wait, and the next step for rules that ended.
 * @module policy_start.test
 * @remarks Data handled: invented rule titles, citations and dates, and the delivered rule records (policy data, no personal data).
 * Access: pure computation test; no database or user records.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ATTENTION_LIMIT,
  CHANGE_LIMIT,
  PROGRAM_RULE_LIMIT,
  changeView,
  changesToDecide,
  jurisdictionChain,
  citationsFirst,
  citesCfr,
  daysBetween,
  endingSoon,
  endsIn,
  lapsedRules,
  moreChanges,
  moreRules,
  programGroups,
  rulesView,
  type ChangeIn,
  type RuleIn,
  type TextEnv,
} from "../portal/lib/policy_start.js";
import { nextStep, type NextStepEnv } from "../portal/lib/next_step.js";
import jurisdictions from "../reference_data/jurisdictions.json" with { type: "json" };
import { summarize } from "../server/routes/rules.js";
import { RuleSet, RuleError, readRuleFiles } from "../server/rules/index.js";

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;
const env: TextEnv = { plural };
const ASOF = "2026-12-01";
const HERE = new Set(["US", "VA"]);

let serial = 0;
/** An invented rule version. It is in force on ASOF unless a field says otherwise. */
const rule = (over: Partial<RuleIn> = {}): RuleIn => {
  serial += 1;
  const r: RuleIn = {
    id: `test.rule.${serial}`,
    title: `Rule ${serial}`,
    jurisdiction: "US",
    program: "SNAP",
    kind: "parameter",
    status: "active",
    from: "2026-01-01",
    to: null,
    citation: "FNS Handbook 310",
    inForce: true,
    ...over,
  };
  return r;
};
const titles = (rows: readonly { title: string }[]) => rows.map((r) => r.title);

test("a citation counts as a CFR citation only when its own words name the Code of Federal Regulations", () => {
  assert.equal(citesCfr("7 CFR 273.9(d)"), true);
  assert.equal(citesCfr("42 CFR § 435.916(a)(2), (b); CMS CIB"), true);
  assert.equal(citesCfr("7 CFR Part 274"), true);
  assert.equal(citesCfr("FNS-380 Quality Control Computation Sheet"), false);
  assert.equal(
    citesCfr("FNA, Broad-Based Categorical Eligibility chart"),
    false,
  );
  assert.equal(citesCfr("7 U.S.C. 2014"), false);
  assert.equal(citesCfr("MyCFRplan"), false);
  assert.equal(citesCfr(""), false);
});

test("rules that cite a CFR section come first, then by citation, title and jurisdiction", () => {
  const rows = [
    rule({ title: "B", citation: "FNS-380" }),
    rule({ title: "C", citation: "7 CFR 273.10" }),
    rule({ title: "A", citation: "7 CFR 273.9", jurisdiction: "VA" }),
    rule({ title: "A", citation: "7 CFR 273.9", jurisdiction: "US" }),
    rule({ title: "E", citation: "7 CFR 273.9" }),
    rule({ title: "F", citation: "7 CFR 273.2" }),
  ];
  // 273.2 before 273.9 before 273.10 (numbers compare as numbers), then the title, then the jurisdiction.
  assert.deepEqual(
    citationsFirst(rows).map((r) => `${r.title}:${r.jurisdiction}`),
    ["F:US", "A:US", "A:VA", "E:US", "C:US", "B:US"],
  );
});

test("programs list only rules in force, count them, put CFR rules first and say how many are not shown", () => {
  const snap = Array.from({ length: PROGRAM_RULE_LIMIT + 3 }, (_, i) =>
    rule({
      title: `Snap ${i}`,
      citation: i % 2 ? "7 CFR 273.9" : "FNA chart",
    }),
  );
  const rows = [
    ...snap,
    rule({ title: "Old", inForce: false, to: "2026-06-30" }),
    rule({ title: "Draft", status: "draft", inForce: false }),
    rule({
      title: "Medicaid one",
      program: "Medicaid",
      citation: "42 CFR 435",
    }),
    rule({ title: "CHIP one", program: "CHIP" }),
    rule({ title: "CHIP two", program: "CHIP" }),
  ];
  const groups = programGroups(rows);
  assert.deepEqual(
    groups.map((g) => [g.program, g.inForce, g.cfr, g.shown.length, g.more]),
    [
      ["SNAP", PROGRAM_RULE_LIMIT + 3, 4, PROGRAM_RULE_LIMIT, 3],
      ["CHIP", 2, 0, 2, 0],
      ["Medicaid", 1, 1, 1, 0],
    ],
  );
  assert.deepEqual(
    groups[0].shown.map((r) => citesCfr(r.citation)),
    [true, true, true, true, false],
    "the four CFR rules fill the list first",
  );
  assert.ok(!titles(groups[0].shown).includes("Old"));
  assert.ok(!groups.some((g) => titles(g.shown).includes("Draft")));
});

test("programs with the same count are in name order and a month with no rules gives no groups", () => {
  const groups = programGroups([
    rule({ program: "Zeta" }),
    rule({ program: "Alpha" }),
  ]);
  assert.deepEqual(
    groups.map((g) => g.program),
    ["Alpha", "Zeta"],
  );
  assert.deepEqual(programGroups([]), []);
  assert.deepEqual(
    programGroups([rule({ inForce: false, to: "2026-01-01" })]),
    [],
  );
});

test("days between dates count whole days across a month and a leap day", () => {
  assert.equal(daysBetween("2026-12-01", "2026-12-31"), 30);
  assert.equal(daysBetween("2026-12-01", "2026-12-01"), 0);
  assert.equal(daysBetween("2026-12-01", "2026-11-30"), -1);
  assert.equal(daysBetween("2028-02-28", "2028-03-01"), 2);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
});

test("a rule ends soon when it is in force, ends within the window and nothing follows it", () => {
  const rows = [
    rule({ title: "Today", to: "2026-12-01" }),
    rule({ title: "Edge", to: "2026-12-15" }),
    rule({ title: "Too far", to: "2026-12-16" }),
    rule({ title: "Open end", to: null }),
    rule({ title: "Sooner", to: "2026-12-05" }),
    rule({ title: "Ended", to: "2026-11-30", inForce: false }),
  ];
  assert.deepEqual(titles(endingSoon(rows, ASOF, 14)), [
    "Today",
    "Sooner",
    "Edge",
  ]);
  assert.deepEqual(titles(endingSoon(rows, ASOF, 15)), [
    "Today",
    "Sooner",
    "Edge",
    "Too far",
  ]);
  assert.deepEqual(titles(endingSoon(rows, ASOF, 0)), ["Today"]);
});

test("a rule that a later version of the same rule and jurisdiction follows does not end soon", () => {
  const ending = rule({
    id: "a.rule",
    title: "Ends",
    jurisdiction: "VA",
    from: "2026-01-01",
    to: "2026-12-10",
  });
  const next = rule({
    id: "a.rule",
    jurisdiction: "VA",
    from: "2026-12-11",
    inForce: false,
  });
  assert.deepEqual(endingSoon([ending, next], ASOF, 14), []);
  // A later version for another jurisdiction, a draft, or an earlier version leaves it listed.
  const other = rule({
    id: "a.rule",
    jurisdiction: "ME",
    from: "2026-12-11",
    inForce: false,
  });
  const draft = rule({
    id: "a.rule",
    jurisdiction: "VA",
    from: "2026-12-11",
    status: "draft",
    inForce: false,
  });
  const before = rule({
    id: "a.rule",
    jurisdiction: "VA",
    from: "2025-01-01",
    to: "2025-12-31",
    inForce: false,
  });
  assert.deepEqual(
    titles(endingSoon([ending, other, draft, before], ASOF, 14)),
    ["Ends"],
  );
});

test("a rule has lapsed when it ended and no version is in force or starts later", () => {
  const rows = [
    rule({ id: "gone", title: "Gone", to: "2026-09-30", inForce: false }),
    rule({
      id: "fine",
      title: "Fine 1",
      from: "2025-01-01",
      to: "2025-12-31",
      inForce: false,
    }),
    rule({ id: "fine", title: "Fine 2", from: "2026-01-01" }),
    rule({ id: "wait", title: "Wait 1", to: "2026-09-30", inForce: false }),
    rule({ id: "wait", title: "Wait 2", from: "2027-01-01", inForce: false }),
    rule({
      id: "drafty",
      title: "Drafty",
      status: "draft",
      to: "2026-01-31",
      inForce: false,
    }),
    rule({
      id: "retired",
      title: "Retired",
      status: "retired",
      to: "2026-01-31",
      inForce: false,
    }),
  ];
  assert.deepEqual(titles(lapsedRules(rows, ASOF)), ["Gone"]);
});

test("a lapsed rule is listed once for each jurisdiction, with the version that ended last, most recent first", () => {
  const rows = [
    rule({
      id: "x",
      title: "X old",
      jurisdiction: "VA",
      from: "2024-01-01",
      to: "2024-12-31",
      inForce: false,
    }),
    rule({
      id: "x",
      title: "X new",
      jurisdiction: "VA",
      from: "2025-01-01",
      to: "2025-12-31",
      inForce: false,
    }),
    rule({
      id: "x",
      title: "X in Maine",
      jurisdiction: "ME",
      from: "2026-01-01",
      to: "2026-10-31",
      inForce: false,
    }),
    rule({
      id: "y",
      title: "Y",
      jurisdiction: "US",
      from: "2026-01-01",
      to: "2026-03-31",
      inForce: false,
    }),
    // The same rule is in force for the Federal jurisdiction, so only the State version lapsed.
    rule({ id: "x", title: "X federal", jurisdiction: "US" }),
  ];
  assert.deepEqual(titles(lapsedRules(rows, ASOF)), [
    "X in Maine",
    "Y",
    "X new",
  ]);
});

test("on the delivered rule files, lapsed rules agree with the server rule lookup on the same date", () => {
  const records = readRuleFiles().map(({ rule: r }) => r);
  const { rows, health } = summarize(records, ASOF);
  const lapsed = lapsedRules(rows, health.rulesInForceOn);
  assert.ok(lapsed.length > 0, "the delivered files hold rules that ended");
  const set = new RuleSet(records);
  // For each lapsed rule, the server's own lookup finds no version of that jurisdiction in force on the date.
  for (const r of lapsed) {
    try {
      const found = set.resolve(r.id, {
        rulesInForceOn: ASOF,
        jurisdiction: r.jurisdiction,
      }).rule;
      assert.notEqual(
        found.jurisdiction,
        r.jurisdiction,
        `${r.id} for ${r.jurisdiction} is listed as lapsed but the lookup finds a version of it in force`,
      );
    } catch (e) {
      assert.ok(
        e instanceof RuleError && e.code === "no_rule",
        `${r.id} for ${r.jurisdiction}: ${(e as Error).message}`,
      );
    }
  }
  // And the other way: a rule the lookup finds in force for its own jurisdiction is never listed as lapsed.
  const listed = new Set(lapsed.map((r) => `${r.id}|${r.jurisdiction}`));
  for (const r of rows.filter((x) => x.inForce)) {
    assert.ok(!listed.has(`${r.id}|${r.jurisdiction}`));
    assert.equal(
      set.resolve(r.id, { rulesInForceOn: ASOF, jurisdiction: r.jurisdiction })
        .rule.jurisdiction,
      r.jurisdiction,
    );
  }
  // Rules that end soon are in force on the date.
  const soon = endingSoon(rows, health.rulesInForceOn, 400);
  assert.ok(soon.length > 0);
  for (const r of soon)
    assert.equal(
      set.resolve(r.id, { rulesInForceOn: ASOF, jurisdiction: r.jurisdiction })
        .rule.jurisdiction,
      r.jurisdiction,
    );
  assert.equal(
    rulesView(rows, ASOF, 14, env, new Set(rows.map((r) => r.jurisdiction)))
      .inForce,
    health.inForce,
    "the count of rules in force is the server count",
  );
});

test("the rules view counts what it lists and says how many are not shown", () => {
  const rows = [
    ...Array.from({ length: ATTENTION_LIMIT + 2 }, (_, i) =>
      rule({
        title: `End ${i}`,
        to: `2026-12-${String(2 + i).padStart(2, "0")}`,
      }),
    ),
    ...Array.from({ length: ATTENTION_LIMIT + 1 }, (_, i) =>
      rule({ title: `Gone ${i}`, to: `2026-0${1 + i}-28`, inForce: false }),
    ),
    rule({ citation: "7 CFR 273.9" }),
    rule({ inForce: false, status: "draft" }),
  ];
  const v = rulesView(rows, ASOF, 30, env, HERE);
  assert.equal(v.asOf, ASOF);
  assert.equal(v.total, rows.length);
  assert.equal(v.inForce, ATTENTION_LIMIT + 3);
  assert.equal(v.cfr, 1);
  assert.equal(v.ending.count, ATTENTION_LIMIT + 2);
  assert.equal(v.ending.shown.length, ATTENTION_LIMIT);
  assert.equal(v.ending.more, 2);
  assert.equal(v.lapsed.count, ATTENTION_LIMIT + 1);
  assert.equal(v.lapsed.shown.length, ATTENTION_LIMIT);
  assert.equal(v.lapsed.more, 1);
  assert.equal(v.none, false);
  assert.equal(
    v.summary,
    `${ATTENTION_LIMIT + 3} rules in force, 1 of them citing the Code of Federal Regulations (CFR), out of ${rows.length} rule versions in all.`,
  );
  // The window comes from the caller: a shorter window lists fewer rules.
  assert.equal(rulesView(rows, ASOF, 3, env, HERE).ending.count, 3);
});

test("with no rules the view says so and every list is empty", () => {
  const v = rulesView([], ASOF, 14, env, HERE);
  assert.equal(v.none, true);
  assert.equal(v.inForce, 0);
  assert.equal(v.summary, "No rules are on file.");
  assert.deepEqual(v.programs, []);
  assert.equal(v.ending.count, 0);
  assert.equal(v.lapsed.count, 0);
  const only = rulesView(
    [rule({ inForce: false, to: "2026-01-31" })],
    ASOF,
    14,
    env,
    HERE,
  );
  assert.equal(only.none, false);
  assert.equal(only.inForce, 0);
  assert.equal(only.lapsed.count, 1);
  assert.equal(only.summary.startsWith("0 rules in force"), true);
});

test("the words for a rule end and for a list that is cut short", () => {
  assert.equal(endsIn(0, env), "Ends today");
  assert.equal(endsIn(1, env), "Ends in 1 day");
  assert.equal(endsIn(12, env), "Ends in 12 days");
  assert.equal(moreRules(1), "1 more rule not shown");
  assert.equal(moreRules(4), "4 more rules not shown");
  assert.equal(moreChanges(1), "1 more change not shown");
  assert.equal(moreChanges(2), "2 more changes not shown");
});

test("rule changes that wait are listed with the longest wait first and a short list", () => {
  const change = (id: string, at: string): ChangeIn => ({
    id,
    title: `Change ${id}`,
    ruleId: `rule.${id}`,
    reason: "Because",
    proposedBy: "Pat",
    proposedAt: at,
  });
  const list = [
    change("c", "2026-11-20T10:00:00Z"),
    change("a", "2026-10-01T10:00:00Z"),
    change("d", "2026-11-25T10:00:00Z"),
    change("b", "2026-10-15T10:00:00Z"),
    change("e", "2026-11-30T10:00:00Z"),
  ];
  const v = changeView(list);
  assert.equal(v.count, 5);
  assert.deepEqual(
    v.shown.map((c) => c.id),
    ["a", "b", "c", "d", "e"].slice(0, CHANGE_LIMIT),
  );
  assert.equal(v.more, 5 - CHANGE_LIMIT);
  assert.deepEqual(changeView([]), { count: 0, shown: [], more: 0 });
});

const stepEnv = (granted: string[]): NextStepEnv => ({
  userId: "u1",
  clearedStage: 6,
  has: (p) => granted.includes(p),
  fmtD: (d) => d,
  daysLeft: () => 5,
  dueSoonDays: 14,
  dispositionDays: 115,
  soloApproval: false,
  isQaLead: false,
  reviewStage: "supervisory review",
  uploadFile: "Federal upload file",
  plural,
});
const noWork = {
  open: [],
  work: [],
  roleRequests: 0,
  isOwner: false,
  waiting: 0,
  canRules: true,
  canCases: false,
  ruleChanges: 0,
};

test("the next step points to rules that ended only for a person who may propose a rule", () => {
  const step = nextStep(
    { ...noWork, rulesLapsed: 3 },
    stepEnv(["config:read", "param:propose"]),
  );
  assert.equal(step?.text, "3 rules ended with no later version");
  assert.equal(step?.to, "/rules");
  assert.equal(
    nextStep({ ...noWork, rulesLapsed: 1 }, stepEnv(["param:propose"]))?.text,
    "1 rule ended with no later version",
  );
  // Read-only access to settings is not enough, and a page that does not read the rules leaves the step out.
  assert.equal(
    nextStep({ ...noWork, rulesLapsed: 3 }, stepEnv(["config:read"])),
    null,
  );
  assert.equal(
    nextStep({ ...noWork, rulesLapsed: 0 }, stepEnv(["param:propose"])),
    null,
  );
  assert.equal(nextStep(noWork, stepEnv(["param:propose"])), null);
});

test("rule changes that wait come before rules that ended, and open the Changes tab", () => {
  const step = nextStep(
    { ...noWork, ruleChanges: 2, rulesLapsed: 3 },
    stepEnv(["param:propose"]),
  );
  assert.equal(step?.text, "2 rule changes are waiting for a decision");
  assert.equal(step?.to, "/rules?tab=changes");
});

test("a jurisdiction chain holds the jurisdiction and every one above it", () => {
  const list = [
    { id: "US", parents: [] },
    { id: "NY", parents: ["US"] },
    { id: "NYC", parents: ["NY"] },
    { id: "VA", parents: ["US"] },
  ];
  assert.deepEqual([...jurisdictionChain("NYC", list)].sort(), [
    "NY",
    "NYC",
    "US",
  ]);
  assert.deepEqual([...jurisdictionChain("VA", list)].sort(), ["US", "VA"]);
  assert.deepEqual([...jurisdictionChain(undefined, list)], ["US"]);
});

test("a deployment counts only its own rules and the Federal ones, on the delivered rule files", () => {
  const records = readRuleFiles().map(({ rule: r }) => r);
  const { rows } = summarize(records, ASOF);
  const everyone = rulesView(
    rows,
    ASOF,
    14,
    env,
    new Set(rows.map((r) => r.jurisdiction)),
  );
  const here = rulesView(
    rows,
    ASOF,
    14,
    env,
    jurisdictionChain("VA", jurisdictions.jurisdictions),
  );
  const mine = rows.filter(
    (r) => r.jurisdiction === "VA" || r.jurisdiction === "US",
  );
  assert.equal(here.total, mine.length);
  assert.equal(here.inForce, mine.filter((r) => r.inForce).length);
  assert.ok(here.inForce < everyone.inForce, "other States are left out");
  assert.ok(
    here.lapsed.count < everyone.lapsed.count,
    "lapsed rules of other States are left out",
  );
  assert.ok(here.lapsed.count > 0);
  const listed = [
    ...here.lapsed.shown,
    ...here.ending.shown,
    ...here.programs.flatMap((g) => g.shown),
  ];
  assert.ok(
    listed.every((r) => r.jurisdiction === "VA" || r.jurisdiction === "US"),
  );
  assert.equal(here.lapsed.count, lapsedRules(mine, ASOF).length);
});

test("a person who cannot decide a rule change gets no rule change step, so the rules that ended come first", () => {
  const roles = ["policy_staff"];
  assert.equal(changesToDecide(2, roles, "qc_director"), 0);
  assert.equal(changesToDecide(2, ["qc_director"], "qc_director"), 2);
  assert.equal(changesToDecide(2, roles, undefined), 0);
  const step = nextStep(
    {
      ...noWork,
      ruleChanges: changesToDecide(2, roles, "qc_director"),
      rulesLapsed: 3,
    },
    stepEnv(["param:propose"]),
  );
  assert.equal(step?.text, "3 rules ended with no later version");
  assert.equal(step?.label, "Open rules and sources");
});
