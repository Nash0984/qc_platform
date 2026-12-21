// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for household members, person-match review, and person lookup.
 * @module routes/identity
 * @remarks
 * Data handled: passes member names through from the service; date of birth and SSN last four are accepted on input only and never returned.
 * Access: enforced in `IdentityService`, not here; each route resolves the caller and hands over the principal.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { IdentityService } from "../domain/identity.js";

/** Household members and person numbers. */
export function registerIdentityRoutes(
  app: FastifyInstance,
  d: {
    svc: IdentityService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.post("/api/cases/:id/members", async (req) =>
    d.svc.addMembers(await d.principalOf(req), id(req), req.body),
  );
  app.get("/api/cases/:id/members", async (req) =>
    d.svc.members(await d.principalOf(req), id(req)),
  );
  app.get("/api/members/:id/proposals", async (req) =>
    d.svc.proposals(await d.principalOf(req), id(req)),
  );
  app.post("/api/members/:id/confirm", async (req) => {
    await d.svc.confirm(await d.principalOf(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/members/:id/unlink", async (req) =>
    d.svc.unlink(await d.principalOf(req), id(req), req.body),
  );
  app.get("/api/persons/:no", async (req) =>
    d.svc.person(await d.principalOf(req), (req.params as { no: string }).no),
  );
}
