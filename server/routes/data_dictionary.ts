// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes to read the State's data dictionary of case identifiers and to set an entry.
 * @module routes/data_dictionary
 * @remarks
 * Data handled: identifier formats and State field names; no case data. Protection: none.
 * Access: enforced in `DataDictionaryService` (param:propose, config:read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { DataDictionaryService } from "../domain/data_dictionary.js";

/** Data dictionary: read the entries and set one. */
export function registerDataDictionaryRoutes(
  app: FastifyInstance,
  d: {
    svc: DataDictionaryService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/data-dictionary", async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  app.put("/api/data-dictionary", async (req) => {
    await d.svc.set(await d.principalOf(req), req.body);
    return { ok: true };
  });
}
