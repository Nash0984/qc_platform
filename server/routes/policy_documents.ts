// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes to register a policy notice or memo, list them, and let a director record whether each applies.
 * @module routes/policy_documents
 * @remarks
 * Data handled: Policy documents (notices, memos) and review notes; no personal data of clients. Protection: none.
 * Access: enforced in `PolicyDocumentService` (param:propose, config:read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { PolicyDocumentService } from "../domain/policy_documents.js";

/** Policy-document intake: register a notice or memo, list, and have a director decide whether it applies. */
export function registerPolicyDocumentRoutes(
  app: FastifyInstance,
  d: {
    svc: PolicyDocumentService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/policy-documents", async (req) =>
    d.svc.list(
      await d.principalOf(req),
      z
        .object({
          status: z
            .enum(["pending_review", "applies", "not_applicable"])
            .optional(),
        })
        .parse(req.query).status,
    ),
  );
  app.post("/api/policy-documents", async (req) =>
    d.svc.register(await d.principalOf(req), req.body),
  );
  app.post("/api/policy-documents/:id/review", async (req) =>
    d.svc.review(
      await d.principalOf(req),
      (req.params as { id: string }).id,
      z
        .object({
          applies: z.boolean(),
          note: z.string(),
          linkedChanges: z.array(z.string().max(80)).max(20).optional(),
        })
        .parse(req.body),
    ),
  );
}
