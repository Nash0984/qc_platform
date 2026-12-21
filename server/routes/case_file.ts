// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP route that returns a case's printable case file as a PDF.
 * @module routes/case_file
 * @see DB-10
 * @remarks
 * Data handled: the PDF holds the household head's name and address, findings, contacts and document titles; it is sent to the caller and not stored.
 * Access: enforced in `CaseFileService` through the case and document services' own checks, not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { CaseFileService } from "../domain/case_file.js";

/** Print a case file. */
export function registerCaseFileRoutes(
  app: FastifyInstance,
  d: {
    svc: CaseFileService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/cases/:id/file.pdf", async (req, reply) => {
    const f = await d.svc.pdf(
      await d.principalOf(req),
      (req.params as { id: string }).id,
    );
    return reply
      .header("content-type", "application/pdf")
      .header("content-disposition", `attachment; filename="${f.fileName}"`)
      .header("cache-control", "no-store")
      .send(f.bytes);
  });
}
