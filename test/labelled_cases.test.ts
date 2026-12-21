// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that closed QC reviews become labelled cases with certified-side features, the final QC result as label, fairness groups for the household-makeup inputs, and every skip counted.
 * @module labelled_cases.test
 * @see X-16.1; X-16.4; 7 CFR 275.11
 * @remarks
 * Data handled: synthetic test data only (invented household figures and results).
 * Access: none - pure computation over in-memory rows.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { testParams } from "./support.js";
import {
  labelReview,
  proxyGroups,
  type ClosedReview,
} from "../server/domain/labelled_cases.js";
import {
  FEATURE_NAMES,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import { fairnessReport } from "../server/domain/second_look_fairness.js";
import { STRATA } from "../server/domain/second_look_rules.js";
import type { QcRules } from "../server/domain/qc_rules.js";

// The tolerance here is a test value; the real one comes from the FNS table for each fiscal year.
const qc = {
  context: () => testParams("2026-10"),
  toleranceCentsOrNull: () => 5700,
} as unknown as QcRules;
const ew = {
  hh: 2,
  ed: false,
  cat: false,
  earned: 120000,
  unearned: 30000,
  medical: 0,
  depcare: 0,
  child: 0,
  rent: 90000,
  util: 30000,
  homeless: false,
};
const review = (
  o: Omit<Partial<ClosedReview>, "data"> & {
    data?: Record<string, unknown>;
  } = {},
): ClosedReview => ({
  id: "c1",
  sampleMonth: "2026-10",
  office: "Office 1",
  item8: 1,
  errorAmountCents: 0,
  ...o,
  data: {
    face: { head: "H", hh: 2, program: "SNAP", participation: "P" },
    ew,
    sq: ew,
    authorized: { cents: 30000, restoredCents: 0, source: "intake" },
    findings: [],
    ...(o.data ?? {}),
  } as unknown as ClosedReview["data"],
});

test("a correct review is labelled no error, with features from the certified figures and the authorized allotment", () => {
  const l = labelReview(review(), qc);
  assert.ok(typeof l !== "string");
  assert.equal(l.error, false);
  assert.equal(l.errorDollars, 0);
  assert.equal(l.month, "2026-10");
  assert.ok(l.features.rawben_rel_max.ok);
  assert.equal(l.groups?.household, "2");
  assert.equal(l.elements, undefined);
});

test("an overissuance is an error with its whole-dollar amount and the element codes of its findings", () => {
  const l = labelReview(
    review({
      item8: 2,
      errorAmountCents: 7450,
      data: { findings: [{ elem: 311 }, { elem: 311 }, { elem: 363 }] },
    }),
    qc,
  );
  assert.ok(typeof l !== "string");
  assert.equal(l.error, true);
  assert.equal(l.errorDollars, 75);
  assert.deepEqual(l.elements, ["311", "363"]);
});

test("an ineligible finding (Item 8 = 4) is an error", () => {
  const l = labelReview(review({ item8: 4, errorAmountCents: 30000 }), qc);
  assert.ok(typeof l !== "string");
  assert.equal(l.error, true);
  assert.equal(l.errorDollars, 300);
});

test("a review without the authorized allotment, or from another program, is skipped with its reason", () => {
  assert.equal(
    labelReview(review({ data: { authorized: undefined } }), qc),
    "no_authorized_allotment",
  );
  assert.equal(
    labelReview(
      review({
        data: {
          face: { head: "H", hh: 2, program: "Medicaid", participation: "P" },
        },
      }),
      qc,
    ),
    "not_snap",
  );
});

test("a variance at or under the month's tolerance is not an error under the FNS rule; the stricter State rule counts it", () => {
  const tol = qc.toleranceCentsOrNull("2026-10");
  assert.ok(tol !== null, "the test rules publish a tolerance for 2026-10");
  const at = labelReview(review({ item8: 2, errorAmountCents: tol }), qc);
  assert.ok(typeof at !== "string");
  assert.equal(at.error, false);
  assert.equal(at.errorDollars, 0);
  const over = labelReview(review({ item8: 3, errorAmountCents: tol + 1 }), qc);
  assert.ok(typeof over !== "string");
  assert.equal(over.error, true);
  const strict = labelReview(
    review({ item8: 2, errorAmountCents: tol }),
    qc,
    "any_variance",
  );
  assert.ok(typeof strict !== "string");
  assert.equal(strict.error, true);
});

test("without a published tolerance, a variance is left out under the FNS rule and counted", () => {
  const noTol = {
    context: () => testParams("2026-10"),
    toleranceCentsOrNull: () => null,
  } as unknown as QcRules;
  assert.equal(
    labelReview(review({ item8: 2, errorAmountCents: 9000 }), noTol),
    "no_tolerance",
  );
  const ok = labelReview(review({ item8: 4, errorAmountCents: 9000 }), noTol);
  assert.ok(
    typeof ok !== "string" && ok.error === true,
    "an ineligible case needs no tolerance",
  );
});

test("each case carries a fairness group for each household-makeup input it has, and none for an input it lacks", () => {
  const l = labelReview(review(), qc);
  assert.ok(typeof l !== "string");
  assert.equal(l.groups?.elderly_disabled_i, "no");
  // This review has no eligibility-system record, so children, marriage and ABAWD status are unknown: no group, so never compared.
  for (const g of ["children_i", "married", "percent_abawd"])
    assert.equal(Object.hasOwn(l.groups ?? {}, g), false, g);
  const ed = labelReview(review({ data: { ew: { ...ew, ed: true } } }), qc);
  assert.ok(typeof ed !== "string");
  assert.equal(ed.groups?.elderly_disabled_i, "yes");
});

test("the household-makeup groups follow the input values: yes or no, and none, some or all ABAWD members", () => {
  const f = (o: Record<string, number | null>) =>
    Object.fromEntries(
      FEATURE_NAMES.map((n) => [
        n,
        o[n] === undefined || o[n] === null
          ? { ok: false, needs: ["x"] }
          : { ok: true, value: o[n] },
      ]),
    ) as FeatureSet;
  assert.deepEqual(
    proxyGroups(
      f({ elderly_disabled_i: 1, children_i: 0, married: 1, percent_abawd: 0 }),
    ),
    {
      elderly_disabled_i: "yes",
      children_i: "no",
      married: "yes",
      percent_abawd: "none",
    },
  );
  assert.deepEqual(proxyGroups(f({ percent_abawd: 0.5 })), {
    percent_abawd: "some",
  });
  assert.deepEqual(proxyGroups(f({ percent_abawd: 1 })), {
    percent_abawd: "all",
  });
  assert.deepEqual(proxyGroups(f({})), {});
});

test("a fairness report can be run on each household-makeup group", () => {
  const cases = [true, false].flatMap((ed) =>
    Array.from({ length: 40 }, (_, i) => {
      const l = labelReview(
        review({
          id: `${ed}-${i}`,
          item8: i % 4 === 0 ? 4 : 1,
          errorAmountCents: i % 4 === 0 ? 30000 : 0,
          data: { ew: { ...ew, ed } },
        }),
        qc,
      );
      assert.ok(typeof l !== "string");
      return l;
    }),
  );
  const r = fairnessReport(
    cases,
    { byStratum: new Map(STRATA.map((x) => [x, []])) },
    "elderly_disabled_i",
    { minGroup: 10 },
  );
  assert.deepEqual(r.rows.map((g) => g.group).sort(), ["no", "yes"]);
  assert.equal(r.nUngrouped, 0);
});
