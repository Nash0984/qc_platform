// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests source-bound federal corrections, exclusions, fiscal boundaries and solver replay.
 * @module captured_federal_resolutions.test
 * @remarks
 * Data handled: public statutes and fabricated, confirmed test facts only.
 * Access: isolated computation; authenticated installation is tested separately.
 */
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {jawnarchAllZ3Axioms} from '../server/rules/jawnarch_all_z3.js';
import {jawnarchPolicyPackage} from '../server/rules/jawnarch_policy_package.js';
import {resolveCapturedRules} from '../server/rules/captured_rule_resolutions.js';
import {
  calculateProgramRules,
  type ProgramRuleFacts,
} from '../server/domain/case_eligibility.js';
import {executeCapturedAxioms} from '../server/rules/captured_axioms.js';
import {RuleSet} from '../server/rules/ruleset.js';
import type {RuleRecord} from '../server/rules/types.js';
import {stopSolver} from '../server/rules/solve.js';
import {ProposedRuleSchema} from '../server/domain/rule_changes.js';
import {ruleKey} from '../server/rules/store.js';
import {evaluate} from '../server/rules/evaluate.js';
import type {Facts} from '../server/rules/types.js';

after(stopSolver);
const pkg = jawnarchPolicyPackage();
const workId = 'fr_fed_medicaid_work_req_4001';
const exclusionId = 'fr_fed_medicaid_work_req_exemption_4001';
const adminId = 'fr_fed_snap_state_cost_sharing_hr1';
const abawdId = 'fr_fed_abawd_3month_limit';
const internetId = 'fr_fed_snap_sua_internet_exclusion_10104';
const benefitCostId = 'snap.validation.state_benefit_cost_share';
const section8PaymentId = 'fr_fed_section8_payment_standard';
const wicRiskId = 'fr_fed_wic_nutritional_risk';
const wicCategoryId = 'fr_fed_wic_participant_category';
const federalCorrectionIds = new Set([
  workId,
  exclusionId,
  adminId,
  abawdId,
  internetId,
  benefitCostId,
  section8PaymentId,
  wicRiskId,
  wicCategoryId,
]);
const resolvedCorrectionIds = new Set([
  ...federalCorrectionIds,
  'fr_az_snap_resource_waived_bbce',
  'fr_ca_snap_resource_waived_bbce',
  'fr_chi_citykey_universal_eligibility',
  'fr_co_snap_resource_waived_bbce',
  'fr_ct_snap_resource_waived_bbce',
  'fr_de_snap_resource_waived_bbce',
  'fr_ia_snap_resource_waived_bbce',
  'fr_ma_snap_resource_waived_bbce',
  'fr_mn_snap_resource_waived_bbce',
  'fr_nj_snap_resource_waived_bbce',
  'fr_nv_snap_resource_waived_bbce',
  'fr_ny_snap_bbce_tier_a_200fpl',
  'fr_ny_snap_bbce_tier_b_150fpl',
  'fr_ny_snap_bbce_tier_c_130fpl',
  'fr_ny_snap_resource_waived_bbce',
  'fr_nyc_snap_bbce_flat_200fpl',
  'fr_nyc_snap_resource_waived_bbce',
  'fr_or_snap_resource_waived_bbce',
  'fr_tax_eitc_agi_ceiling',
  'fr_tax_savers_credit_agi_ceiling',
  'fr_wa_snap_resource_waived_bbce',
  'fr_wi_snap_resource_waived_bbce',
]);
const corrected = pkg.rules.filter(
  rule =>
    resolvedCorrectionIds.has(rule.id) &&
    rule.source.verifiedBy?.startsWith('Replit Agent'),
);
const federalCorrected = pkg.rules.filter(
  rule =>
    federalCorrectionIds.has(rule.id) &&
    rule.source.verifiedBy?.startsWith('Replit Agent'),
);
const set = new RuleSet(corrected);
const scope = {jurisdiction: 'US', rulesInForceOn: '2027-01-01'};
const excluded = corrected.find(rule => rule.id === exclusionId)!;
const exclusionNames = excluded.inputs!.map(name => name.slice(5));

