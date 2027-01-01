// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Implements Better Government Lab snap_qc v2.8.1 included-rule voting and expected-error-dollar scoring for SNAP QC prioritization.
 * @module domain/second_look_voting
 * @see https://github.com/giannella/snap_qc/releases/tag/v2.8.1
 * @remarks
 * Data handled: numeric case feature sets, rule conditions, and aggregate error-dollar coefficients; no household identifiers or raw records are retained.
 * Access: none - pure computation; callers enforce agency-scoped training, approval, and report permissions.
 */
import {
  wilson,
  type Interval,
  type LabelledCase,
} from "./second_look_backtest.js";
import type { FeatureSet } from "./second_look_features.js";
import {
  PROTECTED_INPUTS,
  STRATA,
  ruleResult,
  strataOf,
  type Condition,
  type RuleIndex,
  type Stratum,
} from "./second_look_rules.js";

export const VOTE_CAP = 7;
export const JACCARD_MIN = 0.5;
export const TOP_PER_STRATUM = 1000;
export const ALLOT_PER_STRATUM = 100;

const EXCLUDED_VOTE_FEATURES = new Set<string>([
  ...PROTECTED_INPUTS,
  "count_divisible_by_100",
]);
const MIN_GLM_CASES = 10;
const GLM_RIDGE = 1e-4;
const GLM_MAX_ITER = 40;
const MAX_EXPECTED_DOLLARS = 100_000;

export interface VoteCandidate {
  stratum: Stratum;
  conditions: Condition[];
  precisionTrainLcb: number;
}

export interface VoteRule {
  stratum: Stratum;
  group: number;
  conditions: Condition[];
  text: string;
  precisionTrainLcb: number;
}

export interface VoteErrorRateBin {
  minVotes: number;
  count: number;
  errors: number;
  rate: number;
}

export interface ConditionalErrorDollarModel {
  intercept: number;
  logBenefitRatio: number;
  hszCoefficients: Record<"2" | "3" | "4" | "5" | "6+", number>;
  cappedVote: number;
  fallbackMeanDollars: number;
  fittedRegression: boolean;
}

export interface VoteScorer {
  schemaVersion: 1;
  method: "bgl_v2_8_1_included_rules_vote";
  voteCap: number;
  votingRules: VoteRule[];
  errorRateBinsByStratum: Record<Stratum, VoteErrorRateBin[]>;
  meanErrorDollarsByStratum: Record<Stratum, number>;
  globalPositiveMeanDollars: number;
  globalBaseRate: number;
  conditionalDollars: ConditionalErrorDollarModel;
}

export interface VoteCaseScore {
  status: "scored" | "unavailable";
  voteCount: number | null;
  votingPoolVotes: number | null;
  includedRuleVotes: number | null;
  voteErrorProbability: number | null;
  expectedConditionalDollars: number | null;
  expectedErrorDollars: number | null;
}

export interface VoteCapacitySweepRow {
  share: number;
  flagged: number;
  errorsFound: number;
  dollarsFound: number;
  precision: Interval;
  dollarRecall: number | null;
  dollarsPerFlag: number | null;
  dollarLift: number | null;
}

function conditionText(conditions: readonly Condition[]): string {
  return conditions.map((c) => `${c.feature} ${c.op} ${c.value}`).join(" & ");
}

function allConditionsHold(
  conditions: readonly Condition[],
  features: FeatureSet,
): boolean {
  for (const c of conditions) {
    const f = features[c.feature];
    if (!f?.ok || !Number.isFinite(f.value)) return false;
    const hit =
      c.op === "<"
        ? f.value < c.value
        : c.op === "<="
          ? f.value <= c.value
          : c.op === ">"
            ? f.value > c.value
            : f.value >= c.value;
    if (!hit) return false;
  }
  return true;
}

function jaccard(a: ReadonlySet<number>, b: ReadonlySet<number>): number {
  let intersection = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const idx of small) if (large.has(idx)) intersection++;
  const union = a.size + b.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Weighted Pool-Adjacent-Violators non-decreasing isotonic regression.
 * Port of `pava()` from Better Government Lab `snap_qc` v2.8.1 (`methods/vote_scoring/vote_fit.R`).
 */
