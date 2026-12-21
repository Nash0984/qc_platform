// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the agency impact evaluator keeps assignment denominators, reports missingness and capacity outcomes, suppresses unsupported groups, and never treats unavailable assistance as a valid effect study.
 * @module pilot_impact_evaluation.test
 * @remarks Data handled: isolated fabricated study records with opaque keys; no agency data.
 * Access: none - pure evaluation tests.
 */
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  evaluatePilotImpact,
  type ImpactOutcomeRow,
  type ImpactProtocolForAnalysis,
} from "../server/domain/pilot_impact_evaluation.js";

const key = (value: string) => createHash("sha256").update(value).digest("hex");

const protocol: ImpactProtocolForAnalysis = {
  assignmentUnit: "case",
  baseline: { start: "2026-01", end: "2026-02" },
  followup: { start: "2026-03", end: "2026-04" },
  power: {
    plannedOutcomeCountPerArm: 10,
    minimumClustersPerArm: 3,
    alpha: 0.05,
    targetPower: 0.8,
    minimumDetectableReduction: 0.02,
    method: "Pre-registered two-proportion calculation",
  },
  subgroupPlans: [
    {
      dimension: "household_size",
      allowedValues: ["1", "4+"],
      minimumCases: 30,
      lawfulBasisReference: "SUBGROUP-PLAN-1",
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
      arm: "baseline",
      period: "baseline",
      caseMonth: "2026-01",
      qcError: i < 2,
      advisoryFlag: "unavailable",
      reviewMinutes: 6 + i,
      processingDelayDays: 1 + i,
      burdenValue: 0.5 + i * 0.25,
      requiredAssistanceAvailable: true,
      subgroupValues: {},
    });
  }
  for (const arm of ["advisory_available", "usual_practice"] as const) {
    for (let i = 0; i < 25; i++) {
      const caseKey = key(`${arm}-${i}`);
      out.push({
        caseKey,
        assignmentUnitKey: caseKey,
        arm,
        period: "followup",
        caseMonth: "2026-03",
        qcError: arm === "usual_practice",
        advisoryFlag: i % 2 ? "flagged" : "not_flagged",
        reviewMinutes: 10 + i,
        processingDelayDays: 2 + (i % 3),
        burdenValue: i / 10,
        requiredAssistanceAvailable: true,
        subgroupValues: { household_size: i % 2 ? "1" : "4+" },
      });
    }
  }
  return out;
}

interface ClusterFixture {
  unitKey: string;
  outcomes: readonly boolean[];
}

function clusterRows(
  treatmentClusters: readonly ClusterFixture[],
  controlClusters: readonly ClusterFixture[],
): ImpactOutcomeRow[] {
  return (
    [
      ["advisory_available", treatmentClusters],
      ["usual_practice", controlClusters],
    ] as const
  ).flatMap(([arm, clusters]) =>
    clusters.flatMap((cluster) =>
      cluster.outcomes.map((qcError, caseIndex) => ({
        caseKey: key(`${arm}-${cluster.unitKey}-${caseIndex}`),
        assignmentUnitKey: key(cluster.unitKey),
        arm,
        period: "followup",
        caseMonth: "2026-03",
        qcError,
        advisoryFlag: "unavailable",
        reviewMinutes: null,
        processingDelayDays: null,
        burdenValue: null,
        requiredAssistanceAvailable: true,
        subgroupValues: {},
      })),
    ),
  );
}

