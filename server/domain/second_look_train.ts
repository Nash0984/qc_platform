// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Evaluates normalized ensemble-mined SNAP rule candidates using training coverage, independent later validation, confidence bounds and readable ranking.
 * @module domain/second_look_train
 * @see docs/SECOND_LOOK_DESIGN.md; docs/ML_PIPELINE_REVIEW_2026-10-14.md; 7 CFR 275.11
 * @remarks
 * Data handled: numeric case features, an error flag and error dollars; no names, addresses or identifiers; nothing is stored here.
 * Access: internal; the caller authorizes training and publication. A learned list remains a candidate requiring evidence and human approval.
 */
import { createHash } from "node:crypto";
import { wilson, type LabelledCase } from "./second_look_backtest.js";
import { canonicalizeBglRuleConditions } from "./bgl_rule_normalization.js";
import { type FeatureName } from "./second_look_features.js";
import {
  mineBglCandidates,
  type MiningResult,
} from "./bgl_candidate_mining.js";
import {
  fitConformalCalibrator,
  type Calibrator,
} from "./conformal_calibration.js";
import { fitVoteScorer, type VoteScorer } from "./second_look_voting.js";
import {
  indexRules,
  STRATA,
  type Condition,
  type RuleList,
  type SecondLookRule,
  type Stratum,
} from "./second_look_rules.js";
import type {
  PublicHypothesisSource,
  PublicHypothesisTemplate,
} from "./public_qc_hypotheses.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export const TRAIN_LIMITS = {
  maxDepth: 4,
  minSupport: 30,
  /** Most rows of one household stratum that missing inputs may remove before candidate mining stops. */
  maxExcludedShare: 0.5,
  minValidation: 20,
  fdrQ: 0.1,
} as const;
export type Provenance = "real" | "seeded" | "public_reference";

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
  additionalCandidates?: readonly PublicHypothesisTemplate[];
  referencePool?: PublicHypothesisSource;
  targetDefinition?: { id: string; definition: string };
}

export interface LearnedRuleEvidence {
  rank: number;
  stratum: Stratum;
  text: string;
  train: { n: number; precision: number; low: number };
  validation: { n: number; precision: number | null; low: number | null };
  /** One-sided binomial tail on later validation labels against that group's estimated base rate; an empirical screen, not a post-selection guarantee. */
  pValue: number;
  /** Passed validation-label BH screening and the training support threshold. */
  admitted: boolean;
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
  confidenceBound?: { method: "one_sided_wilson"; z: number };
  referencePool?: PublicHypothesisSource;
  targetDefinition?: { id: string; definition: string };
  baseline: {
    name: "flag at random at the same rate";
    precision: number | null;
  };
  /** One BH screen over coverage-distinct candidates, using validation labels; estimated baseline and dependent tests limit guarantees. */
  fdr: { q: number; tests: number; cutoffP: number | null };
  rules: LearnedRuleEvidence[];
  warnings: string[];
  calibrator?: Calibrator;
  voteScorer?: VoteScorer;
  mining?: Omit<MiningResult, "candidates"> & {
    generated: number;
    normalized: number;
    coverageDistinct: number;
    dominanceDistinct: number;
    referenceHypotheses: number;
  };
}
export interface TrainResult {
  list: RuleList;
  card: ModelCard;
}

const num = (c: LabelledCase, f: FeatureName): number | null => {
  const x = c.features[f];
  return x?.ok ? x.value : null;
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
  [...new Set(cs.map((c) => c.month))].sort(comparePaths);
const rate = (cs: readonly LabelledCase[]) =>
  cs.length ? cs.filter((c) => c.error).length / cs.length : null;

/** Natural log of the gamma function (Lanczos, g = 7, n = 9). No maintained statistics package is a dependency here; this is the one function the exact binomial test needs. */
function lnGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5)
    return Math.log(Math.PI / Math.sin(Math.PI * x)) - lnGamma(1 - x);
  const y = x - 1;
  const a = c.slice(1).reduce((sum, ci, j) => sum + ci / (y + j + 1), c[0]);
  const t = y + 7.5;
  return (
    0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(a)
  );
}

