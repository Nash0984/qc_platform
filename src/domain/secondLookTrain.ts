// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Learns a short, readable second-look rule list from labelled sampled cases, one household-size group at a time, and keeps only rules that also hold on later cases it never saw.
 * @module domain/secondLookTrain
 * @see docs/SECOND_LOOK_DESIGN.md; docs/ML_PIPELINE_REVIEW_2026-10-14.md; 7 CFR 275.11
 * @remarks
 * Data handled: numeric case features, an error flag and error dollars; no names, addresses or identifiers; nothing is stored here.
 * Access: none - pure computation; the caller decides who may train and where the result goes. A learned list is a candidate only: it still needs the back-test, the promotion gates and a second person.
 */
import { createHash } from "node:crypto";
import { wilson, type LabelledCase } from "./secondLookBacktest.js";
import { FEATURE_NAMES, type FeatureName } from "./secondLookFeatures.js";
import {
  STRATA,
  type Condition,
  type RuleList,
  type SecondLookRule,
  type Stratum,
} from "./secondLookRules.js";

export const TRAIN_LIMITS = {
  maxDepth: 3,
  minSupport: 30,
  minValidation: 20,
  thresholds: 9,
  maxRulesPerStratum: 6,
  minLift: 1.3,
  minCoverShare: 0.03,
  minGain: 0.02,
} as const;
export type Provenance = "real" | "seeded";

/** One-sided 99 percent z for a rule's lower bound (Better Government Lab snap_qc, 99% Wilson lower bound). The default; a State sets its own in config qcSafeguards.ruleZ and the caller passes it as `z`. */
export const RULE_Z = 2.326;

export interface TrainOptions {
  /** Cases the rules are learned from (earlier months). */
  train: readonly LabelledCase[];
  /** Later cases used only to keep or drop each learned rule. */
  validation: readonly LabelledCase[];
  /** `seeded` marks labels planted in clean cases. The card then states that no accuracy claim is allowed. */
  provenance: Provenance;
  /** Width of the interval a rule's later-case precision must clear (default 2.326, the 99 percent one-sided lower bound used by the Better Government Lab rule lists, which held up out of time where raw precision did not). Many rule lists tested at once, as with one per element code, use a wider one. */
  z?: number;
}

export interface LearnedRuleEvidence {
  rank: number;
  stratum: Stratum;
  text: string;
  train: { n: number; precision: number; low: number };
  validation: { n: number; precision: number | null; low: number | null };
  kept: boolean;
  reason: string;
}
export interface ModelCard {
  kind: "second_look_learned_rules";
  provenance: Provenance;
  claimAllowed: boolean;
  trainedOn: { n: number; months: string[]; baseRate: number | null };
  validatedOn: { n: number; months: string[]; baseRate: number | null };
  limits: typeof TRAIN_LIMITS;
  baseline: {
    name: "flag at random at the same rate";
    precision: number | null;
  };
  rules: LearnedRuleEvidence[];
  warnings: string[];
}
export interface TrainResult {
  list: RuleList;
  card: ModelCard;
}

const num = (c: LabelledCase, f: FeatureName): number | null => {
  const x = c.features[f];
  return x && x.ok ? x.value : null;
};
const stratumOf = (c: LabelledCase): Stratum | null => {
  const h = num(c, "HH_size_n");
  return h === null ? null : h <= 1 ? "1" : h <= 3 ? "2-3" : "4+";
};
const holds = (c: LabelledCase, k: Condition): boolean => {
  const v = num(c, k.feature);
  if (v === null) return false;
  return k.op === ">"
    ? v > k.value
    : k.op === ">="
      ? v >= k.value
      : k.op === "<"
        ? v < k.value
        : v <= k.value;
};
const text = (cs: Condition[]) =>
  cs.map((k) => `${k.feature} ${k.op} ${k.value}`).join(" & ");
const months = (cs: readonly LabelledCase[]) =>
  [...new Set(cs.map((c) => c.month))].sort();
const rate = (cs: readonly LabelledCase[]) =>
  cs.length ? cs.filter((c) => c.error).length / cs.length : null;

/** Candidate cut points: distinct values at evenly spaced quantiles, so no cut point is an individual's value alone. */
function cutPoints(cs: readonly LabelledCase[], f: FeatureName): number[] {
  const v = cs
    .map((c) => num(c, f))
    .filter((x): x is number => x !== null)
    .sort((a, b) => a - b);
  if (v.length < TRAIN_LIMITS.minSupport) return [];
  const out = new Set<number>();
  for (let i = 1; i <= TRAIN_LIMITS.thresholds; i++)
    out.add(
      v[
        Math.min(
          v.length - 1,
          Math.floor((i * v.length) / (TRAIN_LIMITS.thresholds + 1)),
        )
      ],
    );
  return [...out];
}