test('identical captured rules merge registry and workbook provenance once', () => {
  const captured = jawnarchAllZ3Axioms().rules.filter(
    source =>
      source.proposal.available &&
      source.ruleId === 'fr_chi_citykey_universal_eligibility',
  );
  const packaged = pkg.rules.filter(
    rule => rule.id === 'fr_chi_citykey_universal_eligibility',
  );

  assert.equal(captured.length, 2);
  assert.equal(packaged.length, 1);
  assert.deepEqual(
    [
      ...new Set(
        packaged[0].origin?.sourceRecordCopies?.map(copy => copy.family),
      ),
    ].sort(),
    ['registry_z3', 'workbook_z3'],
  );
});

const medicaidFacts: Facts = {
  ...Object.fromEntries(exclusionNames.map(name => [name, false])),
  medicaidStateRequirementInForce: true,
  medicaidCoveredEnrollmentGroup: true,
  medicaidMandatoryDeemedCompliance: false,
  medicaidStateHardshipDeemedCompliance: false,
  medicaidQualifyingCombinedHours: 0,
  medicaidEducationAtLeastHalfTime: false,
  medicaidMonthlyEarningsCents: 0,
  medicaidSeasonalWorker: false,
  medicaidPriorSixMonthAverageEarningsCents: 0,
};

function confirmedFacts(facts: Facts): ProgramRuleFacts {
  return Object.fromEntries(
    Object.entries(facts).map(([name, value]) => {
      assert.ok(typeof value === 'boolean' || typeof value === 'number');
      return [
        name,
        {
          value,
          unit:
            typeof value === 'boolean'
              ? 'confirmed boolean'
              : 'source-defined count or whole cents',
        },
      ];
    }),
  );
}

async function check(
  program: string,
  id: string,
  facts: Facts,
  date = scope.rulesInForceOn,
) {
  const calculation = await calculateProgramRules(
    {
      rules: set,
      scope: {...scope, rulesInForceOn: date},
      solverTimeoutMs: 2000,
    },
    program,
    confirmedFacts(facts),
  );
  assert.equal(calculation.result.elig, undefined);
  return calculation.result.sourceAxioms.find(check => check.ruleId === id);
}

test('nine corrected executable records preserve all sixteen source versions without duplicate installation identities', () => {
  assert.equal(federalCorrected.length, 9);
  const correctedKeys = new Set(federalCorrected.map(ruleKey));
  const captures = jawnarchAllZ3Axioms().rules.filter(
    source =>
      source.proposal.available &&
      correctedKeys.has(ruleKey(source.proposal.record)),
  );
  assert.equal(captures.length, 16);
  for (const rule of federalCorrected) {
    assert.equal(rule.status, 'active');
    assert.equal(
      rule.changedBy,
      undefined,
      'source comparison is not a human approval',
    );
    assert.doesNotThrow(() => ProposedRuleSchema.parse(rule));
    assert.ok(rule.origin?.sourceRecordJson);
    const original = JSON.parse(rule.origin.sourceRecordJson) as {
      effectiveDate: unknown;
      sourcePayload?: {full_source_snippet?: unknown};
      statutoryCitation?: unknown;
    };
    assert.equal(
      original.effectiveDate,
      null,
      'the captured source is not rewritten',
    );
    if (typeof original.sourcePayload?.full_source_snippet === 'string')
      assert.ok(original.sourcePayload.full_source_snippet.length > 0);
    assert.ok(rule.origin.sourceOccurrences?.length);
    assert.notEqual(original.statutoryCitation, undefined);
    const captured = captures.find(
      source => source.sourceRecordJson === rule.origin!.sourceRecordJson,
    );
    assert.ok(captured, 'the exact captured record remains in the package');
    assert.notEqual(rule.origin.versionSha256, captured.versionSha256);
  }
  assert.equal(new Set(pkg.rules.map(ruleKey)).size, pkg.rules.length);
});

