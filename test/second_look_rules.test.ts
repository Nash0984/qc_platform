// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests for the rule-list loader's hardening: file size and type limits, digest checks, strict CSV and number reading, and that a list with nothing for a household band reads as unavailable.
 * @module second_look_rules.test
 * @see docs/SECOND_LOOK_DESIGN.md; settings/screening/giannella-snap-qc/MANIFEST.json
 * @remarks
 * Data handled: synthetic rule lists written to a temp directory; no real data.
 * Access: none - pure computation.
 */
import {after, test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {
  loadRuleList,
  loadDeliveredList,
  parseCsv,
  parseRule,
  strataOf,
  secondLookCase,
  RuleListError,
  LIMITS,
} from '../server/domain/second_look_rules.js';
import type {FeatureSet} from '../server/domain/second_look_features.js';
import {FEATURE_NAMES} from '../server/domain/second_look_features.js';

const DIR = 'settings/screening/giannella-snap-qc';
const HEAD =
  'rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state';
const row = (
  rank: number,
  hh: string,
  rule = 'children_i >= 1',
  role = 'core',
  extra = '0.6,0.5,100,10',
) => `${rank},${role},"${rule}",${hh},national,${extra}`;
const sha = (b: string | Buffer) =>
  createHash('sha256').update(b).digest('hex');
const folders: string[] = [];
after(() => folders.forEach(d => rmSync(d, {recursive: true, force: true})));
const file = (text: string | Buffer) => {
  const d = mkdtempSync(join(tmpdir(), 'sr-'));
  folders.push(d);
  const f = join(d, 'l.csv');
  writeFileSync(f, text);
  return {f, d};
};
const full = [HEAD, row(1, '1'), row(2, '2-3'), row(3, '4+')].join('\n') + '\n';
const load = (t: string, opts?: {requireEveryBand?: boolean}) => {
  const {f} = file(t);
  return loadRuleList(f, sha(t), opts);
};
const feats = (
  o: Record<string, {ok: true; value: number} | {ok: false; needs: string[]}>,
): FeatureSet =>
  Object.fromEntries(
    FEATURE_NAMES.map(n => [n, o[n] ?? {ok: false, needs: ['x.' + n]}]),
  ) as FeatureSet;
const v = (value: number) => ({ok: true as const, value});

test('the four delivered lists load through the manifest with the upstream counts', () => {
  const want: Record<string, number> = {
    'blended_delivery_Delaware_2022_2024_budget05.csv': 65,
    'blended_delivery_Delaware_2022_2024_budget10.csv': 153,
    'national_delivery_Delaware_2022_2024_budget05.csv': 107,
    'national_delivery_Delaware_2022_2024_budget10.csv': 214,
  };
  for (const [name, n] of Object.entries(want))
    assert.equal(loadDeliveredList(DIR, name).rules.length, n, name);
});

test('a file not in the manifest, or named with a path, is refused', () => {
  assert.throws(() => loadDeliveredList(DIR, 'nope.csv'), RuleListError);
  assert.throws(
    () => loadDeliveredList(DIR, '../MANIFEST.json'),
    RuleListError,
  );
  assert.throws(() => loadDeliveredList(DIR, '__proto__'), RuleListError);
  assert.throws(() => loadDeliveredList(DIR, 'constructor'), RuleListError);
});

test('a changed byte, a wrong digest, or an uppercase digest of the right bytes', () => {
  const {f} = file(full);
  assert.throws(() => loadRuleList(f, sha(full + ' ')), /manifest digest/);
  assert.throws(() => loadRuleList(f, ''), RuleListError);
  assert.throws(() => loadRuleList(f, 'zz'), RuleListError);
  assert.equal(loadRuleList(f, sha(full).toUpperCase()).rules.length, 3);
});

test('the digest error names neither the full path nor the real digest', () => {
  const {f} = file(full);
  try {
    loadRuleList(f, sha('x'));
    assert.fail('should throw');
  } catch (e) {
    const m = (e as Error).message;
    assert.ok(
      !m.includes(sha(full)) && !m.includes(sha('x')) && !m.includes('/sr-'),
    );
  }
});

test('size and type limits: too large a file, a directory, a missing file', () => {
  const big = Buffer.alloc(LIMITS.fileBytes + 1, 'a');
  const {f, d} = file(big);
  assert.throws(() => loadRuleList(f, sha(big)), /too large/);
  assert.throws(() => loadRuleList(d, sha('x')), RuleListError);
  assert.throws(() => loadRuleList(join(d, 'missing.csv'), sha('x')));
});

test('limits on rows, columns, field length and conditions', () => {
  assert.throws(
    () =>
      load(
        [
          HEAD,
          ...Array.from({length: LIMITS.rows + 1}, (_, i) => row(i + 1, '1')),
        ].join('\n'),
      ),
    /too many rows/,
  );
  assert.throws(
    () =>
      parseCsv(
        Array.from({length: LIMITS.columns + 1}, (_, i) => 'c' + i).join(','),
      ),
    /too many columns/,
  );
  assert.throws(
    () => parseCsv('a,' + 'x'.repeat(LIMITS.fieldChars + 1)),
    /too long/,
  );
  assert.throws(
    () => parseCsv('a,"' + 'x'.repeat(LIMITS.fieldChars + 1) + '"'),
    /too long/,
  );
  assert.throws(
    () =>
      parseRule(
        Array.from({length: LIMITS.conditions + 1}, () => 'married >= 1').join(
          ' & ',
        ),
      ),
    RuleListError,
  );
  assert.equal(
    parseRule(
      Array.from({length: LIMITS.conditions}, () => 'married >= 1').join(' & '),
    ).length,
    LIMITS.conditions,
  );
  assert.throws(() => parseRule('&'.repeat(5_000_000)), RuleListError);
});

test('strict CSV: stray or trailing quotes, repeated header, BOM, invalid UTF-8', () => {
  assert.throws(() => parseCsv('ab"c,d'), /quote inside/);
  assert.throws(() => parseCsv('"a"b,c'), /after a closing quote/);
  assert.throws(() => parseCsv('"never closed'), /unterminated/);
  assert.throws(
    () => load(full.replace('hh,pool', 'hh,hh')),
    /repeated column|missing column/,
  );
  assert.equal(load('\ufeff' + full).rules.length, 3);
  assert.throws(
    () =>
      load(
        HEAD +
          '\n1,core,"married >= 1",1,national,0.6,0.5,100,10\n'.replace(
            '1,core',
            '1,co\u0000re',
          ),
      ),
    RuleListError,
  );
  const bad = Buffer.concat([Buffer.from(full), Buffer.from([0xff, 0xfe])]);
  const {f} = file(bad);
  assert.throws(() => loadRuleList(f, sha(bad)), /UTF-8/);
});

test('numbers are plain and in range: no hex, exponent, padding, or out-of-range precision', () => {
  for (const bad of ['0x10', '1e3', ' 5', '+5', '.5', 'NaN', 'Infinity', ''])
    assert.throws(
      () =>
        load(
          [
            HEAD,
            row(1, '1').replace(/,10$/, ',' + bad),
            row(2, '2-3'),
            row(3, '4+'),
          ].join('\n'),
        ),
      RuleListError,
      `n_flagged_state ${JSON.stringify(bad)}`,
    );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, '1', 'children_i >= 1', 'core', '7,0.5,100,10'),
          row(2, '2-3'),
          row(3, '4+'),
        ].join('\n'),
      ),
    /between 0 and 1/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, '1', 'children_i >= 1', 'core', '0.4,0.5,100,10'),
          row(2, '2-3'),
          row(3, '4+'),
        ].join('\n'),
      ),
    /lower bound/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, '1', 'children_i >= 1', 'core', '0.6,0.5,-1,10'),
          row(2, '2-3'),
          row(3, '4+'),
        ].join('\n'),
      ),
    /negative/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(1, '1', 'children_i >= 1', 'core', '0.6,0.5,100,2.5'),
          row(2, '2-3'),
          row(3, '4+'),
        ].join('\n'),
      ),
    /whole number/,
  );
  assert.throws(
    () =>
      load(
        [
          HEAD,
          row(Number.MAX_SAFE_INTEGER + 2, '1'),
          row(2, '2-3'),
          row(3, '4+'),
        ].join('\n'),
      ),
    /whole number/,
  );
  assert.throws(
    () => load([HEAD, row(1, '1'), row(1, '2-3'), row(3, '4+')].join('\n')),
    /repeated/,
  );
  assert.throws(() => parseRule('married >= 0x10'), RuleListError);
  assert.throws(() => parseRule('married >= 1e3'), RuleListError);
  assert.equal(
    Object.is(parseRule('married >= -0')[0].value, 0),
    true,
    'negative zero is normalised',
  );
});

