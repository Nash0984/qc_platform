// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies registry and workbook Z3 versions merge without losing sources,
 * recovers unambiguous captured constants as data, and preserves exact unresolved gaps.
 * @module jawnarch_all_z3.test
 * @remarks
 * Data handled: captured public policy source records and fabricated test facts. No database writes.
 * Access: test-only source readers; no application sessions or hosted data.
 */
import assert from 'node:assert/strict';
import {after, test} from 'node:test';
import {
  jawnarchAllZ3Axiom,
  jawnarchAllZ3Axioms,
} from '../server/rules/jawnarch_all_z3.js';
import {jawnarchPolicyPackage} from '../server/rules/jawnarch_policy_package.js';
import {
  inspectCapturedZ3Rule,
  compileCapturedZ3Rule,
} from '../server/rules/captured_z3.js';
import {
  capturedSourceConstants,
  resolveLogicTemplateTokens,
} from '../server/rules/captured_source_constants.js';
import {
  calculateProgramRules,
  type ProgramRuleFacts,
} from '../server/domain/case_eligibility.js';
import {RuleSet} from '../server/rules/ruleset.js';
import {ProposedRuleSchema} from '../server/domain/rule_changes.js';
import {stopSolver} from '../server/rules/solve.js';
import type {Facts} from '../server/rules/types.js';

after(stopSolver);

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

test('registry and workbook source versions share the governed proposal path', () => {
  const capture = jawnarchAllZ3Axioms();
  assert.equal(capture.registryRuleVersions, 584);
  assert.equal(capture.workbookRuleVersions, 565);
  assert.equal(capture.linkedVersionGroups, 484);
  assert.equal(capture.rules.length, 665);
  assert.equal(
    capture.rules.filter(rule => rule.proposal.available).length,
    665,
  );
  assert.equal(
    capture.rules.filter(rule => !rule.proposal.available).length,
    0,
  );
  assert.equal(capture.branchCount, 47);
  assert.equal(capture.revisionCount, 46);
});

test('linked versions retain both original source payloads and occurrences without mutating captured bytes', () => {
  const capture = jawnarchAllZ3Axioms();
  const linked = capture.rules.find(
    rule => rule.sourceFamily === 'registry_and_workbook_z3',
  );
  assert.ok(linked);
  assert.equal(linked.sourceRecordCopies?.length, 1);
  assert.equal(linked.sourceRecordCopies?.[0]?.family, 'workbook_z3');
  assert.ok(linked.sourceOccurrences?.some(item => item.sourceKey));
  assert.ok(
    linked.sourceOccurrences?.some(item =>
      item.sourcePath.includes('workbook'),
    ),
  );
  assert.ok(linked.sourceRecordJson);
  assert.ok(linked.sourceRecordCopies?.[0]?.payloadJson);
  assert.equal(jawnarchAllZ3Axiom(linked.captureId), linked);

  const chiDoc = capture.rules.find(
    rule => rule.ruleId === 'fr_chi_emergency_aid_documented_emergency',
  );
  assert.ok(chiDoc);
  assert.equal(chiDoc.sourceFamily, 'registry_and_workbook_z3');
  assert.equal(chiDoc.proposal.available, true);
  assert.equal(chiDoc.sourceRecordCopies?.length, 1);
  const wbCopy = JSON.parse(chiDoc.sourceRecordCopies![0].payloadJson) as {
    effectiveDate: unknown;
  };
  assert.equal(
    wbCopy.effectiveDate,
    null,
    'recovered workbook copy retains its original captured null effectiveDate',
  );
});

