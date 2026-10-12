import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Principal } from '../policy/permissions.js';
import type { NotificationService } from '../domain/notify/service.js';

/** Client contact consent and the notification queue. */
export function registerNotificationRoutes(app: FastifyInstance, d: { svc: NotificationService; principalOf: (req: FastifyRequest) => Promise<Principal> }): void {
  app.post('/api/notifications/consent', async (req) => { await d.svc.grantConsent(await d.principalOf(req), req.body); return { ok: true }; });
  app.post('/api/notifications/consent/revoke', async (req) => {
    const p = await d.principalOf(req);
    const b = z.object({ caseRef: z.string().max(60), channel: z.enum(['sms', 'email', 'voice', 'mail']), source: z.string().max(100) }).parse(req.body);
    return d.svc.revokeConsent({ id: p.id, roles: p.roles }, b.caseRef, b.channel, b.source);
  });
  // Called by the provider, not a person: the provider's signature is the credential.
  app.post('/api/notifications/inbound', async (req) => d.svc.handleInbound(req.headers, req.body, `${req.protocol}://${req.hostname}${req.url}`));
  app.post('/api/notifications', async (req) => d.svc.schedule(await d.principalOf(req), req.body));
  app.get('/api/notifications', async (req) => d.svc.list(await d.principalOf(req), z.object({ caseRef: z.string().max(60).optional() }).parse(req.query).caseRef));
}
