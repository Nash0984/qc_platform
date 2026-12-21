// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for client contact consent (grant, revoke), the notification queue, and the provider's inbound delivery callback.
 * @module routes/notifications
 * @see DE-5.2 to DE-5.5 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Client contact consent and queued messages by case reference and channel (sms, email, voice, mail). Nothing is sealed or redacted here; the inbound callback is trusted only through the provider's signature.
 * Access: enforced in `NotificationService` (notify:manage, notify:read), not here; the inbound route is open to the provider and checked by its signature.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { NotificationService } from "../domain/notify/service.js";

/** Client contact consent and the notification queue. */
export function registerNotificationRoutes(
  app: FastifyInstance,
  d: {
    svc: NotificationService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.post("/api/notifications/consent", async (req) => {
    await d.svc.grantConsent(await d.principalOf(req), req.body);
    return { ok: true };
  });
  app.post("/api/notifications/consent/revoke", async (req) => {
    const p = await d.principalOf(req);
    const b = z
      .object({
        caseRef: z.string().max(60),
        channel: z.enum(["sms", "email", "voice", "mail"]),
        source: z.string().max(100),
      })
      .parse(req.body);
    return d.svc.revokeConsent(
      { id: p.id, roles: p.roles },
      b.caseRef,
      b.channel,
      b.source,
    );
  });
  // Called by the provider, not a person: the provider's signature is the credential.
  app.post(
    "/api/notifications/inbound",
    { config: { public: true } },
    async (req) =>
      d.svc.handleInbound(
        req.headers,
        req.body,
        `${req.protocol}://${req.hostname}${req.url}`,
      ),
  );
  app.post("/api/notifications", async (req) =>
    d.svc.schedule(await d.principalOf(req), req.body),
  );
  app.get("/api/notifications", async (req) =>
    d.svc.list(
      await d.principalOf(req),
      z.object({ caseRef: z.string().max(60).optional() }).parse(req.query)
        .caseRef,
    ),
  );
}
