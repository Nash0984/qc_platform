// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks calendar-aware forecasts against stored monthly counts and independent arithmetic.
 * @module predictive_forecasts.test
 * @remarks Data handled: fabricated aggregate and stored review fixtures only.
 * Access: normal authenticated application routes; no forecast stubs.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { storeForecastHistory } from "./predictive_forecast_fixture.js";
import {
  empiricalPredictionInterval,
  forecastErrorRate,
  backtestMethod,
  type Forecast,
} from "../server/domain/error_rate_forecast.js";
import type { ReviewIntakeForecast } from "../server/domain/review_intake_forecast.js";

test("calendar gaps, zero-error months, stale history and horizon comparisons are explicit", () => {
  const history = Array.from({ length: 12 }, (_, i) => ({
    month: `2025-${String(i + 1).padStart(2, "0")}`,
    cases: 100,
    errors: 0,
  }));
  const zero = forecastErrorRate(history, "2026-01");
  assert.equal(zero.rate, 0);
  assert.equal(zero.forMonth, "2026-02");
  assert.equal(zero.method, "last_month");
  assert.ok(
    zero.scores.every(
      (s) => s.meanAbsoluteError === 0 && s.periods === 5 && s.mape === null,
    ),
  );
  assert.deepEqual(
    zero.scores.map((s) => s.rows.map((r) => r.month)),
    Array(zero.scores.length).fill([
      "2025-08",
      "2025-09",
      "2025-10",
      "2025-11",
      "2025-12",
    ]),
  );
  assert.ok(
    zero.predictionInterval,
    "five residuals yield an empirical prediction interval",
  );
  assert.equal(zero.predictionInterval.low, 0);
  assert.equal(zero.predictionInterval.high, 0);
  assert.equal(
    forecastErrorRate(history, "2026-02").evidence,
    "none",
    "stale history is not relabelled as current",
  );
  const gaps = forecastErrorRate(
    history.filter((h) => h.month !== "2025-10"),
    "2026-01",
  );
  assert.ok(gaps.thinMonths.includes("2025-10"));
  assert.ok(
    gaps.scores.every((s) => s.rows.every((r) => r.month !== "2025-10")),
  );
  assert.deepEqual(
    gaps.scores.map((s) => s.rows.map((r) => r.month)),
    Array(gaps.scores.length).fill(gaps.scores[0].rows.map((r) => r.month)),
  );
  assert.equal(
    forecastErrorRate(
      history.map((h) => ({ ...h, cases: 10 })),
      "2026-01",
    ).rate,
    null,
  );
  assert.throws(
    () => forecastErrorRate([{ month: "2025-13", cases: 2, errors: 1 }]),
    /valid calendar/,
  );
  assert.throws(
    () => forecastErrorRate([{ month: "2025-12", cases: 2, errors: 3 }]),
    /no greater/,
  );
  assert.throws(
    () => forecastErrorRate([history[0], history[0]]),
    /one aggregate/,
  );
  history.at(-1)!.errors = 100;
  assert.equal(backtestMethod("last_month", history, 2).meanAbsoluteError, 0.2);
});

test("a missing origin cannot let a method avoid a difficult target and win the forecast comparison", () => {
  const history = Array.from({ length: 12 }, (_, i) => ({
    month: `2025-${String(i + 1).padStart(2, "0")}`,
    cases: 100,
    errors: i === 8 ? 100 : 0,
  })).filter((m) => m.month !== "2025-07");
  const forecast = forecastErrorRate(history, "2026-01");
  const targets = ["2025-08", "2025-10", "2025-11", "2025-12"];
  assert.deepEqual(
    forecast.scores.map((s) => s.rows.map((r) => r.month)),
    Array(forecast.scores.length).fill(targets),
  );
  assert.ok(forecast.scores.every((s) => s.periods === 4));
  // The same four targets give one miss of 1 for the last-month method,
  // versus two misses of 1/5 for pooled-six; July contributes no observed rate.
  const last = forecast.scores.find((s) => s.method === "last_month")!;
  const pooled = forecast.scores.find((s) => s.method === "pooled_6")!;
  assert.equal(last.meanAbsoluteError, 1 / 4);
  assert.equal(pooled.meanAbsoluteError, (1 / 5 + 1 / 5) / 4);
  const winner = forecast.scores.find((s) => s.method === forecast.method)!;
  assert.ok(winner.meanAbsoluteError! <= pooled.meanAbsoluteError);
  assert.equal(forecast.forMonth, "2026-02");
});

