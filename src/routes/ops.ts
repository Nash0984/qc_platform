import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Principal } from '../policy/permissions.js';
import { type OpsService, scanForProductionIdentifiers } from '../domain/ops.js';
import type { Db } from '../db/client.js';
import type { TenantConfig } from '../config.js';

/** Operating-requirement records: agreed targets, scan and test evidence, drills, releases and rollbacks. */
export function registerOpsRoutes(app: FastifyInstance, d: { svc: OpsService; db: Db; cfg: TenantConfig; principalOf: (req: FastifyRequest) => Promise<Principal> }): void {
  app.get('/api/ops/status', async (req) => d.svc.status(await d.principalOf(req)));
  app.get('/api/ops/targets', async (req) => d.svc.targets(await d.principalOf(req)));
  app.post('/api/ops/targets', async (req) => d.svc.setTarget(await d.principalOf(req), req.body));
  app.post('/api/ops/evidence', async (req) => d.svc.recordEvidence(await d.principalOf(req), req.body));
  app.get('/api/ops/releases', async (req) => d.svc.releases(await d.principalOf(req)));
  app.post('/api/ops/releases', async (req) => d.svc.recordRelease(await d.principalOf(req), req.body));
  app.get('/api/ops/identifier-scan', async (req) => {
    const p = await d.principalOf(req);
    await d.svc.status(p); // same permission as reading status
    return scanForProductionIdentifiers(d.db, d.cfg);
  });
}
