// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the proof script for a SNAP result: 60 invented households each give a script that the Z3 solver answers `unsat` (the engine's result follows from the rules and facts); a script with a wrong allotment is answered `sat`; the rule set hash changes when a rule changes. Skips when Python with Z3 is not installed.
 * @module smtProof.test
 * @see X-10.3
 * @remarks
 * Data handled: invented household figures; no real data.
 * Access: none - pure functions plus a local Python process.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv, testParams } from "./support.js";
import { proveResult } from "../src/rules/smt.js";
import { RuleSet } from "../src/rules/ruleset.js";

const hasZ3 = spawnSync("python3", ["-I", "-c", "import z3"]).status === 0;
const TARGETS = [
  "snap.l1",
  "snap.l9",
  "snap.gross_fail",
  "snap.net_fail",
  "snap.eligible",
  "snap.allotment",
];
// A small fixed generator, so a failure repeats.
let seed = 12345;
const rnd = (n: number) => {
  seed = (seed * 1103515245 + 12345) & 0x7fffffff;
  return seed % n;
};
const household = () => ({
  hh: 1 + rnd(8),
  ed: rnd(4) === 0,
  cat: false,
  earned: rnd(4) === 0 ? 0 : rnd(400000),
  unearned: rnd(3) === 0 ? 0 : rnd(150000),
  medical: rnd(3) === 0 ? rnd(80000) : 0,
  depcare: rnd(4) === 0 ? rnd(40000) : 0,
  child: rnd(5) === 0 ? rnd(30000) : 0,
  rent: rnd(200000),
  util: rnd(40000),
  homeless: rnd(10) === 0,
  homeless_actual: false,
  initial: rnd(6) === 0,
});

/** Runs each script in one Z3 process and returns the answers in order. */
function solve(scripts: string[]): string[] {
  const dir = mkdtempSync(join(tmpdir(), "smt-"));
  const files = scripts.map((s, i) => {
    const f = join(dir, `p${i}.smt2`);
    writeFileSync(f, s);
    return f;
  });
  const py =
    "import sys, z3\nfor f in sys.argv[1:]:\n    s = z3.Solver(); s.from_file(f); print(s.check())";
  const r = spawnSync("python3", ["-I", "-c", py, ...files], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim().split("\n");
}

test(
  "the solver confirms the engine on 60 households, and rejects a wrong allotment",
  { skip: !hasZ3 && "Python with z3-solver is not installed" },
  () => {
    const ctx = testParams();
    const proofs = Array.from({ length: 60 }, () =>
      proveResult(ctx.rules, household() as any, ctx.scope, TARGETS),
    );
    assert.deepEqual([...new Set(solve(proofs.map((p) => p.smt)))], ["unsat"]);
    const eligible = proofs.find(
      (p) => (p.claimed["snap.allotment"] as number) > 0,
    )!;
    const wrong = eligible.smt.replace(
      /\(= r_snap_allotment \d+\)/,
      `(= r_snap_allotment ${(eligible.claimed["snap.allotment"] as number) + 100})`,
    );
    assert.notEqual(wrong, eligible.smt);
    assert.deepEqual(solve([wrong]), ["sat"]);
  },
);

test("the rule set hash changes when a rule changes", () => {
  const ctx = testParams();
  const f = household() as any;
  const a = proveResult(ctx.rules, f, ctx.scope, TARGETS);
  const rec = ctx.rules.resolve("snap.param.gross_addl", ctx.scope).rule;
  const changed = new RuleSet(ctx.rules.all());
  changed.add({
    ...rec,
    value: (rec.value as number) + 100,
    effective: { from: ctx.scope.rulesInForceOn },
  });
  const b = proveResult(changed, f, ctx.scope, TARGETS);
  assert.notEqual(a.ruleSetHash, b.ruleSetHash);
  assert.equal(
    proveResult(ctx.rules, f, ctx.scope, TARGETS).ruleSetHash,
    a.ruleSetHash,
  );
});

test(
  "a reviewer gets a proof script for a case through the API, and the solver confirms it",
  { skip: !hasZ3 && "Python with z3-solver is not installed" },
  async () => {
    const e = await apiEnv();
    const rev = await e.signin("reviewer1@demo.example");
    const mine = (await e.call(rev, "GET", "/api/cases")).json as {
      id: string;
    }[];
    const r = await e.call(
      rev,
      "GET",
      `/api/cases/${mine[0]!.id}/proof?side=reviewer`,
    );
    assert.equal(r.status, 200);
    assert.match(r.json.ruleSetHash, /^[0-9a-f]{64}$/);
    assert.deepEqual(solve([r.json.smt]), ["unsat"]);
    const state = await e.call(
      rev,
      "GET",
      `/api/cases/${mine[0]!.id}/proof?side=state`,
    );
    assert.deepEqual(solve([state.json.smt]), ["unsat"]);
  },
);
