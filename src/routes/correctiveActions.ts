// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for corrective action plans: list, create, move to another status, and read a plan's history.
 * @module routes/correctiveActions
 * @remarks
 * Data handled: plan titles, offices, elements, owners and notes; no client data. Protection: none.
 * Access: enforced in `CorrectiveActionService` (ca:read, ca:write), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import {
  PLAN_STATUSES,
  type CorrectiveActionService,
} from "../domain/correctiveActions.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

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
  app.post("/api/corrective-actions", async (req) =>
    d.svc.create(await d.principalOf(req), req.body),
  );
  app.post("/api/corrective-actions/:id/move", async (req) => {
    const b = z
      .object({
        to: z.enum(PLAN_STATUSES),
        note: z.string().max(1000).optional(),
        due: z.string().optional(),
        owner: z.string().max(120).optional(),
      })
      .parse(req.body);
    return d.svc.move(
      await d.principalOf(req),
      id(req),
      b.to,
      b.note,
      b.due,
      b.owner,
    );
  });
  app.get("/api/corrective-actions/:id/history", async (req) =>
    d.svc.history(await d.principalOf(req), id(req)),
  );
}
