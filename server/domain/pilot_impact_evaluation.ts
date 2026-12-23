// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Computes aggregate intention-to-treat outcomes for a pre-registered comparison of advisory availability with usual practice.
 * @module domain/pilot_impact_evaluation
 * @remarks Data handled: opaque case and assignment-unit keys in memory; only aggregate results are returned. No row-level outcome is retained.
 * Access: pure computation; callers require an authorized study and a separate blinded closed-QC attestation.
 */
import { createHash } from "node:crypto";
import { wilson, type Interval } from "../../shared/wilson.js";

export type ImpactArm = "advisory_available" | "usual_practice";
export type ImpactPeriod = "baseline" | "followup";
export type AdvisoryFlag = "flagged" | "not_flagged" | "unavailable";

export interface ImpactOutcomeRow {
  /** A one-way digest of the local case key, never the case number or personal details. */
  caseKey: string;
  /** A one-way digest or study code for the randomized unit. */
  assignmentUnitKey: string;
  arm: ImpactArm | "baseline";
  period: ImpactPeriod;
  caseMonth: string;
  qcError: boolean | null;
  advisoryFlag: AdvisoryFlag;
  reviewMinutes: number | null;
  processingDelayDays: number | null;
  burdenValue: number | null;
  requiredAssistanceAvailable: boolean;
  subgroupValues: Record<string, string>;
}

export interface ImpactProtocolForAnalysis {
  assignmentUnit: "case" | "worker_team" | "office";
  analysisMethod?:
    | "fisher_exact_complete_case_randomization"
    | "cluster_permutation_complete_randomization";
  baseline: { start: string; end: string };
  followup: { start: string; end: string };
  power: {
    plannedOutcomeCountPerArm: number;
    minimumClustersPerArm: number;
    alpha: number;
    targetPower: number;
    minimumDetectableReduction: number;
    method: string;
  };
  subgroupPlans: {
    dimension: "household_size" | "geography";
    allowedValues: string[];
    minimumCases: number;
    lawfulBasisReference: string;
  }[];
}

export interface ImpactArmSummary {
  assigned: number;
  qcOutcomes: number;
  errors: number;
  missingQcOutcomes: number;
  errorRate: Interval;
  clusters: number;
  flagged: number;
  falseFlags: number;
  missedErrors: number;
  meanReviewMinutes: number | null;
  meanProcessingDelayDays: number | null;
  meanBurdenValue: number | null;
}

export interface PilotImpactResult {
  measured: boolean;
  status:
    | "not_measured"
    | "inconclusive"
    | "reduction_supported"
    | "increase_supported";
  interpretation: string;
  randomizationInference: {
    method:
      | "unavailable"
      | "fisher_exact"
      | "cluster_permutation_exact"
      | "cluster_permutation_monte_carlo";
    permutations: number | null;
  };
  outcomeSource: "independently_attested_closed_random_qc";
  blindedQcAttested: true;
  allocationAttested: true;
  baseline: {
    assigned: number;
    qcOutcomes: number;
    errors: number;
    missingQcOutcomes: number;
    errorRate: Interval;
    meanReviewMinutes: number | null;
    meanProcessingDelayDays: number | null;
    meanBurdenValue: number | null;
  };
  comparison: {
    advisoryAvailable: ImpactArmSummary;
    usualPractice: ImpactArmSummary;
    riskDifference: number | null;
    riskDifferenceInterval: { low: number; high: number } | null;
    exactRandomizationPValue: number | null;
    conservativeMissingOutcomeBounds: { low: number; high: number } | null;
    outcomeCountTargetMet: boolean;
    minimumClusterCountMet: boolean;
    requiredAssistanceFailures: number;
  };
  subgroups: {
    dimension: string;
    value: string;
    support: "available" | "below_minimum" | "unmeasured";
    cases?: number;
    advisoryErrorRate?: number | null;
    usualErrorRate?: number | null;
  }[];
  powerPlan: ImpactProtocolForAnalysis["power"];
  caveats: string[];
}

const MEANINGFUL = (n: number, sum: number): number | null =>
  n ? sum / n : null;

