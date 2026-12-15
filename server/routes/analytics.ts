// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Analytics, the State review results report, the State and Regional Office agreement report, cost-share, what-if budget scenarios with a spreadsheet file, and the reviewer coaching view.
 * @module routes/analytics
 * @remarks
 * Data handled: Counts and rates; the coaching view shows workload and rework per reviewer and never error counts per reviewer (QC Policy Memo 16-02).
 * Access: analytics scope is checked in the policy; the coaching view needs coaching:read:unit, and the statewide view needs coaching:read:state; the QC calibration digest export needs analytics:read:state or second_look:configure and enforces post-transmission scope for post-transmission-only roles.
 */
import {type Hub} from './hub.js';
import {todayYmd} from '../domain/deadlines.js';
import {z} from 'zod';
import {roleSql} from '../config.js';
import {q} from '../db/client.js';
import {AuthError} from '../auth/service.js';
import {stageMarks} from '../domain/stages.js';
import {costShare} from '../domain/costshare.js';
import {
  reviewResults,
  reviewResultsCsv,
} from '../domain/state_review_report.js';
import {forecastErrorRate} from '../domain/error_rate_forecast.js';
import {reviewIntakeForecast} from '../domain/review_intake_forecast.js';
import {generateAgencyQcCalibrationDigest} from '../domain/qc_calibration_digest.js';
import {
  federalAgreement,
  federalAgreementCsv,
} from '../domain/federal_agreement.js';
import {
  ScenarioListSchema,
  runScenarios,
  scenariosCsv,
} from '../domain/cost_scenarios.js';

