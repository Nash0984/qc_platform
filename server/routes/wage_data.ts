// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for wage data: a file load or feed, one typed amount, the rows and comparison for a case, and recent load batches with their reject reports.
 * @module routes/wage_data
 * @see X-6.4
 * @remarks
 * Data handled: case numbers, employer names, months and wage amounts; passed to `WageDataService`, which does the checks. No sealing or redaction here.
 * Access: enforced in `WageDataService` (wage:load for a file, intake:wage for a service feed, doc:verify for one typed amount, case visibility to read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { WageDataService } from "../domain/wage_data.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Wage data load, feed, entry and comparison. */
export function registerWageDataRoutes(
  app: FastifyInstance,
  d: {
    svc: WageDataService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = d.principalOf;
  app.post("/api/wage-data/load", { bodyLimit: 5_000_000 }, async (req) =>
    d.svc.load(await P(req), req.body),
  );
  app.get("/api/wage-data/batches", async (req) => d.svc.batches(await P(req)));
  app.get("/api/cases/:id/wage-data", async (req) =>
    d.svc.forCase(await P(req), id(req)),
  );
  app.post("/api/cases/:id/wage-data", async (req) => {
    await d.svc.addOne(await P(req), id(req), req.body);
    return { ok: true };
  });
}
