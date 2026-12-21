// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the case data behind the side-by-side computation sheet: lines 1 to 34 carry a worker figure and a QC figure, and a known income change shows on the lines it moves.
 * @module case_lines.verify.test
 * @see X-22.18
 * @remarks
 * Data handled: one explicitly created case in the test database.
 * Access: runs as the reviewer created by this test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { usd } from "../server/domain/lines.js";

test("X-22.18: lines 1 to 34 carry both figures, and a 100 dollar QC income change shows as that difference", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    authorizedCents: 29800,
  });
  const reviewer = await e.auth.principalOf(
    scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const [caseId] = scenario.caseIds;
  assert.ok(caseId);
  const g = await e.svc.get(reviewer, caseId);
  await e.svc.update(
    reviewer,
    caseId,
    { sq: { ...g.data.sq, unearned: g.data.ew.unearned + 10000 } },
    g.summary.version,
  );
  const V = (await e.svc.get(reviewer, caseId)).variance!;
  const shown = g.lines.map((l) => l[0]);
  assert.deepEqual(
    shown,
    [
      1, 9, 10, 11, 12, 13, 15, 17, 19, 21, 22, 23, 24, 26, 27, 29, 30, 31, 32,
      33, 34,
    ],
  );
  const diff: Record<number, number> = {};
  for (const n of shown) {
    assert.equal(typeof V.a.L[n], "number", `worker figure on line ${n}`);
    assert.equal(typeof V.b.L[n], "number", `QC figure on line ${n}`);
    diff[n] = V.b.L[n] - V.a.L[n];
  }
  // QC income is 10000 cents higher, so total gross income (line 9) and income after earned deduction (line 12) rise by it.
  assert.equal(diff[9], 10000);
  assert.equal(diff[12], 10000);
  assert.equal(diff[1], 0, "earned income did not change");
  assert.equal(diff[13], 0, "the standard deduction did not change");
});

test("screen text shows whole dollars with a comma, and cents only when there are cents, so the lines of a sheet add up", () => {
  assert.equal(usd(118300), "$1,183");
  assert.equal(usd(118350), "$1,183.50");
  assert.equal(usd(56650), "$566.50");
  assert.equal(usd(0), "$0");
  assert.equal(usd(100), "$1");
  assert.equal(usd(-50), "-$0.50");
  assert.equal(usd(-17750), "-$177.50");
  // 859 minus 566.50 is 292.50: the sheet must say so, not 293.
  assert.equal(usd(85900 - 56650), "$292.50");
});
