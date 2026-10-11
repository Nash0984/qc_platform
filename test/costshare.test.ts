import { test } from 'node:test';
import assert from 'node:assert/strict';
import { costShare } from '../src/domain/costshare.js';
import { TIERS } from './support.js';

test('cost share tiers: boundaries fall in the higher tier at 6, 8 and 10', () => {
  const t = (per: number) => costShare(per, 1_000_000, TIERS).sharePct;
  assert.equal(t(0), 0); assert.equal(t(5.99), 0);
  assert.equal(t(6), 5); assert.equal(t(7.99), 5);
  assert.equal(t(8), 10); assert.equal(t(9.99), 10);
  assert.equal(t(10), 15); assert.equal(t(10.62), 15); assert.equal(t(25), 15);
});
test('cost share dollars are the tier percentage of benefit costs, not a per-point penalty', () => {
  assert.equal(costShare(7.5, 150_000_000, TIERS).stateCost, 7_500_000);
  // The earlier prototype formula (rate - 6)/100 x issuance would give 2,250,000 here, which the statute does not produce.
  assert.notEqual(costShare(7.5, 150_000_000, TIERS).stateCost, 2_250_000);
  assert.equal(costShare(5, 150_000_000, TIERS).stateCost, 0);
});
test('cost share rejects bad input', () => {
  assert.throws(() => costShare(-1, 10, TIERS), RangeError);
  assert.throws(() => costShare(NaN, 10, TIERS), RangeError);
  assert.throws(() => costShare(5, -10, TIERS), RangeError);
});
