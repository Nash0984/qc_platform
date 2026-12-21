// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that malformed rules are rejected rather than evaluated: unknown operators, wrong operand counts, non-boolean logic, over-precise rates, fractional cents, unit checks, and lint of dates and issuing jurisdiction.
 * @module rules.hardening.test
 * @remarks
 * Data handled: none (rule definitions only).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  RuleSet,
  evaluate,
  lintRule,
  lintAll,
  pct,
  RuleError,
  hashSnippet,
  assertSnippetsIntact,
  type RuleRecord,
} from "../server/rules/index.js";

const src = { citation: "test", snippet: "q", tier: 0 as const };
const base = {
  jurisdiction: "US",
  program: "SNAP",
  effective: { from: "2000-01-01" },
  source: src,
  status: "active",
} as const;
const P = (
  id: string,
  value: unknown,
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  ...base,
  id,
  kind: "parameter",
  title: id,
  unit: "percent",
  value,
  ...extra,
});
const C = (
  id: string,
  expr: unknown,
  inputs: string[] = [],
  extra: Partial<RuleRecord> = {},
): RuleRecord => ({
  ...base,
  id,
  kind: "computation",
  title: id,
  unit: "cents",
  expr: expr as RuleRecord["expr"],
  inputs,
  ...extra,
});
const run = (r: RuleRecord, facts = {}) =>
  evaluate(new RuleSet([r]), facts, { rulesInForceOn: "2026-10-01" }, [r.id])
    .values[r.id];
const code = (f: () => unknown) => {
  try {
    f();
  } catch (e) {
    return (e as RuleError).code;
  }
  return "no error";
};

test("an unknown operator is a malformed rule, not undefined", () => {
  assert.equal(
    code(() => run(C("x", { op: "pow", args: [2, 3] }))),
    "bad_rule",
  );
});
test("wrong operand counts are rejected", () => {
  assert.equal(
    code(() => run(C("x", { op: "not", args: [] }))),
    "bad_rule",
  );
  assert.equal(
    code(() => run(C("x", { op: "eq", args: [1] }))),
    "bad_rule",
  );
  assert.equal(
    code(() => run(C("x", { op: "if", args: [true, 1] }))),
    "bad_rule",
  );
  assert.equal(
    code(() => run(C("x", { op: "min", args: [] }))),
    "bad_rule",
    "min() of nothing is not Infinity",
  );
  assert.equal(
    code(() => run(C("x", { op: "add", args: [] }))),
    "bad_rule",
  );
});
test("logic operators accept only booleans", () => {
  assert.equal(
    code(() =>
      run(C("x", { op: "and", args: [true, 1] }, [], { unit: "bool" })),
    ),
    "bad_type",
  );
  assert.equal(
    code(() =>
      run(C("x", { op: "or", args: [false, "yes"] }, [], { unit: "bool" })),
    ),
    "bad_type",
  );
  assert.equal(
    code(() => run(C("x", { op: "not", args: [null] }, [], { unit: "bool" }))),
    "bad_type",
  );
  assert.equal(
    code(() => run(C("x", { op: "if", args: [1, 2, 3] }))),
    "bad_type",
  );
  assert.equal(
    run(
      C("x", { op: "and", args: [true, { op: "not", args: [false] }] }, [], {
        unit: "bool",
      }),
    ),
    true,
  );
});
test("a rate with more than four decimals is rejected", () => {
  assert.equal(pct(100_000, 12.5, "half-up"), 12_500);
  assert.equal(
    pct(10_000_000, 0.0001, "half-up"),
    10,
    "0.0001% of 100000 dollars is 10 cents",
  );
  assert.throws(() => pct(100_000, 12.34567, "half-up"), RuleError);
  assert.throws(() => pct(100_000, NaN, "half-up"), RuleError);
});
test("money rules must produce whole cents", () => {
  assert.equal(
    code(() => run(C("x", 1.5))),
    "bad_type",
  );
  assert.equal(
    code(() => run(P("x", 12.5, { unit: "cents" }))),
    "bad_type",
  );
  assert.equal(
    code(() => run(P("x", "abc", { unit: "cents" }))),
    "bad_type",
  );
  assert.deepEqual(
    run(P("x", { 1: 100, 2: 200 }, { unit: "cents" })),
    { 1: 100, 2: 200 },
    "a table of whole cents is fine",
  );
  assert.equal(
    code(() => run(P("x", 12.34567, { unit: "percent" }))),
    "bad_type",
    "percent keeps 4 decimals at most",
  );
  assert.equal(run(P("x", 12.5)), 12.5);
  assert.equal(
    code(() => run(P("x", { 1: 1.5 }, { unit: "cents" }))),
    "bad_type",
  );
  assert.equal(run(C("x", 100)), 100);
});
test("bool, count, days and months units are checked too", () => {
  assert.equal(
    code(() => run(C("x", 1, [], { unit: "bool" }))),
    "bad_type",
  );
  assert.equal(
    code(() => run(C("x", 2.5, [], { unit: "days" }))),
    "bad_type",
  );
  assert.equal(run(C("x", 30, [], { unit: "days" })), 30);
});

