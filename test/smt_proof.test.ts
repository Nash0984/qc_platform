// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the proof script for a SNAP result: 60 invented households each give a script that the Z3 solver answers `unsat` (the engine's result follows from the rules and facts); a script with a wrong allotment is answered `sat`; the rule set hash changes when a rule changes. Z3 runs inside the test process through the npm `z3-solver` package (WebAssembly).
 * @module smt_proof.test
 * @see X-10.3
 * @remarks
 * Data handled: invented household figures; no real data.
 * Access: none - pure functions plus Z3 run in this process.
 */
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {init} from 'z3-solver';
import {apiEnv, testParams} from './support.js';
import {proveResult} from '../server/rules/smt.js';
import {RuleSet} from '../server/rules/ruleset.js';
import type {Facts} from '../server/rules/types.js';

const TARGETS = [
  'snap.l1',
  'snap.l9',
  'snap.gross_fail',
  'snap.net_fail',
  'snap.eligible',
  'snap.allotment',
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
after(() => z3.em.PThread.terminateAllThreads());

/** Checks each script with its own solver, one at a time (Z3's async calls are not thread-safe), and returns the answers in order. */
async function solve(scripts: string[]): Promise<string[]> {
  const ctx = z3.Context('main');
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

test('the solver confirms the engine on 60 households, and rejects a wrong allotment', async () => {
  const ctx = testParams();
  const proofs = Array.from({length: HOUSEHOLDS}, () =>
    proveResult(ctx.rules, household(), ctx.scope, TARGETS),
  );
  assert.deepEqual(
    [...new Set(await solve(proofs.map(p => p.smt)))],
    ['unsat'],
  );
  const eligible = proofs.find(
    p => (p.claimed['snap.allotment'] as number) > 0,
  )!;
  const wrong = eligible.smt.replace(
    ALLOTMENT_LINE,
    `(= r_snap_allotment ${(eligible.claimed['snap.allotment'] as number) + NUDGE})`,
  );
  assert.notEqual(wrong, eligible.smt);
  assert.deepEqual(await solve([wrong]), ['sat']);
});

test('the solver confirms the engine for households of 17, 18 and 25, where line 32 turns into the flat figure', async () => {
  const ctx = testParams();
  const sizes = [17, 18, 25];
  const proofs = sizes.map(hh =>
    proveResult(ctx.rules, {...household(), hh}, ctx.scope, [
      ...TARGETS,
      'snap.l32',
    ]),
  );
  assert.deepEqual(
    [...new Set(await solve(proofs.map(p => p.smt)))],
    ['unsat'],
  );
  assert.deepEqual(
    proofs.map(p => p.claimed['snap.l32']),
    [(1841 + 9 * 225) * 100, 3887 * 100, 3887 * 100],
  );
});

test('the rule set hash changes when a rule changes', () => {
  const ctx = testParams();
  const f = household();
  const a = proveResult(ctx.rules, f, ctx.scope, TARGETS);
  const rec = ctx.rules.resolve('snap.param.gross_addl', ctx.scope).rule;
  const changed = new RuleSet(ctx.rules.all());
  changed.add({
    ...rec,
    value: (rec.value as number) + NUDGE,
    effective: {from: ctx.scope.rulesInForceOn},
  });
  const b = proveResult(changed, f, ctx.scope, TARGETS);
  assert.notEqual(a.ruleSetHash, b.ruleSetHash);
  assert.equal(
    proveResult(ctx.rules, f, ctx.scope, TARGETS).ruleSetHash,
    a.ruleSetHash,
  );
});

test('a reviewer gets a proof script for a case through the API, and the solver confirms it', async () => {
  const e = await apiEnv();
  const rev = await e.signin('reviewer1@demo.example');
  const mine = (await e.call(rev, 'GET', '/api/cases')).json as {
    id: string;
  }[];
  const r = await e.call(
    rev,
    'GET',
    `/api/cases/${mine[0]!.id}/proof?side=reviewer`,
  );
  assert.equal(r.status, OK);
  assert.match(r.json.ruleSetHash, SHA256_HEX);
  assert.deepEqual(await solve([r.json.smt]), ['unsat']);
  const state = await e.call(
    rev,
    'GET',
    `/api/cases/${mine[0]!.id}/proof?side=state`,
  );
  assert.deepEqual(await solve([state.json.smt]), ['unsat']);
});
