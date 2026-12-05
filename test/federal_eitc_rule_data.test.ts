// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that the compiled federal EITC rules keep each tax year's source version, cent units, income cutoffs and investment cap.
 * @module federal_eitc_rule_data.test
 * @remarks
 * Data handled: synthetic income figures only; no personal data.
 * Access: none - pure computation over checked-in rule files.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {evaluate} from '../server/rules/evaluate.js';
import {
  JurisdictionTree,
  readJurisdictionFile,
} from '../server/rules/jurisdictions.js';
import {RuleSet} from '../server/rules/ruleset.js';
import {readRuleFiles} from '../server/rules/store.js';

const rules = readRuleFiles().map(({rule}) => rule);
const eitcRules = rules.filter(rule => rule.program === 'EITC');
const ruleSet = new RuleSet(
  rules,
  new JurisdictionTree(readJurisdictionFile()),
);

function parameterValue(
  id: string,
  scope: {jurisdiction: string; rulesInForceOn: string},
) {
  return evaluate(ruleSet, {}, scope, [id]).values[id];
}

test('federal EITC tables preserve tax-year-specific source versions and cent units', () => {
  assert.equal(eitcRules.length, 25);
  for (const year of [2023, 2024, 2025, 2026, 2027]) {
    const records = eitcRules.filter(
      rule => rule.origin?.sourceTaxYear === year,
    );
    assert.equal(records.length, 5, `tax year ${year}`);
    for (const record of records) {
      assert.deepEqual(record.effective, {
        from: `${year}-01-01`,
        to: `${year}-12-31`,
      });
      assert.equal(record.origin?.effectiveDateBasis, 'source_tax_year');
      if (year === 2027) {
        // Rev. Proc. 2026-35 values wait for a person's sign-off, so they are not tier 0 and name no verifier.
        assert.equal(record.source.tier, 2);
        assert.equal(record.source.verifiedBy, undefined);
        assert.match(record.source.url ?? '', /rp-26-35\.pdf$/);
      } else {
        assert.equal(record.source.tier, 0);
        assert.ok(record.source.governing?.some(source => source.readOnline));
      }
    }
  }
});

test('2027 EITC values are the Revenue Procedure 2026-35 section 3.06 figures', () => {
  const scope = {jurisdiction: 'US', rulesInForceOn: '2027-06-01'};
  assert.equal(
    parameterValue('federal.eitc.investment_income_limit', scope),
    1_260_000,
  );
  assert.deepEqual(parameterValue('federal.eitc.agi_limit.nonjoint', scope), {
    0: 2_016_400,
    1: 5_327_700,
    2: 6_051_900,
    3: 6_500_200,
  });
  assert.deepEqual(parameterValue('federal.eitc.agi_limit.joint', scope), {
    0: 2_768_400,
    1: 6_078_700,
    2: 6_802_900,
    3: 7_251_200,
  });
});

test('2025 EITC values are not mixed with the 2026 income or investment limits', () => {
  const scope = {jurisdiction: 'US', rulesInForceOn: '2025-06-01'};
  const evaluateScreen = (
    adjustedGrossIncomeCents: number,
    investmentIncomeCents: number,
    marriedFilingJointly: boolean,
  ) =>
    evaluate(
      ruleSet,
      {
        adjustedGrossIncomeCents,
        investmentIncomeCents,
        qualifyingChildrenCount: 3,
        marriedFilingJointly,
      },
      scope,
      ['federal.eitc.income_and_investment_screen'],
    ).values['federal.eitc.income_and_investment_screen'];
  assert.equal(evaluateScreen(6_155_499, 1_195_000, false), true);
  assert.equal(
    evaluateScreen(6_297_400, 1_195_000, false),
    false,
    'the 2026 nonjoint limit must not apply to tax year 2025',
  );
  assert.equal(evaluateScreen(6_867_499, 1_195_000, true), true);
  assert.deepEqual(parameterValue('federal.eitc.maximum_credit', scope), {
    '0': 64_900,
    '1': 432_800,
    '2': 715_200,
    '3': 804_600,
  });
  assert.equal(
    parameterValue('federal.eitc.investment_income_limit', scope),
    1_195_000,
  );
});

test('the 2026 EITC screen uses the 2026 joint limit and investment cap', () => {
  const scope = {jurisdiction: 'US', rulesInForceOn: '2026-06-01'};
  const evaluateScreen = (
    adjustedGrossIncomeCents: number,
    investmentIncomeCents: number,
  ) =>
    evaluate(
      ruleSet,
      {
        adjustedGrossIncomeCents,
        investmentIncomeCents,
        qualifyingChildrenCount: 3,
        marriedFilingJointly: true,
      },
      scope,
      ['federal.eitc.income_and_investment_screen'],
    ).values['federal.eitc.income_and_investment_screen'];
  assert.equal(evaluateScreen(7_024_399, 1_220_000), true);
  assert.deepEqual(parameterValue('federal.eitc.maximum_credit', scope), {
    '0': 66_400,
    '1': 442_700,
    '2': 731_600,
    '3': 823_100,
  });
  assert.equal(
    parameterValue('federal.eitc.investment_income_limit', scope),
    1_220_000,
  );
  assert.equal(
    evaluate(
      ruleSet,
      {
        adjustedGrossIncomeCents: 6_297_399,
        investmentIncomeCents: 1_220_000,
        qualifyingChildrenCount: 3,
        marriedFilingJointly: false,
      },
      scope,
      ['federal.eitc.income_and_investment_screen'],
    ).values['federal.eitc.income_and_investment_screen'],
    true,
  );
  assert.equal(
    evaluate(
      ruleSet,
      {
        adjustedGrossIncomeCents: 6_297_399,
        investmentIncomeCents: 1_220_001,
        qualifyingChildrenCount: 3,
        marriedFilingJointly: false,
      },
      scope,
      ['federal.eitc.income_and_investment_screen'],
    ).values['federal.eitc.income_and_investment_screen'],
    false,
  );
  assert.equal(evaluateScreen(7_024_401, 1_220_000), false);
});

test('every annual EITC branch excludes its AGI cutoff but includes the investment cap', () => {
  for (const year of [2023, 2024, 2025, 2026, 2027]) {
    const scope = {jurisdiction: 'US', rulesInForceOn: `${year}-06-01`};
    const cap = parameterValue(
      'federal.eitc.investment_income_limit',
      scope,
    ) as number;
    for (const joint of [false, true]) {
      const limits = parameterValue(
        `federal.eitc.agi_limit.${joint ? 'joint' : 'nonjoint'}`,
        scope,
      ) as Record<string, number>;
      for (const children of [0, 1, 2, 3, 4]) {
        const cutoff = limits[String(Math.min(children, 3))];
        const check = (income: number, investment: number) =>
          evaluate(
            ruleSet,
            {
              adjustedGrossIncomeCents: income,
              investmentIncomeCents: investment,
              qualifyingChildrenCount: children,
              marriedFilingJointly: joint,
            },
            scope,
            ['federal.eitc.income_and_investment_screen'],
          ).values['federal.eitc.income_and_investment_screen'];
        const label = `${year}, joint=${joint}, children=${children}`;
        assert.equal(check(cutoff - 1, cap), true, `${label}: below cutoff`);
        assert.equal(check(cutoff, cap), false, `${label}: at cutoff`);
        assert.equal(check(cutoff + 1, cap), false, `${label}: above cutoff`);
        assert.equal(check(cutoff - 1, cap - 1), true, `${label}: below cap`);
        assert.equal(check(cutoff - 1, cap + 1), false, `${label}: above cap`);
      }
    }
  }
});
