// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the risk screen: runs and their reports, the supervisor's work list (decide, assign), the governed settings (propose, approve, reject, withdraw), and the evidence a rule list needs (prepare from labelled cases, list).
 * @module routes/screen
 * @see docs/RISK_SCREEN_DESIGN.md (slice 8); HG-10
 * @remarks
 * Data handled: case numbers and decisions on the work list; counts and rates, list names, user ids and free-text reasons elsewhere. Labelled cases are uploaded for scoring and are not stored; only aggregates are kept.
 * Access: enforced in `ScreenService`, `ScreenSettingsService` and `ScreenEvidenceService` (screen:run, screen:work, screen:read, screen:configure, gate HG-10). Deciding a settings change needs a fresh second factor, checked by the service.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Principal } from '../policy/permissions.js';
import type { ScreenService } from '../domain/screenService.js';
import type { ScreenSettingsService } from '../domain/screenSettings.js';
import { deliveredListNames, SCREEN_DIR } from '../domain/screenRules.js';

/** Largest evidence upload: labelled cases carry 19 features each. */
const EVIDENCE_BODY_LIMIT = 64 * 1024 * 1024;

export function registerScreenRoutes(app: FastifyInstance, d: { svc: ScreenService; readCase: (p: Principal, id: string) => Promise<unknown>; settings: ScreenSettingsService; principalOf: (req: FastifyRequest) => Promise<Principal>; listDir?: string }): void {
  const p = (req: FastifyRequest, k = 'id') => (req.params as Record<string, string>)[k]!;
  const body = (req: FastifyRequest) => (req.body ?? {}) as Record<string, any>;

  app.get('/api/screen/runs', async (req) => d.svc.runs(await d.principalOf(req)));
  app.post('/api/screen/runs', async (req) => d.svc.runAs(await d.principalOf(req), String(body(req).sampleMonth ?? '')));
  app.get('/api/screen/runs/:id/report', async (req) => d.svc.runReport(await d.principalOf(req), p(req)));
  app.get('/api/screen/runs/:id/work', async (req) => d.svc.workList(await d.principalOf(req), p(req)));
  app.post('/api/screen/runs/:id/work/:pid/decision', async (req) => d.svc.recordDisposition(await d.principalOf(req), p(req), p(req, 'pid'), body(req).disposition, body(req).reason));
  app.post('/api/screen/runs/:id/work/:pid/assign', async (req) => d.svc.assign(await d.principalOf(req), p(req), p(req, 'pid'), String(body(req).assigneeId ?? '')));

  app.get('/api/screen/reviewers', async (req) => d.svc.myReviewers(await d.principalOf(req)));
  // The look the screen took at one case. Only people who may see why cases are listed (screen:read) and may read the case; never the reviewer who is deciding it, who must not see the flag first.
  app.get('/api/screen/cases/:id', async (req) => {
    const pr = await d.principalOf(req); await d.readCase(pr, p(req));
    const rows = await d.svc.historyAs(pr, p(req));
    return rows.map(({ features: _f, needs: _n, ...r }) => r);
  });

  app.get('/api/screen/lists', async (req) => { await d.principalOf(req); return { lists: deliveredListNames(d.listDir ?? SCREEN_DIR) }; });
  app.get('/api/screen/settings', async (req) => d.settings.list(await d.principalOf(req)));
  app.post('/api/screen/settings/changes', async (req) => d.settings.propose(await d.principalOf(req), body(req) as any));
  app.post('/api/screen/settings/changes/:id/decision', async (req) => d.settings.decide(await d.principalOf(req), p(req), { approve: body(req).approve === true, note: body(req).note }));
  app.post('/api/screen/settings/emergency-off', async (req) => d.settings.emergencyOff(await d.principalOf(req), String(body(req).reason ?? '')));
  app.post('/api/screen/settings/changes/:id/withdraw', async (req) => { await d.settings.withdraw(await d.principalOf(req), p(req)); return { ok: true }; });

  app.get('/api/screen/evidence', async (req) => d.settings.evidence.list(await d.principalOf(req)));
  app.post('/api/screen/evidence', { bodyLimit: EVIDENCE_BODY_LIMIT }, async (req) => d.settings.evidence.prepare(await d.principalOf(req), body(req) as any));
}
