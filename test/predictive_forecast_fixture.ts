// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Stores independently countable monthly review history for signed-in forecast API and browser tests.
 * @module predictive_forecast_fixture
 * @remarks Data handled: disposable fabricated reviews only.
 * Access: test-only; never application startup.
 */
import type {apiEnv} from './support.js';
import {todayYmd} from '../server/domain/deadlines.js';
import {
  predictiveReviewRows,
  storePredictiveReviewRows,
  storePredictiveReviews,
} from './predictive_review_fixture.js';
type Env = Awaited<ReturnType<typeof apiEnv>>;

export async function storeForecastHistory(e: Env) {
  await storePredictiveReviews(e, []);
  const current = todayYmd(e.cfg.accountManagement.workHours.timeZone).slice(
    0,
    7,
  );
  const month = (offset: number) => {
    const [y, m] = current.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 + offset, 15, 12))
      .toISOString()
      .slice(0, 7);
  };
  const rows = predictiveReviewRows(2025).map((row, i) => {
    const data = JSON.parse(row.data);
    const error = i % 150 < 30;
    data.findings = error ? [{elem: 311, amount: 20000}] : [];
    const sampleMonth = month(-8 + Math.floor(i / 150));
    return {
      ...row,
      month: sampleMonth,
      frozen_at: `${sampleMonth}-20T12:00:00Z`,
      item8: error ? 2 : 1,
      cents: error ? 20000 : 0,
      data: JSON.stringify(data),
    };
  });
  await storePredictiveReviewRows(e, rows, 'released');
  // A completed review in the current, incomplete calendar month must not enter
  // either next-month forecast. It is deliberately an error.
  await e.db.query(
    `INSERT INTO cases (id,agency_id,review_no,case_number,case_type,sample_month,office,stage,disposition,item8,error_amount,due_date,data,created_at)
     SELECT 'current-month',$1,'current-month','current-month','Active',$2,office,
       stage_mark('released'),'1',2,20000,due_date,data,($2||'-01T12:00:00Z')::timestamptz
     FROM cases WHERE agency_id=$1 LIMIT 1`,
    [e.cfg.agencyId, current],
  );
  await e.db.query(
    `INSERT INTO case_results (case_id,round,agency_id,item8,allotment_cents,error_amount_cents,below_tier,input_hash,rule_trace,rule_set_hash,frozen_by)
     VALUES ('current-month',1,$1,2,30000,20000,false,repeat('a',64),'[]',repeat('a',64),'test')`,
    [e.cfg.agencyId],
  );
  return {current, lastMonth: month(-1), nextMonth: month(1)};
}