test('Section 8 payment checks use total tenant payment and the lower statutory amount', async () => {
  const rule = corrected.find(item => item.id === section8PaymentId)!;
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  assert.ok(
    rule.source.governing?.some(
      source => source.citation === '24 CFR 982.505(a), (b), and (c)(1)-(2)',
    ),
  );
  assert.deepEqual(rule.inputs, [
    'fact:section8ReportedHousingAssistancePaymentCents',
    'fact:section8FamilyPaymentStandardCents',
    'fact:section8TotalTenantPaymentCents',
    'fact:section8GrossRentCents',
  ]);
  assert.equal(rule.effective.from, '2024-06-06');
  const cases = [
    [
      {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      true,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 90000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 150000,
      },
      true,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 70001,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      false,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 0,
        section8FamilyPaymentStandardCents: 0,
        section8TotalTenantPaymentCents: 0,
        section8GrossRentCents: 0,
      },
      true,
    ],
  ] as const;
  for (const [facts, expected] of cases) {
    const result = await check('Section 8', section8PaymentId, facts);
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, expected);
    assert.ok(result.proof?.scriptSha256);
  }
  assert.equal(
    (
      await check('Section 8', section8PaymentId, {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8GrossRentCents: 100000,
      })
    )?.missingFacts?.includes('section8TotalTenantPaymentCents'),
    true,
  );
  assert.equal(
    await check(
      'Section 8',
      section8PaymentId,
      {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      '2024-06-05',
    ),
    undefined,
  );
});

test('WIC category facts follow the defined categories without deciding other eligibility criteria', async () => {
  const rule = corrected.find(item => item.id === wicCategoryId)!;
  assert.equal(rule.effective.from, '2026-12-07');
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  const facts: Facts = {
    wicPregnantWoman: false,
    wicPostpartumWoman: false,
    wicBreastfeedingWoman: false,
    wicInfant: false,
    wicChild: false,
  };
  for (const category of Object.keys(facts)) {
    const result = await check('WIC', wicCategoryId, {
      ...facts,
      [category]: true,
    });
    assert.equal(result?.status, 'verified', category);
    assert.equal(result.result, true, category);
    assert.ok(result.proof?.scriptSha256, category);
  }
  const notInCategory = await check('WIC', wicCategoryId, facts);
  assert.equal(notInCategory?.status, 'verified');
  assert.equal(notInCategory.result, false);
  assert.ok(notInCategory.proof?.scriptSha256);
  const missing = {...facts};
  delete missing.wicChild;
  const missingResult = await check('WIC', wicCategoryId, missing);
  assert.equal(missingResult?.status, 'facts_missing');
  assert.ok(missingResult.missingFacts?.includes('wicChild'));
  assert.equal(
    await check('WIC', wicCategoryId, facts, '2026-12-06'),
    undefined,
  );
});

test('WIC nutritional risk honors the CPA finding and the 60-day presumptive exception', async () => {
  const rule = corrected.find(item => item.id === wicRiskId)!;
  assert.equal(rule.effective.from, '2026-12-07');
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  const base = {
    wicNutritionalRiskDocumentedByCompetentProfessionalAuthority: false,
    wicPregnantWoman: true,
    wicIncomeEligible: true,
    wicPresumptiveCertificationDays: 0,
  };
  const cases: [Partial<typeof base>, boolean][] = [
    [
      {wicNutritionalRiskDocumentedByCompetentProfessionalAuthority: true},
      true,
    ],
    [{wicPresumptiveCertificationDays: 0}, true],
    [{wicPresumptiveCertificationDays: 60}, true],
    [{wicPresumptiveCertificationDays: 61}, false],
    [{wicPresumptiveCertificationDays: -1}, false],
    [{wicPregnantWoman: false}, false],
    [{wicIncomeEligible: false}, false],
  ];
  for (const [changes, expected] of cases) {
    const result = await check('WIC', wicRiskId, {...base, ...changes});
    assert.equal(result?.status, 'verified', JSON.stringify(changes));
    assert.equal(result.result, expected, JSON.stringify(changes));
    assert.ok(result.proof?.scriptSha256);
  }
  const missing = {...base};
  delete (missing as Partial<typeof base>)
    .wicNutritionalRiskDocumentedByCompetentProfessionalAuthority;
  assert.equal(
    (await check('WIC', wicRiskId, missing))?.status,
    'facts_missing',
  );
  assert.equal(await check('WIC', wicRiskId, base, '2026-12-06'), undefined);
});