function summarize(rows: readonly ImpactOutcomeRow[]): ImpactArmSummary {
  const known = rows.filter((r) => r.qcError !== null);
  const errors = known.filter((r) => r.qcError).length;
  const units = new Set(rows.map((r) => r.assignmentUnitKey));
  const flagged = known.filter((r) => r.advisoryFlag === "flagged").length;
  const falseFlags = known.filter(
    (r) => r.advisoryFlag === "flagged" && r.qcError === false,
  ).length;
  const missedErrors = known.filter(
    (r) => r.advisoryFlag === "not_flagged" && r.qcError === true,
  ).length;
  const reviews = rows.flatMap((r) =>
    r.reviewMinutes === null ? [] : [r.reviewMinutes],
  );
  const delays = rows.flatMap((r) =>
    r.processingDelayDays === null ? [] : [r.processingDelayDays],
  );
  const burdens = rows.flatMap((r) =>
    r.burdenValue === null ? [] : [r.burdenValue],
  );
  return {
    assigned: rows.length,
    qcOutcomes: known.length,
    errors,
    missingQcOutcomes: rows.length - known.length,
    errorRate: wilson(errors, known.length),
    clusters: units.size,
    flagged,
    falseFlags,
    missedErrors,
    meanReviewMinutes: MEANINGFUL(
      reviews.length,
      reviews.reduce((a, b) => a + b, 0),
    ),
    meanProcessingDelayDays: MEANINGFUL(
      delays.length,
      delays.reduce((a, b) => a + b, 0),
    ),
    meanBurdenValue: MEANINGFUL(
      burdens.length,
      burdens.reduce((a, b) => a + b, 0),
    ),
  };
}

/**
 * Two-sided Fisher exact randomization test, conditional on fixed arm counts
 * and total errors. The recurrence computes hypergeometric probabilities in
 * log space, avoiding large factorials and loss of precision for sparse tables.
 */
function exactCasePValue(t: ImpactArmSummary, c: ImpactArmSummary): number {
  const treatment = t.assigned;
  const control = c.assigned;
  const totalErrors = t.errors + c.errors;
  const minimumTreatmentErrors = Math.max(0, totalErrors - control);
  const maximumTreatmentErrors = Math.min(treatment, totalErrors);
  const observedErrors = t.errors;
  if (
    !Number.isSafeInteger(treatment) ||
    !Number.isSafeInteger(control) ||
    !Number.isSafeInteger(t.errors) ||
    !Number.isSafeInteger(c.errors) ||
    treatment <= 0 ||
    control <= 0 ||
    t.errors < 0 ||
    c.errors < 0 ||
    t.errors > treatment ||
    c.errors > control
  )
    throw new Error("Fisher exact test received invalid case counts.");

  let denominatorLog = Number.NEGATIVE_INFINITY;
  let numeratorLog = Number.NEGATIVE_INFINITY;
  const addLogMass = (logMass: number) => {
    const add = (current: number, value: number) => {
      if (!Number.isFinite(current)) return value;
      const maximum = Math.max(current, value);
      return maximum + Math.log1p(Math.exp(Math.min(current, value) - maximum));
    };
    denominatorLog = add(denominatorLog, logMass);
    // Include probability ties despite floating-point rounding in the recurrence.
    if (logMass <= 1e-12) numeratorLog = add(numeratorLog, logMass);
  };

  let logMass = 0;
  addLogMass(logMass);
  for (let errors = observedErrors; errors < maximumTreatmentErrors; errors++) {
    logMass +=
      Math.log(treatment - errors) -
      Math.log(errors + 1) +
      Math.log(totalErrors - errors) -
      Math.log(control - totalErrors + errors + 1);
    addLogMass(logMass);
  }

  logMass = 0;
  for (let errors = observedErrors; errors > minimumTreatmentErrors; errors--) {
    logMass +=
      Math.log(errors) -
      Math.log(treatment - errors + 1) +
      Math.log(control - totalErrors + errors) -
      Math.log(totalErrors - errors + 1);
    addLogMass(logMass);
  }
  return Math.max(0, Math.min(1, Math.exp(numeratorLog - denominatorLog)));
}

const EXACT_CLUSTER_PERMUTATION_LIMIT = 200_000;
const MONTE_CARLO_CLUSTER_PERMUTATIONS = 20_000;

interface ClusterOutcome {
  unitKey: string;
  assigned: number;
  errors: number;
}

