// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies captured Medicaid and CHIP Z3 bodies can be tested through
 * the existing expression evaluator and Z3 solver without installation.
 * @module captured_z3.test
 * @remarks
 * Data handled: synthetic facts and saved public source snapshots only.
 * Access: none; tests use local captured sources.
 */
import {readFile} from 'node:fs/promises';
import {test, after} from 'node:test';
import assert from 'node:assert/strict';
import type {CapturedRuleSourceDetail} from '../server/rules/inventory.js';
import {
  compileCapturedZ3Rule,
  inspectCapturedZ3Rule,
  prepareCapturedZ3RuleProposal,
} from '../server/rules/captured_z3.js';
import {evaluate} from '../server/rules/evaluate.js';
import {RuleSet} from '../server/rules/ruleset.js';
import {lintRule} from '../server/rules/lint.js';
import {solve, stopSolver} from '../server/rules/solve.js';

const files = {
  federal: new URL(
    '../research/rules-mining/recovered-jawnarch/jawn-iee/rules-001.json',
    import.meta.url,
  ),
  state: new URL(
    '../research/rules-mining/recovered-jawnarch/jawn-iee/rules-005.json',
    import.meta.url,
  ),
};

async function capturedDetail(
  file: URL,
  ruleId: string,
): Promise<CapturedRuleSourceDetail> {
  const document = JSON.parse(await readFile(file, 'utf8')) as {
    rules: Record<string, unknown>[];
  };
  const wrapper = document.rules.find(record => record.id === ruleId);
  assert.ok(wrapper, `source snapshot contains ${ruleId}`);
  const payload = wrapper.payload;
  assert.equal(typeof payload, 'object');
  return {
    occurrenceId: 'a'.repeat(64),
    sourceId: String(wrapper.sourceId),
    locator: file.pathname,
    sourceSha256: 'b'.repeat(64),
    jsonPointer: '/rules/0',
    capturedValueJsonPointer: '/rules/0',
    contentSha256: String(wrapper.sourceDigest).replace(/^sha256:/, ''),
    capturedValueSha256: 'c'.repeat(64),
    capturedValueIsSourceRecord: true,
    policyPayloadIsCapturedValue: false,
    sourceDocumentMetadata: null,
    sourceRecord: wrapper,
    capturedValue: wrapper,
    policyPayload: payload,
    citationFields: [],
    logicFields: [],
  };
}

after(async () => {
  await stopSolver();
});