test('newly resolved CityKey, Saver’s Credit, BBCE resource exemption and NY/NYC SNAP predicates produce verified solver traces', async () => {
  const cityKey = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CHI', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Chicago CityKey',
    confirmedFacts({
      cityKeyApplicationComplete: true,
      cityKeyIdentityVerified: true,
      cityKeyChicagoResidencyVerified: false,
    }),
  );
  const cityKeyCheck = cityKey.result.sourceAxioms.find(
    c => c.ruleId === 'fr_chi_citykey_universal_eligibility',
  );
  assert.equal(cityKeyCheck?.status, 'verified');
  assert.equal(cityKeyCheck?.result, false);
  assert.ok(cityKeyCheck?.proof?.scriptSha256);

  const savers = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'US', rulesInForceOn: '2025-06-01'},
      solverTimeoutMs: 2000,
    },
    'Saver’s Credit',
    {
      adjustedGrossIncome: {value: 5925000, unit: 'cents'},
      filingStatus: {value: 'head_of_household', unit: 'code'},
    },
  );
  const saversCheck = savers.result.sourceAxioms.find(
    c => c.ruleId === 'fr_tax_savers_credit_agi_ceiling',
  );
  assert.equal(saversCheck?.status, 'verified');
  assert.equal(saversCheck?.result, true);
  assert.ok(saversCheck?.proof?.scriptSha256);

  const bbceTrue = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CA', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'SNAP',
    confirmedFacts({categoricallyEligible: true}),
  );
  const caCheck = bbceTrue.result.sourceAxioms.find(
    c => c.ruleId === 'fr_ca_snap_resource_waived_bbce',
  );
  assert.equal(caCheck?.status, 'verified');
  assert.equal(caCheck?.result, true);

  const bbceMissing = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CA', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'SNAP',
    {},
  );
  assert.equal(
    bbceMissing.result.sourceAxioms.find(
      c => c.ruleId === 'fr_ca_snap_resource_waived_bbce',
    )?.status,
    'facts_missing',
  );

  const nyc = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'NYC', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'SNAP',
    confirmedFacts({
      ed: false,
      snapNyOutOfPocketDependentCare: false,
      snapNyHasEarnedIncome: true,
      snapNyHasSanctionOrIpvMember: false,
      snapNyHasWorkRuleViolationOrVoluntaryJobQuit: false,
      GrossMonthlyIncome: 200000,
      snapGrossIncomeLimitTierACents: 260000,
      snapGrossIncomeLimitTierBCents: 195000,
      snapGrossIncomeLimitTierCCents: 169600,
    }),
  );
  const nycCheck = nyc.result.sourceAxioms.find(
    c => c.ruleId === 'fr_nyc_snap_bbce_flat_200fpl',
  );
  assert.equal(nycCheck?.status, 'verified');
  assert.equal(nycCheck?.result, false);
  assert.ok(nycCheck?.proof?.scriptSha256);
});
test('thirty-one resolved records preserve provenance and keep conflicts as drafts', () => {
  assert.equal(corrected.length, 31);
  const correctedKeys = new Set(corrected.map(ruleKey));
  const captures = jawnarchAllZ3Axioms().rules.filter(
    source =>
      source.proposal.available &&
      correctedKeys.has(ruleKey(source.proposal.record)),
  );
  assert.equal(captures.length, 59);
  const resourceLimitDrafts = pkg.rules.filter(
    rule => rule.status === 'draft' && rule.id.endsWith('_snap_resource_limit'),
  );
  const resourceLimitGroups = new Set(
    resourceLimitDrafts.map(
      rule => `${rule.program}|${rule.jurisdiction}|${rule.id}`,
    ),
  );
  assert.equal(resourceLimitDrafts.length, 34);
  assert.equal(resourceLimitGroups.size, 17);
  const overlappingEitc = corrected.find(
    rule => rule.id === 'fr_tax_eitc_agi_ceiling',
  );
  assert.equal(overlappingEitc?.status, 'draft');
  assert.match(
    overlappingEitc?.notes ?? '',
    /overlapping applicability periods/,
  );
  assert.equal(corrected.filter(rule => rule.status === 'active').length, 30);
  const federalSix = new Set([
    workId,
    exclusionId,
    adminId,
    abawdId,
    internetId,
    benefitCostId,
  ]);
  for (const rule of corrected) {
    assert.equal(
      rule.status,
      rule.id === 'fr_tax_eitc_agi_ceiling' ? 'draft' : 'active',
    );
    assert.equal(
      rule.changedBy,
      undefined,
      'source comparison is not a human approval',
    );
    assert.doesNotThrow(() => ProposedRuleSchema.parse(rule));
    assert.ok(rule.origin?.sourceRecordJson);
    const original = JSON.parse(rule.origin.sourceRecordJson) as {
      effectiveDate?: unknown;
      sourcePayload?: {full_source_snippet?: unknown};
      statutoryCitation?: unknown;
    };
    if (federalSix.has(rule.id)) {
      assert.equal(
        original.effectiveDate,
        null,
        'the captured source is not rewritten',
      );
      if (typeof original.sourcePayload?.full_source_snippet === 'string') {
        assert.match(
          original.sourcePayload.full_source_snippet,
          /effectiveDate: new Date\('/,
        );
      }
      assert.notEqual(original.statutoryCitation, undefined);
    }
    assert.ok(rule.origin.sourceOccurrences?.length);
    const captured = captures.find(
      source => source.sourceRecordJson === rule.origin!.sourceRecordJson,
    );
    assert.ok(captured, 'the exact captured record remains in the package');
    assert.notEqual(rule.origin.versionSha256, captured.versionSha256);
  }
  assert.equal(new Set(pkg.rules.map(ruleKey)).size, pkg.rules.length);
});

test('Section 8 payment checks use total tenant payment and the lower statutory amount', async () => {
  const rule = corrected.find(item => item.id === section8PaymentId)!;
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  assert.ok(
    rule.source.governing?.some(
      source => source.citation === '24 CFR 982.505(a), (b), and (c)(1)-(2)',
    ),
  );
  assert.deepEqual(rule.inputs, [
    'fact:section8ReportedHousingAssistancePaymentCents',
    'fact:section8FamilyPaymentStandardCents',
    'fact:section8TotalTenantPaymentCents',
    'fact:section8GrossRentCents',
  ]);
  assert.equal(rule.effective.from, '2024-06-06');
  const cases = [
    [
      {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      true,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 90000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 150000,
      },
      true,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 70001,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      false,
    ],
    [
      {
        section8ReportedHousingAssistancePaymentCents: 0,
        section8FamilyPaymentStandardCents: 0,
        section8TotalTenantPaymentCents: 0,
        section8GrossRentCents: 0,
      },
      true,
    ],
  ] as const;
  for (const [facts, expected] of cases) {
    const result = await check('Section 8', section8PaymentId, facts);
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, expected);
    assert.ok(result.proof?.scriptSha256);
  }
  assert.equal(
    (
      await check('Section 8', section8PaymentId, {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8GrossRentCents: 100000,
      })
    )?.missingFacts?.includes('section8TotalTenantPaymentCents'),
    true,
  );
  assert.equal(
    await check(
      'Section 8',
      section8PaymentId,
      {
        section8ReportedHousingAssistancePaymentCents: 70000,
        section8FamilyPaymentStandardCents: 120000,
        section8TotalTenantPaymentCents: 30000,
        section8GrossRentCents: 100000,
      },
      '2024-06-05',
    ),
    undefined,
  );
});