export function registerAnalyticsRoutes(h: Hub): void {
  const {app, d, audit, auth, qc, svc, principalOf} = h;
  // ---------- analytics, coaching ----------
  app.get('/api/analytics', async req => svc.analytics(await principalOf(req)));
  app.get('/api/reports/review-intake-forecast', async req => {
    const p = await principalOf(req);
    const allowed =
      p.kind === 'human' &&
      auth.policy.has(p, 'coaching:read:unit') &&
      auth.policy.has(p, 'coaching:read:state');
    if (!allowed) {
      await audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'report.review_intake_forecast',
        resourceType: 'report',
        outcome: 'deny',
      });
      throw new AuthError('forbidden', 'Not permitted', 403);
    }
    const forecast = await reviewIntakeForecast(
      d.db,
      d.cfg.agencyId,
      d.cfg.accountManagement.workHours.timeZone,
    );
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'report.review_intake_forecast',
      resourceType: 'report',
      outcome: 'success',
      detail: {months: forecast.history.length, status: forecast.status},
    });
    return forecast;
  });
  // X-16.7: a planning estimate of next month's case error rate with the method used and a range. Not the official rate. Same released-cases source and access rules as the review results report.
  app.get('/api/reports/error-rate-forecast', async req => {
    const p = await principalOf(req);
    const a = await svc.analytics(p, {releasedOnly: true});
    const per = new Map<
      string,
      {month: string; cases: number; errors: number}
    >();
    for (const r of reviewResults(a).rows) {
      const m = per.get(r.month) ?? {month: r.month, cases: 0, errors: 0};
      m.cases += r.cases;
      m.errors += r.errorCases;
      per.set(r.month, m);
    }
    const f = forecastErrorRate(
      [...per.values()].sort((x, y) => x.month.localeCompare(y.month)),
      todayYmd(d.cfg.accountManagement.workHours.timeZone).slice(0, 7),
    );
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'report.error_rate_forecast',
      resourceType: 'report',
      outcome: 'success',
      detail: {months: per.size, method: f.method, evidence: f.evidence},
    });
    return {
      scope: a.scope,
      ...f,
      notOfficial:
        'A planning estimate from past months. It is not the official payment error rate.',
    };
  });
  // Aggregate FNS-380-1 closed-QC error-cluster digest (optional HMAC-SHA256 attestation for downstream intake calibration).
  app.get('/api/reports/qc-calibration-digest', async req => {
    const p = await principalOf(req);
    const allowed =
      p.kind === 'human' &&
      (auth.policy.has(p, 'analytics:read:state') ||
        auth.policy.has(p, 'second_look:configure'));
    if (!allowed) {
      await audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'report.qc_calibration_digest',
        resourceType: 'report',
        outcome: 'deny',
      });
      throw new AuthError('forbidden', 'Not permitted', 403);
    }
    const params = z
      .object({
        from: z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
          .optional(),
      })
      .parse(req.query ?? {});
    const digest = await generateAgencyQcCalibrationDigest(d.db, d.cfg, qc, {
      fromMonth: params.from,
      toMonth: params.to,
      releasedOnly: auth.policy.postTransmissionOnly(p),
    });
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'report.qc_calibration_digest',
      resourceType: 'report',
      outcome: 'success',
      detail: {
        clusters: digest.clusters.length,
        totalClosedReviews: digest.totalClosedReviews,
        signed: digest.signed,
        clustersSha256: digest.clustersSha256,
      },
    });
    return digest;
  });
  // State review results by month and county office, from finished Active reviews only (X-15.1). Same numbers and same access rules as /api/analytics.
  app.get('/api/reports/review-results', async req => {
    const p = await principalOf(req);
    const b = z
      .object({
        from: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(),
      })
      .parse(req.query);
    // Released cases only, the same cases the office error-rate alerts use (X-18.3), so the two rates match.
    const a = await svc.analytics(p, {releasedOnly: true});
    const r = reviewResults(a, b);
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'report.review_results',
      resourceType: 'report',
      outcome: 'success',
      detail: {rows: r.rows.length, from: b.from, to: b.to},
    });
    return {
      scope: a.scope,
      postTransmissionOnly: a.postTransmissionOnly,
      ...r,
      csv: reviewResultsCsv(r),
    };
  });
  // How often State findings match the Regional Office's results, by month and element (X-15.2). State-level readers only.
  app.get('/api/reports/federal-agreement', async req => {
    const p = await principalOf(req);
    if (auth.policy.analyticsScope(p) !== 'state') {
      await audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'report.federal_agreement',
        resourceType: 'report',
        outcome: 'deny',
        detail: {reason: 'needs State-level analytics'},
      });
      throw new AuthError('forbidden', 'Not permitted', 403);
    }
    const b = z
      .object({
        from: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(),
        to: z
          .string()
          .regex(/^\d{4}-\d{2}$/)
          .optional(),
      })
      .parse(req.query);
    const r = await federalAgreement(
      d.db,
      d.cfg.agencyId,
      stageMarks(d.cfg).released,
      b,
    );
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'report.federal_agreement',
      resourceType: 'report',
      outcome: 'success',
      detail: {rows: r.rows.length, from: b.from, to: b.to},
    });
    return {...r, csv: federalAgreementCsv(r)};
  });
  app.get('/api/cost-share', async req => {
    const p = await principalOf(req);
    if (auth.policy.analyticsScope(p) === 'none')
      throw new AuthError('forbidden', 'Not permitted', 403);
    const b = z
      .object({
        per: z.coerce.number().min(0).max(100),
        benefitCosts: z.coerce.number().int().min(0),
        fiscalYear: z.coerce.number().int().min(2000).max(2100).optional(),
      })
      .parse(req.query);
    // A fiscal year starts on 1 October of the year before its number; without one, today's date decides.
    return costShare(
      b.per,
      b.benefitCosts,
      qc.costShareTiers(
        b.fiscalYear
          ? `${b.fiscalYear - 1}-10-01`
          : todayYmd(d.cfg.accountManagement.workHours.timeZone),
      ),
    );
  });
  // What-if budget scenarios and their spreadsheet file (X-7.4, X-7.5). A fiscal year starts on 1 October of the year before its number.
  app.post('/api/cost-share/scenarios', async req => {
    const p = await principalOf(req);
    if (auth.policy.analyticsScope(p) === 'none')
      throw new AuthError('forbidden', 'Not permitted', 403);
    const list = z
      .object({scenarios: ScenarioListSchema})
      .parse(req.body).scenarios;
    const rows = runScenarios(list, fy => {
      const rulesInForceOn = `${fy - 1}-10-01`;
      return {
        tiers: qc.costShareTiers(rulesInForceOn),
        federalAdminSharePct: qc.federalAdminSharePct(rulesInForceOn),
      };
    });
    await audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: 'costshare.scenarios',
      resourceType: 'report',
      outcome: 'success',
      detail: {scenarios: rows.length},
    });
    return {rows, csv: scenariosCsv(rows)};
  });
  app.get('/api/coaching', async req => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'coaching:read:unit')) {
      await audit.append({
        actorId: p.id,
        action: 'coaching.read',
        outcome: 'deny',
      });
      throw new AuthError('forbidden', 'Not permitted', 403);
    }
    // Reviewer quality view: workload and rework rates only. Deliberately NOT error counts per reviewer (QC Policy Memo 16-02: metrics must not incentivize undercounting errors). Error types by reviewer exist only as a supervisor-only training report, /api/reports/error-types, labelled not for ranking.
    const statewide = auth.policy.has(p, 'coaching:read:state'); // the director oversees all supervisors; a supervisor sees only their own reviewers
    const rows = await q<{
      id: string;
      display_name: string;
      cases: number;
      submitted: number | null;
      returned: number | null;
    }>(
      d.db,
      `SELECT u.id, u.display_name, COUNT(c.id) AS cases, SUM(CASE WHEN c.stage>=$2 THEN 1 ELSE 0 END) AS submitted,
      (SELECT COUNT(*) FROM clearances cl WHERE cl.reviewer_id=u.id AND cl.agency_id=u.agency_id AND cl.decision='returned') AS returned
      FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id IN (${roleSql(d.cfg, 'reviewer')}) LEFT JOIN cases c ON c.reviewer_id=u.id AND c.agency_id=u.agency_id AND c.kind='qc' WHERE u.agency_id=$1${statewide ? '' : ' AND u.supervisor_id=$3'} GROUP BY u.id, u.display_name`,
      statewide
        ? [d.cfg.agencyId, stageMarks(d.cfg).supervisory_review]
        : [d.cfg.agencyId, stageMarks(d.cfg).supervisory_review, p.id],
    );
    return rows.map(r => ({
      id: r.id,
      name: r.display_name,
      cases: Number(r.cases),
      submitted: Number(r.submitted),
      returned: Number(r.returned),
    }));
  });
}