export function poolAdjacentViolators(
  values: readonly number[],
  weights: readonly number[],
): number[] {
  if (values.length !== weights.length)
    throw new RangeError("Values and weights must have equal length.");
  if (!values.length) return [];
  const blockVal: number[] = [];
  const blockWt: number[] = [];
  const blockLen: number[] = [];
  for (let i = 0; i < values.length; i++) {
    blockVal.push(values[i]);
    blockWt.push(Math.max(0, weights[i]));
    blockLen.push(1);
    while (
      blockVal.length > 1 &&
      blockVal[blockVal.length - 2] > blockVal[blockVal.length - 1]
    ) {
      const k = blockVal.length;
      const nw = blockWt[k - 2] + blockWt[k - 1];
      blockVal[k - 2] =
        nw > 0
          ? (blockVal[k - 2] * blockWt[k - 2] +
              blockVal[k - 1] * blockWt[k - 1]) /
            nw
          : (blockVal[k - 2] + blockVal[k - 1]) / 2;
      blockWt[k - 2] = nw;
      blockLen[k - 2] += blockLen[k - 1];
      blockVal.pop();
      blockWt.pop();
      blockLen.pop();
    }
  }
  const out: number[] = [];
  for (let i = 0; i < blockVal.length; i++) {
    for (let j = 0; j < blockLen[i]; j++) out.push(blockVal[i]);
  }
  return out;
}

/**
 * Allots up to ALLOT_PER_STRATUM Jaccard-distinct voting rules per household band.
 * Excludes rules that read protected inputs or `count_divisible_by_100`.
 */
export function allotVotingRules(
  candidates: readonly VoteCandidate[],
  trainCases: readonly LabelledCase[],
): VoteRule[] {
  const result: VoteRule[] = [];
  for (const stratum of STRATA) {
    const bandCases = trainCases.filter(
      (c) =>
        c.features.HH_size_n.ok &&
        strataOf(c.features.HH_size_n.value) === stratum,
    );
    const ordered = candidates
      .filter(
        (cand) =>
          cand.stratum === stratum &&
          cand.conditions.length > 0 &&
          !cand.conditions.some((k) => EXCLUDED_VOTE_FEATURES.has(k.feature)),
      )
      .map((cand) => ({ ...cand, text: conditionText(cand.conditions) }))
      .sort(
        (a, b) =>
          b.precisionTrainLcb - a.precisionTrainLcb ||
          a.text.localeCompare(b.text),
      )
      .slice(0, TOP_PER_STRATUM);

    const leaders: Set<number>[] = [];
    let groupNum = 0;
    for (const cand of ordered) {
      if (leaders.length >= ALLOT_PER_STRATUM) break;
      const hits = new Set<number>();
      for (let i = 0; i < bandCases.length; i++) {
        if (allConditionsHold(cand.conditions, bandCases[i].features))
          hits.add(i);
      }
      if (hits.size === 0) continue;
      if (leaders.some((leader) => jaccard(hits, leader) > JACCARD_MIN))
        continue;
      leaders.push(hits);
      groupNum++;
      result.push({
        stratum,
        group: groupNum,
        conditions: cand.conditions,
        text: cand.text,
        precisionTrainLcb: cand.precisionTrainLcb,
      });
    }
  }
  return result;
}

/**
 * Counts distinct voting-pool rule groups plus included active rules firing on a case (`each` mode in snap_qc v2.8.1).
 * Returns null when household size is unavailable.
 */
export function countFeatureVotes(
  votingRules: readonly VoteRule[],
  idx: RuleIndex,
  features: FeatureSet,
): {
  stratum: Stratum;
  voteCount: number;
  votingPoolVotes: number;
  includedRuleVotes: number;
} | null {
  const hh = features.HH_size_n;
  if (!hh.ok || !Number.isInteger(hh.value) || hh.value < 1) return null;
  const stratum = strataOf(hh.value);
  const firedGroups = new Set<number>();
  for (const rule of votingRules) {
    if (rule.stratum !== stratum) continue;
    if (allConditionsHold(rule.conditions, features))
      firedGroups.add(rule.group);
  }
  let includedRuleVotes = 0;
  for (const rule of idx.byStratum.get(stratum) ?? []) {
    if (ruleResult(rule, features) === true) includedRuleVotes++;
  }
  const votingPoolVotes = firedGroups.size;
  return {
    stratum,
    voteCount: votingPoolVotes + includedRuleVotes,
    votingPoolVotes,
    includedRuleVotes,
  };
}

