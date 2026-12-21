// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the adapted snap_qc rule canonicalizer with synthetic conditions only.
 * @module second_look_bgl_rule_normalization.test
 * @remarks
 * Data handled: synthetic rule conditions; no household records.
 * Access: none - test only.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { Condition } from "../server/domain/second_look_rules.js";
import { canonicalizeBglRuleConditions } from "../server/domain/bgl_rule_normalization.js";

test("rounds thresholds to three significant digits and keeps the tightest bound", () => {
  const result = canonicalizeBglRuleConditions([
    { feature: "earned_by_hh_size", op: "<=", value: 0.1234567 },
    { feature: "earned_by_hh_size", op: "<=", value: 0.2 },
    { feature: "earned_by_hh_size", op: "<", value: 0.1234 },
    { feature: "earned_by_hh_size", op: ">", value: 0.01234567 },
  ]);
  assert.deepEqual(result, [
    { feature: "earned_by_hh_size", op: ">", value: 0.0123 },
    { feature: "earned_by_hh_size", op: "<", value: 0.123 },
  ]);
});

test("normalizes equivalent binary predicates and removes tautologies", () => {
  const result = canonicalizeBglRuleConditions([
    { feature: "children_i", op: ">", value: 0.5 },
    { feature: "married", op: ">=", value: 0 },
    { feature: "earned_by_hh_size", op: "<=", value: 100 },
  ]);
  assert.deepEqual(result, [
    { feature: "children_i", op: ">=", value: 1 },
    { feature: "earned_by_hh_size", op: "<=", value: 100 },
  ]);
});

test("returns null for impossible binary rules and contradictory numeric bounds", () => {
  assert.equal(
    canonicalizeBglRuleConditions([
      { feature: "children_i", op: ">", value: 1 },
    ]),
    null,
  );
  assert.equal(
    canonicalizeBglRuleConditions([
      { feature: "earned_by_hh_size", op: ">", value: 10 },
      { feature: "earned_by_hh_size", op: "<=", value: 10 },
    ]),
    null,
  );
});

test("canonical order and binary normalization are stable across equivalent rules", () => {
  const a: Condition[] = [
    { feature: "children_i", op: ">", value: 0.5 },
    { feature: "earned_by_hh_size", op: "<=", value: 0.1234567 },
  ];
  const b: Condition[] = [
    { feature: "earned_by_hh_size", op: "<=", value: 0.1234 },
    { feature: "children_i", op: ">=", value: 0.7 },
  ];
  assert.deepEqual(
    canonicalizeBglRuleConditions(a),
    canonicalizeBglRuleConditions(b),
  );
});

test("rejects invalid precision and non-finite cut points", () => {
  assert.throws(
    () => canonicalizeBglRuleConditions([], 0),
    /significantDigits/,
  );
  assert.throws(
    () =>
      canonicalizeBglRuleConditions([
        { feature: "children_i", op: ">", value: Number.NaN },
      ]),
    /finite numbers/,
  );
});