function bruteForceClusterPermutationPValue(
  treatmentClusters: readonly ClusterFixture[],
  controlClusters: readonly ClusterFixture[],
): number {
  const clusters = [...treatmentClusters, ...controlClusters];
  const treatmentCount = treatmentClusters.length;
  const assigned = (selected: readonly number[]) =>
    selected.reduce(
      (total, index) => total + clusters[index].outcomes.length,
      0,
    );
  const errors = (selected: readonly number[]) =>
    selected.reduce(
      (total, index) => total + clusters[index].outcomes.filter(Boolean).length,
      0,
    );
  const riskDifference = (selected: readonly number[]) => {
    const selectedSet = new Set(selected);
    const complement = clusters.flatMap((_, index) =>
      selectedSet.has(index) ? [] : [index],
    );
    return (
      errors(selected) / assigned(selected) -
      errors(complement) / assigned(complement)
    );
  };
  const observed = riskDifference(
    Array.from({ length: treatmentCount }, (_, index) => index),
  );
  let extreme = 0;
  let total = 0;
  const enumerate = (start: number, selected: number[]): void => {
    if (selected.length === treatmentCount) {
      total++;
      if (Math.abs(riskDifference(selected)) >= Math.abs(observed) - 1e-12)
        extreme++;
      return;
    }
    const remaining = treatmentCount - selected.length;
    for (let index = start; index <= clusters.length - remaining; index++)
      enumerate(index + 1, [...selected, index]);
  };
  enumerate(0, []);
  return extreme / total;
}

function bruteForceFisherPValue(
  treatmentOutcomes: readonly boolean[],
  controlOutcomes: readonly boolean[],
): number {
  const outcomes = [...treatmentOutcomes, ...controlOutcomes];
  const treatmentCount = treatmentOutcomes.length;
  const observedErrors = treatmentOutcomes.filter(Boolean).length;
  const allocationsByTreatmentErrors = new Map<number, number>();
  let totalAllocations = 0;
  const enumerate = (
    start: number,
    selected: number,
    treatmentErrors: number,
  ): void => {
    if (selected === treatmentCount) {
      totalAllocations++;
      allocationsByTreatmentErrors.set(
        treatmentErrors,
        (allocationsByTreatmentErrors.get(treatmentErrors) ?? 0) + 1,
      );
      return;
    }
    const remaining = treatmentCount - selected;
    for (let index = start; index <= outcomes.length - remaining; index++)
      enumerate(
        index + 1,
        selected + 1,
        treatmentErrors + Number(outcomes[index]),
      );
  };
  enumerate(0, 0, 0);

  const observedAllocations = allocationsByTreatmentErrors.get(observedErrors)!;
  const asOrLessLikely = [...allocationsByTreatmentErrors.values()]
    .filter((allocations) => allocations <= observedAllocations)
    .reduce((sum, allocations) => sum + allocations, 0);
  return asOrLessLikely / totalAllocations;
}

test("reports a directional reduction only when outcomes and assignment support meet the plan", async () => {
  const result = await evaluatePilotImpact(protocol, records(), {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("source"),
  });
  assert.equal(result.measured, true);
  assert.equal(result.status, "reduction_supported");
  assert.ok(result.comparison.exactRandomizationPValue! < 0.05);
  assert.equal(result.comparison.riskDifferenceInterval, null);
  assert.equal(result.comparison.riskDifference, -1);
  assert.deepEqual(result.randomizationInference, {
    method: "fisher_exact",
    permutations: null,
  });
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
    result.subgroups.every((g) => g.support === "below_minimum"),
    true,
  );
  assert.equal("cases" in result.subgroups[0], false);
  assert.ok(
    result.caveats.some((c) =>
      c.includes("does not inspect the source QC file"),
    ),
  );
});

test("keeps missing outcomes in the assigned denominator and reports conservative bounds", async () => {
  const rows = records();
  rows.find(
    (r) => r.period === "followup" && r.arm === "advisory_available",
  )!.qcError = null;
  const result = await evaluatePilotImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("missing"),
  });
  assert.equal(result.comparison.advisoryAvailable.assigned, 25);
  assert.equal(result.comparison.advisoryAvailable.qcOutcomes, 24);
  assert.equal(result.comparison.advisoryAvailable.missingQcOutcomes, 1);
  assert.deepEqual(result.comparison.conservativeMissingOutcomeBounds, {
    low: -1,
    high: -0.96,
  });
  assert.equal(result.status, "not_measured");
  assert.equal(result.comparison.exactRandomizationPValue, null);
});

