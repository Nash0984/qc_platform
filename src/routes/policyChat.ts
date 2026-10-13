// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the policy chat: ask a question (optionally about a case), list your own exchanges, check status, and the administrator's off switch.
 * @module routes/policyChat
 * @see X-10.5 (named in this file)
 * @remarks
 * Data handled: Questions and answers, which may refer to a case; passed to `PolicyChatService`. Nothing is sealed or redacted in this file.
 * Access: enforced in `PolicyChatService` (config:admin for the switch; audit:read where it applies); status needs only a signed-in user.
 */
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Principal } from '../policy/permissions.js';
import type { PolicyChatService } from '../domain/policyChat/service.js';

/** Policy chat: ask (optionally about a case), see your exchanges, check status, and the administrator's off switch (X-10.5). */
export function registerPolicyChatRoutes(app: FastifyInstance, d: { svc: PolicyChatService; principalOf: (req: FastifyRequest) => Promise<Principal> }): void {
  app.post('/api/policy-chat/ask', async (req) => d.svc.ask(await d.principalOf(req), req.body));
  app.get('/api/policy-chat/exchanges', async (req) => d.svc.list(await d.principalOf(req), z.object({ caseId: z.string().max(80).optional() }).parse(req.query).caseId));
  app.get('/api/policy-chat/status', async (req) => { await d.principalOf(req); return d.svc.status(); });
  app.post('/api/policy-chat/switch', async (req) => { const b = z.object({ enabled: z.boolean(), reason: z.string().max(300) }).strict().parse(req.body); return d.svc.setSwitch(await d.principalOf(req), b.enabled, b.reason); });
}
