// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The FNS 380-1 element codes a case can be flagged for, read from the code dictionary, and a per-code learner that builds one rule list for each code with enough cases and says plainly which codes have none yet and why.
 * @module domain/second_look_elements
 * @see docs/SECOND_LOOK_DESIGN.md; FNS Handbook 310; settings/data/fns-380-1-codes.json
 * @remarks
 * Data handled: numeric case features, error flags and element codes; no names, addresses or identifiers; nothing is stored here.
 * Access: none - pure computation; the caller decides who may train and where results go. Rules found here are candidates for review, never a decision about a household.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LabelledCase } from "./second_look_backtest.js";
import { FEATURE_NAMES } from "./second_look_features.js";
import { loadDeliveredList, type RuleList } from "./second_look_rules.js";
import {
  learnRules,
  type ModelCard,
  type Provenance,
  type TrainResult,
} from "./second_look_train.js";
import type {
  PublicHypothesisSource,
  PublicHypothesisTemplate,
} from "./public_qc_hypotheses.js";

export interface ElementInfo {
  code: string;
  name: string;
}
const raw = JSON.parse(
  readFileSync(
    new URL("../../settings/data/fns-380-1-codes.json", import.meta.url),
    "utf8",
  ),
) as { elements: Record<string, { name: string }> };

/** Every element code in the dictionary, in code order. */
export const ELEMENT_CODES: readonly ElementInfo[] = Object.entries(
  raw.elements,
)
  .map(([code, v]) => ({ code, name: v.name }))
  .sort((a, b) => a.code.localeCompare(b.code));
const KNOWN = new Set(ELEMENT_CODES.map((e) => e.code));
export const isElementCode = (c: unknown): c is string =>
  typeof c === "string" && KNOWN.has(c);

export const ELEMENT_LIMITS = {
  /** Cases with the code in the earlier months, needed before any rule is tried. */
  minTrainCases: 60,
  /** Cases with the code in the later months, needed to keep a rule. */
  minLaterCases: 15,
  /** One test per code, so the interval widens: 3.1 is the 95 percent level split across 53 codes (0.05 / 53). */
  z: 3.1,
} as const;

export type ElementStatus = "rule" | "no_rule_yet";
export interface ElementResult {
  code: string;
  name: string;
  nTrain: number;
  nLater: number;
  status: ElementStatus;
  /** Plain-language reason shown to staff. */
  reason: string;
  /** Inputs the data did not carry, so a rule could not use them. */
  missingInputs: string[];
  rules: ModelCard["rules"];
}
export interface ElementModel {
  provenance: Provenance;
  claimAllowed: boolean;
  coverage: { codes: number; withRule: number };
  results: ElementResult[];
  lists: Record<string, RuleList>;
  /** The full learner result for each code that has a list, so the list and its model card can be published together. */
  trained: Record<string, TrainResult>;
}

const has = (c: LabelledCase, code: string) =>
  c.error && (c.elements ?? []).includes(code);

/** An error with no counted, recognized element is not a negative element outcome. */
export const elementOutcomeKnown = (c: LabelledCase): boolean =>
  !c.error || (!!c.elements?.length && c.elements.every(isElementCode));

/** Element labels are independent binary targets. Whole-case dollars cannot be attributed to one element. */
export const elementLabel = (c: LabelledCase, code: string): LabelledCase => ({
  ...c,
  error: has(c, code),
  errorDollars: 0,
  errorDirection: undefined,
  elements: has(c, code) ? [code] : [],
});

/**
 * Learns one rule list per element code. A code is tested as "this case has an error in this element" against all other cases.
 * Every code in the dictionary gets a result row. A code with too few cases, or with no rule that holds on later cases, is listed as "no rule yet" with the count and the reason.
 */
