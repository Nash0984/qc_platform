// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Golden-case tests for the FNS-380 computation (lines 1-34) using FY2027 parameters; expected values are worked by hand, not produced by calc().
 * @module calc.test
 * @see 7 CFR 273.9; 7 CFR 273.10; Handbook 310 s.1151, 1157; USDA FNS FY2027 COLA memo (eff. 2026-10-01)
 * @remarks
 * Data handled: synthetic test data only (invented household income and expenses).
 * Access: none - pure computation.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {calc, variance, testParams, type Inputs} from './support.js';

const P = testParams();
const B: Inputs = {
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
};
const run = (o: Partial<Inputs>) => calc({...B, ...o}, P);

test('FY2027 benefit tables are in force for an October 2026 sample month and name their source (tier 0: checked against the FNS source)', () => {
  const dollars = (id: string) => P.rules.resolve(id, P.scope).rule;
  for (const id of [
    'snap.param.shelter_cap',
    'snap.param.min_benefit',
    'snap.param.homeless_ded',
    'snap.param.std_ded',
    'snap.param.tfp',
    'snap.param.tfp_addl',
    'snap.param.gross_limit',
    'snap.param.gross_addl',
    'snap.param.net_limit',
    'snap.param.net_addl',
  ]) {
    assert.equal(dollars(id).source.tier, 0, id);
    assert.ok(dollars(id).source.citation, id);
  }
  assert.equal(dollars('snap.param.shelter_cap').value, 76900);
  assert.equal(
    (dollars('snap.param.tfp').value as Record<string, number>)['1'],
    30600,
  );
  assert.equal(dollars('snap.param.min_benefit').value, 2500);
});

test('a sample month before October 2026 reads the FY2026 tables (each case uses the rules in force for its sample month)', () => {
  const old = testParams('2026-04');
  assert.equal(
    old.rules.resolve('snap.param.shelter_cap', old.scope).rule.value,
    74400,
  );
  assert.equal(calc(B, old).allot, 298);
  assert.equal(calc(B, P).allot, 306);
});

test('FY2027: sizes 9 to 17 add $225 a person and a household of 18 or more gets the flat $3,887 (FNA COLA page, 18+ row)', () => {
  const allot = (hh: number, params = P) => calc({...B, hh}, params).allot;
  assert.equal(allot(8), 1841);
  assert.equal(allot(9), 1841 + 225);
  assert.equal(allot(17), 1841 + 9 * 225);
  assert.equal(allot(18), 3887);
  assert.equal(allot(25), 3887);
  assert.equal(allot(40), 3887);
});

test('FY2026 has no flat figure for 18 or more, so each added member still adds $218 (FNS FY2026 table)', () => {
  const old = testParams('2026-05');
  const allot = (hh: number) => calc({...B, hh}, old).allot;
  assert.equal(allot(8), 1789);
  assert.equal(allot(17), 1789 + 9 * 218);
  assert.equal(allot(18), 1789 + 10 * 218);
  assert.equal(allot(25), 1789 + 17 * 218);
});

const golden = JSON.parse(
  readFileSync(new URL('./data/golden-calc.json', import.meta.url), 'utf8'),
).cases as {
  name: string;
  inputs: Partial<Inputs>;
  eligible: boolean;
  allotment: number;
}[];
for (const g of golden)
  test(`golden: ${g.name}`, () => {
    const r = run(g.inputs);
    assert.equal(r.elig, g.eligible);
    assert.equal(r.allot, g.allotment);
  });

test('gross income test: at the limit passes, one dollar over fails (non-categorical, non-elderly)', () => {
  assert.equal(run({earned: 1729}).grossFail, false);
  const r = run({earned: 1730});
  assert.equal(r.grossFail, true);
  assert.equal(r.elig, false);
});
test('gross test is waived for categorical and elderly/disabled households', () => {
  assert.equal(run({earned: 1730, cat: true}).grossFail, false);
  assert.equal(run({unearned: 1730, ed: true}).grossFail, false);
});
test('net income test: at the limit passes, one dollar over fails', () => {
  assert.equal(run({hh: 2, unearned: 2021}).netFail, false);
  const r = run({hh: 2, unearned: 2022});
  assert.equal(r.netFail, true);
  assert.equal(r.elig, false);
});
test('3+ person household whose allotment computes to $0 is ineligible; no minimum benefit', () => {
  const r = run({hh: 3, unearned: 2900});
  assert.equal(r.elig, false);
  assert.equal(r.allot, 0);
});
test('households above 8 use the per-person increments', () => {
  assert.equal(run({hh: 9}).L[32], 1841 + 225);
  assert.equal(run({hh: 9}).L[10], 6037 + 616);
});