test('captured CHIP expression runs through the existing evaluator and Z3', async () => {
  const detail = await capturedDetail(files.state, 'fr_ga_chip_income_247fpl');
  const preview = inspectCapturedZ3Rule(detail);
  assert.equal(preview.program, 'ga_chip');
  assert.equal(preview.jurisdiction, 'GA');
  assert.deepEqual(preview.inputTypes, {
    federalPovertyLevel: 'number',
    monthlyGrossIncome: 'number',
  });
  assert.equal(preview.sourceEffectiveFrom, '2025-10-01');

  const compiled = compileCapturedZ3Rule(detail, '2026-01-01');
  const rules = new RuleSet([compiled.rule]);
  const scope = {
    rulesInForceOn: '2026-01-01',
    jurisdiction: 'GA',
  };
  const facts = {monthlyGrossIncome: 4_000, federalPovertyLevel: 1_775};
  const stepped = evaluate(rules, facts, scope, [compiled.ruleId]);
  const symbolic = await solve(rules, facts, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(stepped.values[compiled.ruleId], true);
  assert.deepEqual(
    symbolic.values[compiled.ruleId],
    stepped.values[compiled.ruleId],
  );
  assert.equal(compiled.testDateBasis, 'source_effective_date');

  const over = {monthlyGrossIncome: 5_000, federalPovertyLevel: 1_775};
  const overStep = evaluate(rules, over, scope, [compiled.ruleId]);
  const overProof = await solve(rules, over, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(overStep.values[compiled.ruleId], false);
  assert.deepEqual(
    overProof.values[compiled.ruleId],
    overStep.values[compiled.ruleId],
  );
});

test('a missing source effective date remains an explicit user test date', async () => {
  const detail = await capturedDetail(
    files.federal,
    'fr_fed_medicaid_magi_138',
  );
  const compiled = compileCapturedZ3Rule(detail, '2026-11-19');
  assert.equal(compiled.sourceEffectiveFrom, null);
  assert.equal(compiled.rule.effective.from, '2026-11-19');
  assert.equal(compiled.testDateBasis, 'user_selected_test_date');
  assert.match(
    compiled.rule.notes ?? '',
    /does not establish legal applicability/,
  );
});

test('a dated captured predicate becomes a database proposal; an undated one stays test-only', async () => {
  const chip = await capturedDetail(files.state, 'fr_ga_chip_income_247fpl');
  const prepared = prepareCapturedZ3RuleProposal(chip);
  assert.equal(prepared.available, true);
  if (!prepared.available) return;
  assert.equal(prepared.record.program, 'CHIP');
  assert.equal(prepared.record.jurisdiction, 'GA');
  assert.equal(prepared.record.kind, 'test');
  assert.equal(prepared.record.effective.from, '2025-10-01');
  assert.deepEqual(prepared.record.inputs, [
    'fact:federalPovertyLevel',
    'fact:monthlyGrossIncome',
  ]);
  assert.equal(prepared.record.source.tier, 3);
  assert.match(
    prepared.record.notes ?? '',
    /not a complete program eligibility decision/,
  );
  assert.equal(
    prepared.programMapping.mappingBasis,
    'jurisdiction-prefixed alias (ga)',
  );
  assert.deepEqual(
    lintRule(prepared.record, new RuleSet([prepared.record])),
    [],
    'the compiled predicate matches the database rule schema and lint rules',
  );

  const medicaid = await capturedDetail(
    files.federal,
    'fr_fed_medicaid_magi_138',
  );
  const undated = prepareCapturedZ3RuleProposal(medicaid);
  assert.equal(undated.available, false);
  if (!undated.available)
    assert.match(undated.reason, /no effective start date/);

  const exParte = await capturedDetail(
    files.federal,
    'fr_fed_medicaid_ex_parte_dual_condition',
  );
  const undatedRenewal = prepareCapturedZ3RuleProposal(exParte);
  assert.equal(undatedRenewal.available, false);
  if (!undatedRenewal.available)
    assert.match(undatedRenewal.reason, /no effective start date/);
});

test('malformed calendar dates are rejected without runtime date errors', async () => {
  const detail = await capturedDetail(files.state, 'fr_ga_chip_income_247fpl');
  const capturedValue = detail.capturedValue as Record<string, unknown>;
  const policyPayload = detail.policyPayload as Record<string, unknown>;
  const malformed = {
    ...detail,
    capturedValue: {...capturedValue, effectiveDate: '2026-02-31'},
    policyPayload: {...policyPayload, effectiveDate: '2026-02-31'},
  };
  assert.throws(
    () => inspectCapturedZ3Rule(malformed),
    /effectiveDate is not a valid date/,
  );
  assert.throws(
    () => compileCapturedZ3Rule(detail, '2026-02-31'),
    /Choose a valid test date/,
  );
});

test('captured implication is tested as written and does not infer its converse', async () => {
  const detail = await capturedDetail(
    files.federal,
    'fr_fed_medicaid_ex_parte_dual_condition',
  );
  const compiled = compileCapturedZ3Rule(detail, '2026-11-19');
  const rules = new RuleSet([compiled.rule]);
  const scope = {
    rulesInForceOn: '2026-11-19',
    jurisdiction: 'US',
  };
  const facts = {
    incomeVerificationPassed: false,
    householdCompositionUnchanged: true,
    exParteRenewalApproved: true,
  };
  const stepped = evaluate(rules, facts, scope, [compiled.ruleId]);
  const symbolic = await solve(rules, facts, scope, [compiled.ruleId], {
    timeoutMs: 2_000,
  });
  assert.equal(stepped.values[compiled.ruleId], true);
  assert.equal(symbolic.values[compiled.ruleId], true);
  assert.match(
    compiled.rule.description ?? '',
    /If either condition fails the case must enter the standard renewal workflow/,
  );
});

test('unsupported solver operators fail visibly rather than being approximated', async () => {
  const detail = await capturedDetail(files.state, 'fr_ga_chip_income_247fpl');
  const captured = detail.capturedValue as Record<string, unknown>;
  const payload = captured.payload as Record<string, unknown>;
  const invalid = {
    ...detail,
    capturedValue: {
      ...captured,
      z3Logic: '(assert (= (div monthlyGrossIncome 12) 10))',
    },
    policyPayload: {
      ...payload,
      z3Logic: '(assert (= (div monthlyGrossIncome 12) 10))',
    },
  };
  assert.throws(
    () => inspectCapturedZ3Rule(invalid),
    /operator "div" is not supported/,
  );
});
