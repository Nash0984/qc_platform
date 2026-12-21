// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks how the extra check list does on real cases, month by month, against the precision its approval evidence stated, and raises an alert when it falls short. Both figures are the same measure: the share of flagged cases whose final QC result is an error, for the exact list file (name and digest) the approval evidence scored. Rates carry a Wilson 95% range, and months under 20 judged cases are labelled thin and never judged.
 * @module domain/model_monitoring
 * @see X-16.2; docs/SECOND_LOOK_DESIGN.md; HG-10
 * @remarks
 * Data handled: model-monitoring aggregates and, during separate impact analysis, opaque study keys, QC labels, and operational measures in memory; only aggregate outcomes are stored.
 * Access: `second_look:read` or `second_look:configure` to view; `second_look:configure` to run monitoring or an authorized impact analysis. The scheduled run (`runScheduled`, from `server/background.ts` when `QCP_SCHEDULER=1`) runs as the system and checks no permission; ai_governance:read, ai_governance:manage, ai_governance:review, ai_governance:decide, and ai_governance:feedback may view aggregate evidence. Human actions raise alerts and are audited.
 */
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import { wilson, type Interval } from "./second_look_backtest.js";
import type { AlertService } from "./alerts.js";
import { flaggedQcErrors } from "./second_look_evidence.js";
import { type BacktestResult } from "./second_look_backtest.js";
import { agencySecondLookDir } from "./second_look_rules.js";
import {
  evaluatePilotImpact,
  evaluateClosedQcVersion,
  type PilotImpactResult,
  type ImpactOutcomeRow,
  type ImpactProtocolForAnalysis,
} from "./closed_qc_model_evaluation.js";
import {
  classifyFlagRateDrift,
  classifyRecallDrift,
  detectOutcomeStarvation,
  evaluateRetrainingTrigger,
  type FeatureDriftSummary,
  type MetricDriftAssessment,
  type OngoingFairnessSummary,
  type OutcomeStarvationAssessment,
  type RetrainingTrigger,
} from "./model_drift.js";

export interface VersionMonitoring {
  version: number;
  elementCode: string | null;
  listFile: string;
  rulesSha256: string | null;
  status: "active" | "superseded";
  measured: boolean;
  note: string;
  afterMonth: string | null;
  metrics: BacktestResult | null;
  unlinkedPreapprovalFlags: number;
  unknownElementOutcomes: number;
  statedPrecision: number | null;
  months: MonthHealth[];
  recallDrift: MetricDriftAssessment;
  flagRateDrift: MetricDriftAssessment;
  featureDrift: FeatureDriftSummary;
  outcomeStarvation: OutcomeStarvationAssessment;
  ongoingFairness: OngoingFairnessSummary;
  retrainingTrigger: RetrainingTrigger;
}

/** Fewest flagged cases with a final QC result in a month before the month is judged. Fewer is a thin sample. */
export const THIN_REVIEWED = 20;
/** A month at or below the stated precision by more than this (absolute) is a warning. */
export const WARN_TOLERANCE = 0.1;

export type Level = "thin" | "ok" | "warning" | "alert";
export interface MonthHealth {
  month: string;
  /** Flagged cases with a final QC result (closed review) in the month. */
  reviewed: number;
  /** Of those, the cases whose final QC result is an error. */
  corrected: number;
  precision: Interval;
  level: Level;
  note: string;
}