test("does not support an effect when required assistance was unavailable", async () => {
  const rows = records();
  rows.find(
    (r) => r.period === "followup" && r.arm === "advisory_available",
  )!.requiredAssistanceAvailable = false;
  const result = await evaluatePilotImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("assistance"),
  });
  assert.equal(result.measured, true);
  assert.equal(result.status, "not_measured");
  assert.equal(result.comparison.requiredAssistanceFailures, 1);
  assert.match(result.interpretation, /invalid for an effect claim/);
});

test("refuses analysis without an independent blinded closed-QC attestation", () => {
  return assert.rejects(
    () =>
      evaluatePilotImpact(protocol, records(), {
        blindedQcAttested: false,
        allocationAttested: true,
        digestSeed: key("unblinded"),
      }),
    /independent blinded QC and allocation attestations are required/,
  );
});

test("refuses effect analysis without a separate allocation attestation", () => {
  return assert.rejects(
    () =>
      evaluatePilotImpact(protocol, records(), {
        blindedQcAttested: true,
        allocationAttested: false,
        digestSeed: key("unverified-allocation"),
      }),
    /independent blinded QC and allocation attestations are required/,
  );
});

test("six uniformly separated cases remain inconclusive at five percent", async () => {
  const rows = records().filter((r) => r.period === "followup");
  const small = [
    ...rows.filter((r) => r.arm === "advisory_available").slice(0, 3),
    ...rows.filter((r) => r.arm === "usual_practice").slice(0, 3),
  ];
  const result = await evaluatePilotImpact(
    {
      ...protocol,
      power: { ...protocol.power, plannedOutcomeCountPerArm: 3 },
    },
    small,
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("six"),
    },
  );
  // Exactly two of the twenty ways to assign three of six cases are this extreme.
  assert.ok(
    Math.abs(result.comparison.exactRandomizationPValue! - 2 / 20) < 1e-10,
  );
  assert.equal(result.status, "inconclusive");
  assert.equal(result.comparison.riskDifferenceInterval, null);
});

for (const { label, treatmentOutcomes, controlOutcomes, expectedPValue } of [
  {
    label: "one treated error with 3:5 arms",
    treatmentOutcomes: [true, false, false],
    controlOutcomes: [false, false, false, false, false],
    expectedPValue: 3 / 8,
  },
  {
    label: "two treated errors with 4:7 arms",
    treatmentOutcomes: [true, true, false, false],
    controlOutcomes: [false, false, false, false, false, false, false],
    expectedPValue: 6 / 55,
  },
  {
    label: "two control errors with 4:7 arms",
    treatmentOutcomes: [false, false, false, false],
    controlOutcomes: [true, true, false, false, false, false, false],
    expectedPValue: 27 / 55,
  },
]) {
  test(`case Fisher p-value matches enumerated assignments: ${label}`, async () => {
    const armOutcomes: readonly (readonly [
      ImpactOutcomeRow["arm"],
      readonly boolean[],
    ])[] = [
      ["advisory_available", treatmentOutcomes],
      ["usual_practice", controlOutcomes],
    ];
    const rows: ImpactOutcomeRow[] = armOutcomes.flatMap(([arm, outcomes]) =>
      outcomes.map((qcError, index) => {
        const caseKey = key(`${arm}-${index}`);
        return {
          caseKey,
          assignmentUnitKey: caseKey,
          arm,
          period: "followup" as const,
          caseMonth: "2026-03",
          qcError,
          advisoryFlag: "unavailable" as const,
          reviewMinutes: null,
          processingDelayDays: null,
          burdenValue: null,
          requiredAssistanceAvailable: true,
          subgroupValues: {},
        };
      }),
    );
    const result = await evaluatePilotImpact(protocol, rows, {
      blindedQcAttested: true,
      allocationAttested: true,
    });
    const expected = bruteForceFisherPValue(treatmentOutcomes, controlOutcomes);

    assert.equal(expected, expectedPValue);
    assert.equal(result.randomizationInference.method, "fisher_exact");
    assert.ok(
      Math.abs(result.comparison.exactRandomizationPValue! - expected) < 1e-12,
      `expected ${expected}, received ${result.comparison.exactRandomizationPValue}`,
    );
  });
}