test("lint: dates must be real ISO dates", () => {
  const rs = new RuleSet();
  assert.ok(
    lintRule(C("x", 1, [], { effective: { from: "2026-02-30" } }), rs).some(
      (p) => p.includes("real YYYY-MM-DD"),
    ),
  );
  assert.ok(
    lintRule(C("x", 1, [], { effective: { from: "10/01/2026" } }), rs).some(
      (p) => p.includes("real YYYY-MM-DD"),
    ),
  );
  assert.ok(
    lintRule(
      C("x", 1, [], { effective: { from: "2026-01-01", to: "2026-1-31" } }),
      rs,
    ).some((p) => p.includes("Effective end")),
  );
  assert.deepEqual(lintRule(C("x", 1), rs), []);
});
test("lint: a rule must come from a jurisdiction in the list", () => {
  const rs = new RuleSet();
  assert.ok(
    lintRule(C("x", 1, [], { jurisdiction: "ZZ" }), rs).some((p) =>
      p.includes("not in the jurisdiction list"),
    ),
  );
  assert.deepEqual(lintRule(C("x", 1, [], { jurisdiction: "NYC" }), rs), []);
});
test("lint: a top jurisdiction carries no authority label; a rule below it may", () => {
  const rs = new RuleSet();
  assert.ok(
    lintRule(C("x", 1, [], { authority: "option" }), rs).some((p) =>
      p.includes("no authority label"),
    ),
  );
  assert.deepEqual(
    lintRule(C("x", 1, [], { jurisdiction: "PA", authority: "option" }), rs),
    [],
  );
});
test("lint: a jurisdiction below the top may not define gates, permissions or transitions", () => {
  const rs = new RuleSet();
  for (const kind of ["gate", "permission", "transition"] as const) {
    assert.ok(
      lintRule(
        C("x", true, [], {
          kind,
          unit: "bool",
          jurisdiction: "PA",
        }),
        rs,
      ).some((p) => p.includes("only come from a top jurisdiction")),
      kind,
    );
    assert.ok(
      !lintRule(C("x", true, [], { kind, unit: "bool" }), rs).some((p) =>
        p.includes("only come from a top jurisdiction"),
      ),
      `${kind} at the top is fine`,
    );
  }
});
test("lint: overlapping active versions of one rule are reported", () => {
  const a = P("r", 1, { effective: { from: "2024-01-01", to: "2025-12-31" } });
  const b = P("r", 2, { effective: { from: "2025-06-01" } });
  const flagged = lintAll(new RuleSet([a, b]));
  assert.ok(flagged.some((x) => x.problems.some((p) => p.includes("overlap"))));
  const ok = lintAll(
    new RuleSet([a, P("r", 2, { effective: { from: "2026-01-01" } })]),
  );
  assert.deepEqual(ok, []);
  const open = lintAll(
    new RuleSet([P("r", 1), P("r", 2, { effective: { from: "2024-01-01" } })]),
  );
  assert.ok(
    open.some((x) => x.problems.some((p) => p.includes("overlap"))),
    "an open-ended version overlaps any later one",
  );
  const differentJurisdictions = lintAll(
    new RuleSet([
      P("r", 1),
      P("r", 2, {
        jurisdiction: "PA",
        authority: "jurisdiction_only",
      }),
    ]),
  );
  assert.deepEqual(
    differentJurisdictions,
    [],
    "a rule overriding the one above is not an overlap",
  );
});

