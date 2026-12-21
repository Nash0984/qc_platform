// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies history windows and rolling comparisons for the intake forecast.
 * @module review_intake_forecast.test
 * @remarks Data handled: invented monthly counts only.
 * Access: pure calculation; no service or database.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { forecastReviewIntake } from "../server/domain/review_intake_forecast.js";

test("the first and current months are excluded; missing months count as zero", () => {
  const report = forecastReviewIntake(
    [
      { month: "2025-11", count: 700 },
      { month: "2026-01", count: 8 },
      { month: "2026-03", count: 900 },
      { month: "2026-04", count: 900 },
    ],
    "2026-03",
  );
  assert.deepEqual(report, {
    status: "insufficient_history",
    fullMonthsNeeded: 7,
    forMonth: "2026-04",
    historyNote:
      "No stored intake since 2026-01. Later empty months are counted as zero; confirm that intake reporting is current.",
    history: [
      { month: "2025-12", count: 0 },
      { month: "2026-01", count: 8 },
      { month: "2026-02", count: 0 },
    ],
  });
  assert.equal(forecastReviewIntake([], "2026-12").forMonth, "2027-01");
});

test("methods use identical target months and cannot see the month before the target", () => {
  const report = forecastReviewIntake(
    [999, 3, 6, 9, 0, 6, 5, 5].map((count, i) => ({
      count,
      month: `2026-0${i + 1}`,
    })),
    "2026-09",
  );
  assert.equal(report.status, "forecast");
  assert.equal(report.forMonth, "2026-10");
  assert.equal(report.comparisons, 3);
  assert.equal(report.method, "mean_3");
  assert.equal(report.estimate, 5);
  assert.equal(report.meanAbsoluteError, 0);
  assert.equal(report.scores[0].meanAbsoluteError, 3);
});
