// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Computes aggregate intention-to-treat outcomes for a pre-registered comparison of advisory availability with usual practice.
 * @module domain/pilot_impact_evaluation
 * @remarks Data handled: opaque case and assignment-unit keys in memory; only aggregate results are returned. No row-level outcome is retained.
 * Access: pure computation; callers require an authorized study and a separate blinded closed-QC attestation.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { wilson, type Interval } from "../../shared/wilson.js";
import { packageRoot } from "./second_look_rules.js";
import { DomainError } from "./errors.js";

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

function resolveStatsPython(): string {
  const configured = process.env.ML_PYTHON?.trim();
  return configured?.length ? configured : "python3";
}

function runScipyStats<T>(payload: Record<string, unknown>): Promise<T> {
  const scriptPath = join(packageRoot(), "ml_pipeline/pilot_impact_stats.py");
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (reason: "process" | "result"): void => {
      if (settled) return;
      settled = true;
      reject(
        new DomainError(
          "impact_statistics_failed",
          reason === "process"
            ? "The SciPy analysis failed. Verify the Python runtime and SciPy dependency; no result was saved."
            : "The SciPy analysis returned an invalid result; no study result was saved.",
          503,
        ),
      );
    };
    const succeed = (value: T): void => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const child = execFile(
      resolveStatsPython(),
      ["-I", scriptPath],
      {
        encoding: "utf8",
        timeout: 60_000,
        killSignal: "SIGKILL",
        maxBuffer: 4 * 1024 * 1024,
        env: {
          PATH: process.env.PATH,
          OMP_NUM_THREADS: "1",
          OPENBLAS_NUM_THREADS: "1",
        },
      },
      (error, stdout) => {
        if (error) {
          fail("process");
          return;
        }
        try {
          succeed(JSON.parse(stdout) as T);
        } catch {
          fail("result");
        }
      },
    );
    child.stdin?.on("error", () => fail("process"));
    child.stdin?.end(JSON.stringify(payload));
  });
}

/**
 * Two-sided Fisher exact randomization test via scipy.stats.fisher_exact,
 * conditional on fixed arm counts and total errors.
 */
async function exactCasePValue(
  t: ImpactArmSummary,
  c: ImpactArmSummary,
): Promise<number> {
  const res = await runScipyStats<{ pValue: number }>({
    mode: "fisher_exact",
    treatmentErrors: t.errors,
    treatmentAssigned: t.assigned,
    controlErrors: c.errors,
    controlAssigned: c.assigned,
  });
  return res.pValue;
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
 * Two-sided assignment-unit permutation test via scipy.stats.permutation_test
 * for complete cluster-randomized outcomes, conditional on fixed arm cluster
 * counts. Uses exact enumeration when C(M, M_T) <= EXACT_CLUSTER_PERMUTATION_LIMIT
 * and deterministic Monte Carlo resampling otherwise.
 */
async function clusterPermutationPValue(
  treatmentClusters: readonly ClusterOutcome[],
  controlClusters: readonly ClusterOutcome[],
  _observedRiskDifference: number,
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

  return runScipyStats<ClusterPermutationResult>({
    mode: "cluster_permutation",
    treatmentClusters: sortedTreatment.map((cl) => ({
      assigned: cl.assigned,
      errors: cl.errors,
    })),
    controlClusters: sortedControl.map((cl) => ({
      assigned: cl.assigned,
      errors: cl.errors,
    })),
    exactLimit: EXACT_CLUSTER_PERMUTATION_LIMIT,
    monteCarloResamples: MONTE_CARLO_CLUSTER_PERMUTATIONS,
    seedHex,
  });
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
    ? await exactCasePValue(t, c)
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
