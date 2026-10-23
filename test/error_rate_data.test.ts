// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the shipped jurisdiction and national payment error rate data files: 53 jurisdictions per year, over plus under within rounding of the rate, national splits, every storedSource naming a manifest document, and the over, under and rate values of every FY2022 to FY2025 row matching the stored FNS or FNA table (values only; a swap between two jurisdictions other than Pennsylvania is not caught).
 * @module error_rate_data.test
 * @see settings/data/snap-state-error-rates.json; settings/data/snap-national-error-rates.json
 * @remarks
 * Data handled: none (published aggregate rates).
 * Access: none - reads files under settings/ only.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {documentText, loadSourceManifest} from '../server/rules/sources.js';

type Row = {
  fiscalYear: string;
  jurisdiction: string;
  overpaymentPct: number;
  underpaymentPct: number;
  paymentErrorRatePct: number;
};
const states: {
  rows: Row[];
  source: {storedSource?: string};
  sourcesByYear: Record<string, {storedSource?: string}>;
} = JSON.parse(
  readFileSync('settings/data/snap-state-error-rates.json', 'utf8'),
);
const national: {
  rows: {
    fiscalYear: string;
    paymentErrorRatePct: number | null;
    overpaymentPct?: number | null;
    underpaymentPct?: number | null;
    storedSource?: string;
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

const manifest = new Map(loadSourceManifest().map(d => [d.id, d]));
const triple = (o: number, u: number, p: number) =>
  [o, u, p].map(n => n.toFixed(2)).join(' ');

test('every storedSource in the rate files names a document in settings/sources/manifest.json', () => {
  const ids = [
    ...national.rows.map(r => r.storedSource),
    states.source.storedSource,
    ...Object.values(states.sourcesByYear).map(s => s.storedSource),
  ].filter((id): id is string => id !== undefined);
  assert.ok(
    ids.length >= 7,
    'national FY2022 to FY2025 and three state sources',
  );
  for (const id of ids) assert.ok(manifest.has(id), id);
});

test('each stored rate table holds the same 53 jurisdiction rows and United States row as the data files', () => {
  for (const [fy, src] of Object.entries(states.sourcesByYear)) {
    const text = documentText(manifest.get(src.storedSource!)!);
    // A table row is a name, then over, under and rate with two decimals each.
    const inDoc = [
      ...text.matchAll(/([a-z][a-z .]+?) (\d+\.\d\d) (\d+\.\d\d) (\d+\.\d\d)/g),
    ].map(m => ({name: m[1].trim(), values: `${m[2]} ${m[3]} ${m[4]}`}));
    const nation = inDoc.filter(r => r.name.endsWith('united states'));
    assert.equal(nation.length, 1, `${fy} United States row`);
    const n = national.rows.find(r => r.fiscalYear === fy)!;
    assert.equal(
      nation[0].values,
      triple(n.overpaymentPct!, n.underpaymentPct!, n.paymentErrorRatePct!),
      `${fy} national`,
    );
    const docRows = inDoc
      .filter(r => !r.name.endsWith('united states'))
      .map(r => r.values)
      .sort();
    const dataRows = states.rows
      .filter(r => r.fiscalYear === fy)
      .map(r =>
        triple(r.overpaymentPct, r.underpaymentPct, r.paymentErrorRatePct),
      )
      .sort();
    assert.deepEqual(dataRows, docRows, fy);
  }
});

test('Pennsylvania FY2024 and FY2025 match the named rows of the stored tables', () => {
  for (const fy of ['FY2024', 'FY2025']) {
    const r = states.rows.find(
      x => x.fiscalYear === fy && x.jurisdiction === 'PA',
    )!;
    const text = documentText(
      manifest.get(states.sourcesByYear[fy].storedSource!)!,
    );
    assert.ok(
      text.includes(
        `pennsylvania ${triple(r.overpaymentPct, r.underpaymentPct, r.paymentErrorRatePct)}`,
      ),
      fy,
    );
  }
});

test('FY2022 and FY2023 rows match Table 2 of the stored FNS annual report for FY2023', () => {
  const whole = documentText(manifest.get(states.source.storedSource!)!);
  // The report holds other tables with six columns, so read from the Table 2 title to the U.S. average row.
  const start = whole.indexOf(
    'table 2: official dollar error rates, fy2022 vs. fy2023',
  );
  assert.ok(start >= 0, 'Table 2 title');
  const end = whole.indexOf('u.s. average', start);
  assert.ok(end > start, 'U.S. average row');
  const text = whole.slice(start, end + 80);
  // Table 2 rows: a name, then over, under and rate, each for FY2022 then FY2023.
  const inDoc = [
    ...text.matchAll(
      /([a-z][a-z .]+?) (\d+\.\d\d) (\d+\.\d\d) (\d+\.\d\d) (\d+\.\d\d) (\d+\.\d\d) (\d+\.\d\d)/g,
    ),
  ].map(m => ({
    name: m[1].trim(),
    FY2022: `${m[2]} ${m[4]} ${m[6]}`,
    FY2023: `${m[3]} ${m[5]} ${m[7]}`,
  }));
  assert.equal(inDoc.length, 54, '53 jurisdictions and the U.S. average');
  for (const fy of ['FY2022', 'FY2023'] as const) {
    const nation = inDoc.filter(r => r.name.endsWith('u.s. average'));
    assert.equal(nation.length, 1, `${fy} U.S. average row`);
    const n = national.rows.find(r => r.fiscalYear === fy)!;
    assert.equal(
      n.storedSource,
      states.source.storedSource,
      `${fy} national source`,
    );
    assert.equal(
      nation[0][fy],
      triple(n.overpaymentPct!, n.underpaymentPct!, n.paymentErrorRatePct!),
      `${fy} national`,
    );
    const docRows = inDoc
      .filter(r => !r.name.endsWith('u.s. average'))
      .map(r => r[fy])
      .sort();
    const dataRows = states.rows
      .filter(r => r.fiscalYear === fy)
      .map(r =>
        triple(r.overpaymentPct, r.underpaymentPct, r.paymentErrorRatePct),
      )
      .sort();
    assert.deepEqual(dataRows, docRows, fy);
  }
});