test('WIC category facts follow the defined categories without deciding other eligibility criteria', async () => {
  const rule = corrected.find(item => item.id === wicCategoryId)!;
  assert.equal(rule.effective.from, '2026-12-07');
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  const facts: Facts = {
    wicPregnantWoman: false,
    wicPostpartumWoman: false,
    wicBreastfeedingWoman: false,
    wicInfant: false,
    wicChild: false,
  };
  for (const category of Object.keys(facts)) {
    const result = await check('WIC', wicCategoryId, {
      ...facts,
      [category]: true,
    });
    assert.equal(result?.status, 'verified', category);
    assert.equal(result.result, true, category);
    assert.ok(result.proof?.scriptSha256, category);
  }
  const notInCategory = await check('WIC', wicCategoryId, facts);
  assert.equal(notInCategory?.status, 'verified');
  assert.equal(notInCategory.result, false);
  assert.ok(notInCategory.proof?.scriptSha256);
  const missing = {...facts};
  delete missing.wicChild;
  const missingResult = await check('WIC', wicCategoryId, missing);
  assert.equal(missingResult?.status, 'facts_missing');
  assert.ok(missingResult.missingFacts?.includes('wicChild'));
  assert.equal(
    await check('WIC', wicCategoryId, facts, '2026-12-06'),
    undefined,
  );
});