/** Exact one-sided binomial p value: the chance of `k` or more errors in `n` cases when each case carries an error with chance `p0`. */
export function binomialUpperP(k: number, n: number, p0: number): number {
  if (k <= 0) return 1;
  if (k > n) return 0;
  const p = Math.min(Math.max(p0, 1e-12), 1 - 1e-12);
  const lp = Math.log(p);
  const lq = Math.log(1 - p);
  const lnN = lnGamma(n + 1);
  let sum = 0;
  const mean = n * p;
  for (let i = k; i <= n; i++) {
    const term = Math.exp(
      lnN - lnGamma(i + 1) - lnGamma(n - i + 1) + i * lp + (n - i) * lq,
    );
    sum += term;
    // Past the mean the terms only fall, so stop once they no longer move the sum.
    if (i > mean && term < sum * 1e-15) break;
  }
  return Math.min(1, sum);
}

/** Benjamini-Hochberg: which tests to call real while keeping the expected share of false calls among them at or under `q`. Returns the admitted flags in input order and the largest admitted p value. */
export function benjaminiHochberg(
  p: readonly number[],
  q: number,
): { admitted: boolean[]; cutoffP: number | null } {
  const order = p.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const m = p.length;
  let cut = -1;
  order.forEach((o, r) => {
    if (o.v <= ((r + 1) / m) * q) cut = r;
  });
  const passed = order.slice(0, cut + 1);
  const passedIdx = new Set(passed.map((o) => o.i));
  return {
    admitted: p.map((_, i) => passedIdx.has(i)),
    cutoffP: passed.at(-1)?.v ?? null,
  };
}

/** One rule tried by `learnRules`, with its earlier-case (`hit`, `tp`) and later-case (`vh`, `vp`) results and its binomial p value. */
interface Candidate {
  stratum: Stratum;
  conds: Condition[];
  hit: LabelledCase[];
  tp: ReturnType<typeof wilson>;
  vh: LabelledCase[];
  vp: ReturnType<typeof wilson>;
  valBase: number | null;
  p: number;
}

/** Why a tried rule was kept or dropped, in words for the model card. */
function reasonFor(
  t: Candidate,
  admitted: boolean,
  confirmed: boolean,
): string {
  if (!admitted)
    return t.hit.length < TRAIN_LIMITS.minSupport
      ? `only ${t.hit.length} earlier cases matched (need ${TRAIN_LIMITS.minSupport})`
      : `not admitted: its p value ${t.p.toExponential(1)} is above the false-discovery limit`;
  if (t.vh.length < TRAIN_LIMITS.minValidation)
    return `only ${t.vh.length} later cases matched (need ${TRAIN_LIMITS.minValidation})`;
  return confirmed
    ? "passed the false-discovery check and held on later cases"
    : "did not hold on later cases";
}

/** Admitted: passed the false-discovery pass with enough earlier cases. Kept: admitted and its later-case lower bound reaches the later base rate. */
function judge(
  t: Candidate,
  passedFdr: boolean,
): { admitted: boolean; kept: boolean; reason: string } {
  const admitted = passedFdr && t.hit.length >= TRAIN_LIMITS.minSupport;
  const confirmed =
    t.vh.length >= TRAIN_LIMITS.minValidation &&
    t.vp.estimate !== null &&
    t.valBase !== null &&
    (t.vp.low ?? 0) >= t.valBase;
  return {
    admitted,
    kept: admitted && confirmed,
    reason: reasonFor(t, admitted, confirmed),
  };
}

