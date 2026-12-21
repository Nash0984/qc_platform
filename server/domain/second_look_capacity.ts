// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Computes held-out inclusion/exclusion and overlap-aware review-capacity analysis.
 * @module domain/second_look_capacity
 * @remarks Data handled: in-memory features and labels; returns aggregates only and never changes a live list.
 * Access: internal; callers authorize access to the source reviews.
 */
import { wilson, type LabelledCase } from "./second_look_backtest.js";
import { secondLookCase, type RuleList } from "./second_look_rules.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export function capacityAnalysis(
  cases: readonly LabelledCase[],
  list: RuleList,
  shares: readonly number[] = [0.05, 0.1],
  population: "agency_local" | "public_reference" = "agency_local",
) {
  if (shares.some((s) => !Number.isFinite(s) || s <= 0 || s > 1))
    throw new RangeError(
      "Review-capacity shares must be greater than zero and at most one.",
    );
  const allErrors = cases.filter((c) => c.error).length;
  const eligible = cases.map(
    (c) => secondLookCase(list, c.features).status !== "unavailable",
  );
  const coverage = list.rules.map((rule) => {
    const single: RuleList = { ...list, rules: [rule] };
    return cases.flatMap((c, i) =>
      secondLookCase(single, c.features).status === "flagged" ? [i] : [],
    );
  });
  return {
    method:
      "Ranked rule unions; skip a rule if its additional cases exceed capacity; no partial rule or case tie-breaking." as const,
    population:
      population === "agency_local"
        ? "Untouched later agency-local closed random SNAP QC reviews"
        : "Untouched later edited USDA SNAP public-use reference records; not agency validation",
    denominator: cases.length,
    months: [...new Set(cases.map((c) => c.month))].sort(comparePaths),
    unavailable: eligible.filter((x) => !x).length,
    baseline: {
      method: "Uniform random review at the same case count" as const,
      errorShare: wilson(allErrors, cases.length),
    },
    uncertainty:
      "Wilson 95% intervals describe unweighted sampled cases, not survey-weighted official rates, intervention effects or a future prediction interval.",
    sweeps: shares.map((share) => {
      const capacity = Math.floor(share * cases.length);
      const included = new Set<number>();
      const ranks: number[] = [];
      coverage.forEach((indices, r) => {
        const fresh = indices.filter((i) => !included.has(i));
        if (!fresh.length || included.size + fresh.length > capacity) return;
        fresh.forEach((i) => included.add(i));
        ranks.push(list.rules[r].rank);
      });
      const errorsFound = [...included].filter((i) => cases[i].error).length;
      const excluded = cases.flatMap((c, i) =>
        eligible[i] && !included.has(i) ? [c] : [],
      );
      const excludedErrors = excluded.filter((c) => c.error).length;
      return {
        share,
        capacity,
        selectedRanks: ranks,
        flagged: included.size,
        errorsFound,
        falseFlags: included.size - errorsFound,
        precision: wilson(errorsFound, included.size),
        recallAllEligibleRecords: wilson(errorsFound, allErrors),
        randomExpectedErrors: cases.length
          ? (included.size * allErrors) / cases.length
          : null,
        missedErrors: allErrors - errorsFound,
        exclusion: {
          cases: excluded.length,
          errors: excludedErrors,
          errorShare: wilson(excludedErrors, excluded.length),
          note: "Analysis only. Excluded from this modeled workload, not excluded from QC sampling or any required review.",
        },
      };
    }),
    calibration: {
      status: "not_a_probability_model" as const,
      note: "The deployed artifact is a union of predicates, not a calibrated probability score. Rule precision and confidence bounds are not household risk probabilities.",
    },
    impact: {
      measured: false as const,
      note: "No causal error-reduction outcome has been measured.",
    },
  };
}
