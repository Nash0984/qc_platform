// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Evaluates one immutable model version on later closed random QC reviews for monitoring and replacement evidence.
 * @module domain/closed_qc_model_evaluation
 * @remarks Data handled: case features and labels in memory; returns only aggregate counts and rates.
 * Access: callers enforce model governance or authorized impact-study permissions; no worker-facing sample information.
 */
import type { AgencyConfig } from "../config.js";
import { q, type Db } from "../db/client.js";
import { QcRules } from "./qc_rules.js";
import { loadLabelledCases } from "./labelled_cases.js";
import { elementLabel, elementOutcomeKnown } from "./second_look_elements.js";
import { backtest } from "./second_look_backtest.js";
import { indexRules, loadDeliveredList } from "./second_look_rules.js";
import {
  evaluateFeatureDrift,
  evaluateOngoingFairness,
} from "./model_drift.js";
import { DomainError } from "./errors.js";
export {
  evaluatePilotImpact,
  type PilotImpactResult,
  type ImpactOutcomeRow,
  type ImpactProtocolForAnalysis,
} from "./pilot_impact_evaluation.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export async function evaluateClosedQcVersion(
  db: Db,
  cfg: AgencyConfig,
  dir: string,
  version: {
    listFile: string;
    rulesSha256: string;
    roles: ("core" | "buffer")[];
    elementCode: string | null;
    approvedAt: string;
  },
) {
  const runs = await q<{
    candidate_file: string | null;
    evaluation: { year: string | null };
    elements: { candidateFile: string | null }[];
  }>(
    db,
    "SELECT candidate_file,evaluation,elements FROM second_look_training_runs WHERE agency_id=$1",
    [cfg.agencyId],
  );
  const run = runs.find(
    (r) =>
      r.candidate_file === version.listFile ||
      r.elements.some((e) => e.candidateFile === version.listFile),
  );
  const year = run?.evaluation.year;
  if (!year) return null;
  const list = loadDeliveredList(dir, version.listFile);
  if (list.fileSha256 !== version.rulesSha256)
    throw new DomainError(
      "list_changed",
      "The artifact does not match the approved model digest.",
      409,
    );
  const qc = await QcRules.fromDb(
    db,
    cfg.brand.jurisdictionId,
    cfg.solverTimeoutMs,
  );
  const errorLabel = cfg.qcSafeguards?.errorLabel ?? "fns";
  const [labelled, baselineLabelled] = await Promise.all([
    loadLabelledCases(db, cfg.agencyId, qc, {
      fromMonth: `${Number(year) + 1}-01`,
      closedAfter: version.approvedAt,
      errorLabel,
    }),
    loadLabelledCases(db, cfg.agencyId, qc, {
      fromMonth: `${year}-01`,
      toMonth: `${year}-12`,
      errorLabel,
    }),
  ]);
  const unknownElementOutcomes = version.elementCode
    ? labelled.cases.filter((c) => !elementOutcomeKnown(c)).length
    : 0;
  const cases = version.elementCode
    ? labelled.cases
        .filter(elementOutcomeKnown)
        .map((c) => elementLabel(c, version.elementCode!))
    : labelled.cases;
  const baselineCases = version.elementCode
    ? baselineLabelled.cases
        .filter(elementOutcomeKnown)
        .map((c) => elementLabel(c, version.elementCode!))
    : baselineLabelled.cases;
  const index = indexRules(list, version.roles);
  return {
    afterMonth: `${year}-12`,
    metrics: backtest(cases, index),
    unknownElementOutcomes,
    skipped: labelled.skipped,
    featureDrift: evaluateFeatureDrift(baselineCases, cases),
    ongoingFairness: evaluateOngoingFairness(cases, index),
    months: [...new Set(cases.map((c) => c.month))]
      .sort(comparePaths)
      .map((month) => ({
        month,
        metrics: backtest(
          cases.filter((c) => c.month === month),
          index,
        ),
      })),
  };
}