for (const [units, expectedPValue] of [
  [2, 2 / 6],
  [3, 2 / 20],
] as const) {
  test(`${units} uniform clusters per arm never gain false certainty from many cases`, async () => {
    const rows = records()
      .filter((r) => r.period === "followup")
      .map((r, i) => ({
        ...r,
        assignmentUnitKey: key(`${r.arm}-cluster-${i % units}`),
      }));
    const result = await evaluatePilotImpact(
      {
        ...protocol,
        assignmentUnit: "worker_team",
        power: { ...protocol.power, minimumClustersPerArm: units },
      },
      rows,
      {
        blindedQcAttested: true,
        allocationAttested: true,
        digestSeed: key("cluster"),
      },
    );
    assert.equal(result.status, "inconclusive");
    assert.ok(
      Math.abs(result.comparison.exactRandomizationPValue! - expectedPValue) <
        1e-10,
    );
    assert.equal(result.comparison.riskDifferenceInterval, null);
    assert.equal(
      result.measured,
      true,
      "descriptive outcomes remain available",
    );
  });
}

for (const assignmentUnit of ["worker_team", "office"] as const) {
  test(`supports exact assignment-unit permutation inference for ${assignmentUnit} studies once targets pass`, async () => {
    const rows = records()
      .filter((r) => r.period === "followup")
      .map((r, i) => ({
        ...r,
        assignmentUnitKey: key(`${assignmentUnit}-${r.arm}-unit-${i % 4}`),
      }));
    const result = await evaluatePilotImpact(
      {
        ...protocol,
        assignmentUnit,
        power: {
          ...protocol.power,
          plannedOutcomeCountPerArm: 10,
          minimumClustersPerArm: 4,
        },
      },
      rows,
      {
        blindedQcAttested: true,
        allocationAttested: true,
        digestSeed: key(`${assignmentUnit}-reduction`),
      },
    );
    // Out of C(8, 4) = 70 cluster assignments, exactly 2 separate the 4 vs 4 uniform clusters.
    assert.equal(result.status, "reduction_supported");
    assert.ok(
      Math.abs(result.comparison.exactRandomizationPValue! - 2 / 70) < 1e-10,
    );
    assert.equal(result.comparison.riskDifference, -1);
    assert.equal(result.comparison.riskDifferenceInterval, null);
    assert.deepEqual(result.randomizationInference, {
      method: "cluster_permutation_exact",
      permutations: 70,
    });
    assert.match(result.interpretation, /assignment-unit permutation test/);
  });
}

test("cluster permutation p-value matches brute force with unequal caseloads", async () => {
  const treatmentClusters: ClusterFixture[] = [
    { unitKey: "unequal-treatment-small", outcomes: [true] },
    { unitKey: "unequal-treatment-medium", outcomes: [false, false] },
    {
      unitKey: "unequal-treatment-large",
      outcomes: [false, false, false, false],
    },
  ];
  const controlClusters: ClusterFixture[] = [
    { unitKey: "unequal-control-small", outcomes: [true] },
    { unitKey: "unequal-control-medium", outcomes: [true, true, false] },
    {
      unitKey: "unequal-control-large",
      outcomes: [true, true, true, true, false],
    },
  ];
  const result = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "worker_team",
      power: {
        ...protocol.power,
        plannedOutcomeCountPerArm: 7,
        minimumClustersPerArm: 3,
      },
    },
    clusterRows(treatmentClusters, controlClusters),
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("unequal-caseloads"),
    },
  );

  assert.equal(result.comparison.minimumClusterCountMet, true);
  assert.equal(result.comparison.outcomeCountTargetMet, true);
  assert.equal(
    result.comparison.exactRandomizationPValue,
    bruteForceClusterPermutationPValue(treatmentClusters, controlClusters),
  );
  assert.equal(result.comparison.exactRandomizationPValue, 6 / 20);
});

