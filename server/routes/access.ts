// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for editable access settings: view roles and change history, propose, approve, concur, reject, withdraw and roll back a change.
 * @module routes/access
 * @see docs/ROLE_MODEL.md (Changing who sees what)
 * @remarks
 * Data handled: role and permission names, user ids and free-text reasons. No case or personal data.
 * Access: enforced in `AccessSettingsService` (access:read, access:propose, gates HG-8 and HG-9).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { AccessSettingsService } from "../domain/access_settings.js";

export function registerAccessRoutes(
  app: FastifyInstance,
  d: {
    svc: AccessSettingsService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  app.get("/api/access", async (req) => d.svc.view(await d.principalOf(req)));
  app.post("/api/access/changes", async (req) =>
    d.svc.propose(await d.principalOf(req), req.body),
  );
  app.post("/api/access/changes/:id/approve", async (req) => {
    await d.svc.approve(await d.principalOf(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/access/changes/:id/concur", async (req) =>
    d.svc.concur(await d.principalOf(req), id(req), req.body),
  );
  app.post("/api/access/changes/:id/reject", async (req) => {
    await d.svc.reject(await d.principalOf(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/access/changes/:id/withdraw", async (req) => {
    await d.svc.withdraw(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/access/changes/:id/rollback", async (req) =>
    d.svc.proposeRollback(await d.principalOf(req), id(req), req.body),
  );
}