export async function learnRules(o: TrainOptions): Promise<TrainResult> {
  if (o.z !== undefined && (!Number.isFinite(o.z) || o.z <= 0))
    throw new RangeError("Confidence-bound z must be a finite positive number");
  const firstLater = months(o.validation)[0];
  if (firstLater && months(o.train).some((m) => m >= firstLater))
    throw new RangeError(
      "Validation months must be strictly later than all training months.",
    );
  const keys = [...o.train, ...o.validation].map((c) => c.key);
  if (new Set(keys).size !== keys.length)
    throw new RangeError(
      "Training and validation case keys must be unique and disjoint.",
    );
  const mining = await mineBglCandidates(o.train, TRAIN_LIMITS);
  const warnings: string[] = [];
  const tried: Candidate[] = [];
  const normalized = new Map<
    string,
    { stratum: Stratum; conds: Condition[] }
  >();
  for (const candidate of [
    ...mining.candidates,
    ...(o.additionalCandidates ?? []),
  ]) {
    const conds = canonicalizeBglRuleConditions(candidate.conditions);
    if (conds)
      normalized.set(`${candidate.stratum}:${text(conds)}`, {
        stratum: candidate.stratum,
        conds,
      });
  }
  // Simpler equivalent predicates win. Coverage is checked on training inputs
  // only; neither validation nor final evaluation can change this vocabulary.
  const covered = new Set<string>();
  for (const stratum of STRATA) {
    const train = o.train.filter((c) => stratumOf(c) === stratum);
    const val = o.validation.filter((c) => stratumOf(c) === stratum);
    for (const { conds } of [...normalized.values()]
      .filter((c) => c.stratum === stratum)
      .sort(
        (a, b) =>
          a.conds.length - b.conds.length ||
          text(a.conds).localeCompare(text(b.conds)),
      )) {
      const indices = train.flatMap((c, i) =>
        conds.every((k) => holds(c, k)) ? [i] : [],
      );
      if (indices.length < TRAIN_LIMITS.minSupport) continue;
      const signature = `${stratum}:${indices.join(",")}`;
      if (covered.has(signature)) continue;
      covered.add(signature);
      const hit = indices.map((i) => train[i]);
      const tp = wilson(
        hit.filter((c) => c.error).length,
        hit.length,
        o.z ?? RULE_Z,
      );
      const vh = val.filter((c) => conds.every((k) => holds(c, k)));
      const vp = wilson(
        vh.filter((c) => c.error).length,
        vh.length,
        o.z ?? RULE_Z,
      );
      tried.push({
        stratum,
        conds,
        hit,
        tp,
        vh,
        vp,
        valBase: rate(val),
        // Independent later labels, not adaptively mined training labels.
        p: binomialUpperP(
          vh.filter((c) => c.error).length,
          vh.length,
          rate(val) ?? 0,
        ),
      });
    }
    if (val.length < TRAIN_LIMITS.minValidation * 2)
      warnings.push(
        `Household size ${stratum}: only ${val.length} newer cases were available to test these rules. Check picks for this size by hand.`,
      );
  }
  // Training defines the vocabulary; independent later labels screen it.
  // The final evaluation year is never passed here.
  const fdr = benjaminiHochberg(
    tried.map((t) => t.p),
    TRAIN_LIMITS.fdrQ,
  );
  const judged = tried.map((t, i) => ({
    t,
    i,
    ...judge(t, fdr.admitted.at(i) ?? false),
  }));
  // Rank the kept rules by the lower bound of their earlier-case precision, best first.
  const ranked = judged
    .filter((x) => x.kept)
    .sort((a, b) => (b.t.tp.low ?? 0) - (a.t.tp.low ?? 0) || a.i - b.i);
  // Exact structural dominance: a broader rule already ranked at least as
  // highly makes a conjunction containing all its predicates redundant.
  // No epsilon containment: strict < and <= boundaries remain distinct.
  const keptOrder: typeof ranked = [];
  for (const candidate of ranked) {
    if (
      keptOrder.some(
        (b) =>
          b.t.stratum === candidate.t.stratum &&
          b.t.conds.every((k) =>
            candidate.t.conds.some(
              (c) =>
                c.feature === k.feature && c.op === k.op && c.value === k.value,
            ),
          ),
      )
    ) {
      candidate.kept = false;
      candidate.reason =
        "Dominated by an equally or higher ranked broader rule.";
    } else keptOrder.push(candidate);
  }
  const rankOf = new Map(keptOrder.map((x, r) => [x.i, r + 1]));
  const rules: SecondLookRule[] = keptOrder.map(({ t }, r) => ({
    rank: r + 1,
    role: "core",
    stratum: t.stratum,
    pool: o.provenance === "public_reference" ? "national" : "state",
    conditions: t.conds,
    text: text(t.conds),
    precisionTrain: t.tp.estimate ?? 0,
    precisionTrainLcb: t.tp.low ?? 0,
    dollarsPerFlagTrain:
      t.hit.reduce((s, c) => s + c.errorDollars, 0) / t.hit.length,
    nFlaggedState: t.hit.length,
  }));
  const evidence: LearnedRuleEvidence[] = judged.map(({ t, i, ...j }) => ({
    rank: rankOf.get(i) ?? 0,
    stratum: t.stratum,
    text: text(t.conds),
    train: {
      n: t.hit.length,
      precision: t.tp.estimate ?? 0,
      low: t.tp.low ?? 0,
    },
    validation: { n: t.vh.length, precision: t.vp.estimate, low: t.vp.low },
    pValue: t.p,
    admitted: j.admitted,
    kept: j.kept,
    reason: j.reason,
  }));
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
      "No rule passed the false-discovery check and held on later cases. Nothing to deliver.",
    );
  const sha = createHash("sha256")
    .update(JSON.stringify(rules.map((r) => [r.stratum, r.text])))
    .digest("hex");
  const coreIdx = rules.length
    ? indexRules({ fileSha256: sha, rules }, ["core"])
    : null;
  const calibrator = coreIdx
    ? fitConformalCalibrator(o.train, o.validation, coreIdx)
    : undefined;
  const voteScorer = coreIdx
    ? fitVoteScorer(
        o.train,
        coreIdx,
        // Excludes rules already admitted into coreIdx, so a case that fires one is not
        // counted once as an included-rule vote and again as its own voting-pool group.
        judged
          .filter((j) => !j.kept)
          .map((j) => ({
            stratum: j.t.stratum,
            conditions: j.t.conds,
            precisionTrainLcb: j.t.tp.low ?? 0,
          })),
      )
    : undefined;
  const card: ModelCard = {
    kind: "second_look_learned_rules",
    provenance: o.provenance,
    claimAllowed: false,
    trainedOn: { n: o.train.length, months: months1, baseRate: rate(o.train) },
    validatedOn: {
      n: o.validation.length,
      months: months2,
      baseRate: rate(o.validation),
    },
    limits: TRAIN_LIMITS,
    confidenceBound: { method: "one_sided_wilson", z: o.z ?? RULE_Z },
    ...(o.referencePool ? { referencePool: o.referencePool } : {}),
    ...(o.targetDefinition ? { targetDefinition: o.targetDefinition } : {}),
    baseline: {
      name: "flag at random at the same rate",
      precision: rate(o.validation),
    },
    fdr: { q: TRAIN_LIMITS.fdrQ, tests: tried.length, cutoffP: fdr.cutoffP },
    rules: evidence,
    ...(calibrator ? { calibrator } : {}),
    ...(voteScorer ? { voteScorer } : {}),
    mining: {
      ...(Object.fromEntries(
        Object.entries(mining).filter(([key]) => key !== "candidates"),
      ) as Omit<MiningResult, "candidates">),
      generated: mining.candidates.length,
      referenceHypotheses: o.additionalCandidates?.length ?? 0,
      normalized: normalized.size,
      coverageDistinct: tried.length,
      dominanceDistinct: keptOrder.length,
    },
    warnings: [
      ...warnings,
      o.provenance === "public_reference"
        ? "SNAP edited public-reference hypotheses only. Not agency validation or original operational snapshots. Missing financial inputs are not reconstructed from outcomes; no tenant records are included."
        : "SNAP only. Agency-local nominal-dollar features; not CPI-adjusted BGL 2026-dollar thresholds. No public or tenant records are blended.",
      "Python adaptation uses scikit-learn rather than ranger; engine and float precision differences prevent identical upstream results.",
      "False-discovery screening uses later validation labels and an estimated base rate. Dependent rules and repeated runs limit any formal FDR guarantee.",
      "Candidate evaluation is not evidence of error reduction. An independent comparison of operational outcomes is required.",
    ],
  };
  return { list: { fileSha256: sha, rules }, card };
}