/** Grows one rule: add the test that most raises the lower bound of the error rate among covered cases, until nothing helps or the depth limit. */
function growRule(
  cs: readonly LabelledCase[],
  floor: number,
): Condition[] | null {
  let cover = [...cs];
  const conds: Condition[] = [];
  let best = wilson(cover.filter((c) => c.error).length, cover.length).low ?? 0;
  // Broad rules generalise: a rule must cover at least 3% of the group's cases, and each added test must raise the lower bound by at least 0.02.
  const support = Math.max(
    TRAIN_LIMITS.minSupport,
    Math.ceil(TRAIN_LIMITS.minCoverShare * cs.length),
  );
  // The gain a test must add scales down for rare outcomes: 2 points suits a 15 percent rate, and would rule out every test for a 1 percent rate.
  const baseRate = cover.filter((c) => c.error).length / (cover.length || 1);
  const minGain = Math.min(TRAIN_LIMITS.minGain, 0.13 * baseRate);
  while (conds.length < TRAIN_LIMITS.maxDepth) {
    let pick: { k: Condition; cover: LabelledCase[]; low: number } | null =
      null;
    for (const f of FEATURE_NAMES) {
      if (f === "HH_size_n") continue;
      for (const t of cutPoints(cover, f)) {
        for (const op of [">", "<="] as const) {
          const k: Condition = { feature: f, op, value: t };
          if (conds.some((x) => x.feature === f && x.op === op)) continue;
          const sub = cover.filter((c) => holds(c, k));
          if (sub.length < support) continue;
          const low =
            wilson(sub.filter((c) => c.error).length, sub.length).low ?? 0;
          if (low > best + minGain && (!pick || low > pick.low))
            pick = { k, cover: sub, low };
        }
      }
    }
    if (!pick) break;
    conds.push(pick.k);
    cover = pick.cover;
    best = pick.low;
  }
  return conds.length && best >= floor ? conds : null;
}

export function learnRules(o: TrainOptions): TrainResult {
  let rules: SecondLookRule[] = [];
  const evidence: LearnedRuleEvidence[] = [];
  const warnings: string[] = [];
  for (const stratum of STRATA) {
    let left = o.train.filter((c) => stratumOf(c) === stratum);
    const val = o.validation.filter((c) => stratumOf(c) === stratum);
    const base = rate(left) ?? 0;
    const floor = base;
    for (let i = 0; i < TRAIN_LIMITS.maxRulesPerStratum; i++) {
      const conds = growRule(left, floor);
      if (!conds) break;
      const hit = left.filter((c) => conds.every((k) => holds(c, k)));
      const tp = wilson(hit.filter((c) => c.error).length, hit.length);
      const vh = val.filter((c) => conds.every((k) => holds(c, k)));
      const vp = wilson(
        vh.filter((c) => c.error).length,
        vh.length,
        o.z ?? RULE_Z,
      );
      const valBase = rate(val);
      const kept =
        vh.length >= TRAIN_LIMITS.minValidation &&
        vp.estimate !== null &&
        valBase !== null &&
        vp.estimate >= valBase * TRAIN_LIMITS.minLift &&
        (vp.low ?? 0) >= valBase;
      const reason =
        vh.length < TRAIN_LIMITS.minValidation
          ? `only ${vh.length} later cases matched (need ${TRAIN_LIMITS.minValidation})`
          : kept
            ? "held on later cases"
            : "did not hold on later cases";
      const rank = rules.length + 1;
      evidence.push({
        rank: kept ? rank : 0,
        stratum,
        text: text(conds),
        train: { n: hit.length, precision: tp.estimate ?? 0, low: tp.low ?? 0 },
        validation: { n: vh.length, precision: vp.estimate, low: vp.low },
        kept,
        reason,
      });
      if (kept)
        rules.push({
          rank,
          role: "core",
          stratum,
          pool: "state",
          conditions: conds,
          text: text(conds),
          precisionTrain: tp.estimate ?? 0,
          precisionTrainLcb: tp.low ?? 0,
          dollarsPerFlagTrain:
            hit.reduce((s, c) => s + c.errorDollars, 0) / hit.length,
          nFlaggedState: hit.length,
        });
      const set = new Set(hit);
      left = left.filter((c) => !set.has(c));
    }
    if (val.length < TRAIN_LIMITS.minValidation * 2)
      warnings.push(
        `Household size ${stratum}: only ${val.length} newer cases were available to test these rules. Check picks for this size by hand.`,
      );
  }
  const months1 = months(o.train);
  const months2 = months(o.validation);
  if (months1.length <= 4)
    warnings.push(
      `These rules come from ${months1.length} months of cases or fewer. Add more months before relying on them.`,
    );
  if (o.provenance === "seeded")
    warnings.push(
      "Seeded labels: errors were planted in clean cases. This run tests the code only. It supports no claim about real accuracy.",
    );
  if (!rules.length)
    warnings.push(
      "No rule beat the base rate by the required lift on later cases. Nothing to deliver.",
    );
  const sha = createHash("sha256")
    .update(JSON.stringify(rules.map((r) => [r.stratum, r.text])))
    .digest("hex");
  const card: ModelCard = {
    kind: "second_look_learned_rules",
    provenance: o.provenance,
    claimAllowed: o.provenance === "real",
    trainedOn: { n: o.train.length, months: months1, baseRate: rate(o.train) },
    validatedOn: {
      n: o.validation.length,
      months: months2,
      baseRate: rate(o.validation),
    },
    limits: TRAIN_LIMITS,
    baseline: {
      name: "flag at random at the same rate",
      precision: rate(o.validation),
    },
    rules: evidence,
    warnings,
  };
  return { list: { fileSha256: sha, rules }, card };
}
