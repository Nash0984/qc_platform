// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that candidate mining stops, with a message that says what to fix, when too many training cases have no usable household size, instead of dropping them without a word.
 * @module bgl_candidate_mining_limits.test
 * @remarks
 * Data handled: invented training cases built in the test; no real cases.
 * Access: none - the check runs before any Python process starts.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { DomainError } from "../server/domain/errors.js";
import { mineBglCandidates } from "../server/domain/bgl_candidate_mining.js";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { TRAIN_LIMITS } from "../server/domain/second_look_train.js";

const absent = () =>
  Object.fromEntries(
    FEATURE_NAMES.map((name) => [name, { ok: false, needs: ["Not recorded"] }]),
  ) as FeatureSet;

const cases = (count: number): LabelledCase[] =>
  Array.from({ length: count }, (_, i) => ({
    key: `case-${i}`,
    month: "2024-01",
    features: absent(),
    error: i % 2 === 0,
    errorDollars: 0,
  }));

test("mining refuses training cases that mostly have no household size", async () => {
  await assert.rejects(
    mineBglCandidates(cases(10), TRAIN_LIMITS),
    (error: unknown) =>
      error instanceof DomainError &&
      error.code === "too_many_cases_excluded" &&
      error.message.includes("10 of 10 training cases"),
  );
});
