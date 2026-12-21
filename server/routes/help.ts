// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for help contacts: the signed-in user's own help, and the propose, approve, reject and withdraw steps for a new version.
 * @module routes/help
 * @remarks
 * Data handled: contact names, work phone numbers and email addresses, help topics, reasons and user ids. No household data.
 * Access: enforced in `HelpContentService` (any signed-in human for their own help; help:propose; gate HG-12).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { HelpContentService } from "../domain/help_content.js";

export function registerHelpRoutes(
  app: FastifyInstance,
  d: {
    svc: HelpContentService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get("/api/help/me", async (req) =>
    d.svc.forUser(await d.principalOf(req)),
  );
  app.get("/api/help/changes", async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  app.post("/api/help/changes", async (req) =>
    d.svc.propose(
      await d.principalOf(req),
      req.body as { body: unknown; reason: string },
    ),
  );
  app.post("/api/help/changes/:id/decide", async (req) =>
    d.svc.decide(
      await d.principalOf(req),
      id(req),
      req.body as { approve: boolean; note?: string },
    ),
  );
  app.post("/api/help/changes/:id/withdraw", async (req) => {
    await d.svc.withdraw(await d.principalOf(req), id(req));
    return { ok: true };
  });
}