test("cluster permutation p-value matches brute force with unequal arm cluster counts", async () => {
  const treatmentClusters: ClusterFixture[] = [
    { unitKey: "asymmetric-treatment-small", outcomes: [true] },
    {
      unitKey: "asymmetric-treatment-large",
      outcomes: [false, false, false, false],
    },
  ];
  const controlClusters: ClusterFixture[] = [
    { unitKey: "asymmetric-control-one", outcomes: [true, true] },
    { unitKey: "asymmetric-control-two", outcomes: [false, false, false] },
    {
      unitKey: "asymmetric-control-three",
      outcomes: [true, true, true, true, false],
    },
    { unitKey: "asymmetric-control-four", outcomes: [false] },
  ];
  const result = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "office",
      power: {
        ...protocol.power,
        plannedOutcomeCountPerArm: 5,
        minimumClustersPerArm: 2,
      },
    },
    clusterRows(treatmentClusters, controlClusters),
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("asymmetric-cluster-counts"),
    },
  );

  assert.equal(result.comparison.minimumClusterCountMet, true);
  assert.equal(result.comparison.outcomeCountTargetMet, true);
  assert.equal(
    result.comparison.exactRandomizationPValue,
    bruteForceClusterPermutationPValue(treatmentClusters, controlClusters),
  );
  assert.equal(result.comparison.exactRandomizationPValue, 8 / 15);
});

test("does not run cluster inference when an assignment unit appears in both arms", async () => {
  const treatmentClusters: ClusterFixture[] = [
    { unitKey: "shared-unit", outcomes: [true, false] },
    { unitKey: "treatment-unit-two", outcomes: [false, false] },
    { unitKey: "treatment-unit-three", outcomes: [false, true] },
  ];
  const controlClusters: ClusterFixture[] = [
    { unitKey: "shared-unit", outcomes: [false, false] },
    { unitKey: "control-unit-two", outcomes: [true, true] },
    { unitKey: "control-unit-three", outcomes: [false, true] },
  ];
  const result = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "worker_team",
      power: {
        ...protocol.power,
        plannedOutcomeCountPerArm: 1,
        minimumClustersPerArm: 3,
      },
    },
    clusterRows(treatmentClusters, controlClusters),
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("split-assignment-unit"),
    },
  );

  assert.equal(result.comparison.outcomeCountTargetMet, true);
  assert.equal(result.comparison.minimumClusterCountMet, true);
  assert.equal(result.comparison.exactRandomizationPValue, null);
  assert.equal(result.status, "not_measured");
});

test("office cluster-randomized study supports an increase when advisory arm has higher errors", async () => {
  const rows = records()
    .filter((r) => r.period === "followup")
    .map((r, i) => ({
      ...r,
      assignmentUnitKey: key(`office-inc-${r.arm}-unit-${i % 4}`),
      qcError: r.arm === "advisory_available",
    }));
  const result = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "office",
      power: {
        ...protocol.power,
        plannedOutcomeCountPerArm: 10,
        minimumClustersPerArm: 4,
      },
    },
    rows,
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("office-increase"),
    },
  );
  assert.equal(result.status, "increase_supported");
  assert.ok(
    Math.abs(result.comparison.exactRandomizationPValue! - 2 / 70) < 1e-10,
  );
  assert.equal(result.comparison.riskDifference, 1);
  assert.match(
    result.interpretation,
    /office-randomized comparison supports an increase/,
  );
});

test("cluster-randomized studies leave p-value null when cluster or outcome targets fail or outcomes are missing", async () => {
  const baseRows = records()
    .filter((r) => r.period === "followup")
    .map((r, i) => ({
      ...r,
      assignmentUnitKey: key(`team-short-${r.arm}-unit-${i % 4}`),
    }));
  const tooFewClusters = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "worker_team",
      power: { ...protocol.power, minimumClustersPerArm: 5 },
    },
    baseRows,
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("too-few-clusters"),
    },
  );
  assert.equal(tooFewClusters.status, "not_measured");
  assert.equal(tooFewClusters.comparison.exactRandomizationPValue, null);
  assert.equal(tooFewClusters.comparison.minimumClusterCountMet, false);

  const missingRows = baseRows.map((r, i) =>
    i === 0 ? { ...r, qcError: null } : r,
  );
  const incomplete = await evaluatePilotImpact(
    {
      ...protocol,
      assignmentUnit: "worker_team",
      power: { ...protocol.power, minimumClustersPerArm: 4 },
    },
    missingRows,
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("incomplete-cluster"),
    },
  );
  assert.equal(incomplete.status, "not_measured");
  assert.equal(incomplete.comparison.exactRandomizationPValue, null);
});

