// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the extra check list: runs and their reports, the supervisor's work list (decide, assign), the governed settings (propose, approve, reject, withdraw), and the evidence a rule list needs (prepare from labelled cases, list), and the month-by-month accuracy check (view, run).
 * @module routes/second_look
 * @see docs/SECOND_LOOK_DESIGN.md (slice 8); HG-10
 * @remarks
 * Data handled: case numbers and decisions on the work list; counts and rates, list names, user ids and free-text reasons elsewhere. Labelled cases are uploaded for scoring and are not stored; only aggregates are kept.
 * Access: enforced in `SecondLookService`, `SecondLookSettingsService` and `SecondLookEvidenceService` (second_look:run, second_look:work, second_look:read, second_look:configure, gate HG-10). Deciding a settings change needs a fresh second factor, checked by the service.
 */
import type {ModelMonitoringService} from '../domain/model_monitoring.js';
import type {FastifyInstance, FastifyRequest} from 'fastify';
import {z} from 'zod';
import type {Principal} from '../policy/permissions.js';
import type {SecondLookService} from '../domain/second_look_service.js';
import type {SecondLookSettingsService} from '../domain/second_look_settings.js';
import type {SecondLookTrainingService} from '../domain/second_look_training.js';
import {
  deliveredListNames,
  SECOND_LOOK_DIR,
} from '../domain/second_look_rules.js';

/** Largest evidence upload: labelled cases carry 19 features each. */
const EVIDENCE_BODY_LIMIT = 64 * 1024 * 1024;
const trainingRequestSchema = z
  .object({
    fromMonth: z.string().optional(),
    toMonth: z.string().optional(),
    includePublicReference: z.boolean().optional(),
  })
  .strict();
const elementScope = z
  .string()
  .refine(code => isElementCode(code), 'Unknown FNS 380-1 element code')
  .nullable()
  .optional();
const proposalSchema = z
  .object({
    enabled: z.boolean(),
    listFile: z.string().min(1).max(120),
    roles: z.enum(['core', 'core,buffer']).optional(),
    reason: z.string().trim().min(10).max(4000),
    evidenceId: z.string().min(1).max(100).optional(),
    elementCode: elementScope,
  })
  .strict();
const decisionSchema = z
  .object({approve: z.boolean(), note: z.string().trim().min(10).max(4000)})
  .strict();
import {isElementCode} from '../domain/second_look_elements.js';
import {elementCodeOf} from '../domain/second_look_settings.js';

export function registerSecondLookRoutes(
  app: FastifyInstance,
  d: {
    svc: SecondLookService;
    readCase: (p: Principal, id: string) => Promise<unknown>;
    settings: SecondLookSettingsService;
    training: SecondLookTrainingService;
    monitoring: ModelMonitoringService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
    listDir?: string;
  },
): void {
  const p = (req: FastifyRequest, k = 'id') =>
    (req.params as Record<string, string>)[k];
  const body = (req: FastifyRequest) =>
    (req.body ?? {}) as Record<string, unknown>;

  app.get('/api/second-look/runs', async req =>
    d.svc.runs(await d.principalOf(req)),
  );
  app.post('/api/second-look/runs', async req =>
    d.svc.runAs(await d.principalOf(req), String(body(req).sampleMonth ?? '')),
  );
  app.get('/api/second-look/runs/:id/report', async req =>
    d.svc.runReport(await d.principalOf(req), p(req)),
  );
  app.get('/api/second-look/runs/:id/work', async req =>
    d.svc.workList(await d.principalOf(req), p(req)),
  );
  app.post('/api/second-look/runs/:id/work/:pid/decision', async req =>
    d.svc.recordDisposition(
      await d.principalOf(req),
      p(req),
      p(req, 'pid'),
      body(req).disposition as Parameters<typeof d.svc.recordDisposition>[3],
      body(req).reason as string | undefined,
    ),
  );
  app.post('/api/second-look/runs/:id/work/:pid/assign', async req =>
    d.svc.assign(
      await d.principalOf(req),
      p(req),
      p(req, 'pid'),
      String(body(req).assigneeId ?? ''),
    ),
  );

  app.get('/api/second-look/reviewers', async req =>
    d.svc.myReviewers(await d.principalOf(req)),
  );
  // The look the screen took at one case. Only people who may see why cases are listed (second_look:read) and may read the case; never the reviewer who is deciding it, who must not see the flag first.
  app.get('/api/second-look/cases/:id', async req => {
    const pr = await d.principalOf(req);
    await d.readCase(pr, p(req));
    const rows = await d.svc.historyAs(pr, p(req));
    return rows.map(({features: _f, needs: _n, ...r}) => r);
  });

  app.get('/api/second-look/lists', async req => {
    await d.principalOf(req);
    const dir = d.listDir ?? SECOND_LOOK_DIR;
    const lists = deliveredListNames(dir);
    return {
      lists,
      elementScopes: Object.fromEntries(
        lists.map(file => [file, elementCodeOf(dir, file)]),
      ),
    };
  });
  app.get('/api/second-look/settings', async req =>
    d.settings.list(await d.principalOf(req)),
  );
  app.post('/api/second-look/settings/changes', async req =>
    d.settings.propose(
      await d.principalOf(req),
      proposalSchema.parse(body(req)),
    ),
  );
  app.post('/api/second-look/settings/changes/:id/decision', async req =>
    d.settings.decide(
      await d.principalOf(req),
      p(req),
      decisionSchema.parse(body(req)),
    ),
  );
  app.post('/api/second-look/settings/emergency-off', async req => {
    const b = z
      .object({
        reason: z.string().trim().min(10).max(4000),
        elementCode: elementScope,
      })
      .strict()
      .parse(body(req));
    return d.settings.emergencyOff(
      await d.principalOf(req),
      b.reason,
      b.elementCode ?? null,
    );
  });
  app.post('/api/second-look/settings/changes/:id/withdraw', async req => {
    await d.settings.withdraw(await d.principalOf(req), p(req));
    return {ok: true};
  });

  app.get('/api/second-look/monitoring', async req =>
    d.monitoring.view(await d.principalOf(req)),
  );
  app.post('/api/second-look/monitoring/check', async req =>
    d.monitoring.check(await d.principalOf(req)),
  );

  app.get('/api/second-look/evidence', async req =>
    d.settings.evidence.list(await d.principalOf(req)),
  );
  app.get('/api/second-look/training', async req =>
    d.training.list(await d.principalOf(req)),
  );
  app.get('/api/second-look/training/reference', async req =>
    d.training.publicReference(await d.principalOf(req)),
  );
  app.post('/api/second-look/training', async req =>
    d.training.request(
      await d.principalOf(req),
      trainingRequestSchema.parse(body(req)),
    ),
  );
  app.post(
    '/api/second-look/evidence',
    {bodyLimit: EVIDENCE_BODY_LIMIT},
    async req =>
      d.settings.evidence.prepare(
        await d.principalOf(req),
        body(req) as unknown as Parameters<
          typeof d.settings.evidence.prepare
        >[1],
      ),
  );
}
