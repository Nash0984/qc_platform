// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that Z3 decides a case: for 60 invented households Z3's worksheet values equal the evaluator's steps, and a second query proves no other values fit; a case with facts left out lists every one and gets no answer; an over-income household's denial names the gross income rules and facts; a disagreement between Z3 and the steps stops the case; Real comparisons and equality (including Int beside Real and missing Real facts) compile and match the evaluator; and every expression rule compiles in every jurisdiction but one, which is named with its reason. Also tests the proof script an outside solver can check (X-10.3): a wrong allotment is answered `sat`, and the rule set hash changes when a rule changes. Z3 runs inside the test process through the npm `z3-solver` package (WebAssembly).
 * @module solve.test
 * @see X-10.3; server/rules/solve.ts
 * @remarks
 * Data handled: invented household figures; no real data.
 * Access: none - pure functions plus Z3 run in this process.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { init } from "z3-solver";
import { apiEnv, testParams } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { compile, proveResult, SmtUnsupported } from "../server/rules/smt.js";
import { RuleSet } from "../server/rules/ruleset.js";
import { RuleError, type Facts } from "../server/rules/types.js";
import { FactsNeeded, solve, stopSolver } from "../server/rules/solve.js";
import { evaluate } from "../server/rules/evaluate.js";
import { calc, decide, EngineMismatch } from "../server/domain/calc.js";
import { loadStateConfig } from "../server/config.js";

const TARGETS = [
  "snap.l1",
  "snap.l9",
  "snap.gross_fail",
  "snap.net_fail",
  "snap.eligible",
  "snap.allotment",
];
const OK = 200;
const HOUSEHOLDS = 60;
/** Added to a value to make it wrong: $1 in cents for the allotment, and for a rule amount. */
const NUDGE = 100;

// A small fixed generator (the classic C library constants), so a failure repeats.
const SEED = 12345;
const MULTIPLIER = 1103515245;
const INCREMENT = 12345;
const MASK_31_BITS = 0x7fffffff;
let seed = SEED;
const rnd = (n: number) => {
  seed = (seed * MULTIPLIER + INCREMENT) & MASK_31_BITS;
  return seed % n;
};
/** True about once in `n` draws. */
const oneIn = (n: number) => rnd(n) === 0;

// Upper bounds for the invented household; money is in cents per month.
const MAX_MEMBERS = 8;
const MAX_EARNED = 400_000;
const MAX_UNEARNED = 150_000;
const MAX_MEDICAL = 80_000;
const MAX_DEPCARE = 40_000;
const MAX_CHILD_SUPPORT = 30_000;
const MAX_RENT = 200_000;
const MAX_UTILITIES = 40_000;
// How often each optional fact is present or absent: about one draw in this many.
const ELDERLY_ODDS = 4;
const NO_EARNED_ODDS = 4;
const NO_UNEARNED_ODDS = 3;
const MEDICAL_ODDS = 3;
const DEPCARE_ODDS = 4;
const CHILD_SUPPORT_ODDS = 5;
const HOMELESS_ODDS = 10;
const INITIAL_MONTH_ODDS = 6;

const household = (): Facts => ({
  hh: 1 + rnd(MAX_MEMBERS),
  ed: oneIn(ELDERLY_ODDS),
  cat: false,
  earned: oneIn(NO_EARNED_ODDS) ? 0 : rnd(MAX_EARNED),
  unearned: oneIn(NO_UNEARNED_ODDS) ? 0 : rnd(MAX_UNEARNED),
  medical: oneIn(MEDICAL_ODDS) ? rnd(MAX_MEDICAL) : 0,
  depcare: oneIn(DEPCARE_ODDS) ? rnd(MAX_DEPCARE) : 0,
  child: oneIn(CHILD_SUPPORT_ODDS) ? rnd(MAX_CHILD_SUPPORT) : 0,
  rent: rnd(MAX_RENT),
  util: rnd(MAX_UTILITIES),
  homeless: oneIn(HOMELESS_ODDS),
  homeless_actual: false,
  initial: oneIn(INITIAL_MONTH_ODDS),
});