test("signed-in forecast routes use stored full-month counts and respond to changes", async () => {
  const e = await apiEnv();
  try {
    const dates = await storeForecastHistory(e);
    const director = await createTestActor(e, {
      name: "Forecast test director",
      roles: ["qc_director"],
    });
    const jar = await director.signIn();
    for (const route of [
      "/api/reports/error-rate-forecast",
      "/api/reports/review-intake-forecast",
    ])
      assert.equal((await e.call({}, "GET", route)).status, 401);
    const before = await e.call(jar, "GET", "/api/reports/error-rate-forecast");
    assert.equal(before.status, 200, JSON.stringify(before.json));
    const forecast = before.json as Forecast & { notOfficial: string };
    assert.equal(forecast.forMonth, dates.nextMonth);
    assert.equal(forecast.rate, 0.2);
    assert.equal(forecast.method, "last_month");
    assert.ok(
      forecast.scores.every(
        (s) => s.meanAbsoluteError === 0 && s.periods === 1,
      ),
    );
    // Independent Wilson arithmetic for 30 errors in 150 reviews; this is not
    // a predictive interval for the future month.
    const z = 1.959963984540054,
      n = 150,
      p = 0.2,
      den = 1 + (z * z) / n;
    const half =
      (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / den;
    const middle = (p + (z * z) / (2 * n)) / den;
    assert.ok(forecast.range);
    assert.ok(forecast.range.low !== null && forecast.range.high !== null);
    assert.ok(Math.abs(forecast.range.low - (middle - half)) < 0.0001);
    assert.ok(Math.abs(forecast.range.high - (middle + half)) < 0.0001);
    assert.match(forecast.notOfficial, /not the official payment error rate/);
    const intake = await e.call(
      jar,
      "GET",
      "/api/reports/review-intake-forecast",
    );
    assert.equal(intake.status, 200);
    const intakeForecast = intake.json as ReviewIntakeForecast;
    assert.equal(intakeForecast.status, "forecast");
    assert.equal(intakeForecast.estimate, 150);
    assert.equal(intakeForecast.meanAbsoluteError, 0);
    assert.ok(intakeForecast.history.every((r) => r.count === 150));
    await e.db.query(
      `INSERT INTO cases (id,agency_id,review_no,case_number,case_type,sample_month,office,stage,disposition,item8,error_amount,due_date,data,created_at)
       SELECT id||'-extra',agency_id,review_no||'-extra',case_number||'-extra',case_type,sample_month,office,
         stage_mark('released'),'1',2,20000,due_date,data,created_at
       FROM cases WHERE agency_id=$1 AND sample_month=$2`,
      [e.cfg.agencyId, dates.lastMonth],
    );
    await e.db.query(
      `INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by)
       SELECT id,1,agency_id,2,30000,20000,false,repeat('b',64),'[]',repeat('b',64),'test'
       FROM cases WHERE agency_id=$1 AND id LIKE '%-extra'`,
      [e.cfg.agencyId],
    );
    const after = await e.call(jar, "GET", "/api/reports/error-rate-forecast");
    assert.equal(after.status, 200);
    const updatedForecast = after.json as Forecast;
    assert.equal(updatedForecast.rate, 0.6);
    const updatedError = updatedForecast.scores[0].meanAbsoluteError;
    assert.ok(updatedError !== null);
    assert.ok(Math.abs(updatedError - 0.4) < 1e-12);
    const added = await e.call(
      jar,
      "GET",
      "/api/reports/review-intake-forecast",
    );
    assert.equal(added.status, 200);
    const addedForecast = added.json as ReviewIntakeForecast;
    assert.equal(addedForecast.status, "forecast");
    assert.equal(
      addedForecast.estimate,
      300,
      "equal historical MAE selects the shorter last-month method",
    );
  } finally {
    await e.app.close();
  }
});

test("data-driven seasonal naive and damped trend win when history exhibits seasonality or linear trend", () => {
  // 20 months with strong 12-month repeating seasonality: seasonal_naive should win with MAE ~ 0.
  const seasonalPattern = [5, 8, 12, 18, 25, 30, 22, 15, 10, 8, 6, 5];
  const seasonalHistory = Array.from({ length: 20 }, (_, i) => {
    const year = 2024 + Math.floor(i / 12);
    const month = (i % 12) + 1;
    return {
      month: `${year}-${String(month).padStart(2, "0")}`,
      cases: 100,
      errors: seasonalPattern[i % 12],
    };
  });
  const seasonal = forecastErrorRate(seasonalHistory, "2025-09");
  assert.equal(seasonal.method, "seasonal_naive");
  assert.ok(seasonal.predictionInterval);
  assert.equal(seasonal.predictionInterval.residuals, 7);
  assert.equal(
    seasonal.scores.find((s) => s.method === "seasonal_naive")
      ?.meanAbsoluteError,
    0,
  );

  // 12 months with a steady upward trend: damped_trend should beat flat moving averages.
  const trendHistory = Array.from({ length: 12 }, (_, i) => ({
    month: `2025-${String(i + 1).padStart(2, "0")}`,
    cases: 100,
    errors: 10 + i * 5,
  }));
  const trend = forecastErrorRate(trendHistory, "2026-01");
  assert.equal(trend.method, "damped_trend");
  assert.ok(trend.predictionInterval);
  assert.ok(
    trend.predictionInterval.low <= trend.rate! &&
      trend.rate! <= trend.predictionInterval.high,
  );
});

test("the interval uses the split-conformal rank", () => {
  const bounds = { min: 0, max: 1 };
  const i = empiricalPredictionInterval(
    0.5,
    [0.01, 0.02, 0.03, 0.04, 0.05, 0.06, 0.07, 0.08, 0.09],
    bounds,
  )!;
  assert.deepEqual([i.level, i.low, i.high], [0.8, 0.42, 0.58]);
});