/** Pure: judges one month against the stated precision. Alert: the stated figure sits above the month's whole range. Warning: the estimate is more than the tolerance under it. */
export function classifyMonth(
  corrected: number,
  reviewed: number,
  stated: number,
  tolerance = WARN_TOLERANCE,
): { level: Level; precision: Interval; note: string } {
  const precision = wilson(corrected, reviewed);
  const pct = (x: number | null) =>
    x === null ? "n/a" : `${(x * 100).toFixed(0)}%`;
  if (reviewed < THIN_REVIEWED)
    return {
      level: "thin",
      precision,
      note: `Only ${reviewed} flagged cases have a final QC result. Too few to judge.`,
    };
  const est = precision.estimate!,
    high = precision.high!;
  if (stated > high)
    return {
      level: "alert",
      precision,
      note: `${pct(est)} of ${reviewed} flagged cases had a QC error (range ${pct(precision.low)} to ${pct(high)}). The approval evidence said ${pct(stated)}.`,
    };
  if (est < stated - tolerance)
    return {
      level: "warning",
      precision,
      note: `${pct(est)} of ${reviewed} flagged cases had a QC error (range ${pct(precision.low)} to ${pct(high)}), under the ${pct(stated)} in the approval evidence. The range still includes it.`,
    };
  return {
    level: "ok",
    precision,
    note: `${pct(est)} of ${reviewed} flagged cases had a QC error (range ${pct(precision.low)} to ${pct(high)}). In line with ${pct(stated)}.`,
  };
}

export interface MonitoringReport {
  listFile: string | null;
  statedPrecision: number | null;
  months: MonthHealth[];
  latest: MonthHealth | null;
  alertsRaised: number;
  note: string;
  models: VersionMonitoring[];
}

