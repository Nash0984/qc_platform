// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Unit tests for Better Government Lab snap_qc v2.8.1 included-rule voting and expected-error-dollar ranking.
 * @module second_look_voting.test
 * @remarks Data handled: deterministic fabricated numeric feature sets only; no household identifiers.
 * Access: none - pure unit tests.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  allotVotingRules,
  countFeatureVotes,
  fitVoteScorer,
  poolAdjacentViolators,
  scoreVoteFeatures,
  VOTE_CAP,
  voteCapacitySweep,
} from "../server/domain/second_look_voting.js";
import { indexRules } from "../server/domain/second_look_rules.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";

function makeFeatures(
  overrides: Partial<Record<(typeof FEATURE_NAMES)[number], number | null>>,
): FeatureSet {
  const out: Record<
    string,
    { ok: true; value: number } | { ok: false; needs: string[] }
  > = {};
  for (const name of FEATURE_NAMES) {
    const val = Object.hasOwn(overrides, name) ? overrides[name] : 1;
    out[name] =
      val === null || val === undefined
        ? { ok: false, needs: [name] }
        : { ok: true, value: val };
  }
  return out as FeatureSet;
}

function makeCase(
  i: number,
  hh: number,
  earned: number,
  rawben: number,
  error: boolean,
  errorDollars: number,
): LabelledCase {
  return {
    key: `v-${i}`,
    month: "2026-01",
    features: makeFeatures({
      HH_size_n: hh,
      earned_by_hh_size: earned,
      rawben_rel_max: rawben,
      count_divisible_by_100: 2,
      elderly_disabled_i: 1,
    }),
    error,
    errorDollars,
  };
}

test("poolAdjacentViolators returns a non-decreasing weighted regression and rejects mismatched inputs", () => {
  assert.deepEqual(poolAdjacentViolators([], []), []);
  assert.deepEqual(poolAdjacentViolators([2, 1], [0, 0]), [1.5, 1.5]);
  const res = poolAdjacentViolators([0.6, 0.2, 0.8], [1, 1, 1]);
  assert.ok(res[0] <= res[1] && res[1] <= res[2]);
  assert.equal(res[0], 0.4);
  assert.equal(res[1], 0.4);
  assert.equal(res[2], 0.8);
  assert.throws(() => poolAdjacentViolators([0.1, 0.2], [1]), RangeError);
});

test("allotVotingRules excludes protected inputs and count_divisible_by_100, and deduplicates by Jaccard overlap", () => {
  const train = Array.from({ length: 40 }, (_, i) =>
    makeCase(i, 1, i < 20 ? 500 : 10, 0.8, i < 20, i < 20 ? 200 : 0),
  );
  const allotted = allotVotingRules(
    [
      {
        stratum: "1",
        conditions: [{ feature: "elderly_disabled_i", op: ">=", value: 1 }],
        precisionTrainLcb: 0.99,
      },
      {
        stratum: "1",
        conditions: [{ feature: "count_divisible_by_100", op: ">=", value: 1 }],
        precisionTrainLcb: 0.98,
      },
      {
        stratum: "1",
        conditions: [{ feature: "earned_by_hh_size", op: ">=", value: 100 }],
        precisionTrainLcb: 0.9,
      },
      {
        stratum: "1",
        conditions: [{ feature: "earned_by_hh_size", op: ">", value: 90 }],
        precisionTrainLcb: 0.85,
      },
      {
        stratum: "1",
        conditions: [{ feature: "earned_by_hh_size", op: "<=", value: 20 }],
        precisionTrainLcb: 0.7,
      },
      {
        stratum: "1",
        conditions: [{ feature: "earned_by_hh_size", op: "<", value: 5 }],
        precisionTrainLcb: 0.6,
      },
    ],
    train,
  );
  assert.equal(allotted.length, 2);
  assert.equal(allotted[0].group, 1);
  assert.equal(allotted[0].text, "earned_by_hh_size >= 100");
  assert.equal(allotted[1].group, 2);
  assert.equal(allotted[1].text, "earned_by_hh_size <= 20");
});