const z3 = await init();
// Z3 runs on WebAssembly worker threads; ending them lets the test process exit.
after(async () => {
  await stopSolver();
  (
    z3.em as { PThread: { terminateAllThreads(): void } }
  ).PThread.terminateAllThreads();
});
/** The deployment setting the server passes to Z3, read from the demo State's configuration. */
const TIMEOUT_MS = loadStateConfig("demo").solverTimeoutMs;
/** The rule context the server builds, with the solver time limit. */
const decidingCtx = () => ({ ...testParams(), solverTimeoutMs: TIMEOUT_MS });

/** Checks each script with its own solver, one at a time (Z3's async calls are not thread-safe), and returns the answers in order. */
async function check(scripts: string[]): Promise<string[]> {
  const ctx = z3.Context("main");
  return scripts.reduce(
    async (done, script) => {
      const answers = await done;
      const solver = new ctx.Solver();
      solver.fromString(script);
      return [...answers, await solver.check()];
    },
    Promise.resolve([] as string[]),
  );
}

// The allotment line the script asserts. Matches "(= r_snap_allotment 23400)"; rejects "(= r_snap_l1 23400)".
// Tester: https://regex101.com/?regex=%5C(%3D%20r_snap_allotment%20%5Cd%2B%5C)&testString=(%3D%20r_snap_allotment%2023400)
const ALLOTMENT_LINE = /\(= r_snap_allotment \d+\)/;
// A SHA-256 hash in lower-case hex. Matches 64 characters of 0-9a-f; rejects "ABC123" and any other length.
// Tester: https://regex101.com/?regex=%5E%5B0-9a-f%5D%7B64%7D%24
const SHA256_HEX = /^[0-9a-f]{64}$/;

test("Z3 decides 60 households: each value equals the steps, and no other value fits", async () => {
  const ctx = decidingCtx();
  const homes = Array.from({ length: HOUSEHOLDS }, () => household());
  const decided = await Promise.all(
    homes.map((f) =>
      decide(ctx, (c) => calc(f as unknown as Parameters<typeof calc>[0], c)),
    ),
  );
  assert.equal(decided.length, HOUSEHOLDS);
  decided.forEach((d) => assert.ok(d.proofs.length > 0));
  const direct = await Promise.all(
    homes.map((f) =>
      solve(ctx.rules, f, ctx.scope, TARGETS, { timeoutMs: TIMEOUT_MS }),
    ),
  );
  homes.forEach((f, i) =>
    assert.deepEqual(
      direct[i].values,
      Object.fromEntries(
        TARGETS.map((t) => [
          t,
          evaluate(ctx.rules, f, ctx.scope, TARGETS).values[t],
        ]),
      ),
    ),
  );
});

test("a case with facts left out gets no answer, and every missing fact is listed", async () => {
  const ctx = decidingCtx();
  const { earned: _e, rent: _r, util: _u, ...rest } = household();
  await assert.rejects(
    solve(ctx.rules, rest, ctx.scope, TARGETS, { timeoutMs: TIMEOUT_MS }),
    (e: unknown) =>
      e instanceof FactsNeeded &&
      JSON.stringify(e.facts) === JSON.stringify(["earned", "rent", "util"]),
  );
});

test("a denial for gross income names the gross income rules and the income facts", async () => {
  const ctx = decidingCtx();
  const f = {
    ...household(),
    hh: 1,
    ed: false,
    cat: false,
    earned: MAX_EARNED * 2,
  };
  const z = await solve(
    ctx.rules,
    f,
    ctx.scope,
    ["snap.eligible", "snap.ineligible_reason"],
    {
      timeoutMs: TIMEOUT_MS,
      explain: ["snap.eligible"],
    },
  );
  assert.equal(z.values["snap.eligible"], false);
  assert.equal(
    z.values["snap.ineligible_reason"],
    evaluate(ctx.rules, f, ctx.scope, ["snap.ineligible_reason"]).values[
      "snap.ineligible_reason"
    ],
  );
  const why = z.because["snap.eligible"];
  assert.ok(why.rules.includes("snap.gross_fail"));
  assert.ok(why.facts.includes("earned"));
});

