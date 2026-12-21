// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for reviewer grades, assignment workload, and the access-review report.
 * @module routes/staff
 * @see DE-1.2, DE-1.4 and DE-8.3 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Staff names, grades and role lists; no client data. Protection: none.
 * Access: enforced in `StaffService` (user:admin, case:assign, case:read:state, audit:read), not here; the grade list needs no permission.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { StaffService } from "../domain/staff.js";

/** Reviewer grades, assignment workload and the access-review report. */
export function registerStaffRoutes(
  app: FastifyInstance,
  d: {
    svc: StaffService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/grades", async () => d.svc.grades());
  app.put("/api/users/:id/grade", async (req) => {
    await d.svc.setGrade(
      await d.principalOf(req),
      (req.params as { id: string }).id,
      z.object({ grade: z.string().max(40).nullable() }).parse(req.body).grade,
    );
    return { ok: true };
  });
  app.get("/api/workload", async (req) =>
    d.svc.workload(
      await d.principalOf(req),
      z.object({ grade: z.string().max(40).optional() }).parse(req.query).grade,
    ),
  );
  app.get("/api/reports/access", async (req) =>
    d.svc.accessReport(await d.principalOf(req)),
  );
}