test('a list with no core rule in a household band is refused as delivered, and unavailable as a fixture', () => {
  const one = [HEAD, row(1, '1')].join('\n');
  assert.throws(() => load(one), /no core rule/);
  assert.throws(() => load(HEAD + '\n'), /no core rule/);
  const l = load(one, {requireEveryBand: false});
  assert.deepEqual(
    secondLookCase(l, feats({HH_size_n: v(5), children_i: v(1)})),
    {status: 'unavailable', reason: 'no_rules_for_band', needs: []},
  );
  assert.deepEqual(
    secondLookCase(
      load(HEAD + '\n', {requireEveryBand: false}),
      feats({HH_size_n: v(1)}),
    ),
    {status: 'unavailable', reason: 'no_rules_for_band', needs: []},
  );
});

test('no roles active is an error, not a clean result', () => {
  assert.throws(
    () =>
      secondLookCase(load(full), feats({HH_size_n: v(1), children_i: v(1)}), {
        roles: [],
      }),
    RuleListError,
  );
});

test('the bad household size cannot be sorted into a band', () => {
  for (const hh of [0, -1, 1.5, NaN, Infinity])
    assert.throws(() => strataOf(hh), RuleListError, String(hh));
  assert.deepEqual([1, 2, 3, 4, 30].map(strataOf), [
    '1',
    '2-3',
    '2-3',
    '4+',
    '4+',
  ]);
});