test('WIC nutritional risk honors the CPA finding and the 60-day presumptive exception', async () => {
  const rule = corrected.find(item => item.id === wicRiskId)!;
  assert.equal(rule.effective.from, '2026-12-07');
  assert.equal(rule.source.verifiedAt, '2026-12-14');
  const base = {
    wicNutritionalRiskDocumentedByCompetentProfessionalAuthority: false,
    wicPregnantWoman: true,
    wicIncomeEligible: true,
    wicPresumptiveCertificationDays: 0,
  };
  const cases: [Partial<typeof base>, boolean][] = [
    [
      {wicNutritionalRiskDocumentedByCompetentProfessionalAuthority: true},
      true,
    ],
    [{wicPresumptiveCertificationDays: 0}, true],
    [{wicPresumptiveCertificationDays: 60}, true],
    [{wicPresumptiveCertificationDays: 61}, false],
    [{wicPresumptiveCertificationDays: -1}, false],
    [{wicPregnantWoman: false}, false],
    [{wicIncomeEligible: false}, false],
  ];
  for (const [changes, expected] of cases) {
    const result = await check('WIC', wicRiskId, {...base, ...changes});
    assert.equal(result?.status, 'verified', JSON.stringify(changes));
    assert.equal(result.result, expected, JSON.stringify(changes));
    assert.ok(result.proof?.scriptSha256);
  }
  const missing = {...base};
  delete (missing as Partial<typeof base>)
    .wicNutritionalRiskDocumentedByCompetentProfessionalAuthority;
  assert.equal(
    (await check('WIC', wicRiskId, missing))?.status,
    'facts_missing',
  );
  assert.equal(await check('WIC', wicRiskId, base, '2026-12-06'), undefined);
});

test('resolution refuses missing or changed source bytes rather than applying a nearby version', () => {
  const sources = jawnarchAllZ3Axioms().rules;
  const candidate = sources.find(source => source.ruleId === workId)!;
  assert.throws(
    () => resolveCapturedRules(sources.filter(source => source !== candidate)),
    /no exact captured source/,
  );
  assert.throws(
    () =>
      resolveCapturedRules(
        sources.map(source =>
          source === candidate
            ? {...source, sourceRecordJson: '{"id":"changed"}'}
            : source,
        ),
      ),
    /source bytes changed/,
  );
});

test('Medicaid exclusions are computed dependencies and every statutory category prevents an hours-only failure', async () => {
  assert.equal(excluded.kind, 'computation');
  assert.equal((await check('Medicaid', workId, medicaidFacts))?.result, false);
  for (const name of exclusionNames) {
    const result = await check('Medicaid', workId, {
      ...medicaidFacts,
      [name]: true,
    });
    assert.equal(result?.status, 'verified', name);
    assert.equal(result.result, true, name);
    assert.ok(result.proof?.scriptSha256, name);
    assert.ok(result.proof.rulesUsed.includes(exclusionId), name);
  }
});

test('Medicaid recognizes hours, half-time education, earnings, seasonal income and deemed compliance at their boundaries', async () => {
  const cases: [Partial<Facts>, boolean][] = [
    [{medicaidQualifyingCombinedHours: 79}, false],
    [{medicaidQualifyingCombinedHours: 80}, true],
    [{medicaidEducationAtLeastHalfTime: true}, true],
    [{medicaidMonthlyEarningsCents: 57999}, false],
    [{medicaidMonthlyEarningsCents: 58000}, true],
    [{medicaidPriorSixMonthAverageEarningsCents: 58000}, false],
    [
      {
        medicaidSeasonalWorker: true,
        medicaidPriorSixMonthAverageEarningsCents: 57999,
      },
      false,
    ],
    [
      {
        medicaidSeasonalWorker: true,
        medicaidPriorSixMonthAverageEarningsCents: 58000,
      },
      true,
    ],
    [{medicaidStateRequirementInForce: false}, true],
    [{medicaidCoveredEnrollmentGroup: false}, true],
    [{medicaidMandatoryDeemedCompliance: true}, true],
    [{medicaidStateHardshipDeemedCompliance: true}, true],
  ];
  for (const [changes, expected] of cases) {
    const result = await check('Medicaid', workId, {
      ...medicaidFacts,
      ...changes,
    } as Facts);
    assert.equal(result?.status, 'verified', JSON.stringify(changes));
    assert.equal(result.result, expected, JSON.stringify(changes));
    assert.ok(result.proof?.scriptSha256);
  }
});

