import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Principal } from '../policy/permissions.js';
import type { FastifyRequest } from 'fastify';
import type { RuleChangeService } from '../domain/ruleChanges.js';

/** Governed rule changes: propose, review, approve or reject (HG-7), withdraw. */
export function registerRuleChangeRoutes(app: FastifyInstance, d: { svc: RuleChangeService; principalOf: (req: FastifyRequest) => Promise<Principal> }): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get('/api/rule-changes', async (req) => d.svc.list(await d.principalOf(req), z.object({ status: z.enum(['proposed', 'approved', 'rejected', 'withdrawn']).optional() }).parse(req.query).status));
  app.post('/api/rule-changes', async (req) => d.svc.propose(await d.principalOf(req), z.object({ record: z.unknown(), reason: z.string() }).parse(req.body)));
  app.get('/api/rule-changes/:id', async (req) => d.svc.get(await d.principalOf(req), id(req)));
  app.post('/api/rule-changes/:id/withdraw', async (req) => { await d.svc.withdraw(await d.principalOf(req), id(req)); return { ok: true }; });
  app.post('/api/rule-changes/:id/decide', async (req) => d.svc.decide(await d.principalOf(req), id(req), z.object({ approve: z.boolean(), note: z.string().optional() }).parse(req.body)));
}
