// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Analytics, cost-share and the reviewer coaching view.
 * @module routes/analytics
 * @remarks
 * Data handled: Counts and rates; the coaching view shows workload and rework per reviewer and never error counts per reviewer (QC Policy Memo 16-02).
 * Access: analytics scope is checked in the policy; the coaching view needs coaching:read:unit, and the statewide view needs coaching:read:state.
 */
import { todayYmd, type Hub } from './hub.js';
import { z } from 'zod';
import { q } from '../db/client.js';
import { AuthError } from '../auth/service.js';
import { stageMarks } from '../domain/stages.js';
import { costShare } from '../domain/costshare.js';

export function registerAnalyticsRoutes(h: Hub): void {
  const { app, d, audit, auth, qc, svc, principalOf } = h;
  // ---------- analytics, coaching ----------
  app.get('/api/analytics', async (req) => svc.analytics(await principalOf(req)));
  app.get('/api/cost-share', async (req) => {
    const p = await principalOf(req); if (auth.policy.analyticsScope(p) === 'none') throw new AuthError('forbidden', 'Not permitted', 403);
    const b = z.object({ per: z.coerce.number().min(0).max(100), benefitCosts: z.coerce.number().int().min(0), fiscalYear: z.coerce.number().int().min(2000).max(2100).optional() }).parse(req.query);
    // A fiscal year starts on 1 October of the year before its number; without one, today's date decides.
    return costShare(b.per, b.benefitCosts, qc.costShareTiers(b.fiscalYear ? `${b.fiscalYear - 1}-10-01` : todayYmd()));
  });
  app.get('/api/coaching', async (req) => {
    const p = await principalOf(req);
    if (!auth.policy.has(p, 'coaching:read:unit')) { await audit.append({ actorId: p.id, action: 'coaching.read', outcome: 'deny' }); throw new AuthError('forbidden', 'Not permitted', 403); }
    // Reviewer quality view: workload and rework rates only. Deliberately NOT error counts per reviewer (QC Policy Memo 16-02: metrics must not incentivize undercounting errors). Error types by reviewer exist only as a supervisor-only training report, /api/reports/error-types, labelled not for ranking.
    const statewide = auth.policy.has(p, 'coaching:read:state'); // the director oversees all supervisors; a supervisor sees only their own reviewers
    const rows = await q<any>(d.db, `SELECT u.id, u.display_name, COUNT(c.id) AS cases, SUM(CASE WHEN c.stage>=$2 THEN 1 ELSE 0 END) AS submitted,
      (SELECT COUNT(*) FROM clearances cl WHERE cl.reviewer_id=u.id AND cl.tenant_id=u.tenant_id AND cl.decision='returned') AS returned
      FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id='qc_reviewer' LEFT JOIN cases c ON c.reviewer_id=u.id AND c.tenant_id=u.tenant_id WHERE u.tenant_id=$1${statewide ? '' : ' AND u.supervisor_id=$3'} GROUP BY u.id, u.display_name`, statewide ? [d.cfg.tenantId, stageMarks(d.cfg).clearance] : [d.cfg.tenantId, stageMarks(d.cfg).clearance, p.id]);
    return rows.map((r) => ({ id: r.id, name: r.display_name, cases: Number(r.cases), submitted: Number(r.submitted), returned: Number(r.returned) }));
  });

}