test('unknown Medicaid facts are missing evidence, not a false exclusion or a failed policy test', async () => {
  const facts = {...medicaidFacts};
  delete facts.medicaidCaregiverChildUnder14OrDisabled;
  const result = await check('Medicaid', workId, facts);
  assert.equal(result?.status, 'facts_missing');
  assert.equal(result.result, undefined);
  assert.ok(
    result.missingFacts?.includes('medicaidCaregiverChildUnder14OrDisabled'),
  );
  const directMissing = await check('Medicaid', workId, {});
  assert.equal(directMissing?.status, 'facts_missing');
  assert.equal(directMissing.result, undefined);
});

test('ABAWD and SUA checks respect applicability, the three-month boundary and the enactment date', async () => {
  for (const [applies, months, expected] of [
    [true, 3, true],
    [true, 4, false],
    [false, 4, true],
  ] as const) {
    const result = await check('SNAP', abawdId, {
      abawdTimeLimitApplies: applies,
      abawdCountableMonths: months,
    });
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, expected);
    assert.ok(result.proof?.scriptSha256);
  }
  assert.equal(
    (
      await check('SNAP', abawdId, {
        abawdTimeLimitApplies: true,
        abawdCountableMonths: -1,
      })
    )?.result,
    false,
    'invalid negative counts are not treated as compliant',
  );
  assert.equal(
    await check(
      'SNAP',
      abawdId,
      {abawdTimeLimitApplies: true, abawdCountableMonths: 4},
      '2025-07-03',
    ),
    undefined,
    'the check is not active before enactment',
  );
  for (const included of [false, true]) {
    const result = await check(
      'SNAP',
      internetId,
      {suaInternetFeeIncluded: included},
      '2025-07-04',
    );
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, !included);
  }
  assert.equal(await check('SNAP', abawdId, {}, '2025-07-03'), undefined);
  assert.equal(await check('SNAP', internetId, {}, '2025-07-03'), undefined);
  assert.equal(await check('Medicaid', workId, {}, '2026-12-31'), undefined);
});

test('administrative cost shares are fiscal validations, not household tests, and have the correct direction', async () => {
  assert.equal(corrected.find(rule => rule.id === adminId)?.kind, 'validation');
  for (const share of [-1, 7499, 7500, 10000, 10001]) {
    const result = await check(
      'SNAP',
      adminId,
      {stateAdminCostShareBps: share},
      '2026-10-01',
    );
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, share >= 7500 && share <= 10000);
  }
  assert.equal(await check('SNAP', adminId, {}, '2026-09-30'), undefined);
  const household = await executeCapturedAxioms({
    rules: corrected,
    program: 'SNAP',
    scope,
    timeoutMs: 2000,
    factsFor: () => ({
      facts: {stateAdminCostShareBps: 0},
      units: {stateAdminCostShareBps: 'basis points'},
    }),
  });
  assert.ok(!household.checks.some(check => check.ruleId === adminId));
  assert.ok(!household.checks.some(check => check.ruleId === benefitCostId));
});