function fitVoteErrorRateBins(
  pairs: readonly { votes: number; error: boolean }[],
): VoteErrorRateBin[] {
  if (!pairs.length) return [];
  const countsByVote = new Map<number, { count: number; errors: number }>();
  let totalErrors = 0;
  for (const p of pairs) {
    const slot = countsByVote.get(p.votes) ?? { count: 0, errors: 0 };
    slot.count++;
    if (p.error) {
      slot.errors++;
      totalErrors++;
    }
    countsByVote.set(p.votes, slot);
  }
  const minBinErrors = Math.min(50, Math.max(3, Math.floor(totalErrors / 3)));
  const uniqueVotes = [...countsByVote.keys()].sort((a, b) => a - b);
  const rawBins: { minVotes: number; count: number; errors: number }[] = [];
  let accCount = 0;
  let accErrors = 0;
  for (let i = uniqueVotes.length - 1; i >= 0; i--) {
    const v = uniqueVotes[i];
    const slot = countsByVote.get(v)!;
    accCount += slot.count;
    accErrors += slot.errors;
    if (accErrors >= minBinErrors || i === 0) {
      rawBins.unshift({ minVotes: v, count: accCount, errors: accErrors });
      accCount = 0;
      accErrors = 0;
    }
  }
  const smoothed = poolAdjacentViolators(
    rawBins.map((b) => (b.count > 0 ? b.errors / b.count : 0)),
    rawBins.map((b) => b.count),
  );
  return rawBins.map((b, i) => ({
    ...b,
    rate: Math.min(1, Math.max(0, smoothed[i])),
  }));
}

function lookupVoteErrorRate(
  bins: readonly VoteErrorRateBin[],
  voteCount: number,
  fallback: number,
): number {
  if (!bins.length) return fallback;
  let chosen = bins[0];
  for (const bin of bins) {
    if (voteCount >= bin.minVotes) chosen = bin;
    else break;
  }
  return chosen.rate;
}

function designRow(features: FeatureSet, voteCount: number): number[] {
  const benRatio =
    features.rawben_rel_max.ok && Number.isFinite(features.rawben_rel_max.value)
      ? Math.max(features.rawben_rel_max.value, 0.05)
      : 0.5;
  const hh =
    features.HH_size_n.ok && Number.isFinite(features.HH_size_n.value)
      ? Math.max(1, Math.round(features.HH_size_n.value))
      : 1;
  return [
    1,
    Math.log(benRatio),
    hh === 2 ? 1 : 0,
    hh === 3 ? 1 : 0,
    hh === 4 ? 1 : 0,
    hh === 5 ? 1 : 0,
    hh >= 6 ? 1 : 0,
    Math.min(VOTE_CAP, Math.max(0, voteCount)),
  ];
}

function solveLinearSystem(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const mat = a.map((row, i) => [...row, b[i]]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(mat[r][col]) > Math.abs(mat[pivot][col])) pivot = r;
    }
    if (Math.abs(mat[pivot][col]) < 1e-12) return null;
    if (pivot !== col) [mat[col], mat[pivot]] = [mat[pivot], mat[col]];
    const diag = mat[col][col];
    for (let c = col; c <= n; c++) mat[col][c] /= diag;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = mat[r][col];
      for (let c = col; c <= n; c++) mat[r][c] -= factor * mat[col][c];
    }
  }
  return mat.map((row) => row[n]);
}

function fitConditionalErrorDollarModel(
  rows: readonly { x: number[]; dollars: number }[],
  fallbackMeanDollars: number,
): ConditionalErrorDollarModel {
  const fallback: ConditionalErrorDollarModel = {
    intercept: Math.log(Math.max(1, fallbackMeanDollars)),
    logBenefitRatio: 0,
    hszCoefficients: { "2": 0, "3": 0, "4": 0, "5": 0, "6+": 0 },
    cappedVote: 0,
    fallbackMeanDollars,
    fittedRegression: false,
  };
  if (rows.length < MIN_GLM_CASES || fallbackMeanDollars <= 0) return fallback;
  const p = rows[0].x.length;
  let beta = new Array<number>(p).fill(0);
  beta[0] = Math.log(Math.max(1, fallbackMeanDollars));

  for (let iter = 0; iter < GLM_MAX_ITER; iter++) {
    const xtx = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const xtz = new Array<number>(p).fill(0);
    for (const row of rows) {
      let eta = 0;
      for (let j = 0; j < p; j++) eta += row.x[j] * beta[j];
      eta = Math.max(-10, Math.min(12, eta));
      const mu = Math.exp(eta);
      const z = eta + (row.dollars - mu) / mu;
      for (let j = 0; j < p; j++) {
        xtz[j] += row.x[j] * z;
        for (let k = 0; k < p; k++) xtx[j][k] += row.x[j] * row.x[k];
      }
    }
    for (let j = 1; j < p; j++) xtx[j][j] += GLM_RIDGE;
    const next = solveLinearSystem(xtx, xtz);
    if (!next || next.some((v) => !Number.isFinite(v) || Math.abs(v) > 20))
      return fallback;
    const maxDelta = next.reduce(
      (m, v, j) => Math.max(m, Math.abs(v - beta[j])),
      0,
    );
    beta = next;
    if (maxDelta < 1e-6) break;
  }
  return {
    intercept: beta[0],
    logBenefitRatio: beta[1],
    hszCoefficients: {
      "2": beta[2],
      "3": beta[3],
      "4": beta[4],
      "5": beta[5],
      "6+": beta[6],
    },
    cappedVote: beta[7],
    fallbackMeanDollars,
    fittedRegression: true,
  };
}