test('tolerance: a variance equal to the threshold is not an error; $1 more is (FNS: counts only when strictly greater than $59)', () => {
  const ew: Inputs = {...B, unearned: 500};
  const find = (amt: number) => {
    for (let u = 500; u < 1400; u++) {
      const sq = {...B, unearned: u};
      const v = variance(ew, sq, P);
      if (v.amt === amt && v.a.elig && v.b.elig) return v;
    }
    throw new Error('no case');
  };
  assert.equal(P.thresh, 59);
  const at = find(59);
  assert.equal(at.over, false);
  const above = find(60);
  assert.equal(above.over, true);
});
test('30% net-income rounding: both state options (round up, or round the allotment down) give the same allotment', () => {
  for (const u of [0, 333, 777, 1001, 1203]) {
    const r = run({unearned: u});
    const net = r.L[30];
    const optionUp = 306 - Math.ceil(0.3 * net - 1e-9);
    const optionDown = Math.floor(306 - 0.3 * net + 1e-9);
    assert.equal(optionUp, optionDown, `net ${net}`);
  }
});

test('initial month: no minimum benefit, and an allotment under $10 is not issued (7 CFR 273.10(e)(2)(ii)(B)-(C))', () => {
  // Amounts here are whole dollars, as in the golden cases. Find, by search, a 3-person case whose allotment is $1 to $9.
  let u3: number | undefined;
  for (let x = 0; x <= 4000 && u3 === undefined; x++) {
    const r = run({hh: 3, cat: true, unearned: x});
    if (r.elig && r.allot >= 1 && r.allot <= 9) u3 = x;
  }
  assert.ok(
    u3 !== undefined,
    'a categorically eligible 3-person case with an allotment of $1 to $9 exists',
  );
  assert.ok(run({hh: 3, cat: true, unearned: u3!}).allot >= 1);
  assert.equal(run({hh: 3, cat: true, unearned: u3!, initial: true}).allot, 0);
  // 1-2 person households: the minimum benefit ($25) outside an initial month; in an initial month the formula result decides, and under $10 gives nothing
  const low = run({hh: 2, unearned: 2021}); // formula gives $20 (see the golden case above)
  assert.equal(low.allot, 25);
  assert.equal(run({hh: 2, unearned: 2021, initial: true}).allot, 20);
  // 1-person household: find a case where the formula gives $1 to $9
  let u1: number | undefined;
  for (let x = 0; x <= 2000 && u1 === undefined; x++) {
    const r = run({cat: true, unearned: x, initial: true});
    if (r.elig && r.L[34] === 0 && run({cat: true, unearned: x}).allot === 25)
      u1 = x;
  }
  assert.ok(
    u1 !== undefined,
    'a 1-person case exists where the minimum applies outside an initial month and nothing is issued inside one',
  );
  // an allotment of $10 or more is unchanged in an initial month
  assert.equal(run({initial: true}).allot, run({}).allot);
});

test('state option: net income rounded to the nearest dollar, half up (7 CFR 273.10(e)(1)(ii)(A)); cents kept otherwise', async () => {
  const {RuleSet} = await import('../server/rules/ruleset.js');
  const opt = P.rules.resolve('snap.opt.round_income_to_dollar', P.scope).rule;
  assert.equal(opt.value, false);
  const rules = new RuleSet(P.rules.all());
  rules.add({
    ...opt,
    jurisdiction: 'AZ',
    authority: 'option',
    value: true,
  });
  const on = {...P, rules, scope: {...P.scope, jurisdiction: 'AZ'}};
  // Net = unearned - standard deduction. Standard deduction for 1p is $217, so 900.49 -> 683.49 (rounds down) and 900.50 -> 683.50 (rounds up).
  for (const [u, want] of [
    [900.49, 683],
    [900.5, 684],
    [900, 683],
  ] as const) {
    assert.equal(calc({...B, unearned: u}, on).L[30], want, `unearned ${u}`);
    assert.ok(
      Math.abs(run({unearned: u}).L[30] - (u - 217)) < 1e-9,
      `cents kept for unearned ${u}`,
    );
  }
});

test('QC tolerance history from the FNA table: FY2015 $38, FY2020 $37, FY2021 $39, FY2022 $48, FY2023 $54, FY2024 $56, FY2025 $57', () => {
  const at = (d: string) =>
    P.rules.resolve('snap.param.tolerance', {...P.scope, rulesInForceOn: d})
      .rule.value;
  assert.equal(at('2015-01-15'), 3800);
  assert.equal(at('2020-01-15'), 3700);
  assert.equal(at('2021-01-15'), 3900);
  assert.equal(at('2022-01-15'), 4800);
  assert.equal(at('2023-01-15'), 5400);
  assert.equal(at('2024-01-15'), 5600);
  assert.equal(at('2025-01-15'), 5700);
});
