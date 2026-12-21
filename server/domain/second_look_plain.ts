// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Says a rule from a learned or delivered list in plain words, so a worker can see why a case was flagged without reading feature names.
 * @module domain/second_look_plain
 * @see docs/COPY_STANDARD.md; docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: rule text and numbers only; no case data.
 * Access: none - pure text; the caller decides who may see a rule.
 */
import type { FeatureName } from "./second_look_features.js";
import type { Condition, SecondLookRule } from "./second_look_rules.js";

type Kind = "yesno" | "dollars" | "share" | "count" | "plain";
interface Word {
  /** Used in a sentence that starts "The case has ...", "... is ...". */
  name: string;
  kind: Kind;
  /** For a yes/no fact: the phrase when the answer is yes and when it is no. */
  yes?: string;
  no?: string;
  unit?: string;
}

/** Plain names for the 19 features. `kind` decides how a number is written. */
export const FEATURE_WORDS: Record<FeatureName, Word> = {
  HH_size_n: { name: "household size", kind: "count", unit: "people" },
  earned_by_hh_size: { name: "earned income per person", kind: "dollars" },
  unearned_by_hh_size: { name: "other income per person", kind: "dollars" },
  gross_by_hh_size: { name: "gross income per person", kind: "dollars" },
  total_deductions_by_hh_size: {
    name: "deductions per person",
    kind: "dollars",
  },
  shelter_expenses_by_hh_size: {
    name: "rent and utilities per person",
    kind: "dollars",
  },
  medical_deductions: { name: "medical deduction", kind: "dollars" },
  rawben_rel_max: {
    name: "benefit as a share of the maximum for the household size",
    kind: "share",
  },
  unc_rawben_rel_max: {
    name: "benefit before the minimum and the cap, as a share of the maximum",
    kind: "share",
  },
  utilities_sua: {
    name: "utility cost level (0 is none, 1 is below the standard, 2 is at or above it)",
    kind: "plain",
  },
  bbce_state_i: {
    name: "broad-based categorical eligibility",
    kind: "yesno",
    yes: "was certified under broad-based categorical eligibility",
    no: "was not certified under broad-based categorical eligibility",
  },
  elderly_disabled_i: {
    name: "elderly or disabled member",
    kind: "yesno",
    yes: "has an elderly or disabled member",
    no: "has no elderly or disabled member",
  },
  children_i: {
    name: "children",
    kind: "yesno",
    yes: "has a child",
    no: "has no child",
  },
  married: {
    name: "spouse",
    kind: "yesno",
    yes: "has a spouse in the household",
    no: "has no spouse in the household",
  },
  homeless: {
    name: "homeless",
    kind: "yesno",
    yes: "is homeless",
    no: "is not homeless",
  },
  expedited_i: {
    name: "expedited service",
    kind: "yesno",
    yes: "is on expedited service",
    no: "is not on expedited service",
  },
  months_since_cert_n: {
    name: "months since certification",
    kind: "count",
    unit: "months",
  },
  percent_abawd: {
    name: "share of members who are able-bodied adults without dependents",
    kind: "share",
  },
  count_divisible_by_100: {
    name: "round-hundred amounts on the record",
    kind: "count",
  },
};

const OPS: Record<Condition["op"], string> = {
  ">": "is more than",
  ">=": "is at least",
  "<": "is less than",
  "<=": "is at most",
};
const holds = (c: Condition, x: number) =>
  c.op === ">"
    ? x > c.value
    : c.op === ">="
      ? x >= c.value
      : c.op === "<"
        ? x < c.value
        : x <= c.value;
const money = (n: number) =>
  `$${(Math.round(n * 100) / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${Math.round(n * 1000) / 10}%`;

/** One test in plain words. A yes/no fact reads as a phrase ("has a child"); a number reads as "earned income per person is more than $150". */
export function plainCondition(c: Condition): string {
  const w = FEATURE_WORDS[c.feature];
  if (w.kind === "yesno") {
    const atOne = holds(c, 1),
      atZero = holds(c, 0);
    if (atOne && !atZero) return w.yes!;
    if (atZero && !atOne) return w.no!;
  }
  const n =
    w.kind === "dollars"
      ? money(c.value)
      : w.kind === "share"
        ? pct(c.value)
        : String(c.value) + (w.unit ? ` ${w.unit}` : "");
  return `${w.name} ${OPS[c.op]} ${n}`;
}

/** A whole rule in plain words: the case "matches" when every test holds. */
export function plainRule(r: Pick<SecondLookRule, "conditions">): string {
  const parts = r.conditions.map(plainCondition);
  return parts.length === 1
    ? parts[0]
    : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}