interface ClusterPermutationResult {
  pValue: number;
  method: "exact" | "monte_carlo";
  permutations: number;
}

function summarizeClusters(
  rows: readonly ImpactOutcomeRow[],
): Map<string, ClusterOutcome> {
  const map = new Map<string, ClusterOutcome>();
  for (const r of rows) {
    const existing = map.get(r.assignmentUnitKey);
    const err = r.qcError ? 1 : 0;
    if (existing) {
      existing.assigned++;
      existing.errors += err;
    } else {
      map.set(r.assignmentUnitKey, {
        unitKey: r.assignmentUnitKey,
        assigned: 1,
        errors: err,
      });
    }
  }
  return map;
}

/**
 * Two-sided assignment-unit permutation test for complete cluster-randomized
 * outcomes, conditional on fixed arm cluster counts. Uses exact enumeration
 * when C(M, M_T) <= EXACT_CLUSTER_PERMUTATION_LIMIT and deterministic Monte
 * Carlo resampling otherwise.
 */
async function clusterPermutationPValue(
  treatmentClusters: readonly ClusterOutcome[],
  controlClusters: readonly ClusterOutcome[],
  observedRiskDifference: number,
  digestSeed?: string,
): Promise<ClusterPermutationResult> {
  const sortedTreatment = [...treatmentClusters].sort((a, b) =>
    a.unitKey.localeCompare(b.unitKey),
  );
  const sortedControl = [...controlClusters].sort((a, b) =>
    a.unitKey.localeCompare(b.unitKey),
  );
  const allClusters = [...sortedTreatment, ...sortedControl].sort((a, b) =>
    a.unitKey.localeCompare(b.unitKey),
  );
  const seedMaterial = [
    digestSeed ?? "",
    String(sortedTreatment.length),
    String(sortedControl.length),
    ...allClusters.map((cl) => `${cl.unitKey}:${cl.errors}:${cl.assigned}`),
  ].join("|");
  const seedHex = createHash("sha256").update(seedMaterial).digest("hex");
  const treatmentCount = sortedTreatment.length;
  const totalAssigned = allClusters.reduce((sum, cl) => sum + cl.assigned, 0);
  const totalErrors = allClusters.reduce((sum, cl) => sum + cl.errors, 0);
  const observedMagnitude = Math.abs(observedRiskDifference);
  const isExtreme = (difference: number) =>
    Math.abs(difference) >= observedMagnitude - 1e-12;

  const combinationsCapped = (n: number, k: number, cap: number): number => {
    const choose = Math.min(k, n - k);
    let count = 1n;
    for (let i = 1; i <= choose; i++) {
      count = (count * BigInt(n - choose + i)) / BigInt(i);
      if (count > BigInt(cap)) return cap + 1;
    }
    return Number(count);
  };
  const totalAssignments = combinationsCapped(
    allClusters.length,
    treatmentCount,
    EXACT_CLUSTER_PERMUTATION_LIMIT,
  );

  if (totalAssignments <= EXACT_CLUSTER_PERMUTATION_LIMIT) {
    let extreme = 0;
    const enumerate = (
      start: number,
      selected: number,
      assigned: number,
      errors: number,
    ) => {
      if (selected === treatmentCount) {
        const treatmentRate = errors / assigned;
        const controlRate = (totalErrors - errors) / (totalAssigned - assigned);
        if (isExtreme(treatmentRate - controlRate)) extreme++;
        return;
      }
      const remaining = treatmentCount - selected;
      for (
        let index = start;
        index <= allClusters.length - remaining;
        index++
      ) {
        const cluster = allClusters[index];
        enumerate(
          index + 1,
          selected + 1,
          assigned + cluster.assigned,
          errors + cluster.errors,
        );
      }
    };
    enumerate(0, 0, 0, 0);
    return {
      pValue: extreme / totalAssignments,
      method: "exact",
      permutations: totalAssignments,
    };
  }

  let randomState = Number.parseInt(seedHex.slice(0, 8), 16) >>> 0;
  const random = () => {
    randomState = (randomState + 0x6d2b79f5) >>> 0;
    let value = randomState;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
  let extreme = 0;
  for (let sample = 0; sample < MONTE_CARLO_CLUSTER_PERMUTATIONS; sample++) {
    if (sample > 0 && sample % 256 === 0)
      await new Promise<void>((resolve) => setImmediate(resolve));
    const indices = Array.from({ length: allClusters.length }, (_, i) => i);
    let assigned = 0;
    let errors = 0;
    for (let i = 0; i < treatmentCount; i++) {
      const selected = i + Math.floor(random() * (indices.length - i));
      [indices[i], indices[selected]] = [indices[selected], indices[i]];
      const cluster = allClusters[indices[i]];
      assigned += cluster.assigned;
      errors += cluster.errors;
    }
    const treatmentRate = errors / assigned;
    const controlRate = (totalErrors - errors) / (totalAssigned - assigned);
    if (isExtreme(treatmentRate - controlRate)) extreme++;
  }
  return {
    // The plus-one correction includes the observed assignment in Monte Carlo inference.
    pValue: (extreme + 1) / (MONTE_CARLO_CLUSTER_PERMUTATIONS + 1),
    method: "monte_carlo",
    permutations: MONTE_CARLO_CLUSTER_PERMUTATIONS,
  };
}

function subgroupSummaries(
  rows: readonly ImpactOutcomeRow[],
  plans: ImpactProtocolForAnalysis["subgroupPlans"],
): PilotImpactResult["subgroups"] {
  const followup = rows.filter((r) => r.period === "followup");
  return plans.flatMap((plan) =>
    plan.allowedValues.map((value) => {
      const members = followup.filter(
        (r) => r.subgroupValues[plan.dimension] === value,
      );
      if (members.length < plan.minimumCases)
        return {
          dimension: plan.dimension,
          value,
          support: "below_minimum" as const,
        };
      const treatment = members.filter((r) => r.arm === "advisory_available");
      const control = members.filter((r) => r.arm === "usual_practice");
      const t = summarize(treatment).errorRate.estimate;
      const c = summarize(control).errorRate.estimate;
      return {
        dimension: plan.dimension,
        value,
        support:
          t === null || c === null
            ? ("unmeasured" as const)
            : ("available" as const),
        cases: members.length,
        advisoryErrorRate: t,
        usualErrorRate: c,
      };
    }),
  );
}

/**
 * Summarizes a pre-registered randomized comparison. Rows are never returned;
 * missing QC outcomes remain in the assigned denominator and receive worst-case
 * effect bounds. A directional effect is supported only when both the planned
 * outcome count and cluster support are met and the conservative bounds agree.
 */
export async function evaluatePilotImpact(
  protocol: ImpactProtocolForAnalysis,
  rows: readonly ImpactOutcomeRow[],
  options: {
    blindedQcAttested: boolean;
    allocationAttested: boolean;
    digestSeed?: string;
  },
): Promise<PilotImpactResult> {
  if (!options.blindedQcAttested || !options.allocationAttested)
    throw new RangeError(
      "independent blinded QC and allocation attestations are required",
    );
  if (!rows.length)
    return {
      measured: false,
      status: "not_measured",
      interpretation:
        "No eligible records were supplied; no effect is measured.",
      randomizationInference: { method: "unavailable", permutations: null },
      outcomeSource: "independently_attested_closed_random_qc",
      blindedQcAttested: true,
      allocationAttested: true,
      baseline: {
        assigned: 0,
        qcOutcomes: 0,
        errors: 0,
        missingQcOutcomes: 0,
        errorRate: wilson(0, 0),
        meanReviewMinutes: null,
        meanProcessingDelayDays: null,
        meanBurdenValue: null,
      },
      comparison: {
        advisoryAvailable: summarize([]),
        usualPractice: summarize([]),
        riskDifference: null,
        riskDifferenceInterval: null,
        exactRandomizationPValue: null,
        conservativeMissingOutcomeBounds: null,
        outcomeCountTargetMet: false,
        minimumClusterCountMet: false,
        requiredAssistanceFailures: 0,
      },
      subgroups: subgroupSummaries([], protocol.subgroupPlans),
      powerPlan: protocol.power,
      caveats: ["No agency outcome records were evaluated."],
    };

  const followup = rows.filter((r) => r.period === "followup");
  const baselineRows = rows.filter((r) => r.period === "baseline");
  const treatment = followup.filter((r) => r.arm === "advisory_available");
  const control = followup.filter((r) => r.arm === "usual_practice");
  const baseline = summarize(baselineRows);
  const t = summarize(treatment);
  const c = summarize(control);
  const assistanceFailures = rows.filter(
    (r) => !r.requiredAssistanceAvailable,
  ).length;
  const countTargetMet =
    t.qcOutcomes >= protocol.power.plannedOutcomeCountPerArm &&
    c.qcOutcomes >= protocol.power.plannedOutcomeCountPerArm;
  const clusterTargetMet =
    t.clusters >= protocol.power.minimumClustersPerArm &&
    c.clusters >= protocol.power.minimumClustersPerArm;
  const riskDifference =
    t.errorRate.estimate === null || c.errorRate.estimate === null
      ? null
      : t.errorRate.estimate - c.errorRate.estimate;
  // Never turn a degenerate within-arm bootstrap into evidence of an effect.
  // Case-randomized studies use Fisher's exact test; cluster-randomized studies
  // (worker_team and office) use an assignment-unit permutation test when
  // outcomes are complete, clusters are disjoint across arms, and planned
  // outcome and cluster targets pass.
  const caseInferenceSupported =
    protocol.assignmentUnit === "case" &&
    (protocol.analysisMethod === undefined ||
      protocol.analysisMethod === "fisher_exact_complete_case_randomization") &&
    followup.every((r) => r.assignmentUnitKey === r.caseKey) &&
    t.clusters === t.assigned &&
    c.clusters === c.assigned &&
    new Set(followup.map((r) => r.assignmentUnitKey)).size ===
      followup.length &&
    t.assigned > 0 &&
    c.assigned > 0 &&
    t.missingQcOutcomes === 0 &&
    c.missingQcOutcomes === 0;

  let clusterPermutation: ClusterPermutationResult | null = null;
  if (
    (protocol.assignmentUnit === "worker_team" ||
      protocol.assignmentUnit === "office") &&
    (protocol.analysisMethod === undefined ||
      protocol.analysisMethod ===
        "cluster_permutation_complete_randomization") &&
    countTargetMet &&
    clusterTargetMet &&
    t.assigned > 0 &&
    c.assigned > 0 &&
    t.missingQcOutcomes === 0 &&
    c.missingQcOutcomes === 0 &&
    riskDifference !== null
  ) {
    const treatmentClusters = summarizeClusters(treatment);
    const controlClusters = summarizeClusters(control);
    const unitsDisjoint = [...treatmentClusters.keys()].every(
      (unitKey) => !controlClusters.has(unitKey),
    );
    if (
      unitsDisjoint &&
      treatmentClusters.size > 0 &&
      controlClusters.size > 0
    ) {
      clusterPermutation = await clusterPermutationPValue(
        [...treatmentClusters.values()],
        [...controlClusters.values()],
        riskDifference,
        options.digestSeed,
      );
    }
  }

  const exactPValue = caseInferenceSupported
    ? exactCasePValue(t, c)
    : (clusterPermutation?.pValue ?? null);
  const randomizationInference = caseInferenceSupported
    ? { method: "fisher_exact" as const, permutations: null }
    : clusterPermutation
      ? {
          method:
            clusterPermutation.method === "monte_carlo"
              ? ("cluster_permutation_monte_carlo" as const)
              : ("cluster_permutation_exact" as const),
          permutations: clusterPermutation.permutations,
        }
      : { method: "unavailable" as const, permutations: null };
  const missingBounds =
    t.assigned === 0 || c.assigned === 0
      ? null
      : {
          low:
            t.errors / t.assigned -
            (c.errors + c.missingQcOutcomes) / c.assigned,
          high:
            (t.errors + t.missingQcOutcomes) / t.assigned -
            c.errors / c.assigned,
        };
  const supported =
    assistanceFailures === 0 &&
    countTargetMet &&
    clusterTargetMet &&
    exactPValue !== null &&
    missingBounds !== null;
  let status: PilotImpactResult["status"] = "not_measured";
  let interpretation =
    "Outcomes are summarized, but the pre-registered support requirements are not met. No effect claim is made.";
  if (supported) {
    status = "inconclusive";
    const unitLabel =
      protocol.assignmentUnit === "worker_team"
        ? "worker-team"
        : protocol.assignmentUnit === "office"
          ? "office"
          : "case";
    const methodPhrase =
      protocol.assignmentUnit === "case"
        ? "the two-sided Fisher exact test"
        : clusterPermutation?.method === "monte_carlo"
          ? `the two-sided assignment-unit permutation test (${clusterPermutation.permutations} deterministic Monte Carlo cluster re-assignments)`
          : `the two-sided exact assignment-unit permutation test (${clusterPermutation?.permutations ?? 0} cluster assignments)`;
    if (missingBounds.high < 0 && exactPValue <= protocol.power.alpha) {
      status = "reduction_supported";
      interpretation = `The complete ${unitLabel}-randomized comparison supports a reduction under ${methodPhrase}. This is not an effect-size confidence interval.`;
    } else if (missingBounds.low > 0 && exactPValue <= protocol.power.alpha) {
      status = "increase_supported";
      interpretation = `The complete ${unitLabel}-randomized comparison supports an increase under ${methodPhrase}. This is not an effect-size confidence interval.`;
    } else {
      interpretation =
        "The outcomes do not establish a directional effect under the pre-registered analysis and conservative missing-outcome bounds.";
    }
  } else if (assistanceFailures) {
    interpretation =
      "Required assistance was not available for some follow-up records. The evaluation is invalid for an effect claim.";
  }

  const caveats = [
    "Outcome source and blindness are independently attested by a signed-in agency user; the software does not inspect the source QC file.",
    "The allocation file is matched to a separate reviewer’s randomization attestation; the software does not reproduce the random draw or independently verify source records.",
    "Model flags, staff corrections, and case dispositions are not QC error labels.",
    "The primary comparison is intention-to-treat by assigned arm; baseline measures are descriptive only.",
    "Directional inference uses a two-sided Fisher exact test for complete case-randomized outcomes, or a two-sided assignment-unit permutation test for complete worker-team or office cluster-randomized outcomes with fixed arm unit counts. No risk-difference confidence interval is estimated.",
    "Incomplete QC outcomes or studies below planned outcome or cluster targets receive descriptive summaries only; no directional effect is claimed.",
    "Randomization inference does not repair non-random assignment, spillover, or a changed federal QC sample.",
  ];
  if (clusterPermutation?.method === "monte_carlo")
    caveats.push(
      `Cluster randomization p-value was estimated from ${clusterPermutation.permutations} deterministic Monte Carlo cluster re-assignments (with the observed assignment included in numerator and denominator) because exact enumeration exceeded ${EXACT_CLUSTER_PERMUTATION_LIMIT} combinations.`,
    );
  if (!countTargetMet)
    caveats.push(
      "The planned number of closed QC outcomes per arm was not reached.",
    );
  if (!clusterTargetMet)
    caveats.push(
      "The planned minimum number of assignment units per arm was not reached.",
    );
  if (t.missingQcOutcomes || c.missingQcOutcomes)
    caveats.push(
      "Missing outcomes are not imputed; conservative bounds show their possible effect on the risk difference.",
    );
  if (assistanceFailures)
    caveats.push(
      "Required assistance availability failed the protocol safeguard.",
    );

  return {
    measured: t.qcOutcomes + c.qcOutcomes > 0,
    status,
    interpretation,
    randomizationInference,
    outcomeSource: "independently_attested_closed_random_qc",
    blindedQcAttested: true,
    allocationAttested: true,
    baseline: {
      assigned: baselineRows.length,
      qcOutcomes: baseline.qcOutcomes,
      errors: baseline.errors,
      missingQcOutcomes: baseline.missingQcOutcomes,
      errorRate: baseline.errorRate,
      meanReviewMinutes: baseline.meanReviewMinutes,
      meanProcessingDelayDays: baseline.meanProcessingDelayDays,
      meanBurdenValue: baseline.meanBurdenValue,
    },
    comparison: {
      advisoryAvailable: t,
      usualPractice: c,
      riskDifference,
      riskDifferenceInterval: null,
      exactRandomizationPValue: exactPValue,
      conservativeMissingOutcomeBounds: missingBounds,
      outcomeCountTargetMet: countTargetMet,
      minimumClusterCountMet: clusterTargetMet,
      requiredAssistanceFailures: assistanceFailures,
    },
    subgroups: subgroupSummaries(rows, protocol.subgroupPlans),
    powerPlan: protocol.power,
    caveats,
  };
}