test('captured source constants parse unanimous dates and integers as data and surface conflicts explicitly', () => {
  const constants = capturedSourceConstants();
  assert.equal(constants.unanimousDates.get('FY2026')?.value, '2025-10-01');
  assert.equal(constants.unanimousDates.get('MD_FY2026')?.value, '2025-10-01');
  assert.equal(constants.unanimousDates.get('FED_FY2026')?.value, '2025-10-01');
  assert.equal(
    constants.unanimousIntegers.get('FEDERAL_EITC_AGI_CEILING_CENTS')?.value,
    5989900,
  );
  assert.deepEqual(
    constants.conflictingIntegers.get('JURISDICTION_EITC_TAX_YEAR'),
    [2024, 2025],
  );

  const resolved = resolveLogicTemplateTokens(
    '(assert (<= adjustedGrossIncome ${FEDERAL_EITC_AGI_CEILING_CENTS}))',
  );
  assert.equal(resolved.logic, '(assert (<= adjustedGrossIncome 5989900))');
  assert.equal(resolved.conflictingConstant, null);
  assert.equal(resolved.resolvedConstants.length, 1);

  const capture = jawnarchAllZ3Axioms();
  const unavailable = capture.rules.filter(rule => !rule.proposal.available);
  const byReason = new Map<string, number>();
  for (const rule of unavailable) {
    if (!rule.proposal.available) {
      byReason.set(
        rule.proposal.reason,
        (byReason.get(rule.proposal.reason) ?? 0) + 1,
      );
    }
  }
  assert.equal(
    byReason.get(
      'The captured source has no effective start date. A test date cannot fill that legal evidence gap.',
    ),
    undefined,
    'all 205 previously undated captured rules now have source-hash-bound effective-date resolutions',
  );
  assert.equal(
    byReason.get(
      'The captured source references tax-year constant "JURISDICTION_EITC_TAX_YEAR", which has conflicting definitions across captured revisions (2024, 2025).',
    ),
    undefined,
    'all 15 state EITC rules with conflicting JURISDICTION_EITC_TAX_YEAR are resolved via hash-bound TY2025 corrections',
  );
  assert.equal(
    byReason.get('The captured rule has no Z3 logic field.'),
    undefined,
  );
  assert.equal(
    unavailable.some(
      rule =>
        !rule.proposal.available &&
        rule.proposal.reason.includes('token this tester does not support'),
    ),
    false,
    'unanimous template tokens are resolved as data instead of failing as unsupported tokens',
  );
});

test('bare boolean assertions compile cleanly while non-boolean assertions still fail', () => {
  const baseDetail = {
    occurrenceId: 'a'.repeat(64),
    sourceId: 'test',
    locator: 'test.ts#0',
    sourceSha256: null,
    jsonPointer: '/payload',
    capturedValueJsonPointer: '',
    contentSha256: 'b'.repeat(64),
    capturedValueSha256: 'b'.repeat(64),
    capturedValueIsSourceRecord: false,
    policyPayloadIsCapturedValue: true,
    sourceDocumentMetadata: {},
    sourceRecord: {representation: 'z3'},
    capturedValue: {
      id: 'fr_test_bool_assertion',
      jurisdictionCode: 'US',
      programCode: 'SNAP',
      ruleName: 'Boolean assertion check',
      statutoryCitation: '7 CFR 273.1',
      effectiveDate: '2025-10-01',
      z3Logic: '(assert documentedEmergency)',
    },
    policyPayload: {
      id: 'fr_test_bool_assertion',
      jurisdictionCode: 'US',
      programCode: 'SNAP',
      ruleName: 'Boolean assertion check',
      statutoryCitation: '7 CFR 273.1',
      effectiveDate: '2025-10-01',
      z3Logic: '(assert documentedEmergency)',
    },
    citationFields: [],
    logicFields: [],
  };
  const preview = inspectCapturedZ3Rule(baseDetail);
  assert.deepEqual(preview.inputTypes, {documentedEmergency: 'boolean'});
  const compiled = compileCapturedZ3Rule(baseDetail, '2025-10-01');
  assert.deepEqual(compiled.rule.expr, {fact: 'documentedEmergency'});

  for (const invalidLogic of [
    '(assert 5)',
    '(assert (+ count 1))',
    '(declare-const documentedEmergency Int) (assert documentedEmergency)',
  ]) {
    assert.throws(() =>
      inspectCapturedZ3Rule({
        ...baseDetail,
        capturedValue: {...baseDetail.capturedValue, z3Logic: invalidLogic},
        policyPayload: {...baseDetail.policyPayload, z3Logic: invalidLogic},
      }),
    );
  }
});

