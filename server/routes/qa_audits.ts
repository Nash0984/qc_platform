// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for post-QA audits and reviewer feedback: audit shares, the monthly draw, assigning an auditor, recording a result, and feedback with its report.
 * @module routes/qa_audits
 * @see X-14.2; X-14.3
 * @remarks
 * Data handled: review numbers, offices, reviewer and auditor ids, scores and result text; passed to the audit service, which audits each action.
 * Access: enforced in the service (sample:manage, or audit:work:assigned for the auditor's own audits), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { QaAuditService } from "../domain/qa_audits.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Post-QA audits and reviewer feedback. */
export function registerQaAuditRoutes(
  app: FastifyInstance,
  d: {
    audits: QaAuditService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/qa/audit-settings", async (req) =>
    d.audits.settings(await P(req)),
  );
  app.put("/api/qa/audit-settings", async (req) => {
    const b = z
      .object({ auditorType: z.string(), percent: z.number() })
      .parse(req.body);
    await d.audits.setPercent(await P(req), b.auditorType, b.percent);
    return { ok: true };
  });
  app.get("/api/qa/auditors", async (req) => d.audits.auditors(await P(req)));
  app.post("/api/qa/audits/draw", async (req) =>
    d.audits.draw(
      await P(req),
      z.object({ period: z.string() }).parse(req.body).period,
    ),
  );
  app.get("/api/qa/audits", async (req) =>
    d.audits.list(
      await P(req),
      z.object({ period: z.string().optional() }).parse(req.query).period,
    ),
  );
  app.put("/api/qa/audits/:id/auditor", async (req) => {
    await d.audits.assign(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/qa/audits/:id/result", async (req) => {
    await d.audits.record(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/qa/feedback", async (req) => {
    await d.audits.addFeedback(await P(req), req.body);
    return { ok: true };
  });
  app.get("/api/qa/feedback/report", async (req) =>
    d.audits.feedbackReport(await P(req), req.query),
  );
}
