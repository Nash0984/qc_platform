// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Sanity tests on the shipped state and national payment error rate data files: 53 jurisdictions per year, over plus under within rounding of the rate, and national splits.
 * @module error_rate_data.test
 * @see settings/data/snap-state-error-rates.json; settings/data/snap-national-error-rates.json
 * @remarks
 * Data handled: none (published aggregate rates).
 * Access: none - pure computation.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

type Row = {
  fiscalYear: string;
  jurisdiction: string;
  overpaymentPct: number;
  underpaymentPct: number;
  paymentErrorRatePct: number;
};
const states: {rows: Row[]} = JSON.parse(
  readFileSync('settings/data/snap-state-error-rates.json', 'utf8'),
);
const national: {
  rows: {
    fiscalYear: string;
    paymentErrorRatePct: number | null;
    overpaymentPct?: number | null;
    underpaymentPct?: number | null;
  }[];
} = JSON.parse(
  readFileSync('settings/data/snap-national-error-rates.json', 'utf8'),
);

test('each year has the 53 QC jurisdictions', () => {
  for (const fy of ['FY2022', 'FY2023', 'FY2024', 'FY2025']) {
    const set = new Set(
      states.rows.filter(r => r.fiscalYear === fy).map(r => r.jurisdiction),
    );
    assert.equal(set.size, 53, fy);
  }
});

test('overpayment plus underpayment is within rounding of the error rate', () => {
  for (const r of states.rows) {
    assert.ok(
      Math.abs(r.overpaymentPct + r.underpaymentPct - r.paymentErrorRatePct) <=
        0.021,
      `${r.fiscalYear} ${r.jurisdiction}`,
    );
  }
});

test('national rows with a split add up; FY2020 and FY2021 carry no rate', () => {
  for (const r of national.rows) {
    if (
      r.overpaymentPct !== null &&
      r.overpaymentPct !== undefined &&
      r.underpaymentPct !== null &&
      r.underpaymentPct !== undefined &&
      r.paymentErrorRatePct !== null &&
      r.paymentErrorRatePct !== undefined
    ) {
      assert.ok(
        Math.abs(
          r.overpaymentPct + r.underpaymentPct - r.paymentErrorRatePct,
        ) <= 0.021,
        r.fiscalYear,
      );
    }
  }
  for (const fy of ['FY2020', 'FY2021'])
    assert.equal(
      national.rows.find(r => r.fiscalYear === fy)?.paymentErrorRatePct,
      null,
    );
});