test('newly recovered executable rules evaluate and solve with actual program fact bindings', async () => {
  const pkg = jawnarchPolicyPackage();
  assert.equal(pkg.accounting.active, 525);
  assert.equal(pkg.accounting.draft, 103);
  assert.equal(pkg.accounting.unresolved.length, 0);
  for (const rule of pkg.rules) {
    assert.doesNotThrow(
      () => ProposedRuleSchema.parse(rule),
      `governed proposal schema accepts ${rule.id} (${rule.program})`,
    );
  }

  const set = new RuleSet(pkg.rules);

  const chiPass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CHI', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Chicago emergency aid',
    confirmedFacts({documentedEmergency: true}),
  );
  const chiCheckPass = chiPass.result.sourceAxioms.find(
    item => item.ruleId === 'fr_chi_emergency_aid_documented_emergency',
  );
  assert.equal(chiCheckPass?.status, 'verified');
  assert.equal(chiCheckPass?.result, true);
  assert.ok(chiCheckPass?.proof?.scriptSha256);

  const chiFail = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CHI', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Chicago emergency aid',
    confirmedFacts({documentedEmergency: false}),
  );
  const chiCheckFail = chiFail.result.sourceAxioms.find(
    item => item.ruleId === 'fr_chi_emergency_aid_documented_emergency',
  );
  assert.equal(chiCheckFail?.status, 'verified');
  assert.equal(chiCheckFail?.result, false);

  const paLiheapPass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'PA', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'LIHEAP',
    confirmedFacts({grossIncomeCents: 300000, smiMonthlyCents: 500000}),
  );
  const paCheck = paLiheapPass.result.sourceAxioms.find(
    item => item.ruleId === 'fr_pa_liheap_income_60smi',
  );
  assert.equal(paCheck?.status, 'verified');
  assert.equal(paCheck?.result, true);
  assert.ok(paCheck?.proof?.scriptSha256);

  const wicAdjunct = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'US', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'WIC',
    confirmedFacts({
      receives_medicaid: true,
      receives_snap: false,
      receives_tanf: false,
      wic_adjunct_eligible: true,
    }),
  );
  const wicCheck = wicAdjunct.result.sourceAxioms.find(
    item => item.ruleId === 'fr_us_wic_adjunct_eligible_categorical',
  );
  assert.equal(wicCheck?.status, 'verified');
  assert.equal(wicCheck?.result, true);

  const eitcChildless = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'US', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Earned Income Tax Credit',
    confirmedFacts({
      taxpayer_age: 30,
      earned_income_cents: 1200000,
      agi_cents: 1200000,
      childless_agi_phaseout_cents: 1859100,
      eitc_childless_eligible: true,
    }),
  );
  const eitcCheck = eitcChildless.result.sourceAxioms.find(
    item => item.ruleId === 'fr_us_eitc_childless_eligible_workers_gate',
  );
  assert.equal(eitcCheck?.status, 'verified');
  assert.equal(eitcCheck?.result, true);

  // Verify all 15 resolved TY2025 state EITC & CalYCTC rules through calculateProgramRules + Z3
  const stateAgiStates = ['DC', 'IN', 'MD', 'MI', 'NM', 'PA', 'VA'] as const;
  for (const st of stateAgiStates) {
    const ruleId = `fr_state_${st.toLowerCase()}_tax_eitc_agi_ceiling`;
    const belowNonJoint = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      {
        adjustedGrossIncome: {value: 6155499, unit: 'cents'},
        filingStatus: {value: 'single', unit: 'filing status'},
        qualifyingChildCount: {value: 3, unit: 'qualifying children'},
      },
    );
    const passCheck = belowNonJoint.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(passCheck?.status, 'verified', `${ruleId} non-joint pass`);
    assert.equal(passCheck?.result, true, `${ruleId} non-joint pass result`);
    assert.ok(passCheck?.proof?.scriptSha256, `${ruleId} Z3 proof hash`);

    const atNonJoint = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      {
        adjustedGrossIncome: {value: 6155500, unit: 'cents'},
        filingStatus: {value: 'single', unit: 'filing status'},
        qualifyingChildCount: {value: 3, unit: 'qualifying children'},
      },
    );
    const failCheck = atNonJoint.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(failCheck?.status, 'verified', `${ruleId} non-joint fail`);
    assert.equal(failCheck?.result, false, `${ruleId} non-joint fail result`);

    const belowJoint = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      {
        adjustedGrossIncome: {value: 6867499, unit: 'cents'},
        filingStatus: {value: 'married_joint', unit: 'filing status'},
        qualifyingChildCount: {value: 3, unit: 'qualifying children'},
      },
    );
    const jointPass = belowJoint.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(jointPass?.status, 'verified', `${ruleId} joint pass`);
    assert.equal(jointPass?.result, true, `${ruleId} joint pass result`);

    const atJoint = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      {
        adjustedGrossIncome: {value: 6867500, unit: 'cents'},
        filingStatus: {value: 'married_joint', unit: 'filing status'},
        qualifyingChildCount: {value: 3, unit: 'qualifying children'},
      },
    );
    const jointFail = atJoint.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(jointFail?.status, 'verified', `${ruleId} joint fail`);
    assert.equal(jointFail?.result, false, `${ruleId} joint fail result`);
  }

  const earnedIncomeStates = [
    'CA',
    'DC',
    'IN',
    'MD',
    'NM',
    'PA',
    'VA',
  ] as const;
  for (const st of earnedIncomeStates) {
    const ruleId = `fr_state_${st.toLowerCase()}_tax_eitc_earned_income`;
    const pos = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      confirmedFacts({earnedIncome: 100}),
    );
    const posCheck = pos.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(posCheck?.status, 'verified', `${ruleId} positive pass`);
    assert.equal(posCheck?.result, true, `${ruleId} positive pass result`);
    assert.ok(posCheck?.proof?.scriptSha256, `${ruleId} Z3 proof hash`);

    const zero = await calculateProgramRules(
      {
        rules: set,
        scope: {jurisdiction: st, rulesInForceOn: '2025-06-15'},
        solverTimeoutMs: 2000,
      },
      'Earned Income Tax Credit',
      confirmedFacts({earnedIncome: 0}),
    );
    const zeroCheck = zero.result.sourceAxioms.find(
      item => item.ruleId === ruleId,
    );
    assert.equal(zeroCheck?.status, 'verified', `${ruleId} zero fail`);
    assert.equal(zeroCheck?.result, false, `${ruleId} zero fail result`);
  }

  const yctcPass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CA', rulesInForceOn: '2025-06-15'},
      solverTimeoutMs: 2000,
    },
    'Child Tax Credit',
    confirmedFacts({numberOfQualifyingChildren: 1}),
  );
  const yctcPassCheck = yctcPass.result.sourceAxioms.find(
    item => item.ruleId === 'fr_state_ca_tax_ctc_yctc_qualifying_child',
  );
  assert.equal(yctcPassCheck?.status, 'verified');
  assert.equal(yctcPassCheck?.result, true);
  assert.ok(yctcPassCheck?.proof?.scriptSha256);

  const yctcFail = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'CA', rulesInForceOn: '2025-06-15'},
      solverTimeoutMs: 2000,
    },
    'Child Tax Credit',
    confirmedFacts({numberOfQualifyingChildren: 0}),
  );
  const yctcFailCheck = yctcFail.result.sourceAxioms.find(
    item => item.ruleId === 'fr_state_ca_tax_ctc_yctc_qualifying_child',
  );
  assert.equal(yctcFailCheck?.status, 'verified');
  assert.equal(yctcFailCheck?.result, false);

  // Representative newly-resolved undated rules across federal, state, and municipal/county families
  const vitaPass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'US', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'VITA',
    confirmedFacts({cert_tier_level: 2, required_tier_level: 2}),
  );
  const vitaCheck = vitaPass.result.sourceAxioms.find(
    item => item.ruleId === 'tax_vita_001',
  );
  assert.equal(vitaCheck?.status, 'verified');
  assert.equal(vitaCheck?.result, true);

  const phlBsrpPass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'PHL', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Philadelphia Basic Systems Repair Program',
    confirmedFacts({grossAnnualIncomeCents: 4000000, ami100PctCents: 8000000}),
  );
  const phlBsrpCheck = phlBsrpPass.result.sourceAxioms.find(
    item => item.ruleId === 'fr_phl_bsrp_income_ami80',
  );
  assert.equal(phlBsrpCheck?.status, 'verified');
  assert.equal(phlBsrpCheck?.result, true);

  const cookFreezePass = await calculateProgramRules(
    {
      rules: set,
      scope: {jurisdiction: 'COOK', rulesInForceOn: '2025-10-01'},
      solverTimeoutMs: 2000,
    },
    'Cook County senior freeze',
    confirmedFacts({grossAnnualIncomeCents: 6000000}),
  );
  const cookFreezeCheck = cookFreezePass.result.sourceAxioms.find(
    item => item.ruleId === 'fr_chi_cook_senior_freeze_income',
  );
  assert.equal(cookFreezeCheck?.status, 'verified');
  assert.equal(cookFreezeCheck?.result, true);
});
