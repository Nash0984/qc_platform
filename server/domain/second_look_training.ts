// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Trains and evaluates an agency-local Recheck flagged cases list candidate from cleared random SNAP QC reviews. Training, validation and final evaluation are separated by sample year; the final year is never passed to the learner. A candidate is evidence-bearing but is never activated here.
 * @module domain/second_look_training
 * @see 7 CFR 275.11; docs/SECOND_LOOK_DESIGN.md; X-16.49
 * @remarks
 * Data handled: closed-review features and frozen labels in memory. Only aggregates, the candidate artifact, and evidence digests are retained; no case identifiers or feature rows are saved. Results are scoped to the agency database.
 * Access: a human with `second_look:configure` or `second_look:train` may request training; `second_look:configure`, `second_look:read` or `second_look:train` may read aggregate run history.
 */
import { createHash, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Db } from "../db/client.js";
import { q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import type { QcRules } from "./qc_rules.js";
import {
  loadLabelledCases,
  type ErrorLabelRule,
  type LabelledSet,
} from "./labelled_cases.js";
import {
  backtest,
  type BacktestResult,
  type LabelledCase,
} from "./second_look_backtest.js";
import { fairnessReport, type FairnessReport } from "./second_look_fairness.js";
import {
  evaluateConformalCalibration,
  type CalibrationEvaluation,
} from "./conformal_calibration.js";
import {
  learnRules,
  TRAIN_LIMITS,
  type ModelCard,
} from "./second_look_train.js";
import { capacityAnalysis } from "./second_look_capacity.js";
import {
  voteCapacitySweep,
  type VoteCapacitySweepRow,
} from "./second_look_voting.js";
import { publishLearned } from "./second_look_publish.js";
import {
  indexRules,
  loadDeliveredList,
  packageRoot,
  runningCodeSha256,
  SECOND_LOOK_DIR,
} from "./second_look_rules.js";
import type { SecondLookSettingsService } from "./second_look_settings.js";
import { DomainError } from "./errors.js";
import { loadPublicHypotheses } from "./public_qc_hypotheses.js";
import {
  ELEMENT_CODES,
  elementLabel,
  elementOutcomeKnown,
  learnElementRules,
} from "./second_look_elements.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const STRATA = ["1", "2-3", "4+"] as const;
export const TRAINING_PIPELINE_FILES = [
  "server/domain/second_look_training.ts",
  "server/domain/labelled_cases.ts",
  "server/domain/second_look_features.ts",
  "server/domain/second_look_train.ts",
  "server/domain/conformal_calibration.ts",
  "server/domain/second_look_voting.ts",
  "server/domain/public_qc_hypotheses.ts",
  "server/domain/bgl_candidate_mining.ts",
  "server/domain/bgl_rule_normalization.ts",
  "ml_pipeline/bgl_candidate_mining.py",
  "uv.lock",
  "server/domain/second_look_elements.ts",
  "server/domain/second_look_backtest.ts",
  "server/domain/second_look_capacity.ts",
  "server/domain/second_look_fairness.ts",
  "server/domain/second_look_publish.ts",
  "server/domain/second_look_rules.ts",
  "server/domain/qc_rules.ts",
  "server/domain/calc.ts",
  "server/iee/case_for_recompute.ts",
  "shared/wilson.ts",
  "settings/data/fns-380-1-codes.json",
  "server/rules/evaluate.ts",
  "server/rules/expr.ts",
  "server/rules/ruleset.ts",
] as const;

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort(comparePaths)
      .map((key) => `${JSON.stringify(key)}:${stableJson(record[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** Fingerprint the full in-memory feature/label input without retaining case keys or rows. */
export function trainingInputSha256(
  cases: readonly LabelledCase[],
  errorLabel: ErrorLabelRule,
  referencePoolSha256?: string,
): string {
  const rows = cases
    .map((c) =>
      stableJson({
        key: c.key,
        month: c.month,
        features: c.features,
        error: c.error,
        errorDollars: c.errorDollars,
        groups: c.groups ?? null,
        elements: c.elements ?? null,
        errorDirection: c.errorDirection ?? null,
      }),
    )
    .sort(comparePaths);
  return createHash("sha256")
    .update(
      stableJson({
        schemaVersion: 1,
        errorLabel,
        rows,
        ...(referencePoolSha256 ? { referencePoolSha256 } : {}),
      }),
    )
    .digest("hex");
}

/** Digest the exact source files used for label construction, training, evaluation, and candidate handling. */
export function trainingPipelineSha256(root: string = packageRoot()): string {
  const lines = TRAINING_PIPELINE_FILES.map((file) => {
    const bytes = readFileSync(join(root, file));
    return `${createHash("sha256").update(bytes).digest("hex")}  ${file}\n`;
  }).join("");
  return createHash("sha256").update(lines).digest("hex");
}

/** Minimum evidence for each chronological slice. These are candidate-generation floors, not approval thresholds. */
export const TRAINING_MINIMUMS = {
  trainingPerHouseholdStratum: TRAIN_LIMITS.minSupport,
  validationPerHouseholdStratum: TRAIN_LIMITS.minValidation,
  evaluationCases: 100,
  evaluationErrors: 10,
  evaluationNoErrors: 10,
} as const;

export interface TrainingMetrics {
  nCases: number;
  nScored: number;
  nUnavailable: number;
  nUnavailableErrors: number;
  nFlagged: number;
  flagRate: BacktestResult["flagRate"];
  baseRate: BacktestResult["baseRate"];
  precision: BacktestResult["precision"];
  falseFlagRate: BacktestResult["falseFlagRate"];
  specificity: BacktestResult["specificity"];
  confusion: BacktestResult["confusion"];
  recall: BacktestResult["recall"];
  lift: number | null;
  liftLow: number | null;
  dollarRecall: number | null;
  dollarsPerFlag: number | null;
  errorDirections: BacktestResult["errorDirections"];
}

export interface TrainingRun {
  id: string;
  status: "candidate" | "no_result" | "evidence_failed";
  createdAt: string;
  requestedBy: string;
  candidateFile: string | null;
  candidateSha256: string | null;
  inputSha256: string | null;
  trainingCodeSha256: string | null;
  scoringCodeSha256: string | null;
  evidenceId: string | null;
  evidencePassed: boolean | null;
  training: { year: string[]; nCases: number; nErrors: number };
  validation: { year: string | null; nCases: number; nErrors: number };
  evaluation: {
    year: string | null;
    nCases: number;
    nErrors: number;
    candidate: TrainingMetrics | null;
    approvedBaseline: {
      listFile: string;
      version: number;
      metrics: TrainingMetrics;
    } | null;
    fairness: ReturnType<typeof fairnessReport> | null;
    fairnessAll?: FairnessReport[];
    calibration?: CalibrationEvaluation;
    capacity?: ReturnType<typeof capacityAnalysis>;
    voteCapacity?: VoteCapacitySweepRow[];
  };
  skipped: LabelledSet["skipped"];
  noResultReason: string | null;
  modelCard: ModelCard | null;
  evidenceFailure: string | null;
  elements: ElementTrainingResult[];
}

export interface ElementTrainingResult {
  code: string;
  name: string;
  status: TrainingRun["status"];
  nTrain: number;
  nValidation: number;
  nEvaluation: number;
  nEvaluationErrors: number;
  nUnknownLabels: number;
  reason: string;
  candidateFile: string | null;
  candidateSha256: string | null;
  evidenceId: string | null;
  evidencePassed: boolean | null;
  evaluation: TrainingMetrics | null;
  modelCard: ModelCard | null;
}

interface TrainingRunRow {
  id: string;
  requested_by: string;
  status: TrainingRun["status"];
  candidate_file: string | null;
  candidate_sha256: string | null;
  input_sha256: string | null;
  training_code_sha256: string | null;
  scoring_code_sha256: string | null;
  evidence_id: string | null;
  evidence_passed: boolean | null;
  training: TrainingRun["training"];
  validation: TrainingRun["validation"];
  evaluation: TrainingRun["evaluation"];
  skipped: LabelledSet["skipped"];
  no_result_reason: string | null;
  model_card: ModelCard | null;
  evidence_failure: string | null;
  created_at: Date | string;
  elements: ElementTrainingResult[];
}

const metrics = (r: BacktestResult): TrainingMetrics => ({
  nCases: r.nCases,
  nScored: r.nScored,
  nUnavailable: r.nUnavailable,
  nUnavailableErrors: r.nUnavailableErrors,
  nFlagged: r.nFlagged,
  flagRate: r.flagRate,
  baseRate: r.baseRate,
  precision: r.precision,
  falseFlagRate: r.falseFlagRate,
  specificity: r.specificity,
  confusion: r.confusion,
  recall: r.recall,
  lift: r.lift,
  liftLow: r.liftLow,
  dollarRecall: r.dollarRecall,
  dollarsPerFlag: r.dollarsPerFlag,
  errorDirections: r.errorDirections,
});

const stratum = (c: LabelledCase): (typeof STRATA)[number] | null => {
  const hh = c.features.HH_size_n;
  if (!hh?.ok) return null;
  return hh.value <= 1 ? "1" : hh.value <= 3 ? "2-3" : "4+";
};

const countErrors = (cases: readonly LabelledCase[]) =>
  cases.filter((c) => c.error).length;

/** Split by complete calendar years so a later case never contributes to an earlier stage. */
export function splitTrainingYears(cases: readonly LabelledCase[]) {
  const years = [...new Set(cases.map((c) => c.month.slice(0, 4)))].sort(
    comparePaths,
  );
  if (years.length < 3)
    return {
      years,
      train: [] as LabelledCase[],
      validation: [] as LabelledCase[],
      evaluation: [] as LabelledCase[],
      reason:
        "At least three distinct sample years with cleared, scoreable SNAP QC reviews are needed for separate training, validation, and untouched evaluation.",
    };
  const evaluationYear = years.at(-1)!;
  const validationYear = years.at(-2)!;
  const trainYears = years.slice(0, -2);
  const train = cases.filter((c) => trainYears.includes(c.month.slice(0, 4)));
  const validation = cases.filter(
    (c) => c.month.slice(0, 4) === validationYear,
  );
  const evaluation = cases.filter(
    (c) => c.month.slice(0, 4) === evaluationYear,
  );
  const failures: string[] = [];
  for (const s of STRATA) {
    const n = train.filter((c) => stratum(c) === s).length;
    if (n < TRAINING_MINIMUMS.trainingPerHouseholdStratum)
      failures.push(
        `training household-size group ${s}: ${n} cases; need ${TRAINING_MINIMUMS.trainingPerHouseholdStratum}`,
      );
    const v = validation.filter((c) => stratum(c) === s).length;
    if (v < TRAINING_MINIMUMS.validationPerHouseholdStratum)
      failures.push(
        `validation household-size group ${s}: ${v} cases; need ${TRAINING_MINIMUMS.validationPerHouseholdStratum}`,
      );
  }
  if (evaluation.length < TRAINING_MINIMUMS.evaluationCases)
    failures.push(
      `untouched evaluation year ${evaluationYear}: ${evaluation.length} cases; need ${TRAINING_MINIMUMS.evaluationCases}`,
    );
  if (countErrors(evaluation) < TRAINING_MINIMUMS.evaluationErrors)
    failures.push(
      `untouched evaluation year ${evaluationYear}: ${countErrors(evaluation)} errors; need ${TRAINING_MINIMUMS.evaluationErrors}`,
    );
  if (
    evaluation.length - countErrors(evaluation) <
    TRAINING_MINIMUMS.evaluationNoErrors
  )
    failures.push(
      `untouched evaluation year ${evaluationYear}: ${evaluation.length - countErrors(evaluation)} non-errors; need ${TRAINING_MINIMUMS.evaluationNoErrors}`,
    );
  return {
    years,
    trainYears,
    validationYear,
    evaluationYear,
    train,
    validation,
    evaluation,
    reason: failures.length ? failures.join("; ") : null,
  };
}

/** Deterministically split each month across calibration and test without using labels. */
export function splitConformalCohorts(cases: readonly LabelledCase[]): {
  calibration: LabelledCase[];
  evaluation: LabelledCase[];
} {
  const byMonth = new Map<string, LabelledCase[]>();
  for (const c of cases) {
    const group = byMonth.get(c.month) ?? [];
    group.push(c);
    byMonth.set(c.month, group);
  }

  const calibration: LabelledCase[] = [];
  const evaluation: LabelledCase[] = [];
  for (const [month, group] of [...byMonth].sort(([a], [b]) =>
    comparePaths(a, b),
  )) {
    const ranked = group
      .map((c) => ({
        c,
        digest: createHash("sha256")
          .update(`qc-conformal-cohort-v1\0${c.key}`)
          .digest("hex"),
      }))
      .sort((a, b) => (a.digest < b.digest ? -1 : a.digest > b.digest ? 1 : 0));
    const offset =
      Number.parseInt(
        createHash("sha256")
          .update(`qc-conformal-month-v1\0${month}`)
          .digest("hex")[0],
        16,
      ) % 2;
    ranked.forEach(({ c }, i) => {
      ((i + offset) % 2 === 0 ? calibration : evaluation).push(c);
    });
  }
  return { calibration, evaluation };
}

export class SecondLookTrainingService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private qc: QcRules,
    private settings: SecondLookSettingsService,
    private dir: string = SECOND_LOOK_DIR,
    private load = loadLabelledCases,
  ) {
    this.policy = new Policy(cfg);
  }

  async publicReference(p: Principal) {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, ["second_look:train", "second_look:configure"])
    )
      return this.deny(
        p,
        "second_look.training.reference",
        "no permission to inspect training references",
      );
    return loadPublicHypotheses().source;
  }

  /** Pre-flight readiness check: counts eligible closed QC reviews by year, household-size stratum, and FNS-380-1 element without mutating state. */
  async readiness(
    p: Principal,
    input: { fromMonth?: string; toMonth?: string } = {},
  ) {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, [
        "second_look:train",
        "second_look:configure",
        "second_look:read",
      ])
    )
      return this.deny(
        p,
        "second_look.training.readiness",
        "no permission to inspect training readiness",
      );
    if (
      (input.fromMonth && !MONTH.test(input.fromMonth)) ||
      (input.toMonth && !MONTH.test(input.toMonth))
    )
      throw new DomainError(
        "bad_month",
        "fromMonth and toMonth must be YYYY-MM.",
        400,
      );
    const errorLabel = this.cfg.qcSafeguards?.errorLabel ?? "fns";
    const labelled = await this.load(this.db, this.cfg.agencyId, this.qc, {
      fromMonth: input.fromMonth,
      toMonth: input.toMonth,
      errorLabel,
      releasedOnly: this.policy.postTransmissionOnly(p),
    });
    const split = splitTrainingYears(labelled.cases);
    const years = [...new Set(labelled.cases.map((c) => c.month.slice(0, 4)))]
      .sort(comparePaths)
      .map((year) => {
        const rows = labelled.cases.filter((c) => c.month.slice(0, 4) === year);
        return {
          year,
          nCases: rows.length,
          nErrors: countErrors(rows),
          strata: {
            "1": rows.filter((c) => stratum(c) === "1").length,
            "2-3": rows.filter((c) => stratum(c) === "2-3").length,
            "4+": rows.filter((c) => stratum(c) === "4+").length,
          },
        };
      });
    const knownElementCases = labelled.cases.filter(elementOutcomeKnown);
    const elementSummary = ELEMENT_CODES.map((el) => {
      const errors = knownElementCases.filter(
        (c) => elementLabel(c, el.code).error,
      ).length;
      return {
        code: el.code,
        name: el.name,
        nKnown: knownElementCases.length,
        nErrors: errors,
      };
    });
    const elementsWithErrors = elementSummary
      .filter((e) => e.nErrors > 0)
      .sort((a, b) => b.nErrors - a.nErrors);
    return {
      ready: !split.reason,
      missingRequirements: split.reason ? split.reason.split("; ") : [],
      totalEligibleCases: labelled.cases.length,
      totalErrors: countErrors(labelled.cases),
      years,
      split: {
        trainYears: split.trainYears ?? [],
        validationYear: split.validationYear ?? null,
        evaluationYear: split.evaluationYear ?? null,
      },
      minimums: TRAINING_MINIMUMS,
      elementsTotal: ELEMENT_CODES.length,
      elementsWithKnownErrors: elementsWithErrors.length,
      topElements: elementsWithErrors.slice(0, 10),
      skipped: labelled.skipped,
    };
  }

  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "second_look_training",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  async list(p: Principal): Promise<TrainingRun[]> {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, [
        "second_look:configure",
        "second_look:read",
        "second_look:train",
      ])
    )
      return this.deny(
        p,
        "second_look.training.list",
        "no permission to view SNAP QC review-prioritization training results",
      );
    const rows = await q<TrainingRunRow>(
      this.db,
      "SELECT id, requested_by, status, candidate_file, candidate_sha256, input_sha256, training_code_sha256, scoring_code_sha256, evidence_id, evidence_passed, training, validation, evaluation, skipped, no_result_reason, model_card, evidence_failure, created_at, elements FROM second_look_training_runs WHERE agency_id=$1 ORDER BY created_at DESC, id DESC LIMIT 100",
      [this.cfg.agencyId],
    );
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      createdAt: new Date(r.created_at).toISOString(),
      requestedBy: r.requested_by,
      candidateFile: r.candidate_file,
      candidateSha256: r.candidate_sha256,
      inputSha256: r.input_sha256,
      trainingCodeSha256: r.training_code_sha256,
      scoringCodeSha256: r.scoring_code_sha256,
      evidenceId: r.evidence_id,
      evidencePassed: r.evidence_passed,
      training: r.training,
      validation: r.validation,
      evaluation: r.evaluation,
      skipped: r.skipped,
      noResultReason: r.no_result_reason,
      modelCard: r.model_card,
      evidenceFailure: r.evidence_failure,
      elements: r.elements,
    }));
  }

  async request(
    p: Principal,
    input: {
      fromMonth?: string;
      toMonth?: string;
      includePublicReference?: boolean;
    } = {},
  ): Promise<TrainingRun> {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, ["second_look:train", "second_look:configure"])
    )
      return this.deny(
        p,
        "second_look.training.request",
        "no permission to request SNAP QC review-prioritization training",
      );
    if (
      (input.fromMonth !== undefined && !MONTH.test(input.fromMonth)) ||
      (input.toMonth !== undefined && !MONTH.test(input.toMonth)) ||
      (input.fromMonth && input.toMonth && input.fromMonth > input.toMonth)
    )
      throw new DomainError(
        "bad_training_period",
        "Training dates must be valid YYYY-MM sample months, with the start no later than the end.",
        400,
      );
    const reference = input.includePublicReference
      ? loadPublicHypotheses()
      : undefined;
    const id = randomUUID();
    const errorLabel = this.cfg.qcSafeguards?.errorLabel ?? "fns";
    const labelled = await this.load(this.db, this.cfg.agencyId, this.qc, {
      fromMonth: input.fromMonth,
      toMonth: input.toMonth,
      errorLabel,
    });
    const inputSha256 = trainingInputSha256(
      labelled.cases,
      errorLabel,
      reference?.source.sha256,
    );
    const trainingCodeSha256 = trainingPipelineSha256();
    const scoringCodeSha256 = runningCodeSha256();
    const split = splitTrainingYears(labelled.cases);
    const elements = await this.trainElements(p, id, split, reference);
    if (split.reason || !split.train.length || !split.validation.length) {
      const reason =
        split.reason ??
        "The closed-review set did not contain enough scoreable cases to train and validate a candidate.";
      return this.saveNoResult(
        p,
        id,
        labelled,
        split,
        reason,
        inputSha256,
        trainingCodeSha256,
        scoringCodeSha256,
        elements,
      );
    }

    const trained = await learnRules({
      train: split.train,
      validation: split.validation,
      provenance: "real",
      z: this.cfg.qcSafeguards?.ruleZ,
      additionalCandidates: reference?.templates,
      referencePool: reference?.source,
      targetDefinition: {
        id: errorLabel,
        definition:
          errorLabel === "fns"
            ? "Independent closed random SNAP QC outcome under the configured FNS tolerance; unresolved or disputed outcomes and targeted extra-check cases are excluded."
            : "Any independently recorded variance on eligible closed random SNAP QC reviews; not an official payment-error rate.",
      },
    });
    if (!trained.list.rules.length) {
      const reason =
        trained.card.warnings.find((w) => w.startsWith("No rule passed")) ??
        "No rule passed the false-discovery check and later-year validation.";
      return this.saveNoResult(
        p,
        id,
        labelled,
        split,
        reason,
        inputSha256,
        trainingCodeSha256,
        scoringCodeSha256,
        elements,
        trained.card,
      );
    }

    const file = `learned_run_${id.replaceAll("-", "")}.csv`;
    let published: ReturnType<typeof publishLearned>;
    let list: ReturnType<typeof loadDeliveredList>;
    try {
      published = publishLearned(this.dir, file, trained);
      list = loadDeliveredList(this.dir, file);
    } catch {
      return this.saveNoResult(
        p,
        id,
        labelled,
        split,
        "Candidate publication or artifact verification failed. No model was activated or replaced; review this failed run before retrying.",
        inputSha256,
        trainingCodeSha256,
        scoringCodeSha256,
        elements,
        trained.card,
        "evidence_failed",
      );
    }
    const evalIndex = indexRules(list, ["core"]);
    const evalBacktest = backtest(split.evaluation, evalIndex);
    const evaluationFairness = fairnessReport(
      split.evaluation,
      evalIndex,
      "household",
    );
    const current = await this.settings.current();
    let approvedBaseline: TrainingRun["evaluation"]["approvedBaseline"] = null;
    if (current?.enabled) {
      try {
        const baselineList = loadDeliveredList(this.dir, current.listFile);
        approvedBaseline = {
          listFile: current.listFile,
          version: current.version,
          metrics: metrics(
            backtest(split.evaluation, indexRules(baselineList, current.roles)),
          ),
        };
      } catch {
        // A missing or changed current list is not silently treated as zero; it is shown as unavailable.
        approvedBaseline = null;
      }
    }
    let evidenceId: string | null = null;
    let evidencePassed: boolean | null = null;
    let evidenceFailure: string | null = null;
    try {
      const evidence = await this.settings.evidence.prepareForTraining(p, {
        listFile: file,
        roles: "core",
        cases: split.evaluation,
        groupName: "household",
        attestRandomSample: true,
      });
      evidenceId = evidence.id;
      evidencePassed = evidence.pass;
      if (!evidence.pass)
        evidenceFailure = evidence.gates
          .filter((g) => !g.pass)
          .map((g) => g.detail)
          .join("; ");
    } catch (e) {
      evidenceFailure =
        e instanceof DomainError
          ? e.message.slice(0, 500)
          : "The existing evidence checks could not be completed. Ask an administrator to review the server logs.";
    }
    const groupDimensions = [
      ...new Set(
        split.evaluation.flatMap((c) =>
          c.groups ? Object.keys(c.groups) : [],
        ),
      ),
    ].sort(comparePaths);
    const fairnessAll = groupDimensions.map((dim) =>
      fairnessReport(split.evaluation, evalIndex, dim),
    );
    // Fit probability buckets on training years, then split the later evaluation
    // year within each month so calibration and test cohorts share its seasonality.
    const conformalCohorts = splitConformalCohorts(split.evaluation);
    const calibration = evaluateConformalCalibration(
      split.train,
      conformalCohorts.calibration,
      conformalCohorts.evaluation,
      evalIndex,
    );
    const voteCapacity = trained.card.voteScorer
      ? voteCapacitySweep(split.evaluation, trained.card.voteScorer, evalIndex)
      : undefined;
    const evaluation = {
      year: split.evaluationYear!,
      nCases: split.evaluation.length,
      nErrors: countErrors(split.evaluation),
      candidate: metrics(evalBacktest),
      approvedBaseline,
      fairness: evaluationFairness,
      fairnessAll,
      calibration,
      capacity: capacityAnalysis(split.evaluation, list),
      ...(voteCapacity ? { voteCapacity } : {}),
    };
    await this.db.query(
      "INSERT INTO second_look_training_runs (id, agency_id, requested_by, status, candidate_file, candidate_sha256, input_sha256, training_code_sha256, scoring_code_sha256, evidence_id, evidence_passed, training, validation, evaluation, skipped, model_card, evidence_failure, elements) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)",
      [
        id,
        this.cfg.agencyId,
        p.id,
        evidenceFailure || evidencePassed === false
          ? "evidence_failed"
          : "candidate",
        file,
        published.csvSha256,
        inputSha256,
        trainingCodeSha256,
        published.codeSha256,
        evidenceId,
        evidencePassed,
        JSON.stringify({
          year: split.trainYears,
          nCases: split.train.length,
          nErrors: countErrors(split.train),
        }),
        JSON.stringify({
          year: split.validationYear,
          nCases: split.validation.length,
          nErrors: countErrors(split.validation),
        }),
        JSON.stringify(evaluation),
        JSON.stringify(labelled.skipped),
        JSON.stringify(trained.card),
        evidenceFailure,
        JSON.stringify(elements),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "second_look.training.request",
      resourceType: "second_look_training",
      resourceId: id,
      outcome: "success",
      detail: {
        status:
          evidenceFailure || evidencePassed === false
            ? "evidence_failed"
            : "candidate",
        file,
        sha256: published.csvSha256,
        inputSha256,
        trainingCodeSha256,
        scoringCodeSha256: published.codeSha256,
        trainingCases: split.train.length,
        validationCases: split.validation.length,
        evaluationCases: split.evaluation.length,
        evaluationYear: split.evaluationYear,
        evidenceId,
        evidencePassed,
      },
    });
    return {
      id,
      status:
        evidenceFailure || evidencePassed === false
          ? "evidence_failed"
          : "candidate",
      createdAt: new Date().toISOString(),
      requestedBy: p.id,
      candidateFile: file,
      candidateSha256: published.csvSha256,
      inputSha256,
      trainingCodeSha256,
      scoringCodeSha256: published.codeSha256,
      evidenceId,
      evidencePassed,
      training: {
        year: split.trainYears!,
        nCases: split.train.length,
        nErrors: countErrors(split.train),
      },
      validation: {
        year: split.validationYear!,
        nCases: split.validation.length,
        nErrors: countErrors(split.validation),
      },
      evaluation,
      skipped: labelled.skipped,
      noResultReason: null,
      modelCard: trained.card,
      evidenceFailure,
      elements,
    };
  }

  private async saveNoResult(
    p: Principal,
    id: string,
    labelled: LabelledSet,
    split: ReturnType<typeof splitTrainingYears>,
    reason: string,
    inputSha256: string,
    trainingCodeSha256: string,
    scoringCodeSha256: string,
    elements: ElementTrainingResult[],
    card: ModelCard | null = null,
    status: "no_result" | "evidence_failed" = "no_result",
  ): Promise<TrainingRun> {
    const years = new Set(labelled.cases.map((c) => c.month.slice(0, 4)));
    const yearCounts = [...years].sort(comparePaths);
    const nErrors = countErrors(labelled.cases);
    const trainYears = split.trainYears ?? yearCounts;
    const trainCount =
      "train" in split ? split.train.length : labelled.cases.length;
    const training = {
      year: trainYears,
      nCases: trainCount,
      nErrors: "train" in split ? countErrors(split.train) : nErrors,
    };
    const validation =
      "validationYear" in split
        ? {
            year: split.validationYear ?? null,
            nCases: split.validation.length,
            nErrors: countErrors(split.validation),
          }
        : { year: null, nCases: 0, nErrors: 0 };
    const evaluation =
      "evaluationYear" in split
        ? {
            year: split.evaluationYear ?? null,
            nCases: split.evaluation.length,
            nErrors: countErrors(split.evaluation),
            candidate: null,
            approvedBaseline: null,
            fairness: null,
          }
        : {
            year: null,
            nCases: 0,
            nErrors: 0,
            candidate: null,
            approvedBaseline: null,
            fairness: null,
          };
    await this.db.query(
      "INSERT INTO second_look_training_runs (id, agency_id, requested_by, status, input_sha256, training_code_sha256, scoring_code_sha256, training, validation, evaluation, skipped, no_result_reason, model_card, elements) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
      [
        id,
        this.cfg.agencyId,
        p.id,
        status,
        inputSha256,
        trainingCodeSha256,
        scoringCodeSha256,
        JSON.stringify(training),
        JSON.stringify(validation),
        JSON.stringify(evaluation),
        JSON.stringify(labelled.skipped),
        reason,
        card ? JSON.stringify(card) : null,
        JSON.stringify(elements),
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "second_look.training.request",
      resourceType: "second_look_training",
      resourceId: id,
      outcome: "success",
      detail: {
        status,
        cases: labelled.cases.length,
        skipped: labelled.skipped,
        reason,
      },
    });
    return {
      id,
      status,
      createdAt: new Date().toISOString(),
      requestedBy: p.id,
      candidateFile: null,
      candidateSha256: null,
      inputSha256,
      trainingCodeSha256,
      scoringCodeSha256,
      evidenceId: null,
      evidencePassed: null,
      training,
      validation,
      evaluation,
      skipped: labelled.skipped,
      noResultReason: reason,
      modelCard: card,
      evidenceFailure: null,
      elements,
    };
  }

  /** Fit and select using earlier years only; score each code against its own untouched labels. */
  private async trainElements(
    p: Principal,
    id: string,
    split: ReturnType<typeof splitTrainingYears>,
    reference?: ReturnType<typeof loadPublicHypotheses>,
  ): Promise<ElementTrainingResult[]> {
    const model = await learnElementRules({
      train: split.train,
      validation: split.validation,
      provenance: "real",
      minimumZ: this.cfg.qcSafeguards?.ruleZ,
      additionalCandidates: reference?.templates,
      referencePool: reference?.source,
    });
    const results: ElementTrainingResult[] = [];
    for (const { code, name } of ELEMENT_CODES) {
      const target = (c: LabelledCase) => elementLabel(c, code);
      const evaluation = split.evaluation
        .filter(elementOutcomeKnown)
        .map(target);
      const errors = countErrors(evaluation);
      const learned = model.results.find((r) => r.code === code)!;
      const result: ElementTrainingResult = {
        code,
        name,
        status: "no_result",
        nTrain: learned.nTrain,
        nValidation: learned.nLater,
        nEvaluation: evaluation.length,
        nEvaluationErrors: errors,
        reason: split.reason ?? learned.reason,
        nUnknownLabels: [
          ...split.train,
          ...split.validation,
          ...split.evaluation,
        ].filter((c) => !elementOutcomeKnown(c)).length,
        candidateFile: null,
        candidateSha256: null,
        evidenceId: null,
        evidencePassed: null,
        evaluation: null,
        modelCard: model.trained[code]?.card ?? null,
      };
      const trained = model.trained[code];
      if (!split.reason && trained) {
        if (
          errors < TRAINING_MINIMUMS.evaluationErrors ||
          evaluation.length - errors < TRAINING_MINIMUMS.evaluationNoErrors
        ) {
          result.reason = `Untouched evaluation has ${errors} element errors and ${evaluation.length - errors} non-errors; need at least ${TRAINING_MINIMUMS.evaluationErrors} of each.`;
        } else {
          const file = `learned_el${code}_${id.replaceAll("-", "")}.csv`;
          try {
            const published = publishLearned(this.dir, file, trained, code);
            result.candidateFile = file;
            result.candidateSha256 = published.csvSha256;
            result.evaluation = metrics(
              backtest(
                evaluation,
                indexRules(loadDeliveredList(this.dir, file), [
                  "core",
                  "buffer",
                ]),
              ),
            );
            const evidence = await this.settings.evidence.prepareForTraining(
              p,
              {
                listFile: file,
                roles: "core,buffer",
                cases: split.evaluation,
                groupName: "household",
                attestRandomSample: true,
              },
            );
            result.evidenceId = evidence.id;
            result.evidencePassed = evidence.pass;
            result.status = evidence.pass ? "candidate" : "evidence_failed";
            result.reason = evidence.pass
              ? "Candidate ready for human review; not active."
              : evidence.gates
                  .filter((g) => !g.pass)
                  .map((g) => `${g.id}: ${g.detail}`)
                  .join("; ");
          } catch (e) {
            result.status = "evidence_failed";
            result.reason =
              e instanceof DomainError
                ? e.message
                : "Candidate publication, artifact verification or evidence preparation failed; no model was activated or replaced.";
          }
        }
      }
      results.push(result);
    }
    return results;
  }
}
