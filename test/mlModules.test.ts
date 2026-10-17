// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the checks around the extra check list's evidence and the error-rate forecast: a too-perfect back-test draws a leakage warning and an honest one does not, the forecast gives a range and says when evidence is weak or missing.
 * @module mlModules.test
 * @see X-16.5; X-16.7
 * @remarks
 * Data handled: invented counts and cases; no real data.
 * Access: none - pure functions and an in-memory test database.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { backtest } from "../src/domain/secondLookBacktest.js";
import { leakageWarnings } from "../src/domain/secondLookEvidence.js";
import { forecastErrorRate } from "../src/domain/errorRateForecast.js";
import { syntheticCases } from "./secondLookEvidenceFixture.js";
import { STRATA, type RuleIndex } from "../src/domain/secondLookRules.js";

const idx: RuleIndex = {
  byStratum: new Map(
    STRATA.map((s) => [
      s,
      [
        {
          rank: 1,
          role: "core",
          stratum: s,
          pool: "national",
          conditions: [{ feature: "children_i", op: ">=", value: 1 }],
          text: "children_i >= 1",
        } as any,
      ],
    ]),
  ),
};

test("a back-test that is too good draws a leakage warning; an honest one does not", () => {
  const honest = syntheticCases({ flaggedPrecision: 0.6 });
  assert.equal(leakageWarnings(honest, backtest(honest, idx)).length, 0);
  const leaky = syntheticCases({ flaggedPrecision: 1 });
  assert.ok(leakageWarnings(leaky, backtest(leaky, idx)).length >= 1);
});

test("the forecast gives a range, and says when the evidence is weak or missing", () => {
  const hist = Array.from({ length: 8 }, (_, i) => ({
    month: `2026-0${i + 1}`,
    cases: 100,
    errors: 8 + (i % 3),
  }));
  const f = forecastErrorRate(hist);
  assert.ok(
    f.rate !== null && f.range!.low! < f.rate && f.rate < f.range!.high!,
  );
  assert.equal(forecastErrorRate(hist.slice(0, 2)).evidence, "weak");
  assert.equal(forecastErrorRate([]).evidence, "none");
  assert.equal(
    forecastErrorRate(hist.map((h) => ({ ...h, cases: 5, errors: 1 }))).rate,
    null,
    "months under 20 cases are not enough to forecast",
  );
});