test("countFeatureVotes combines voting pool groups with included list rules and returns null when household size is missing", () => {
  const train = Array.from({ length: 20 }, (_, i) =>
    makeCase(i, 2, 300, 0.9, true, 150),
  );
  const idx = indexRules(
    {
      fileSha256: "a".repeat(64),
      rules: [
        {
          rank: 1,
          role: "core",
          stratum: "2-3",
          pool: "state",
          conditions: [{ feature: "rawben_rel_max", op: ">=", value: 0.5 }],
          text: "rawben_rel_max >= 0.5",
          precisionTrain: 0.7,
          precisionTrainLcb: 0.5,
          dollarsPerFlagTrain: 200,
          nFlaggedState: 20,
        },
      ],
    },
    ["core"],
  );
  const votingRules = allotVotingRules(
    [
      {
        stratum: "2-3",
        conditions: [{ feature: "earned_by_hh_size", op: ">=", value: 100 }],
        precisionTrainLcb: 0.8,
      },
    ],
    train,
  );
  const counted = countFeatureVotes(
    votingRules,
    idx,
    makeFeatures({ HH_size_n: 2, earned_by_hh_size: 200, rawben_rel_max: 0.8 }),
  );
  assert.deepEqual(counted, {
    stratum: "2-3",
    voteCount: 2,
    votingPoolVotes: 1,
    includedRuleVotes: 1,
  });
  assert.equal(
    countFeatureVotes(votingRules, idx, makeFeatures({ HH_size_n: null })),
    null,
  );
});

test("fitVoteScorer fits the conditional error-dollar regression when enough positive errors exist and falls back cleanly on tiny samples", () => {
  const tinyTrain = Array.from({ length: 8 }, (_, i) =>
    makeCase(i, 1, 200, 0.7, i < 3, i < 3 ? 120 : 0),
  );
  const idx = indexRules(
    {
      fileSha256: "b".repeat(64),
      rules: [
        {
          rank: 1,
          role: "core",
          stratum: "1",
          pool: "state",
          conditions: [{ feature: "earned_by_hh_size", op: ">=", value: 100 }],
          text: "earned_by_hh_size >= 100",
          precisionTrain: 0.6,
          precisionTrainLcb: 0.3,
          dollarsPerFlagTrain: 120,
          nFlaggedState: 8,
        },
      ],
    },
    ["core"],
  );
  const tinyScorer = fitVoteScorer(tinyTrain, idx, []);
  assert.equal(tinyScorer.voteCap, VOTE_CAP);
  assert.equal(tinyScorer.conditionalDollars.fittedRegression, false);

  const fallbackBand = scoreVoteFeatures(
    tinyScorer,
    idx,
    makeFeatures({ HH_size_n: 4, earned_by_hh_size: 200, rawben_rel_max: 0.7 }),
  );
  assert.equal(fallbackBand.status, "scored");
  assert.equal(fallbackBand.expectedConditionalDollars, 120);

  const largeTrain: LabelledCase[] = [];
  for (let i = 0; i < 120; i++) {
    const highRisk = i % 5 < 2;
    const hh = (i % 6) + 1;
    const rawben = highRisk ? 0.9 : 0.2;
    const err = highRisk ? i % 9 !== 0 : i % 15 === 0;
    const dollars = err ? (highRisk ? 450 : 60) : 0;
    largeTrain.push(makeCase(i, hh, highRisk ? 400 : 10, rawben, err, dollars));
  }
  const scorer = fitVoteScorer(largeTrain, idx, [
    {
      stratum: "1",
      conditions: [{ feature: "rawben_rel_max", op: ">=", value: 0.5 }],
      precisionTrainLcb: 0.7,
    },
    {
      stratum: "2-3",
      conditions: [{ feature: "earned_by_hh_size", op: ">=", value: 100 }],
      precisionTrainLcb: 0.7,
    },
    {
      stratum: "4+",
      conditions: [{ feature: "earned_by_hh_size", op: ">=", value: 100 }],
      precisionTrainLcb: 0.7,
    },
  ]);
  assert.equal(scorer.conditionalDollars.fittedRegression, true);

  const high = scoreVoteFeatures(
    scorer,
    idx,
    makeFeatures({ HH_size_n: 2, earned_by_hh_size: 400, rawben_rel_max: 0.9 }),
  );
  const low = scoreVoteFeatures(
    scorer,
    idx,
    makeFeatures({ HH_size_n: 2, earned_by_hh_size: 10, rawben_rel_max: 0.2 }),
  );
  assert.equal(high.status, "scored");
  assert.ok((high.expectedErrorDollars ?? 0) > (low.expectedErrorDollars ?? 0));

  const missing = scoreVoteFeatures(
    scorer,
    idx,
    makeFeatures({ HH_size_n: null }),
  );
  assert.equal(missing.status, "unavailable");
  assert.equal(missing.expectedErrorDollars, null);

  const sweeps = voteCapacitySweep(largeTrain, scorer, idx, [0.05, 0.1]);
  assert.equal(sweeps.length, 2);
  assert.ok((sweeps[1].dollarLift ?? 0) > 1.5);
  assert.throws(
    () => voteCapacitySweep(largeTrain, scorer, idx, [0]),
    RangeError,
  );
});
