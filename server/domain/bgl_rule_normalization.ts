// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-FileCopyrightText: Eric Giannella, Better Government Lab, Georgetown University
// SPDX-License-Identifier: Apache-2.0

/**
 * @file Typed TypeScript adaptation of Better Government Lab's rule canonicalizer; it rounds cut points, normalizes binary predicates, and rejects empty or contradictory rules before scoring.
 * @module domain/bgl_rule_normalization
 * @remarks
 * Data handled: typed feature names, operators, and numeric thresholds only; no case records.
 * Access: none - pure computation.
 */
import { FEATURE_NAMES, type FeatureName } from "./second_look_features.js";
import type { Condition, Op } from "./second_look_rules.js";

const FEATURE_SET = new Set<FeatureName>(FEATURE_NAMES);
const BINARY_FEATURES = new Set<FeatureName>([
  "bbce_state_i",
  "elderly_disabled_i",
  "children_i",
  "married",
  "homeless",
  "expedited_i",
]);
const OPERATORS: readonly Op[] = ["<", "<=", ">", ">="];

type Direction = "lower" | "upper";

function direction(op: Op): Direction {
  return op === "<" || op === "<=" ? "upper" : "lower";
}

function strict(op: Op): boolean {
  return op === "<" || op === ">";
}

function roundSignificant(value: number, digits: number): number {
  if (!Number.isFinite(value))
    throw new RangeError("rule thresholds must be finite numbers");
  const rounded = Number(value.toPrecision(digits));
  return rounded === 0 ? 0 : rounded;
}

function normalizeBinary(
  condition: Condition,
):
  | { kind: "keep"; condition: Condition }
  | { kind: "drop" }
  | { kind: "reject" } {
  if (!BINARY_FEATURES.has(condition.feature))
    return { kind: "keep", condition };

  const { op, value, feature } = condition;
  if (direction(op) === "lower") {
    const alwaysTrue = op === ">" ? value < 0 : value <= 0;
    const alwaysFalse = op === ">" ? value >= 1 : value > 1;
    if (alwaysTrue) return { kind: "drop" };
    if (alwaysFalse) return { kind: "reject" };
    return { kind: "keep", condition: { feature, op: ">=", value: 1 } };
  }

  const alwaysTrue = op === "<" ? value > 1 : value >= 1;
  const alwaysFalse = op === "<" ? value <= 0 : value < 0;
  if (alwaysTrue) return { kind: "drop" };
  if (alwaysFalse) return { kind: "reject" };
  return { kind: "keep", condition: { feature, op: "<=", value: 0 } };
}

function tighter(a: Condition, b: Condition): Condition {
  const d = direction(a.op);
  if (d === "lower") {
    if (a.value !== b.value) return a.value > b.value ? a : b;
  } else if (a.value !== b.value) {
    return a.value < b.value ? a : b;
  }
  return strict(a.op) ? a : b;
}

function contradicts(bounds: readonly Condition[]): boolean {
  const byFeature = new Map<
    FeatureName,
    { lower?: Condition; upper?: Condition }
  >();
  for (const condition of bounds) {
    const entry = byFeature.get(condition.feature) ?? {};
    entry[direction(condition.op)] = condition;
    byFeature.set(condition.feature, entry);
  }

  for (const { lower, upper } of byFeature.values()) {
    if (!lower || !upper) continue;
    if (lower.value > upper.value) return true;
    if (lower.value === upper.value && (strict(lower.op) || strict(upper.op)))
      return true;
  }
  return false;
}

/**
 * Canonicalizes typed rule conditions using the v2.7.0 snap_qc convention:
 * three significant digits, equivalent 0/1 predicates, the tightest bound
 * per direction, contradiction rejection, and stable feature ordering.
 *
 * The caller must score the returned conditions, not the unrounded input.
 * `null` means the conditions are impossible or reduce to an unconditional
 * rule, neither of which is a useful candidate.
 */
export function canonicalizeBglRuleConditions(
  conditions: readonly Condition[],
  significantDigits = 3,
): Condition[] | null {
  if (
    !Number.isInteger(significantDigits) ||
    significantDigits < 1 ||
    significantDigits > 15
  )
    throw new RangeError("significantDigits must be an integer from 1 to 15");
  if (!conditions.length) return null;

  const bounds = new Map<string, Condition>();
  for (const input of conditions) {
    if (!FEATURE_SET.has(input.feature) || !OPERATORS.includes(input.op))
      throw new RangeError(
        "rule condition contains an unknown feature or operator",
      );
    const rounded = {
      feature: input.feature,
      op: input.op,
      value: roundSignificant(input.value, significantDigits),
    };
    const binary = normalizeBinary(rounded);
    if (binary.kind === "reject") return null;
    if (binary.kind === "drop") continue;

    const normalized = binary.condition;
    const key = `${normalized.feature}:${direction(normalized.op)}`;
    const existing = bounds.get(key);
    bounds.set(key, existing ? tighter(existing, normalized) : normalized);
  }

  const result = [...bounds.values()];
  if (!result.length || contradicts(result)) return null;

  return result.sort((a, b) => {
    const featureDiff =
      a.feature < b.feature ? -1 : a.feature > b.feature ? 1 : 0;
    if (featureDiff) return featureDiff;
    const directionDiff =
      direction(a.op) < direction(b.op)
        ? -1
        : direction(a.op) > direction(b.op)
          ? 1
          : 0;
    if (directionDiff) return directionDiff;
    return a.op.localeCompare(b.op);
  });
}
