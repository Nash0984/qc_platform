// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Registers the staff routes for the public glossary: list, save a draft, send for review, approve and retire. Each route passes the caller to `PublicGlossaryService` and returns its result.
 * @module routes/staff_public_glossary
 * @remarks
 * Data handled: glossary text and source links, which are not personal data, and the staff user id of each author and approver. No client data. The route holds no data of its own.
 * Access: the route checks nothing itself. `PublicGlossaryService` checks `language:manage` (list, draft, submit) and `letter:approve` (list, approve, retire).
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { PublicGlossaryService } from "../domain/public_glossary.js";

export function registerStaffPublicGlossaryRoutes(
  app: FastifyInstance,
  deps: {
    svc: PublicGlossaryService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const principal = (req: FastifyRequest) => deps.principalOf(req);
  app.get("/api/language-access/public-glossary", async (req) =>
    deps.svc.list(await principal(req)),
  );
  app.post("/api/language-access/public-glossary/versions", async (req) =>
    deps.svc.saveDraft(await principal(req), req.body),
  );
  app.post(
    "/api/language-access/public-glossary/versions/:id/submit",
    async (req) =>
      deps.svc.submit(await principal(req), (req.params as { id: string }).id),
  );
  app.post(
    "/api/language-access/public-glossary/versions/:id/approve",
    async (req) =>
      deps.svc.approve(await principal(req), (req.params as { id: string }).id),
  );
  app.post(
    "/api/language-access/public-glossary/entries/:key/retire",
    async (req) =>
      deps.svc.retire(
        await principal(req),
        (req.params as { key: string }).key,
      ),
  );
}
