// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the agency impact evaluator keeps assignment denominators, reports missingness and capacity outcomes, suppresses unsupported groups, and never treats unavailable assistance as a valid effect study.
 * @module advisory_impact_evaluation.test
 * @remarks Data handled: isolated fabricated study records with opaque keys; no agency data.
 * Access: none - pure evaluation tests.
 */
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateAdvisoryImpact,
  type ImpactOutcomeRow,
  type ImpactProtocolForAnalysis,
} from '../server/domain/advisory_impact_evaluation.js';

const key = (value: string) => createHash('sha256').update(value).digest('hex');

const protocol: ImpactProtocolForAnalysis = {
  assignmentUnit: 'case',
  baseline: {start: '2026-01', end: '2026-02'},
  followup: {start: '2026-03', end: '2026-04'},
  power: {
    plannedOutcomeCountPerArm: 10,
    minimumClustersPerArm: 3,
    alpha: 0.05,
    targetPower: 0.8,
    minimumDetectableReduction: 0.02,
    method: 'Pre-registered two-proportion calculation',
  },
  subgroupPlans: [
    {
      dimension: 'household_size',
      allowedValues: ['1', '4+'],
      minimumCases: 30,
      lawfulBasisReference: 'SUBGROUP-PLAN-1',
    },
  ],
};

function records(): ImpactOutcomeRow[] {
  const out: ImpactOutcomeRow[] = [];
  for (let i = 0; i < 4; i++) {
    const caseKey = key(`baseline-${i}`);
    out.push({
      caseKey,
      assignmentUnitKey: key(`baseline-unit-${i}`),
      arm: 'baseline',
      period: 'baseline',
      caseMonth: '2026-01',
      qcError: i < 2,
      advisoryFlag: 'unavailable',
      reviewMinutes: 6 + i,
      processingDelayDays: 1 + i,
      burdenValue: 0.5 + i * 0.25,
      requiredAssistanceAvailable: true,
      subgroupValues: {},
    });
  }
  for (const arm of ['advisory_available', 'usual_practice'] as const) {
    for (let i = 0; i < 25; i++) {
      const caseKey = key(`${arm}-${i}`);
      out.push({
        caseKey,
        assignmentUnitKey: caseKey,
        arm,
        period: 'followup',
        caseMonth: '2026-03',
        qcError: arm === 'usual_practice',
        advisoryFlag: i % 2 ? 'flagged' : 'not_flagged',
        reviewMinutes: 10 + i,
        processingDelayDays: 2 + (i % 3),
        burdenValue: i / 10,
        requiredAssistanceAvailable: true,
        subgroupValues: {household_size: i % 2 ? '1' : '4+'},
      });
    }
  }
  return out;
}

test('reports a directional reduction only when outcomes and assignment support meet the plan', () => {
  const result = evaluateAdvisoryImpact(protocol, records(), {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('source'),
  });
  assert.equal(result.measured, true);
  assert.equal(result.status, 'reduction_supported');
  assert.ok(result.comparison.exactRandomizationPValue! < 0.05);
  assert.equal(result.comparison.riskDifferenceInterval, null);
  assert.equal(result.comparison.riskDifference, -1);
  assert.equal(result.comparison.outcomeCountTargetMet, true);
  assert.equal(result.comparison.minimumClusterCountMet, true);
  assert.equal(result.comparison.advisoryAvailable.assigned, 25);
  assert.equal(result.comparison.usualPractice.errors, 25);
  assert.equal(result.baseline.assigned, 4);
  assert.equal(result.baseline.errors, 2);
  assert.equal(result.baseline.errorRate.estimate, 0.5);
  assert.equal(result.baseline.meanReviewMinutes, 7.5);
  assert.equal(result.baseline.meanProcessingDelayDays, 2.5);
  assert.equal(result.baseline.meanBurdenValue, 0.875);
  assert.equal(
    result.subgroups.every(g => g.support === 'below_minimum'),
    true,
  );
  assert.equal('cases' in result.subgroups[0], false);
  assert.ok(
    result.caveats.some(c => c.includes('does not inspect the source QC file')),
  );
});

test('keeps missing outcomes in the assigned denominator and reports conservative bounds', () => {
  const rows = records();
  rows.find(
    r => r.period === 'followup' && r.arm === 'advisory_available',
  )!.qcError = null;
  const result = evaluateAdvisoryImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('missing'),
  });
  assert.equal(result.comparison.advisoryAvailable.assigned, 25);
  assert.equal(result.comparison.advisoryAvailable.qcOutcomes, 24);
  assert.equal(result.comparison.advisoryAvailable.missingQcOutcomes, 1);
  assert.deepEqual(result.comparison.conservativeMissingOutcomeBounds, {
    low: -1,
    high: -0.96,
  });
  assert.equal(result.status, 'not_measured');
  assert.equal(result.comparison.exactRandomizationPValue, null);
});

