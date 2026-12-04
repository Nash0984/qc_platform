// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies SNAP source facts use existing case outputs and dated QC parameters.
 * @module snap_captured_axiom_facts.test
 * @remarks
 * Data handled: fabricated case calculations and source rule records only.
 * Access: none; tests do not write rule records.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {ruleSetFromSourceFiles} from '../server/rules/load.js';
import {jawnarchCapturedAxioms} from '../server/rules/jawnarch_capture.js';
import {snapCapturedAxiomFacts} from '../server/rules/captured_axioms.js';

const baseRules = ruleSetFromSourceFiles();
const scope = {
  rulesInForceOn: '2026-10-01',
  jurisdiction: 'IL',
};

test('SNAP gross and poverty facts retain monthly-cent units', () => {
  const source = jawnarchCapturedAxioms().rules.find(
    rule => rule.ruleId === 'fr_il_snap_bbce_165fpl',
  );
  if (!source || !source.proposal.available)
    throw new Error('The dated Illinois SNAP source rule must be available.');
  const binding = snapCapturedAxiomFacts({
    rule: source.proposal.record,
    householdSize: 1,
    elderlyOrDisabled: false,
    grossMonthlyCents: 166_000,
    netMonthlyCents: 120_000,
    countableResourceCents: 0,
    scope,
    rules: [...baseRules.all(), source.proposal.record],
    tree: baseRules.tree,
  });
  assert.equal(binding.facts.monthlyGrossIncome, 166_000);
  assert.equal(binding.facts.federalPovertyLevel, 133_000);
  assert.equal(
    binding.units.monthlyGrossIncome,
    'whole cents per month',
  );
  assert.equal(
    binding.units.federalPovertyLevel,
    'whole cents per month; QC net limit is the 100% poverty amount',
  );
});

test('household-size tables use dated parameters and the per-member amount above eight', () => {
  const source = jawnarchCapturedAxioms().rules.find(
    rule => rule.ruleId === 'fr_ny_snap_bbce_tier_c_130fpl',
  );
  if (!source || !source.proposal.available)
    throw new Error('The dated New York SNAP source rule must be available.');
  const binding = snapCapturedAxiomFacts({
    rule: source.proposal.record,
    householdSize: 10,
    elderlyOrDisabled: false,
    grossMonthlyCents: 500_000,
    netMonthlyCents: 400_000,
    countableResourceCents: 0,
    scope: {...scope, jurisdiction: 'NY'},
    rules: [...baseRules.all(), source.proposal.record],
    tree: baseRules.tree,
  });
  assert.equal(binding.facts.GrossMonthlyIncome, 500_000);
  assert.equal(binding.facts.snapGrossIncomeLimitCents, 726_900);
  assert.equal(binding.units.snapGrossIncomeLimitCents, 'whole cents per month');
});

test('an absent countable-resource amount is not replaced with zero', () => {
  const source = jawnarchCapturedAxioms().rules.find(
    rule => rule.ruleId === 'fr_ia_snap_resource_waived_bbce',
  );
  assert.ok(source);
  assert.equal(source.proposal.available, true);
  if (!source.proposal.available) return;
  const binding = snapCapturedAxiomFacts({
    rule: source.proposal.record,
    householdSize: 1,
    elderlyOrDisabled: false,
    grossMonthlyCents: 0,
    netMonthlyCents: 0,
    scope,
    rules: [...baseRules.all(), source.proposal.record],
    tree: baseRules.tree,
  });
  assert.equal(Object.hasOwn(binding.facts, 'resourceCents'), false);
});
