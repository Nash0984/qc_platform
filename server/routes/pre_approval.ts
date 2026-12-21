// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for extra checks before approval: the list a person may see, a lookup by case number, and recording what was done about a check.
 * @module routes/pre_approval
 * @see docs/PRE_APPROVAL_CHECKS.md
 * @remarks
 * Data handled: keyed case digests, worker references, offices and element codes; a case number arrives in a POST body for a lookup, becomes a digest and is not kept or logged.
 * Access: enforced in `PreApprovalService` (preapproval:read to see, preapproval:record to record). A check is advice: no route here changes a case, a due date or an approval.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { PreApprovalService } from "../domain/pre_approval.js";

export function registerPreApprovalRoutes(
  app: FastifyInstance,
  d: {
    svc: PreApprovalService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const body = (req: FastifyRequest) =>
    (req.body ?? {}) as Record<string, unknown>;
  app.get("/api/pre-approval", async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  // A POST so the case number stays out of the address and the access log.
  app.post("/api/pre-approval/lookup", async (req) =>
    d.svc.forCase(await d.principalOf(req), String(body(req).caseNumber ?? "")),
  );
  app.post("/api/pre-approval/respond", async (req) =>
    d.svc.respond(await d.principalOf(req), body(req)),
  );
}
