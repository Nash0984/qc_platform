import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calc, variance, testParams, type Inputs } from './support.js';

/**
 * Golden cases for the FNS-380 computation (lines 1-34), FY2027 parameters (USDA FNS COLA memo, eff. 2026-10-01).
 * Expected values were worked by hand from the rules (7 CFR 273.9-273.10; Handbook 310 s.1151, 1157), NOT produced by calc().
 */
const P = testParams();
const B: Inputs = { hh: 1, ed: false, cat: false, earned: 0, unearned: 0, medical: 0, depcare: 0, child: 0, rent: 0, util: 0, homeless: false };
const run = (o: Partial<Inputs>) => calc({ ...B, ...o }, P);

test('FY2027 benefit tables are in force for an October 2026 sample month and cite a primary source', () => {
  const dollars = (id: string) => P.rules.resolve(id, P.scope).rule;
  for (const id of ['snap.param.shelter_cap', 'snap.param.min_benefit', 'snap.param.homeless_ded', 'snap.param.std_ded', 'snap.param.tfp', 'snap.param.tfp_addl', 'snap.param.gross_limit', 'snap.param.gross_addl', 'snap.param.net_limit', 'snap.param.net_addl'])
    assert.equal(dollars(id).source.tier, 0, id);
  assert.equal(dollars('snap.param.shelter_cap').value, 76900); assert.equal((dollars('snap.param.tfp').value as any)['1'], 30600); assert.equal(dollars('snap.param.min_benefit').value, 2500);
});

test('a sample month before October 2026 reads the FY2026 tables (each case uses the rules in force for its sample month)', () => {
  const old = testParams('2026-04');
  assert.equal(old.rules.resolve('snap.param.shelter_cap', old.scope).rule.value, 74400);
  assert.equal(calc(B, old).allot, 298);
  assert.equal(calc(B, P).allot, 306);
});

const golden: [string, Partial<Inputs>, boolean, number][] = [
  ['1p, no income: maximum allotment', {}, true, 306],
  // 1000 earned: -200 (20%) -217 std = 583; shelter 750 - 291.50 = 458.50; net 124.50; 30% = 37.35 -> 38; 306-38
  ['1p earned 1000, rent 600 + util 150', { earned: 1000, rent: 600, util: 150 }, true, 268],
  // 900 - 217 = 683; 30% = 204.9 -> 205; 562-205
  ['2p unearned 900', { hh: 2, unearned: 900 }, true, 357],
  // 2000 - 400 - 217 = 1383; 900 - 691.50 = 208.50; net 1174.50; 30% = 352.35 -> 353; 808-353
  ['3p earned 2000, rent 900', { hh: 3, earned: 2000, rent: 900 }, true, 455],
  // 1500 - 300 - 217 = 983; excess 2000-491.50 = 1508.50 capped 769; net 214; 64.2 -> 65; 306-65
  ['shelter cap applies to a non-elderly household', { earned: 1500, rent: 2000 }, true, 241],
  // 1000 - 217 = 783; excess 1800-391.50 = 1408.50 uncapped; net 0
  ['no shelter cap for an elderly/disabled household', { ed: true, unearned: 1000, rent: 1800 }, true, 306],
  // medical 135 - 35 = 100; 1000 - 217 - 100 = 683; 205; 306-205
  ['elderly medical deduction above $35', { ed: true, unearned: 1000, medical: 135 }, true, 101],
  // 7 CFR 273.9(d)(6)(i): 800 - 217 = 583; minus homeless deduction 205.66 = 377.34 (subtracted from net income, no excess-shelter test); 30% = 113.2 -> 114; 306-114
  ['homeless standard deduction is subtracted from net income', { unearned: 800, homeless: true }, true, 192],
  // a household receiving the homeless deduction cannot also have rent counted under the excess shelter deduction
  ['homeless household: rent is not also counted as excess shelter', { unearned: 800, homeless: true, rent: 400 }, true, 192],
  // 2p net exactly at limit 1804: 2021-217; 30% = 541.2 -> 542; 562-542 = 20 -> minimum benefit 25
  ['minimum benefit for 1-2 person household', { hh: 2, unearned: 2021 }, true, 25],
];
for (const [name, o, elig, allot] of golden)
  test(`golden: ${name}`, () => { const r = run(o); assert.equal(r.elig, elig); assert.equal(r.allot, allot); });

test('gross income test: at the limit passes, one dollar over fails (non-categorical, non-elderly)', () => {
  assert.equal(run({ earned: 1729 }).grossFail, false);
  const r = run({ earned: 1730 }); assert.equal(r.grossFail, true); assert.equal(r.elig, false);
});
test('gross test is waived for categorical and elderly/disabled households', () => {
  assert.equal(run({ earned: 1730, cat: true }).grossFail, false);
  assert.equal(run({ unearned: 1730, ed: true }).grossFail, false);
});
test('net income test: at the limit passes, one dollar over fails', () => {
  assert.equal(run({ hh: 2, unearned: 2021 }).netFail, false);
  const r = run({ hh: 2, unearned: 2022 }); assert.equal(r.netFail, true); assert.equal(r.elig, false);
});
test('3+ person household whose allotment computes to $0 is ineligible; no minimum benefit', () => {
  const r = run({ hh: 3, unearned: 2900 }); assert.equal(r.elig, false); assert.equal(r.allot, 0);
});
test('households above 8 use the per-person increments', () => {
  assert.equal(run({ hh: 9 }).L[32], 1841 + 225);
  assert.equal(run({ hh: 9 }).L[10], 6037 + 616);
});

test('tolerance: a variance equal to the threshold is not an error; $1 more is (FNS: counts only when strictly greater than $58)', () => {
  const ew: Inputs = { ...B, unearned: 500 };
  const find = (amt: number) => { for (let u = 500; u < 1400; u++) { const sq = { ...B, unearned: u }; const v = variance(ew, sq, P); if (v.amt === amt && v.a.elig && v.b.elig) return v; } throw new Error('no case'); };
  assert.equal(P.thresh, 58);
  const at = find(58); assert.equal(at.over, false);
  const above = find(59); assert.equal(above.over, true);
});
test('30% net-income rounding: both state options (round up, or round the allotment down) give the same allotment', () => {
  for (const u of [0, 333, 777, 1001, 1203]) {
    const r = run({ unearned: u }); const net = r.L[30];
    const optionUp = 306 - Math.ceil(0.3 * net - 1e-9);
    const optionDown = Math.floor(306 - 0.3 * net + 1e-9);
    assert.equal(optionUp, optionDown, `net ${net}`);
  }
});