test("when Z3 and the steps disagree, the case stops", async () => {
  const ctx = decidingCtx();
  const f = household();
  const right = evaluate(ctx.rules, f, ctx.scope, ["snap.allotment"]).values[
    "snap.allotment"
  ] as number;
  await assert.rejects(
    decide(ctx, (c) => {
      c.record!.push({
        facts: f,
        targets: ["snap.allotment"],
        values: { "snap.allotment": right + NUDGE },
      });
    }),
    (e: unknown) =>
      e instanceof EngineMismatch && e.ruleId === "snap.allotment",
  );
});

test("every expression rule compiles for Z3 in every jurisdiction, except one named rule", () => {
  const { rules, scope } = testParams();
  const all = rules.all();
  const ids = [...new Set(all.filter((r) => r.expr).map((r) => r.id))];
  const places = [...new Set(all.map((r) => r.jurisdiction))];
  const refused = new Set(
    places.flatMap((j) =>
      ids.flatMap((id) => {
        try {
          compile(rules, {}, { ...scope, jurisdiction: j }, [id]);
          return [];
        } catch (e) {
          if (e instanceof RuleError && e.code === "no_rule") return [];
          if (e instanceof SmtUnsupported) return [e.ruleId];
          throw e;
        }
      }),
    ),
  );
  // qc.liability.amount_cents multiplies decimals with no rounding step, so its result is not whole cents (.handoff/backlog.md, 2026-10-31).
  assert.deepEqual([...refused], ["qc.liability.amount_cents"]);
});

test("the solver confirms the engine on 60 households, and rejects a wrong allotment", async () => {
  const ctx = testParams();
  const proofs = Array.from({ length: HOUSEHOLDS }, () =>
    proveResult(ctx.rules, household(), ctx.scope, TARGETS),
  );
  assert.deepEqual(
    [...new Set(await check(proofs.map((p) => p.smt)))],
    ["unsat"],
  );
  const eligible = proofs.find(
    (p) => (p.claimed["snap.allotment"] as number) > 0,
  )!;
  const wrong = eligible.smt.replace(
    ALLOTMENT_LINE,
    `(= r_snap_allotment ${(eligible.claimed["snap.allotment"] as number) + NUDGE})`,
  );
  assert.notEqual(wrong, eligible.smt);
  assert.deepEqual(await check([wrong]), ["sat"]);
});

test("the solver confirms the engine for households of 17, 18 and 25, where line 32 turns into the flat figure", async () => {
  const ctx = testParams();
  const sizes = [17, 18, 25];
  const proofs = sizes.map((hh) =>
    proveResult(ctx.rules, { ...household(), hh }, ctx.scope, [
      ...TARGETS,
      "snap.l32",
    ]),
  );
  assert.deepEqual(
    [...new Set(await check(proofs.map((p) => p.smt)))],
    ["unsat"],
  );
  assert.deepEqual(
    proofs.map((p) => p.claimed["snap.l32"]),
    [(1841 + 9 * 225) * 100, 3887 * 100, 3887 * 100],
  );
});

test("the rule set hash changes when a rule changes", () => {
  const ctx = testParams();
  const f = household();
  const a = proveResult(ctx.rules, f, ctx.scope, TARGETS);
  const rec = ctx.rules.resolve("snap.param.gross_addl", ctx.scope).rule;
  const changed = new RuleSet(ctx.rules.all().filter((rule) => rule !== rec));
  changed.add({
    ...rec,
    value: (rec.value as number) + NUDGE,
    effective: { from: ctx.scope.rulesInForceOn },
  });
  const b = proveResult(changed, f, ctx.scope, TARGETS);
  assert.notEqual(a.ruleSetHash, b.ruleSetHash);
  assert.equal(
    proveResult(ctx.rules, f, ctx.scope, TARGETS).ruleSetHash,
    a.ruleSetHash,
  );
});