test("snippet hash: matches pass, edits are caught, orphan hashes are caught", () => {
  const good = P("g", 1, {
    source: { ...src, snippet: "text", snippetHash: hashSnippet("text") },
  });
  assert.doesNotThrow(() => assertSnippetsIntact([good]));
  const edited = P("e", 1, {
    source: {
      ...src,
      snippet: "text changed",
      snippetHash: hashSnippet("text"),
    },
  });
  assert.throws(() => assertSnippetsIntact([edited]), /does not match/);
  const orphan = P("o", 1, {
    source: { citation: "c", tier: 2, snippetHash: hashSnippet("x") },
  });
  assert.throws(() => assertSnippetsIntact([orphan]), /no snippet/);
  assert.doesNotThrow(
    () => assertSnippetsIntact([P("n", 1)]),
    "no hash recorded is allowed",
  );
});

test("lint: malformed expression trees are reported before evaluation", async () => {
  const { exprProblems } = await import("../server/rules/index.js");
  assert.deepEqual(exprProblems({ op: "add", args: [1, { fact: "x" }] }), []);
  assert.ok(
    exprProblems({ op: "pow", args: [1, 2] })[0].includes("Unknown operator"),
  );
  for (const op of ["constructor", "__proto__", "toString"])
    assert.ok(
      exprProblems({ op, args: [1, 2] })[0]?.includes("Unknown operator"),
      op,
    );
  assert.ok(
    exprProblems({ op: "if", args: [true, 1] })[0].includes("3 operand"),
  );
  assert.ok(
    exprProblems({ op: "pct", of: 1, rate: 1, mode: "round" })[0].includes(
      "rounding mode",
    ),
  );
  assert.ok(
    exprProblems({ op: "pct", of: 1, rate: 1, mode: "floor", step: 0.5 })
      .length > 0,
  );
  assert.ok(
    exprProblems({ op: "lookup", key: 1 }).length > 0,
    "lookup without a table",
  );
  assert.ok(exprProblems(null).length > 0);
  assert.ok(exprProblems([1]).length > 0);
  assert.ok(exprProblems({}).length > 0);
  assert.ok(exprProblems(Infinity).length > 0);
  let deep: unknown = 1;
  for (let i = 0; i < 30; i++) deep = { op: "not", args: [deep] };
  assert.ok(exprProblems(deep).some((p) => p.includes("nested")));
  const bad = lintRule(C("x", { op: "pow", args: [1, 2] }, []), new RuleSet());
  assert.ok(bad.some((p) => p.includes("Unknown operator")));
});

test("every checked (tier 0/1) shipped rule that quotes a source carries a matching hash", async () => {
  const { loadRuleFiles } = await import("../server/rules/load.js");
  const missing = loadRuleFiles()
    .filter(
      (r) => r.source.tier <= 1 && r.source.snippet && !r.source.snippetHash,
    )
    .map((r) => r.id);
  assert.deepEqual(missing, []);
});

test("every checked-in rule entry passes the strict proposal schema (no unknown fields, valid kinds, units, dates, sources)", async () => {
  const { readRuleFiles } = await import("../server/rules/store.js");
  const { ProposedRuleSchema } =
    await import("../server/domain/rule_changes.js");
  const files = readRuleFiles();
  assert.ok(files.length > 50, "rule files were found");
  const bad = files
    .map(({ file, rule }) => ({
      file,
      id: rule.id,
      r: ProposedRuleSchema.safeParse(rule),
    }))
    .filter((x) => !x.r.success)
    .map(
      (x) =>
        `${x.file} ${x.id}: ${(
          x.r as {
            error: { issues: { path: PropertyKey[]; message: string }[] };
          }
        ).error.issues
          .map((i) => i.path.join(".") + " " + i.message)
          .join("; ")}`,
    );
  assert.deepEqual(bad, []);
});

test("tolerance follows the fiscal year: FY2026 is $58, FY2027 is $59, and a month with no published threshold fails with a clear error", async () => {
  const { QcRules } = await import("../server/domain/qc_rules.js");
  const { ruleSetFromSourceFiles } = await import("../server/rules/load.js");
  const q = new QcRules(ruleSetFromSourceFiles());
  assert.equal(q.toleranceCents("2026-09"), 5800);
  assert.equal(q.toleranceCents("2026-10"), 5900);
  assert.equal(q.toleranceCents("2027-09"), 5900);
  assert.throws(
    () => q.toleranceCents("2027-10"),
    (e: { code: string; message: string; status: number }) =>
      e.code === "tolerance_not_published" &&
      e.status === 409 &&
      e.message.includes("not been published"),
  );
});
