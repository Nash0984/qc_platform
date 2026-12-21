// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks initial-month proration: the benefit is prorated from the application day to the end of the month, the minimum for an initial month applies to the prorated amount, and an application day outside the month is refused.
 * @module calc.proration.test
 * @see 7 CFR 273.10(a)(1)(ii); 7 CFR 273.10(e)(2)(ii)(B); Handbook 310 s.130
 * @remarks
 * Data handled: synthetic household budgets only; no personal data.
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { calc, keepCents, testParams, type Inputs } from "./support.js";
import {
  calc as calcCents,
  daysInSampleMonth,
  decide,
} from "../server/domain/calc.js";
import { evaluate } from "../server/rules/index.js";

/**
 * Oracle: 7 CFR 273.10(a)(1)(ii) prorates from the date of application. The benefit for the days from the application day to the
 * end of the month is the full month's allotment times those days over the days in the month. Every expected value below is worked by hand.
 */
const MIN = 1000; // snap.param.initial_month_min, 7 CFR 273.10(e)(2)(ii)(B): $10 in cents
const RULES = testParams("2026-09");
/** The prorated allotment in cents, read from the snap.proration.* rule records. */
const prorateInitialMonth = (
  full: number,
  applicationDay: number,
  daysInMonth: number,
  _minCents: number,
): number =>
  evaluate(
    RULES.rules,
    {
      days_in_month: daysInMonth,
      application_day: applicationDay,
      full_allotment_cents: full,
    },
    RULES.scope,
    ["snap.proration.allotment"],
  ).values["snap.proration.allotment"] as number;

describe("initial-month proration (7 CFR 273.10(a)(1)(ii))", () => {
  test("days in a sample month come from its first day: September 2026 has 30, October 2026 has 31, February 2028 has 29", () => {
    assert.equal(daysInSampleMonth("2026-09-01"), 30);
    assert.equal(daysInSampleMonth("2026-10-01"), 31);
    assert.equal(daysInSampleMonth("2028-02-01"), 29);
  });

  test("$291 full allotment, application on day 16 of a 30-day month: 15 of 30 days is $145.50, rounded down to $145", () => {
    assert.equal(prorateInitialMonth(29100, 16, 30, MIN), 14500);
  });

  test("application on day 1 gives the full month back", () => {
    assert.equal(prorateInitialMonth(29100, 1, 30, MIN), 29100);
  });

  test("application on the last day gives one thirtieth: $291 / 30 = $9.70, rounded down to $9, under $10, so nothing is issued", () => {
    assert.equal(prorateInitialMonth(29100, 30, 30, MIN), 0);
  });

  test("a prorated amount of exactly $10 is issued; $9.99 is not", () => {
    assert.equal(prorateInitialMonth(2000, 16, 30, MIN), 1000);
    assert.equal(prorateInitialMonth(1998, 16, 30, MIN), 0);
  });

  test("a result that ends in cents is rounded down to the whole dollar (7 CFR 273.10(a)(1)(iii)(C)): $100 for 2 of 3 days is $66.67, so $66; $1 for 2 of 3 days is 67 cents, so $0", () => {
    assert.equal(prorateInitialMonth(10000, 2, 3, 0), 6600);
    assert.equal(prorateInitialMonth(100, 2, 3, 0), 0);
    assert.equal(prorateInitialMonth(29999, 29, 30, 0), 1900);
  });

  test("an application day outside the month is refused", () => {
    const P = keepCents(testParams("2026-09"));
    const B: Inputs = {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    };
    assert.throws(
      () => calc({ ...B, initial: true, applicationDay: 31 }, P),
      RangeError,
    );
    assert.throws(
      () => calc({ ...B, initial: true, applicationDay: 0 }, P),
      RangeError,
    );
  });

  test("Z3 decides the prorated amount and agrees with the rule steps; the proration rules are in the trace", async () => {
    const P = { ...keepCents(testParams("2026-09")), solverTimeoutMs: 20_000 };
    const B: Inputs = {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
      initial: true,
      applicationDay: 16,
    };
    const d = await decide(P, (c) => calcCents(B, c));
    assert.equal(d.result.allot, 14900);
    assert.ok(
      d.proofs.some((p) => p.targets.includes("snap.proration.allotment")),
    );
    assert.ok(d.result.trace.some((t) => t.id === "snap.proration.rounded"));
  });

  test("calc() prorates an initial month from the application day and sets line 34 to the same amount", () => {
    const P = keepCents(testParams("2026-09"));
    const B: Inputs = {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    };
    const full = calc(B, P).allot;
    const r = calc({ ...B, initial: true, applicationDay: 16 }, P);
    // One person, no income: the full September 2026 allotment is $298 (testParams rules). 298 x 15 / 30 = $149.00.
    assert.equal(full, 298);
    assert.equal(r.allot, 149);
    assert.equal(r.L[34], r.allot);
  });

  test("without an application day an initial month keeps the full allotment (the gate asks for the day first)", () => {
    const P = keepCents(testParams("2026-09"));
    const B: Inputs = {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    };
    assert.equal(calc({ ...B, initial: true }, P).allot, calc(B, P).allot);
  });
});
