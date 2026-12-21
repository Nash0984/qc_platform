// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for governed rule changes: propose, list, read, withdraw, and approve or reject.
 * @module routes/rule_changes
 * @see HG-7 (named in this file); DE-9.5 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Rule records and reasons only; no personal data. Protection: none.
 * Access: enforced in `RuleChangeService` (param:propose, config:read; the decision is gate HG-7 with separation of duties), not here.
 */
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { FastifyRequest } from "fastify";
import type { RuleChangeService } from "../domain/rule_changes.js";

/** Governed rule changes: propose, review, approve or reject (HG-7), withdraw. */
export function registerRuleChangeRoutes(
  app: FastifyInstance,
  d: {
    svc: RuleChangeService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get("/api/rule-changes", async (req) =>
    d.svc.list(
      await d.principalOf(req),
      z
        .object({
          status: z
            .enum(["proposed", "approved", "rejected", "withdrawn"])
            .optional(),
        })
        .parse(req.query).status,
    ),
  );
  app.post("/api/rule-changes", async (req) =>
    d.svc.propose(
      await d.principalOf(req),
      z.object({ record: z.unknown(), reason: z.string() }).parse(req.body),
    ),
  );
  app.post("/api/rule-changes/captured/:captureId/activate", async (req) =>
    d.svc.activateCaptured(
      await d.principalOf(req),
      z
        .object({ captureId: z.string().regex(/^[a-f0-9]{64}$/) })
        .parse(req.params).captureId,
      z
        .object({ reason: z.string().trim().min(5).max(2000) })
        .strict()
        .parse(req.body).reason,
    ),
  );
  app.get("/api/rule-changes/:id", async (req) =>
    d.svc.get(await d.principalOf(req), id(req)),
  );
  app.post("/api/rule-changes/:id/test", async (req) =>
    d.svc.testProposal(
      await d.principalOf(req),
      id(req),
      z
        .object({
          rulesInForceOn: z.iso.date(),
          facts: z
            .record(
              z.string().regex(/^[a-zA-Z0-9_.-]{1,160}$/),
              z.union([z.number(), z.boolean(), z.string().max(200), z.null()]),
            )
            .refine(
              (facts) => Object.keys(facts).length <= 100,
              "Too many inputs",
            ),
        })
        .strict()
        .parse(req.body),
    ),
  );
  app.post("/api/rule-changes/:id/withdraw", async (req) => {
    await d.svc.withdraw(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/rule-changes/:id/decide", async (req) =>
    d.svc.decide(
      await d.principalOf(req),
      id(req),
      z
        .object({ approve: z.boolean(), note: z.string().optional() })
        .parse(req.body),
    ),
  );
}
