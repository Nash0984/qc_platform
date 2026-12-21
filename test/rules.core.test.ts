// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the rules engine core: explicit rounding, dependency order and trace, typed errors, effective dates and resolution through the jurisdiction tree, retired/draft rules, evidence tiers, lint, and flip-point search.
 * @module rules.core.test
 * @remarks
 * Data handled: none (rule definitions only).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RuleSet,
  evaluate,
  flipPoint,
  lintRule,
  pct,
  RuleError,
  type RuleRecord,
} from "../server/rules/index.js";

const src = (tier: 0 | 1 | 2 | 3 = 0) => ({
  citation: "test",
  snippet: "q",
  tier,
});
const P = (
  id: string,
  value: unknown,
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  id,
  jurisdiction: "US",
  program: "SNAP",
  kind: "parameter",
  title: id,
  effective: { from: "2000-01-01" },
  unit: "percent",
  value,
  source: src(),
  status: "active",
  ...extra,
});
const C = (
  id: string,
  expr: RuleRecord["expr"],
  inputs: string[],
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  id,
  jurisdiction: "US",
  program: "SNAP",
  kind: "computation",
  title: id,
  effective: { from: "2000-01-01" },
  unit: "cents",
  expr,
  inputs,
  source: src(),
  status: "active",
  ...extra,
});

test("pct rounds explicitly: half-up, ceil, floor, and to a step of whole dollars", () => {
  assert.equal(pct(10_001, 20, "half-up"), 2000); // 2000.2 -> 2000
  assert.equal(pct(10_003, 50, "half-up"), 5002); // 5001.5 -> 5002
  assert.equal(pct(10_003, 50, "floor"), 5001);
  assert.equal(pct(10_003, 50, "ceil"), 5002);
  assert.equal(pct(3735, 100, "ceil", 100), 3800); // $37.35 rounded up to the dollar
  assert.equal(
    pct(3700, 100, "ceil", 100),
    3700,
    "exact dollar is not rounded up",
  );
  assert.equal(pct(12_050, 20, "half-up", 100), 2400); // $24.10 -> $24
  assert.equal(
    pct(100_000, 12.5, "half-up"),
    12_500,
    "decimal rates are exact",
  );
  assert.throws(
    () => pct(1.5, 20, "floor"),
    RuleError,
    "fractional cents are rejected",
  );
});

test("evaluation follows dependencies, records a trace, and reads only what the target needs", () => {
  const rs = new RuleSet([
    P("rate", 20),
    C(
      "ded",
      {
        op: "pct",
        of: { fact: "earned" },
        rate: { ref: "rate" },
        mode: "half-up",
      },
      ["fact:earned", "rate"],
    ),
    C("unused", { fact: "nothere" }, ["fact:nothere"]),
  ]);
  const r = evaluate(
    rs,
    { earned: 100_000 },
    { rulesInForceOn: "2026-10-01" },
    ["ded"],
  );
  assert.equal(r.values.ded, 20_000);
  assert.deepEqual(
    r.trace.map((t) => t.id),
    ["rate", "ded"],
  );
  assert.equal(r.trace[1].reads["fact:earned"], 100_000);
});

test("missing facts, cycles and absent rules fail with a typed error", () => {
  const rs = new RuleSet([
    C("a", { ref: "b" }, ["b"]),
    C("b", { ref: "a" }, ["a"]),
    C("f", { fact: "x" }, ["fact:x"]),
  ]);
  assert.throws(
    () => evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["a"]),
    (e: { code?: string }) => e.code === "cycle",
  );
  assert.throws(
    () => evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["f"]),
    (e: { code?: string }) => e.code === "missing_fact",
  );
  assert.throws(
    () => evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["zzz"]),
    (e: { code?: string }) => e.code === "no_rule",
  );
});

test("effective dates choose the version in force on the day; a nearer jurisdiction overrides and says so", () => {
  const rs = new RuleSet([
    P("cap", 74_400, {
      unit: "cents",
      effective: { from: "2025-10-01", to: "2026-09-30" },
    }),
    P("cap", 76_900, { unit: "cents", effective: { from: "2026-10-01" } }),
    P("cap", 80_000, {
      unit: "cents",
      jurisdiction: "MD",
      effective: { from: "2026-10-01" },
    }),
  ]);
  const v = (rulesInForceOn: string, jurisdiction?: string) =>
    evaluate(rs, {}, { rulesInForceOn, jurisdiction }, ["cap"]);
  assert.equal(v("2026-09-30").values.cap, 74_400);
  assert.equal(v("2026-10-01").values.cap, 76_900);
  assert.equal(v("2026-10-01", "MD").values.cap, 80_000);
  assert.equal(
    v("2026-10-01", "PA").values.cap,
    76_900,
    "another State is unaffected",
  );
  assert.deepEqual(v("2026-10-01", "MD").trace[0].overrides, [
    { jurisdiction: "US" },
  ]);
  assert.throws(
    () => v("1999-01-01"),
    (e: { code?: string }) => e.code === "no_rule",
  );
});