function predictConditionalErrorDollars(
  scorer: VoteScorer,
  stratum: Stratum,
  features: FeatureSet,
  voteCount: number,
): number {
  const model = scorer.conditionalDollars;
  if (!model.fittedRegression) {
    return (
      scorer.meanErrorDollarsByStratum[stratum] ||
      scorer.globalPositiveMeanDollars
    );
  }
  const x = designRow(features, voteCount);
  const eta = Math.max(
    -10,
    Math.min(
      12,
      model.intercept +
        model.logBenefitRatio * x[1] +
        model.hszCoefficients["2"] * x[2] +
        model.hszCoefficients["3"] * x[3] +
        model.hszCoefficients["4"] * x[4] +
        model.hszCoefficients["5"] * x[5] +
        model.hszCoefficients["6+"] * x[6] +
        model.cappedVote * x[7],
    ),
  );
  const raw = Math.exp(eta);
  return Number.isFinite(raw)
    ? Math.max(0, Math.min(MAX_EXPECTED_DOLLARS, raw))
    : model.fallbackMeanDollars;
}

/**
 * Fits the BGL v2.8.1 expected-error-dollar vote scorer strictly on training cases.
 * Validation and evaluation cohorts must never be passed into this function.
 */
export function fitVoteScorer(
  trainCases: readonly LabelledCase[],
  idx: RuleIndex,
  candidates: readonly VoteCandidate[],
): VoteScorer {
  const votingRules = allotVotingRules(candidates, trainCases);
  const byStratumPairs: Record<Stratum, { votes: number; error: boolean }[]> = {
    "1": [],
    "2-3": [],
    "4+": [],
  };
  const positiveByStratum: Record<Stratum, number[]> = {
    "1": [],
    "2-3": [],
    "4+": [],
  };
  const glmRows: { x: number[]; dollars: number }[] = [];
  let scoredCount = 0;
  let errorCount = 0;

  for (const c of trainCases) {
    const counted = countFeatureVotes(votingRules, idx, c.features);
    if (!counted) continue;
    scoredCount++;
    if (c.error) errorCount++;
    byStratumPairs[counted.stratum].push({
      votes: counted.voteCount,
      error: c.error,
    });
    if (c.error && Number.isFinite(c.errorDollars) && c.errorDollars > 0) {
      positiveByStratum[counted.stratum].push(c.errorDollars);
      glmRows.push({
        x: designRow(c.features, counted.voteCount),
        dollars: c.errorDollars,
      });
    }
  }

  const globalBaseRate = scoredCount > 0 ? errorCount / scoredCount : 0;
  const globalPositiveMeanDollars = glmRows.length
    ? glmRows.reduce((sum, r) => sum + r.dollars, 0) / glmRows.length
    : 0;
  const meanErrorDollarsByStratum = {
    "1": positiveByStratum["1"].length
      ? positiveByStratum["1"].reduce((a, b) => a + b, 0) /
        positiveByStratum["1"].length
      : globalPositiveMeanDollars,
    "2-3": positiveByStratum["2-3"].length
      ? positiveByStratum["2-3"].reduce((a, b) => a + b, 0) /
        positiveByStratum["2-3"].length
      : globalPositiveMeanDollars,
    "4+": positiveByStratum["4+"].length
      ? positiveByStratum["4+"].reduce((a, b) => a + b, 0) /
        positiveByStratum["4+"].length
      : globalPositiveMeanDollars,
  };
  const errorRateBinsByStratum: Record<Stratum, VoteErrorRateBin[]> = {
    "1": fitVoteErrorRateBins(byStratumPairs["1"]),
    "2-3": fitVoteErrorRateBins(byStratumPairs["2-3"]),
    "4+": fitVoteErrorRateBins(byStratumPairs["4+"]),
  };

  return {
    schemaVersion: 1,
    method: "bgl_v2_8_1_included_rules_vote",
    voteCap: VOTE_CAP,
    votingRules,
    errorRateBinsByStratum,
    meanErrorDollarsByStratum,
    globalPositiveMeanDollars,
    globalBaseRate,
    conditionalDollars: fitConditionalErrorDollarModel(
      glmRows,
      globalPositiveMeanDollars,
    ),
  };
}

