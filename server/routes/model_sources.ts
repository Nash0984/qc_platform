// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes to record where a model or rule list comes from and its license or permission, list the records, and end one.
 * @module routes/model_sources
 * @remarks
 * Data handled: source names, license identifiers, links and digests; no personal data. Protection: none.
 * Access: enforced in `ModelSourceService` (param:propose, config:read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { ModelSourceService } from "../domain/model_sources.js";

/** Model source register: record a license or permission, list, end. */
export function registerModelSourceRoutes(
  app: FastifyInstance,
  d: {
    svc: ModelSourceService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/model-sources", async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  app.post("/api/model-sources", async (req) =>
    d.svc.record(await d.principalOf(req), req.body),
  );
  app.post("/api/model-sources/:id/end", async (req) => {
    await d.svc.end(
      await d.principalOf(req),
      (req.params as { id: string }).id,
      z.object({ note: z.string().trim().min(3).max(500) }).parse(req.body)
        .note,
    );
    return { ok: true };
  });
}