export async function learnElementRules(o: {
  train: readonly LabelledCase[];
  validation: readonly LabelledCase[];
  provenance: Provenance;
  minimumZ?: number;
  additionalCandidates?: readonly PublicHypothesisTemplate[];
  referencePool?: PublicHypothesisSource;
}): Promise<ElementModel> {
  const train = o.train.filter(elementOutcomeKnown);
  const validation = o.validation.filter(elementOutcomeKnown);
  const missing = FEATURE_NAMES.filter((n) =>
    train.every((c) => !c.features[n]?.ok),
  ) as string[];
  const results: ElementResult[] = [];
  const lists: Record<string, RuleList> = {};
  const trained: Record<string, TrainResult> = {};
  for (const e of ELEMENT_CODES) {
    const nTrain = train.filter((c) => has(c, e.code)).length;
    const nLater = validation.filter((c) => has(c, e.code)).length;
    const base = {
      code: e.code,
      name: e.name,
      nTrain,
      nLater,
      missingInputs: missing,
    };
    if (
      nTrain < ELEMENT_LIMITS.minTrainCases ||
      nLater < ELEMENT_LIMITS.minLaterCases
    ) {
      results.push({
        ...base,
        status: "no_rule_yet",
        reason: `Not enough cases yet. This element has ${nTrain} earlier and ${nLater} later cases. It needs ${ELEMENT_LIMITS.minTrainCases} and ${ELEMENT_LIMITS.minLaterCases}.`,
        rules: [],
      });
      continue;
    }
    const r = await learnRules({
      train: train.map((c) => elementLabel(c, e.code)),
      validation: validation.map((c) => elementLabel(c, e.code)),
      provenance: o.provenance,
      z: Math.max(ELEMENT_LIMITS.z, o.minimumZ ?? ELEMENT_LIMITS.z),
      additionalCandidates: o.additionalCandidates,
      referencePool: o.referencePool,
      targetDefinition: {
        id: `fns-380-1-element-${e.code}`,
        definition: `Independent, counted closed-QC error element ${e.code}; not a worker response or public-reference label.`,
      },
    });
    if (!r.list.rules.length) {
      results.push({
        ...base,
        status: "no_rule_yet",
        reason:
          "No pattern held up on the newer cases. The case details loaded so far may not show this kind of error.",
        rules: r.card.rules,
      });
      continue;
    }
    lists[e.code] = r.list;
    trained[e.code] = r;
    results.push({
      ...base,
      status: "rule",
      reason: `${r.list.rules.length} rule${r.list.rules.length === 1 ? "" : "s"} held on later cases.`,
      rules: r.card.rules,
    });
  }
  return {
    provenance: o.provenance,
    claimAllowed: false,
    coverage: {
      codes: results.length,
      withRule: results.filter((x) => x.status === "rule").length,
    },
    results,
    lists,
    trained,
  };
}

/** The file name a published element list gets in a delivery folder. */
export const elementListFile = (code: string) => `learned_el${code}.csv`;

export interface DeliveredElementList {
  code: string;
  name: string;
  file: string;
  list: RuleList;
  provenance: Provenance;
}
/**
 * Loads every published element list from a delivery folder. The manifest's `elements` entry maps a code to its list file.
 * Each list goes through the same digest check as any delivered list, so an altered file is refused, not read.
 * A folder with no `elements` entry has no element lists, and that is an empty result, not an error.
 */
export function loadElementLists(
  dir: string,
  selectedFiles?: ReadonlySet<string>,
): DeliveredElementList[] {
  const m = JSON.parse(readFileSync(join(dir, "MANIFEST.json"), "utf8")) as {
    elements?: Record<string, string>;
    elementCandidates?: Record<string, string>;
    learned?: Record<string, { provenance?: Provenance }>;
  };
  const out: DeliveredElementList[] = [];
  const entries = [
    ...Object.entries(m.elements ?? {}),
    ...Object.entries(m.elementCandidates ?? {}).map(([file, code]) => [
      code,
      file,
    ]),
  ];
  for (const [code, file] of entries.sort(([a], [b]) => a.localeCompare(b))) {
    if (selectedFiles && !selectedFiles.has(file)) continue;
    if (
      !isElementCode(code) ||
      !new RegExp(`^learned_el${code}(?:_[a-f0-9]{32})?\\.csv$`).test(file)
    )
      throw new Error(
        `manifest names an element list that is not valid: ${code}`,
      );
    const provenance = m.learned?.[file]?.provenance;
    if (provenance !== "seeded" && provenance !== "real")
      throw new Error(
        `element list ${file} does not say whether its labels were real`,
      );
    out.push({
      code,
      name: ELEMENT_CODES.find((e) => e.code === code)!.name,
      file,
      list: loadDeliveredList(dir, file),
      provenance,
    });
  }
  return out;
}
