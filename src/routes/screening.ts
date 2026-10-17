// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for document screening: run a check, list a case's flags, confirm or dismiss a flag, and record or read a measurement against a State-labelled sample.
 * @module routes/screening
 * @see X-5.1; X-5.2; X-5.4
 * @remarks
 * Data handled: flag codes, reasons and decisions; a labelled sample may hold real documents (up to about 14 MB in all) and is passed to the screening service, which keeps only names, hashes and results.
 * Access: enforced in the service (case visibility, doc:verify, doc:requirements:approve), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { DocumentScreeningService } from "../domain/documents/screening.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Document screening and its measurement. */
export function registerScreeningRoutes(
  app: FastifyInstance,
  d: {
    svc: DocumentScreeningService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = d.principalOf;
  app.post("/api/documents/:id/screen", async (req) =>
    d.svc.run(await P(req), id(req), req.body),
  );
  app.get("/api/cases/:id/document-flags", async (req) =>
    d.svc.forCase(await P(req), id(req)),
  );
  app.post("/api/document-flags/:id/decision", async (req) => {
    await d.svc.decide(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post(
    "/api/document-screening/measurements",
    { bodyLimit: 14_000_000 },
    async (req) => d.svc.measure(await P(req), req.body),
  );
  app.get("/api/document-screening/measurements", async (req) =>
    d.svc.measurements(await P(req)),
  );
}