export class ModelMonitoringService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private alerts: AlertService,
    private dir = agencySecondLookDir(cfg.agencyId),
  ) {
    this.policy = new Policy(cfg);
  }

  /** Runs the separate, pre-registered impact comparison over attested QC and assignment records. */
  evaluateImpact(
    protocol: ImpactProtocolForAnalysis,
    rows: readonly ImpactOutcomeRow[],
    options: {
      blindedQcAttested: boolean;
      allocationAttested: boolean;
      digestSeed?: string;
    },
  ): Promise<PilotImpactResult> {
    return evaluatePilotImpact(protocol, rows, options);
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
      resourceType: "second_look_monitoring",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  /** Precision the active list's approval evidence stated and the digest of the file it scored, or null when the screen is off or has no evidence. */
  private async stated(): Promise<{
    listFile: string;
    listSha256: string;
    precision: number;
  } | null> {
    const r = await one<{
      list_file: string;
      rules_sha256: string | null;
      backtest: unknown;
    }>(
      this.db,
      "SELECT s.list_file, e.rules_sha256, e.backtest FROM second_look_settings s LEFT JOIN second_look_evidence e ON e.id=s.evidence_id WHERE s.agency_id=$1 AND s.status='active' AND s.enabled AND s.element_code IS NULL ORDER BY s.version DESC LIMIT 1",
      [this.cfg.agencyId],
    );
    if (!r) return null;
    const bt =
      typeof r.backtest === "string" ? JSON.parse(r.backtest) : r.backtest;
    const est = bt?.precision?.estimate;
    return typeof est === "number" && r.rules_sha256
      ? { listFile: r.list_file, listSha256: r.rules_sha256, precision: est }
      : null;
  }

  private async report(): Promise<Omit<MonitoringReport, "alertsRaised">> {
    const models = await this.versionReports();
    const st = await this.stated();
    if (!st)
      return {
        listFile: null,
        statedPrecision: null,
        months: [],
        latest: null,
        note: "SNAP QC review prioritization is off, or has no approval evidence. Nothing to track.",
        models,
      };
    const months: MonthHealth[] = (
      await flaggedQcErrors(this.db, this.cfg, st.listFile, st.listSha256)
    ).map((m) => ({
      month: m.month,
      reviewed: m.judged,
      corrected: m.errors,
      ...classifyMonth(m.errors, m.judged, st.precision),
    }));
    const judged = months.filter((m) => m.level !== "thin");
    return {
      listFile: st.listFile,
      statedPrecision: st.precision,
      months,
      latest: judged.length ? judged[judged.length - 1] : null,
      note: months.length
        ? "Months with fewer than 20 flagged cases that have a final QC result are thin and are not judged."
        : "No flagged case has a final QC result yet.",
      models,
    };
  }

  /**
   * Retrospective evaluation, after closure only, of exact approved artifacts.
   * It never sends sampled cases to workers or treats correction responses as labels.
   * A version without a documented evaluation cutoff remains unmeasured.
   */
  private async versionReports(): Promise<VersionMonitoring[]> {
    const settings = await q<{
      version: number;
      element_code: string | null;
      list_file: string;
      status: "active" | "superseded";
      rules_sha256: string | null;
      roles: string;
      decided_at: Date | string;
      backtest: {
        precision?: { estimate?: number | null };
        recall?: { estimate?: number | null };
        flagRate?: { estimate?: number | null };
      } | null;
    }>(
      this.db,
      `SELECT s.version, s.element_code, s.list_file, s.status, s.roles, s.decided_at, e.rules_sha256, e.backtest
       FROM second_look_settings s LEFT JOIN second_look_evidence e ON e.id=s.evidence_id AND e.agency_id=s.agency_id
       WHERE s.agency_id=$1 AND s.enabled AND s.status IN ('active','superseded')
       ORDER BY s.element_code NULLS FIRST, s.version DESC`,
      [this.cfg.agencyId],
    );
    const training = await q<{
      candidate_file: string | null;
      evaluation: { year: string | null };
      elements: { candidateFile: string | null }[];
    }>(
      this.db,
      "SELECT candidate_file, evaluation, elements FROM second_look_training_runs WHERE agency_id=$1",
      [this.cfg.agencyId],
    );
    const reports: VersionMonitoring[] = [];
    for (const s of settings) {
      const run = training.find(
        (r) =>
          r.candidate_file === s.list_file ||
          r.elements.some((e) => e.candidateFile === s.list_file),
      );
      const year = run?.evaluation.year;
      const [unlinked, livePreds] = await Promise.all([
        one<{ n: number }>(
          this.db,
          "SELECT count(*)::int AS n FROM preapproval_flags WHERE agency_id=$1 AND list_file=$2 AND list_sha256=$3",
          [this.cfg.agencyId, s.list_file, s.rules_sha256],
        ),
        one<{ n: number }>(
          this.db,
          "SELECT count(*)::int AS n FROM second_look_predictions WHERE agency_id=$1 AND list_file=$2 AND list_sha256=$3",
          [this.cfg.agencyId, s.list_file, s.rules_sha256],
        ),
      ]);
      const btObj =
        typeof s.backtest === "string"
          ? (JSON.parse(s.backtest) as {
              precision?: { estimate?: number | null };
              recall?: { estimate?: number | null };
              flagRate?: { estimate?: number | null };
            })
          : s.backtest;
      const statedPrecision = btObj?.precision?.estimate ?? null;
      const statedRecall = btObj?.recall?.estimate ?? null;
      const statedFlagRate = btObj?.flagRate?.estimate ?? null;
      const approvedIso = new Date(s.decided_at).toISOString();
      const liveCount = (livePreds?.n ?? 0) + (unlinked?.n ?? 0);
      const emptyFeatureDrift: FeatureDriftSummary = {
        level: "insufficient_data",
        baselineCases: 0,
        recentCases: 0,
        featuresChecked: 0,
        warningFeatures: [],
        alertFeatures: [],
        features: [],
        note: "Unmeasured: no baseline and later closed QC cohorts available for feature drift.",
      };
      const emptyOngoingFairness: OngoingFairnessSummary = {
        dimensionsChecked: 0,
        flaggedDimensions: [],
        reports: [],
        note: "Unmeasured: no later closed QC cases available for ongoing fairness monitoring.",
      };
      const initialStarvation = detectOutcomeStarvation({
        status: s.status,
        approvedAt: approvedIso,
        livePredictions: liveCount,
        closedOutcomes: 0,
      });
      const initialRecallDrift = classifyRecallDrift(null, statedRecall);
      const initialFlagDrift = classifyFlagRateDrift(null, statedFlagRate);
      const result: VersionMonitoring = {
        version: s.version,
        elementCode: s.element_code,
        listFile: s.list_file,
        rulesSha256: s.rules_sha256,
        status: s.status,
        measured: false,
        note: "Unmeasured: no documented training/evaluation cutoff for this artifact.",
        afterMonth: year ? `${year}-12` : null,
        metrics: null,
        unlinkedPreapprovalFlags: unlinked?.n ?? 0,
        unknownElementOutcomes: 0,
        statedPrecision,
        months: [],
        recallDrift: initialRecallDrift,
        flagRateDrift: initialFlagDrift,
        featureDrift: emptyFeatureDrift,
        outcomeStarvation: initialStarvation,
        ongoingFairness: emptyOngoingFairness,
        retrainingTrigger: evaluateRetrainingTrigger({
          latestPrecisionLevel: null,
          recallDrift: initialRecallDrift,
          flagRateDrift: initialFlagDrift,
          featureDrift: emptyFeatureDrift,
          outcomeStarvation: initialStarvation,
          ongoingFairness: emptyOngoingFairness,
        }),
      };
      if (year && s.rules_sha256) {
        try {
          const later = await evaluateClosedQcVersion(
            this.db,
            this.cfg,
            this.dir,
            {
              listFile: s.list_file,
              rulesSha256: s.rules_sha256,
              roles: s.roles.split(",") as ("core" | "buffer")[],
              elementCode: s.element_code,
              approvedAt: approvedIso,
            },
          );
          if (!later) {
            reports.push(result);
            continue;
          }
          result.unknownElementOutcomes = later.unknownElementOutcomes;
          result.metrics = later.metrics;
          if (result.statedPrecision !== null) {
            result.months = later.months.map(({ month, metrics }) => {
              const errors = metrics.confusion.truePositive;
              return {
                month,
                reviewed: metrics.nFlagged,
                corrected: errors,
                ...classifyMonth(
                  errors,
                  metrics.nFlagged,
                  result.statedPrecision!,
                ),
              };
            });
          }
          result.recallDrift = classifyRecallDrift(later.metrics, statedRecall);
          result.flagRateDrift = classifyFlagRateDrift(
            later.metrics,
            statedFlagRate,
          );
          result.featureDrift = later.featureDrift;
          result.ongoingFairness = later.ongoingFairness;
          result.outcomeStarvation = detectOutcomeStarvation({
            status: s.status,
            approvedAt: approvedIso,
            livePredictions: liveCount,
            closedOutcomes: later.metrics.nScored,
          });
          const latestJudged = result.months
            .filter((m) => m.level !== "thin")
            .at(-1);
          result.retrainingTrigger = evaluateRetrainingTrigger({
            latestPrecisionLevel: latestJudged?.level ?? null,
            recallDrift: result.recallDrift,
            flagRateDrift: result.flagRateDrift,
            featureDrift: result.featureDrift,
            outcomeStarvation: result.outcomeStarvation,
            ongoingFairness: result.ongoingFairness,
          });
          result.measured = result.metrics.nScored > 0;
          result.note = result.measured
            ? "Retrospective evaluation on later closed random QC reviews, not linked worker corrections. Sample uncertainty is not a prediction guarantee."
            : "Unmeasured: no scoreable random QC outcomes after both evaluation year and approval time.";
        } catch {
          result.note =
            "Unmeasured: the exact approved artifact or eligible closed outcomes could not be verified. No accuracy value is inferred.";
        }
      }
      reports.push(result);
    }
    return reports;
  }

  async view(p: Principal): Promise<Omit<MonitoringReport, "alertsRaised">> {
    if (
      p.kind !== "human" ||
      !(
        this.policy.has(p, "second_look:read") ||
        this.policy.has(p, "second_look:configure")
      )
    )
      return this.deny(
        p,
        "second_look.monitoring.read",
        "no permission to read extra check monitoring",
      );
    return this.report();
  }

  /** Governance can read the same aggregate monitoring evidence without receiving case-level records. */
  async viewForGovernance(
    p: Principal,
  ): Promise<Omit<MonitoringReport, "alertsRaised">> {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, [
        "ai_governance:read",
        "ai_governance:manage",
        "ai_governance:review",
        "ai_governance:decide",
        "ai_governance:feedback",
      ])
    )
      return this.deny(
        p,
        "ai_governance.model_monitoring.view",
        "no permission to view governance evidence",
      );
    return this.report();
  }

  /** Runs the check and raises one alert when the latest judged month is a warning or an alert. A level change raises a new alert. */
  async check(p: Principal): Promise<MonitoringReport> {
    if (p.kind !== "human" || !this.policy.has(p, "second_look:configure"))
      return this.deny(
        p,
        "second_look.monitoring.check",
        "no permission to run extra check monitoring",
      );
    return this.runCheck(p.id, p.roles);
  }

  /** The scheduled run (`background.intervalSeconds.modelMonitoring`). It makes the same check and the same alerts as `check`, as the system, and writes the same audit row. It reads, and raises alerts that repeat nothing already raised. */
  async runScheduled(): Promise<MonitoringReport> {
    return this.runCheck("system", []);
  }

  private async runCheck(
    actorId: string,
    actorRoles: string[],
  ): Promise<MonitoringReport> {
    const r = await this.report();
    let raised = 0;
    for (const model of r.models) {
      if (model.status !== "active") continue;
      const scope = `${model.elementCode ?? "general"}:${model.version}:${model.rulesSha256}`;
      const label = model.elementCode
        ? `Element ${model.elementCode}`
        : "General model";
      const latest = model.months.filter((m) => m.level !== "thin").at(-1);
      if (latest && ["warning", "alert"].includes(latest.level)) {
        raised += await this.alerts.raiseModel(
          `${scope}:${latest.month}:${latest.level}`,
          `${label} QC outcome monitoring`,
          `${latest.note} Retrospective closed-QC evaluation of approved version ${model.version}. No automatic activation or retraining.`,
        );
      }
      if (model.featureDrift.level === "alert") {
        raised += await this.alerts.raiseModel(
          `${scope}:feature_drift:alert`,
          `${label} SNAP input drift alert`,
          `${model.featureDrift.note} Review recent certified inputs before relying on version ${model.version}.`,
        );
      }
      if (model.recallDrift.level === "alert") {
        raised += await this.alerts.raiseModel(
          `${scope}:recall_drift:alert`,
          `${label} recall drift alert`,
          `${model.recallDrift.note} Consider collecting new closed QC reviews for retraining.`,
        );
      }
      if (model.outcomeStarvation.level === "alert") {
        raised += await this.alerts.raiseModel(
          `${scope}:outcome_starvation:alert`,
          `${label} outcome starvation alert`,
          model.outcomeStarvation.note,
        );
      }
    }
    if (
      r.latest &&
      (r.latest.level === "warning" || r.latest.level === "alert")
    ) {
      raised += await this.alerts.raiseModel(
        `${r.listFile}:${r.latest.month}:${r.latest.level}`,
        `SNAP QC review-prioritization results ${r.latest.month}`,
        `${r.latest.level === "alert" ? "Accuracy alert" : "Accuracy warning"}. ${r.latest.note} Collect new labelled cases and re-run the back-test before the list is used further.`,
      );
    }
    await this.audit.append({
      actorId,
      actorRoles,
      action: "second_look.monitoring.check",
      resourceType: "second_look_monitoring",
      outcome: "success",
      detail: {
        list: r.listFile,
        months: r.months.length,
        latestLevel: r.latest?.level ?? null,
        alertsRaised: raised,
      },
    });
    return { ...r, alertsRaised: raised };
  }
}