/** Scores one case's feature set for vote count and expected error dollars. */
export function scoreVoteFeatures(
  scorer: VoteScorer,
  idx: RuleIndex,
  features: FeatureSet,
): VoteCaseScore {
  const counted = countFeatureVotes(scorer.votingRules, idx, features);
  if (!counted) {
    return {
      status: "unavailable",
      voteCount: null,
      votingPoolVotes: null,
      includedRuleVotes: null,
      voteErrorProbability: null,
      expectedConditionalDollars: null,
      expectedErrorDollars: null,
    };
  }
  const pError = lookupVoteErrorRate(
    scorer.errorRateBinsByStratum[counted.stratum] ?? [],
    counted.voteCount,
    scorer.globalBaseRate,
  );
  const expectedConditionalDollars = predictConditionalErrorDollars(
    scorer,
    counted.stratum,
    features,
    counted.voteCount,
  );
  const expectedErrorDollars = Math.max(
    0,
    Math.round(pError * expectedConditionalDollars * 100) / 100,
  );
  return {
    status: "scored",
    voteCount: counted.voteCount,
    votingPoolVotes: counted.votingPoolVotes,
    includedRuleVotes: counted.includedRuleVotes,
    voteErrorProbability: pError,
    expectedConditionalDollars,
    expectedErrorDollars,
  };
}

/** Ranks untouched evaluation cases by expected error dollars at fixed review-volume shares. */
export function voteCapacitySweep(
  cases: readonly LabelledCase[],
  scorer: VoteScorer,
  idx: RuleIndex,
  shares: readonly number[] = [0.05, 0.1],
): VoteCapacitySweepRow[] {
  if (shares.some((s) => !Number.isFinite(s) || s <= 0 || s > 1))
    throw new RangeError(
      "Vote capacity shares must be greater than zero and at most one.",
    );
  const scored: {
    index: number;
    error: boolean;
    errorDollars: number;
    voteCount: number;
    expectedErrorDollars: number;
  }[] = [];
  cases.forEach((c, index) => {
    const out = scoreVoteFeatures(scorer, idx, c.features);
    if (out.status !== "scored") return;
    scored.push({
      index,
      error: c.error,
      errorDollars: c.errorDollars,
      voteCount: out.voteCount ?? 0,
      expectedErrorDollars: out.expectedErrorDollars ?? 0,
    });
  });
  const totalDollars = scored.reduce((s, r) => s + r.errorDollars, 0);
  const ranked = [...scored].sort(
    (a, b) =>
      b.expectedErrorDollars - a.expectedErrorDollars ||
      b.voteCount - a.voteCount ||
      a.index - b.index,
  );
  return shares.map((share) => {
    const flagged = scored.length
      ? Math.min(scored.length, Math.max(1, Math.round(share * scored.length)))
      : 0;
    const selected = ranked.slice(0, flagged);
    const errorsFound = selected.filter((r) => r.error).length;
    const dollarsFound = selected.reduce((s, r) => s + r.errorDollars, 0);
    const dollarRecall = totalDollars > 0 ? dollarsFound / totalDollars : null;
    const dollarsPerFlag = flagged > 0 ? dollarsFound / flagged : null;
    const actualShare = scored.length > 0 ? flagged / scored.length : 0;
    const dollarLift =
      dollarRecall !== null && actualShare > 0
        ? dollarRecall / actualShare
        : null;
    return {
      share,
      flagged,
      errorsFound,
      dollarsFound,
      precision: wilson(errorsFound, flagged),
      dollarRecall,
      dollarsPerFlag,
      dollarLift,
    };
  });
}