test('a rule with an unknown input and no false condition makes the case unavailable and names the input; a false condition settles it', () => {
  const l = load(
    [
      HEAD,
      row(1, '1', 'children_i >= 1 & married >= 1'),
      row(2, '2-3'),
      row(3, '4+'),
    ].join('\n'),
  );
  const base = {HH_size_n: v(1)};
  assert.deepEqual(secondLookCase(l, feats({...base, children_i: v(1)})), {
    status: 'unavailable',
    reason: 'rule_inputs_unavailable',
    needs: ['x.married'],
  });
  assert.deepEqual(secondLookCase(l, feats({...base, children_i: v(0)})), {
    status: 'not_flagged',
  });
  assert.deepEqual(
    secondLookCase(l, feats({...base, children_i: v(1), married: v(1)})),
    {status: 'flagged', firedRanks: [1], topRank: 1},
  );
});

test('an unknown with an empty needs list still reads as unavailable', () => {
  const l = load(full);
  const f = feats({HH_size_n: v(1), children_i: {ok: false, needs: []}});
  assert.equal(secondLookCase(l, f).status, 'unavailable');
});

test('hostile feature names in a list are refused, not looked up', () => {
  for (const name of ['__proto__', 'constructor', 'toString', 'hasOwnProperty'])
    assert.throws(() => parseRule(`${name} >= 1`), /unknown feature/);
});