test("large cluster counts use deterministic Monte Carlo permutation independent of row order", async () => {
  const rows: ImpactOutcomeRow[] = [];
  for (const arm of ["advisory_available", "usual_practice"] as const) {
    for (let u = 0; u < 11; u++) {
      const unitKey = key(`mc-office-${arm}-${u}`);
      for (let c = 0; c < 3; c++) {
        rows.push({
          caseKey: key(`mc-case-${arm}-${u}-${c}`),
          assignmentUnitKey: unitKey,
          arm,
          period: "followup",
          caseMonth: "2026-03",
          qcError: arm === "usual_practice",
          advisoryFlag: "flagged",
          reviewMinutes: 10,
          processingDelayDays: 2,
          burdenValue: 1,
          requiredAssistanceAvailable: true,
          subgroupValues: {},
        });
      }
    }
  }
  const largeProtocol: ImpactProtocolForAnalysis = {
    ...protocol,
    assignmentUnit: "office",
    power: {
      ...protocol.power,
      plannedOutcomeCountPerArm: 20,
      minimumClustersPerArm: 10,
    },
  };
  const first = await evaluatePilotImpact(largeProtocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("mc-seed"),
  });
  const reversed = await evaluatePilotImpact(
    largeProtocol,
    [...rows].reverse(),
    {
      blindedQcAttested: true,
      allocationAttested: true,
      digestSeed: key("mc-seed"),
    },
  );
  assert.equal(first.status, "reduction_supported");
  assert.ok(first.comparison.exactRandomizationPValue! > 0);
  assert.ok(first.comparison.exactRandomizationPValue! < 0.05);
  assert.deepEqual(first.randomizationInference, {
    method: "cluster_permutation_monte_carlo",
    permutations: 20_000,
  });
  assert.equal(
    first.comparison.exactRandomizationPValue,
    reversed.comparison.exactRandomizationPValue,
  );
  assert.ok(first.caveats.some((c) => c.includes("deterministic Monte Carlo")));
});

test("uniform equal case outcomes do not imply a difference", async () => {
  const rows = records().map((r) => ({ ...r, qcError: false }));
  const result = await evaluatePilotImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("equal"),
  });
  assert.equal(result.status, "inconclusive");
  assert.equal(result.comparison.exactRandomizationPValue, 1);
});

test("reports approved subgroup error rates once minimum case support is met", async () => {
  const subgroupProtocol: ImpactProtocolForAnalysis = {
    ...protocol,
    subgroupPlans: [
      {
        dimension: "household_size",
        allowedValues: ["1", "4+"],
        minimumCases: 20,
        lawfulBasisReference: "SUBGROUP-PLAN-1",
      },
    ],
  };
  const result = await evaluatePilotImpact(subgroupProtocol, records(), {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("subgroups"),
  });
  assert.equal(result.subgroups.length, 2);
  for (const group of result.subgroups) {
    assert.equal(group.support, "available");
    assert.ok((group.cases ?? 0) >= 20);
    assert.equal(group.advisoryErrorRate, 0);
    assert.equal(group.usualErrorRate, 1);
  }
});

test("does not support an effect when required assistance was unavailable during baseline", async () => {
  const rows = records();
  rows.find((r) => r.period === "baseline")!.requiredAssistanceAvailable =
    false;
  const result = await evaluatePilotImpact(protocol, rows, {
    blindedQcAttested: true,
    allocationAttested: true,
    digestSeed: key("baseline-assistance"),
  });
  assert.equal(result.status, "not_measured");
  assert.equal(result.comparison.requiredAssistanceFailures, 1);
  assert.match(result.interpretation, /invalid for an effect claim/);
});
