// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for reviewer reports: activity and monthly figures (JSON or CSV), and error types by reviewer for the reviewer's own supervisor only.
 * @module routes/reports
 * @see DO-4 (named in this file); DO-4.2 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Reviewer names and counts of reviews and errors; no client data. Protection: none beyond the scope limits in the service.
 * Access: enforced in `ReviewerReportService` (coaching:read:unit, coaching:read:state, coaching:errors:unit), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import { ReviewerReportService } from "../domain/reviewer_reports.js";

const Per = z.object({ from: z.string(), to: z.string() });

/** DO-4: reviewer reports. Activity and monthly figures for supervisors and the director; error types by reviewer for the reviewer's own supervisor only. */
export function registerReportRoutes(
  app: FastifyInstance,
  d: {
    svc: ReviewerReportService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/reports/reviewers", async (req) => {
    const q = Per.parse(req.query);
    return d.svc.activity(await d.principalOf(req), q.from, q.to);
  });
  app.get("/api/reports/monthly", async (req, reply) => {
    const q = Per.extend({
      format: z.enum(["json", "csv"]).default("json"),
    }).parse(req.query);
    const r = await d.svc.monthly(await d.principalOf(req), q.from, q.to);
    if (q.format === "csv") {
      reply
        .header("content-type", "text/csv; charset=utf-8")
        .header(
          "content-disposition",
          'attachment; filename="monthly-review-report.csv"',
        );
      return ReviewerReportService.monthlyCsv(r);
    }
    return r;
  });
  app.get("/api/reports/error-types", async (req) => {
    const q = Per.parse(req.query);
    return d.svc.errorTypes(await d.principalOf(req), q.from, q.to);
  });
}
