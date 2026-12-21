// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for facts proposed in the case chat: the fact list, propose, and confirm or reject.
 * @module routes/case_chat_facts
 * @remarks
 * Data handled: facts and notes about a case, passed to `CaseChatFactService`; nothing is redacted here.
 * Access: enforced in `CaseChatFactService` and the case service, not here; the fact list needs only a signed-in user.
 */
/**
 * HTTP routes for facts proposed in the case chat: the fact list, propose, and confirm or reject.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { CaseChatFactService } from "../domain/case_chat_facts.js";

export function registerCaseChatFactRoutes(
  app: FastifyInstance,
  d: {
    svc: CaseChatFactService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/chat-facts/catalogue", async (req) => {
    await d.principalOf(req);
    return d.svc.catalogue();
  });
  app.get("/api/cases/:id/chat-facts", async (req) =>
    d.svc.list(await d.principalOf(req), (req.params as { id: string }).id),
  );
  app.post("/api/chat-facts", async (req) =>
    d.svc.propose(await d.principalOf(req), req.body),
  );
  app.post("/api/chat-facts/:id/decide", async (req) => {
    const b = z
      .object({ accept: z.boolean(), note: z.string().max(300).default("") })
      .strict()
      .parse(req.body);
    await d.svc.decide(
      await d.principalOf(req),
      (req.params as { id: string }).id,
      b.accept,
      b.note,
    );
    return { ok: true };
  });
}