test('does not support an effect when required assistance was unavailable', () => {
  const rows = records();
  rows.find(
    r => r.period === 'followup' && r.arm === 'advisory_available',
  )!.requiredAssistanceAvailable = false;
  const result = evaluateAdvisoryImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('assistance'),
  });
  assert.equal(result.measured, true);
  assert.equal(result.status, 'not_measured');
  assert.equal(result.comparison.requiredAssistanceFailures, 1);
  assert.match(result.interpretation, /invalid for an effect claim/);
});

test('refuses analysis without an independent blinded closed-QC attestation', () => {
  assert.throws(
    () =>
      evaluateAdvisoryImpact(protocol, records(), {
        blindedQcAttested: false,
        allocationAttested: true,
        digestSeed: key('unblinded'),
      }),
    /independent blinded QC and allocation attestations are required/,
  );
});

test('refuses effect analysis without a separate allocation attestation', () => {
  assert.throws(
    () =>
      evaluateAdvisoryImpact(protocol, records(), {
        blindedQcAttested: true,
        allocationAttested: false,
        digestSeed: key('unverified-allocation'),
      }),
    /independent blinded QC and allocation attestations are required/,
  );
});

test('six uniformly separated cases remain inconclusive at five percent', () => {
  const rows = records().filter(r => r.period === 'followup');
  const small = [
    ...rows.filter(r => r.arm === 'advisory_available').slice(0, 3),
    ...rows.filter(r => r.arm === 'usual_practice').slice(0, 3),
  ];
  const result = evaluateAdvisoryImpact(
    {
      ...protocol,
      power: {...protocol.power, plannedOutcomeCountPerArm: 3},
    },
    small,
    {blindedQcAttested: true, allocationAttested: true, digestSeed: key('six')},
  );
  // Exactly two of the twenty ways to assign three of six cases are this extreme.
  assert.ok(
    Math.abs(result.comparison.exactRandomizationPValue! - 2 / 20) < 1e-10,
  );
  assert.equal(result.status, 'inconclusive');
  assert.equal(result.comparison.riskDifferenceInterval, null);
});

for (const units of [2, 3]) {
  test(`${units} uniform clusters per arm never gain false certainty from many cases`, () => {
    const rows = records()
      .filter(r => r.period === 'followup')
      .map((r, i) => ({
        ...r,
        assignmentUnitKey: key(`${r.arm}-cluster-${i % units}`),
      }));
    const result = evaluateAdvisoryImpact(
      {
        ...protocol,
        assignmentUnit: 'worker_team',
        power: {...protocol.power, minimumClustersPerArm: units},
      },
      rows,
      {
        blindedQcAttested: true,
        allocationAttested: true,
        digestSeed: key('cluster'),
      },
    );
    assert.equal(result.status, 'not_measured');
    assert.equal(result.comparison.exactRandomizationPValue, null);
    assert.equal(result.comparison.riskDifferenceInterval, null);
    assert.equal(
      result.measured,
      true,
      'descriptive outcomes remain available',
    );
  });
}

test('uniform equal case outcomes do not imply a difference', () => {
  const rows = records().map(r => ({...r, qcError: false}));
  const result = evaluateAdvisoryImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('equal'),
  });
  assert.equal(result.status, 'inconclusive');
  assert.equal(result.comparison.exactRandomizationPValue, 1);
});

test('reports approved subgroup error rates once minimum case support is met', () => {
  const subgroupProtocol: ImpactProtocolForAnalysis = {
    ...protocol,
    subgroupPlans: [
      {
        dimension: 'household_size',
        allowedValues: ['1', '4+'],
        minimumCases: 20,
        lawfulBasisReference: 'SUBGROUP-PLAN-1',
      },
    ],
  };
  const result = evaluateAdvisoryImpact(subgroupProtocol, records(), {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('subgroups'),
  });
  assert.equal(result.subgroups.length, 2);
  for (const group of result.subgroups) {
    assert.equal(group.support, 'available');
    assert.ok((group.cases ?? 0) >= 20);
    assert.equal(group.advisoryErrorRate, 0);
    assert.equal(group.usualErrorRate, 1);
  }
});

test('does not support an effect when required assistance was unavailable during baseline', () => {
  const rows = records();
  rows.find(r => r.period === 'baseline')!.requiredAssistanceAvailable = false;
  const result = evaluateAdvisoryImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key('baseline-assistance'),
  });
  assert.equal(result.status, 'not_measured');
  assert.equal(result.comparison.requiredAssistanceFailures, 1);
  assert.match(result.interpretation, /invalid for an effect claim/);
});