test("same-start source variants remain distinct and block ambiguous execution", () => {
  const first = P("income.limit", 130, {
    effective: { from: "2025-10-01" },
    origin: {
      repository: "Nash0984/jawnarch",
      sourceId: "source-a",
      locator: "capture#a",
      versionSha256: "a".repeat(64),
    },
  });
  const second = P("income.limit", 185, {
    effective: { from: "2025-10-01" },
    origin: {
      repository: "Nash0984/jawnarch",
      sourceId: "source-b",
      locator: "capture#b",
      versionSha256: "b".repeat(64),
    },
  });
  const rules = new RuleSet([first, second]);

  assert.equal(rules.versions("income.limit").length, 2);
  assert.throws(
    () =>
      evaluate(
        rules,
        {},
        { rulesInForceOn: "2025-10-01", jurisdiction: "US" },
        ["income.limit"],
      ),
    (error: { code?: string }) => error.code === "ambiguous",
  );
});

test("retired and draft rules are never used", () => {
  const rs = new RuleSet([P("x", 1, { status: "draft" })]);
  assert.throws(
    () => evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["x"]),
    (e: { code?: string }) => e.code === "no_rule",
  );
});

test("evidence tier: flagged by default, refused when enforced", () => {
  const rs = new RuleSet([P("w", 1, { source: src(2) })]);
  assert.equal(
    evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["w"], { minTier: 1 })
      .trace[0].belowTier,
    true,
  );
  assert.throws(
    () =>
      evaluate(rs, {}, { rulesInForceOn: "2026-01-01" }, ["w"], {
        minTier: 1,
        enforceTier: true,
      }),
    (e: { code?: string }) => e.code === "tier",
  );
});

test("lint catches undeclared inputs, unknown refs, missing quotes for tier 0/1, and bad dates", () => {
  const rs = new RuleSet([P("rate", 20)]);
  const bad = C(
    "l",
    { op: "pct", of: { fact: "e" }, rate: { ref: "nope" }, mode: "floor" },
    [],
    {
      source: { citation: "x", tier: 0 },
      effective: { from: "2026-02-01", to: "2026-01-01" },
    },
  );
  const p = lintRule(bad, rs).join(" | ");
  for (const needle of [
    'fact "e"',
    '"nope" but does not declare',
    "does not exist",
    "quote the source",
    "before the start",
  ])
    assert.ok(p.includes(needle), p);
  assert.deepEqual(
    lintRule(
      C(
        "ok",
        { op: "pct", of: { fact: "e" }, rate: { ref: "rate" }, mode: "floor" },
        ["fact:e", "rate"],
      ),
      rs,
    ),
    [],
  );
});

test("flipPoint finds the smallest change in an input that changes an output", () => {
  const rs = new RuleSet([
    P("lim", 130_000, { unit: "cents" }),
    C(
      "over",
      { op: "gt", args: [{ fact: "income" }, { ref: "lim" }] },
      ["fact:income", "lim"],
      { unit: "bool" },
    ),
  ]);
  const r = flipPoint(
    rs,
    { income: 120_000 },
    { rulesInForceOn: "2026-01-01" },
    "over",
    "income",
    { step: 100 },
  );
  assert.equal(r.base, false);
  assert.equal(r.up?.value, 130_100, "one dollar over the limit");
  assert.equal(r.down, null, "no decrease can make it over");
});

test("lookupAddl extends a table past its last entry", () => {
  const rs = new RuleSet([
    P("t", { "1": 100, "2": 200, "8": 800 }, { unit: "cents" }),
    P("a", 90, { unit: "cents" }),
    C(
      "v",
      { op: "lookupAddl", table: "t", addl: "a", key: { fact: "n" }, from: 8 },
      ["t", "a", "fact:n"],
    ),
  ]);
  const g = (n: number) =>
    evaluate(rs, { n }, { rulesInForceOn: "2026-01-01" }, ["v"]).values.v;
  assert.equal(g(2), 200);
  assert.equal(g(8), 800);
  assert.equal(g(10), 980);
});