test("a reviewer gets a proof script for a case through the API, and the solver confirms it", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const rev = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const mine = (await e.call(rev, "GET", "/api/cases")).json as {
    id: string;
  }[];
  const r = await e.call(
    rev,
    "GET",
    `/api/cases/${mine[0].id}/proof?side=reviewer`,
  );
  assert.equal(r.status, OK);
  const proof = r.json as { ruleSetHash: string; smt: string };
  assert.match(proof.ruleSetHash, SHA256_HEX);
  assert.deepEqual(await check([proof.smt]), ["unsat"]);
  const state = await e.call(
    rev,
    "GET",
    `/api/cases/${mine[0].id}/proof?side=state`,
  );
  assert.deepEqual(await check([(state.json as { smt: string }).smt]), [
    "unsat",
  ]);
});

test("Real comparisons and equality handle Int beside Real, Real beside Real, and missing Real facts", async () => {
  const ctx = decidingCtx();
  const base = ctx.rules.resolve("snap.gross_fail", ctx.scope).rule;
  const makeRule = (id: string, expr: NonNullable<typeof base.expr>) => ({
    ...base,
    id,
    unit: "bool" as const,
    expr,
    inputs: undefined,
  });
  const ops = ["eq", "ne", "lt", "le", "gt", "ge"] as const;
  const rules = new RuleSet([
    ...ctx.rules.all(),
    ...ops.flatMap((op) => [
      makeRule(`test.real.${op}.int_real`, {
        op,
        args: [{ fact: "n" }, { fact: "r" }],
      }),
      makeRule(`test.real.${op}.real_real`, {
        op,
        args: [{ fact: "r" }, 6.5],
      }),
      makeRule(`test.real.${op}.missing_real`, {
        op,
        args: [{ fact: "missing_n" }, 6.5],
      }),
    ]),
  ]);
  for (const op of ops) {
    const missing = compile(rules, {}, ctx.scope, [
      `test.real.${op}.missing_real`,
    ]);
    assert.deepEqual(missing.missing, ["missing_n"], `${op} missing Real fact`);
  }
  const cases: Facts[] = [
    { n: 6, r: 6.0 },
    { n: 6, r: 6.5 },
    { n: 7, r: 6.5 },
    { n: 6, r: 5.5 },
  ];
  const targets = ops.flatMap((op) => [
    `test.real.${op}.int_real`,
    `test.real.${op}.real_real`,
  ]);
  for (const f of cases) {
    const z = await solve(rules, f, ctx.scope, targets, {
      timeoutMs: TIMEOUT_MS,
    });
    const ev = evaluate(rules, f, ctx.scope, targets).values;
    assert.deepEqual(z.values, ev, JSON.stringify(f));
  }
});

test("equality refuses a boolean compared with an integer or a real", () => {
  const ctx = testParams();
  const base = ctx.rules.resolve("snap.gross_fail", ctx.scope).rule;
  const rules = new RuleSet([
    ...ctx.rules.all(),
    {
      ...base,
      id: "test.eq.bool_int",
      unit: "bool",
      expr: { op: "eq", args: [true, 1] },
      inputs: undefined,
    },
    {
      ...base,
      id: "test.eq.bool_real",
      unit: "bool",
      expr: { op: "eq", args: [true, 1.5] },
      inputs: undefined,
    },
    {
      ...base,
      id: "test.ne.real_bool",
      unit: "bool",
      expr: { op: "ne", args: [1.5, false] },
      inputs: undefined,
    },
  ]);
  for (const id of [
    "test.eq.bool_int",
    "test.eq.bool_real",
    "test.ne.real_bool",
  ])
    assert.throws(
      () => compile(rules, {}, ctx.scope, [id]),
      (e: unknown) =>
        e instanceof SmtUnsupported &&
        e.message.includes("compares a number with a true/false value"),
      id,
    );
});
