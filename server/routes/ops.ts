// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for operating-requirement records: agreed and provisional targets, scan and test evidence, security incidents, releases and rollbacks, and a scan for production identifiers.
 * @module routes/ops
 * @remarks
 * Data handled: Operational records only. The identifier scan reports where production-style identifiers appear in a non-production database; this file does no sealing or redaction.
 * Access: enforced in `OpsService` (ops:read, ops:manage, ops:release); the identifier scan requires the same permission as reading status.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import {
  type OpsService,
  scanForProductionIdentifiers,
} from "../domain/ops.js";
import {
  renderReviewMarkdown,
  type SecurityReviewService,
} from "../domain/security_review.js";
import type { Db } from "../db/client.js";
import type { AgencyConfig } from "../config.js";

/** Operating-requirement records: agreed targets, scan and test evidence, drills, releases and rollbacks. */
export function registerOpsRoutes(
  app: FastifyInstance,
  d: {
    svc: OpsService;
    review: SecurityReviewService;
    db: Db;
    cfg: AgencyConfig;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  // S-19: the evidence package for the State's biennial security review (7 CFR 277.18(m)). JSON by default; ?format=md for a document.
  app.get("/api/ops/security-review", async (req, reply) => {
    const r = await d.review.build(await d.principalOf(req));
    if ((req.query as { format?: string }).format === "md")
      return reply
        .header("content-type", "text/markdown; charset=utf-8")
        .header(
          "content-disposition",
          'attachment; filename="security-review-evidence.md"',
        )
        .send(renderReviewMarkdown(r));
    return r;
  });
  app.get("/api/ops/status", async (req) =>
    d.svc.status(await d.principalOf(req)),
  );
  app.get("/api/ops/targets", async (req) =>
    d.svc.targets(await d.principalOf(req)),
  );
  app.post("/api/ops/targets", async (req) =>
    d.svc.setTarget(await d.principalOf(req), req.body),
  );
  app.post("/api/ops/evidence", async (req) =>
    d.svc.recordEvidence(await d.principalOf(req), req.body),
  );
  app.get("/api/ops/incidents", async (req) =>
    d.svc.incidents(await d.principalOf(req)),
  );
  app.post("/api/ops/incidents", async (req) =>
    d.svc.openIncident(await d.principalOf(req), req.body),
  );
  app.post("/api/ops/incidents/:id/updates", async (req) =>
    d.svc.updateIncident(
      await d.principalOf(req),
      (req.params as { id: string }).id,
      req.body,
    ),
  );
  app.get("/api/ops/releases", async (req) =>
    d.svc.releases(await d.principalOf(req)),
  );
  app.post("/api/ops/releases", async (req) =>
    d.svc.recordRelease(await d.principalOf(req), req.body),
  );
  app.get("/api/ops/identifier-scan", async (req) => {
    const p = await d.principalOf(req);
    await d.svc.status(p); // same permission as reading status
    return scanForProductionIdentifiers(d.db, d.cfg);
  });
}
