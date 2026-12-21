// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the per-code learner lists every FNS 380-1 element code, finds a rule for a code tied to an input, and reports a code with no link to any input as having no rule yet.
 * @module second_look_elements.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: synthetic cases made from a fixed pseudo-random sequence; no real data.
 * Access: none - test only.
 */
import assert from "node:assert/strict";
import test from "node:test";
import type { LabelledCase } from "../server/domain/second_look_backtest.js";
import {
  ELEMENT_CODES,
  isElementCode,
  elementLabel,
  elementOutcomeKnown,
  learnElementRules,
} from "../server/domain/second_look_elements.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { parseLabelledCases } from "../server/domain/second_look_evidence.js";

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
function build(months: string[], per: number, seed: number): LabelledCase[] {
  const r = rng(seed);
  const out: LabelledCase[] = [];
  let k = 0;
  for (const month of months)
    for (let i = 0; i < per; i++) {
      const earned = r() < 0.4 ? Math.round(100 + r() * 1500) : 0;
      const f = Object.fromEntries(
        FEATURE_NAMES.map((n) => [
          n,
          n === "HH_size_n"
            ? { ok: true, value: 2 }
            : n === "earned_by_hh_size"
              ? { ok: true, value: earned }
              : { ok: false, needs: ["x." + n] },
        ]),
      ) as FeatureSet;
      const error = r() < 0.15;
      // Wages (311) follow earned income. Shelter (363) follows nothing on hand.
      const elements = error
        ? [r() < 0.3 ? "363" : earned > 0 ? "311" : "560"]
        : undefined;
      out.push({
        key: `${seed}-${k++}`,
        month,
        features: f,
        error,
        errorDollars: error ? 40 : 0,
        elements,
      });
    }
  return out;
}
const M1 = ["2023-01", "2023-02", "2023-03", "2023-04", "2023-05", "2023-06"];
const M2 = ["2024-01", "2024-02", "2024-03", "2024-04", "2024-05", "2024-06"];

test("unknown element outcomes are not negative labels and case dollars are not assigned to one element", () => {
  const error = build(M1, 1, 1)[0];
  const unknown = {
    ...error,
    error: true,
    errorDollars: 500,
    elements: undefined,
  };
  assert.equal(elementOutcomeKnown(unknown), false);
  assert.equal(
    elementOutcomeKnown({ ...unknown, error: false, errorDollars: 0 }),
    true,
  );
  const known = { ...unknown, elements: ["311", "363"] };
  assert.equal(elementOutcomeKnown(known), true);
  assert.equal(elementLabel(known, "311").error, true);
  assert.equal(elementLabel(known, "311").errorDollars, 0);
  assert.equal(elementLabel(known, "560").error, false);
  assert.equal(elementLabel(known, "560").errorDollars, 0);
});

test("every code in the dictionary gets a result row", async () => {
  const m = await learnElementRules({
    train: build(M1, 600, 1),
    validation: build(M2, 600, 2),
    provenance: "seeded",
  });
  assert.equal(m.results.length, ELEMENT_CODES.length);
  assert.equal(ELEMENT_CODES.length, 53);
  assert.equal(m.claimAllowed, false);
});

test("a code tied to an input gets a rule, and codes with no link are listed as no rule yet", async () => {
  const m = await learnElementRules({
    train: build(M1, 600, 1),
    validation: build(M2, 600, 2),
    provenance: "seeded",
  });
  const by = (c: string) => m.results.find((x) => x.code === c)!;
  assert.equal(by("311").status, "rule");
  assert.ok(m.lists["311"].rules.length >= 1);
  assert.equal(by("363").status, "no_rule_yet");
  assert.match(by("363").reason, /No pattern held up|Not enough cases/);
  assert.equal(by("111").status, "no_rule_yet");
  assert.match(by("111").reason, /Not enough cases/);
  assert.ok(by("111").missingInputs.length > 0);
});

test("an unknown element code is refused when cases are uploaded", () => {
  assert.equal(isElementCode("311"), true);
  assert.equal(isElementCode("999"), false);
  const [c] = build(["2023-01"], 1, 9);
  const good = { ...c, error: true, errorDollars: 10, elements: ["311"] };
  assert.equal(parseLabelledCases([good])[0].elements![0], "311");
  assert.throws(
    () => parseLabelledCases([{ ...good, elements: ["999"] }]),
    /element codes/,
  );
  assert.throws(
    () => parseLabelledCases([{ ...good, error: false, errorDollars: 0 }]),
    /without an error/,
  );
});
