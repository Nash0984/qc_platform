// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for corrective action plans: list, create, move to another status, read a plan's history, and run the 7 CFR 275.16(b) trigger check on the year's FNA figures.
 * @module routes/corrective_actions
 * @remarks
 * Data handled: plan details and agency evidence references and amounts for SNAP payment correction.
 * Access: enforced in `CorrectiveActionService` (ca:read, ca:write), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { snapPaymentEvidence } from "../../shared/snap_payment_evidence.js";
import type { Principal } from "../policy/permissions.js";
import {
  PLAN_STATUSES,
  createCorrectiveAction,
  type CorrectiveActionService,
} from "../domain/corrective_actions.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;
const movePlan = z.object({
  to: z.enum(PLAN_STATUSES),
  note: z.string().max(1000).optional(),
  due: z.string().optional(),
  owner: z.string().max(120).optional(),
  paymentEvidence: snapPaymentEvidence.optional(),
});

/** Corrective action plans. */
export function registerCorrectiveActionRoutes(
  app: FastifyInstance,
  d: {
    svc: CorrectiveActionService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/corrective-actions", async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  app.post(
    "/api/corrective-actions",
    { schema: { body: createCorrectiveAction } },
    async (req) => d.svc.create(await d.principalOf(req), req.body),
  );
  app.post(
    "/api/corrective-actions/:id/move",
    { schema: { body: movePlan } },
    async (req) => {
      const b = movePlan.parse(req.body);
      return d.svc.move(
        await d.principalOf(req),
        id(req),
        b.to,
        b.note,
        b.due,
        b.owner,
        b.paymentEvidence,
      );
    },
  );
  app.post("/api/corrective-actions/trigger-check", async (req) =>
    d.svc.checkTriggers(await d.principalOf(req), req.body),
  );
  app.get("/api/corrective-actions/:id/history", async (req) =>
    d.svc.history(await d.principalOf(req), id(req)),
  );
}
