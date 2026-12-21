// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP route for the independent QA contractor's read-only view of configuration, rule editions, test results and change history.
 * @module routes/assurance
 * @remarks
 * Data handled: configuration, rule records, test and release records; no case data. Protection: none.
 * Access: enforced in `AssuranceService` (assurance:read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { AssuranceService } from "../domain/assurance.js";

/** Read one section of the QA contractor view: configuration, rules, tests or changes. */
export function registerAssuranceRoutes(
  app: FastifyInstance,
  d: {
    svc: AssuranceService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/assurance/:section", async (req) =>
    d.svc.read(
      await d.principalOf(req),
      (req.params as { section: string }).section,
    ),
  );
}
