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
  minGroupN: 20,
  minGroupsTested: 3,
  reachShare: 0.7,
} as const;
export type Provenance = "real" | "seeded";

export interface TrainOptions {
  /** Cases the rules are learned from (earlier months). */
  train: readonly LabelledCase[];
  /** Later cases used only to keep or drop each learned rule. */
  validation: readonly LabelledCase[];
  /** `seeded` marks labels planted in clean cases. The card then states that no accuracy claim is allowed. */
  provenance: Provenance;
  /** Name of a group in the cases' `groups` (for example county). When given, each rule must catch errors in most groups, and groups the list under-reaches are reported. */
  groupName?: string;
  /** Width of the interval a rule's later-case precision must clear (default 1.96, 95 percent). Many rule lists tested at once, as with one per element code, use a wider one. */
  z?: number;
}

export interface GroupReach { group: string; n: number; errors: number; caught: number; recall: number | null; flagRate: number | null }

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
  /** Errors caught per group on the later cases, with the final rules. Present when a group name was given. */
  reach: GroupReach[];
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
      const vp = wilson(vh.filter((c) => c.error).length, vh.length, o.z ?? 1.96);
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
        `Household size ${stratum}: only ${val.length} later cases, so its rules are weakly checked.`,
      );
  }
  // Stage 2, fairness. Stage 1 above learned and validated the rules for error detection alone.
  // This stage only adds or drops rules so the list reaches errors in every group, and it is undone if it costs detection.
  let reach: GroupReach[] = [];
  if (o.groupName) {
    const gname = o.groupName;
    const groupOf = (c: LabelledCase) => c.groups?.[gname] ?? "unknown";
    const applies = (r: SecondLookRule, c: LabelledCase) => stratumOf(c) === r.stratum && r.conditions.every((k) => holds(c, k));
    const flagged = (rs: readonly SecondLookRule[], c: LabelledCase) => rs.some((r) => applies(r, c));
    const detection = (rs: readonly SecondLookRule[]) => {
      const f = o.validation.filter((c) => flagged(rs, c));
      const errs = o.validation.filter((c) => c.error);
      const p = f.length ? f.filter((c) => c.error).length / f.length : null;
      const b = rate(o.validation);
      return { precision: p, recall: errs.length ? f.filter((c) => c.error).length / errs.length : null, lift: p !== null && b ? p / b : null };
    };
    const reachOf = (rs: readonly SecondLookRule[]): GroupReach[] => {
      const groups = [...new Set(o.validation.map(groupOf))].sort();
      return groups.map((g) => {
        const cs = o.validation.filter((c) => groupOf(c) === g);
        const errs = cs.filter((c) => c.error);
        const fl = cs.filter((c) => flagged(rs, c));
        const caught = errs.filter((c) => flagged(rs, c)).length;
        return { group: g, n: cs.length, errors: errs.length, caught, recall: errs.length ? caught / errs.length : null, flagRate: cs.length ? fl.length / cs.length : null };
      });
    };
    const before = detection(rules);
    const stage1 = rules;
    // 2a. A rule must beat the base rate in most of the groups where it can be tested.
    const keep = rules.filter((r) => {
      let tested = 0, worked = 0;
      for (const g of new Set(o.validation.map(groupOf))) {
        const cs = o.validation.filter((c) => groupOf(c) === g);
        const hit = cs.filter((c) => applies(r, c));
        const gb = rate(cs.filter((c) => stratumOf(c) === r.stratum));
        if (hit.length < TRAIN_LIMITS.minGroupN || gb === null) continue;
        tested += 1;
        if (hit.filter((c) => c.error).length / hit.length >= gb) worked += 1;
      }
      const ok = tested < TRAIN_LIMITS.minGroupsTested || worked >= tested / 2;
      if (!ok) { const e = evidence.find((x) => x.text === r.text && x.stratum === r.stratum); if (e) { e.kept = false; e.reason = `caught more errors than the base rate in only ${worked} of ${tested} groups`; } }
      return ok;
    });
    rules = keep;
    // 2b. For a group the list under-reaches, learn from that group's missed training cases, then keep the rule only if it holds on every group's later cases.
    const overall = reachOf(rules);
    const totErr = overall.reduce((a, g) => a + g.errors, 0), totCaught = overall.reduce((a, g) => a + g.caught, 0);
    const meanRecall = totErr ? totCaught / totErr : 0;
    for (const g of overall) {
      if (g.errors < TRAIN_LIMITS.minGroupN || g.recall === null || g.recall >= meanRecall * TRAIN_LIMITS.reachShare) continue;
      for (const stratum of STRATA) {
        const missed = o.train.filter((c) => groupOf(c) === g.group && stratumOf(c) === stratum && !flagged(rules, c));
        const val = o.validation.filter((c) => stratumOf(c) === stratum);
        const conds = growRule(missed, rate(missed) ?? 0);
        if (!conds) continue;
        const vh = val.filter((c) => conds.every((k) => holds(c, k)));
        const vb = rate(val), vp = wilson(vh.filter((c) => c.error).length, vh.length);
        if (vh.length < TRAIN_LIMITS.minValidation || vb === null || vp.estimate === null || vp.estimate < vb * TRAIN_LIMITS.minLift || (vp.low ?? 0) < vb) continue;
        const hit = o.train.filter((c) => stratumOf(c) === stratum && conds.every((k) => holds(c, k)));
        const tp = wilson(hit.filter((c) => c.error).length, hit.length);
        rules = [...rules, { rank: 0, role: "core", stratum, pool: "state", conditions: conds, text: text(conds), precisionTrain: tp.estimate ?? 0, precisionTrainLcb: tp.low ?? 0, dollarsPerFlagTrain: hit.length ? hit.reduce((a, c) => a + c.errorDollars, 0) / hit.length : 0, nFlaggedState: hit.length }];
        evidence.push({ rank: 0, stratum, text: text(conds), train: { n: hit.length, precision: tp.estimate ?? 0, low: tp.low ?? 0 }, validation: { n: vh.length, precision: vp.estimate, low: vp.low }, kept: true, reason: `added to reach errors in ${g.group}; held on all later cases` });
      }
    }
    // Detection comes first: if stage 2 cost detection, return to the stage 1 list.
    const after = detection(rules);
    if (before.precision !== null && after.precision !== null && (after.precision < before.precision * 0.95 || (before.recall !== null && after.recall !== null && after.recall < before.recall * 0.9))) {
      rules = stage1;
      warnings.push("The fairness stage would have cut error detection by more than 5% in precision or 10% in recall, so the stage 1 rules were kept.");
    }
    rules = rules.map((r, i) => ({ ...r, rank: i + 1 }));
    for (const e of evidence) { const r = rules.find((x) => x.text === e.text && x.stratum === e.stratum); e.rank = r ? r.rank : 0; if (!r) e.kept = false; }
    reach = reachOf(rules);
    const tot = reach.reduce((a, g) => a + g.errors, 0), got = reach.reduce((a, g) => a + g.caught, 0);
    for (const g of reach) if (g.errors >= TRAIN_LIMITS.minGroupN && g.recall !== null && tot && g.recall < (got / tot) * TRAIN_LIMITS.reachShare) warnings.push(`${g.group}: the list catches ${(100 * g.recall).toFixed(0)}% of errors here against ${((100 * got) / tot).toFixed(0)}% overall. No rule found that fixes it.`);
  }
  const months1 = months(o.train);
  const months2 = months(o.validation);
  if (months1.length <= 4)
    warnings.push(
      `Weak evidence: rules learned from ${months1.length} months or fewer.`,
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
    reach,
    warnings,
  };
  return { list: { fileSha256: sha, rules }, card };
}