test('benefit-cost matching selects the correct error-rate band and rejects the old work-verification claim', async () => {
  assert.ok(
    !pkg.rules.some(rule => rule.id === 'fr_fed_snap_work_verification_hr1'),
  );
  assert.equal(
    corrected.find(rule => rule.id === benefitCostId)?.kind,
    'validation',
  );
  for (const [rate, share] of [
    [59999, 0],
    [60000, 500],
    [79999, 500],
    [80000, 1000],
    [99999, 1000],
    [100000, 1500],
  ]) {
    const facts = {
      snapBenefitFiscalYear: 2028,
      snapPaymentErrorRateFiscalYear: 2025,
      snapPaymentErrorRatePpm: rate,
      snapPaymentErrorRateFy2025Ppm: rate,
      snapPaymentErrorRateFy2026Ppm: 0,
      snapStateBenefitCostShareBps: share,
    };
    const result = await check('SNAP', benefitCostId, facts, '2027-10-01');
    assert.equal(result?.status, 'verified');
    assert.equal(result.result, true, `${rate} parts per million`);
    assert.ok(result.proof?.scriptSha256);
    assert.equal(
      (
        await check(
          'SNAP',
          benefitCostId,
          {...facts, snapStateBenefitCostShareBps: share + 1},
          '2027-10-01',
        )
      )?.result,
      false,
    );
    assert.equal(
      (
        await check(
          'SNAP',
          benefitCostId,
          {...facts, snapPaymentErrorRateFiscalYear: 2024},
          '2027-10-01',
        )
      )?.result,
      false,
    );
  }
  assert.equal(await check('SNAP', benefitCostId, {}, '2027-09-30'), undefined);
});

test('benefit-cost matching applies the statutory delays without rounding away their threshold', async () => {
  const base = {
    snapBenefitFiscalYear: 2028,
    snapPaymentErrorRateFiscalYear: 2025,
    snapPaymentErrorRatePpm: 133333,
    snapPaymentErrorRateFy2025Ppm: 133333,
    snapPaymentErrorRateFy2026Ppm: 0,
    snapStateBenefitCostShareBps: 1500,
  };
  assert.equal(
    (await check('SNAP', benefitCostId, base, '2027-10-01'))?.result,
    true,
  );
  const delay2029 = {
    ...base,
    snapPaymentErrorRatePpm: 133334,
    snapPaymentErrorRateFy2025Ppm: 133334,
    snapStateBenefitCostShareBps: 0,
  };
  assert.equal(
    (await check('SNAP', benefitCostId, delay2029, '2027-10-01'))?.result,
    true,
  );
  const delay2030 = {
    ...delay2029,
    snapPaymentErrorRateFy2026Ppm: 140000,
    snapBenefitFiscalYear: 2029,
    snapPaymentErrorRateFiscalYear: 2026,
    snapPaymentErrorRatePpm: 140000,
  };
  assert.equal(
    (await check('SNAP', benefitCostId, delay2030, '2028-10-01'))?.result,
    true,
  );
  assert.equal(
    (
      await check(
        'SNAP',
        benefitCostId,
        {...delay2030, snapStateBenefitCostShareBps: 1500},
        '2028-10-01',
      )
    )?.result,
    false,
  );
  const implemented = {
    ...delay2030,
    snapBenefitFiscalYear: 2030,
    snapPaymentErrorRateFiscalYear: 2027,
    snapPaymentErrorRatePpm: 60000,
    snapStateBenefitCostShareBps: 500,
  };
  assert.equal(
    (await check('SNAP', benefitCostId, implemented, '2029-10-01'))?.result,
    true,
  );
  assert.equal(
    (
      await check(
        'SNAP',
        benefitCostId,
        {...implemented, snapPaymentErrorRateFiscalYear: 2026},
        '2029-10-01',
      )
    )?.result,
    false,
  );
  const missing = {...base};
  delete (missing as Partial<typeof base>).snapPaymentErrorRateFiscalYear;
  assert.equal(
    (await check('SNAP', benefitCostId, missing, '2027-10-01'))?.status,
    'facts_missing',
  );
});

test('a serialized historical rule snapshot reproduces the exact evaluator trace and solver evidence', async () => {
  const snapshot = JSON.parse(JSON.stringify(corrected)) as RuleRecord[];
  const replay = new RuleSet(snapshot);
  const first = evaluate(set, medicaidFacts, scope, [workId]);
  const second = evaluate(replay, medicaidFacts, scope, [workId]);
  assert.deepEqual(second, first);
  assert.ok(first.trace.some(entry => entry.id === exclusionId));
  const original = await check('Medicaid', workId, medicaidFacts);
  const replayed = await calculateProgramRules(
    {
      rules: replay,
      scope,
      solverTimeoutMs: 2000,
    },
    'Medicaid',
    confirmedFacts(medicaidFacts),
  );
  assert.deepEqual(
    replayed.result.sourceAxioms.find(check => check.ruleId === workId),
    original,
  );
});
