// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for what QA finds: causes, errors and corrections, QA error rates, the accountability view, flag rules and the daily flagged list.
 * @module routes/qa_follow_up
 * @see X-2.3; X-2.4; X-2.5; X-2.6; X-2.7
 * @remarks
 * Data handled: staff references, finding elements and amounts, correction text, keyed case digests; passed to the QA services, which audit each action.
 * Access: enforced in the services (sample:manage; the worker or supervisor may log a correction), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { QaErrorService } from "../domain/qa_errors.js";
import type { QaReportService } from "../domain/qa_reports.js";
import type { QaFlagService } from "../domain/qa_flags.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** QA follow-up: errors, corrections, rates, accountability and flagged cases. */
export function registerQaFollowUpRoutes(
  app: FastifyInstance,
  d: {
    errors: QaErrorService;
    reports: QaReportService;
    flags: QaFlagService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
    /** Today in the agency's time zone. */
    today: () => string;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  const today = d.today;
  app.get("/api/qa/causes", async (req) =>
    d.errors.causes(
      await P(req),
      z.object({ all: z.string().optional() }).parse(req.query).all === "1",
    ),
  );
  app.post("/api/qa/causes", async (req) => {
    await d.errors.addCause(
      await P(req),
      z.object({ name: z.string() }).parse(req.body).name,
    );
    return { ok: true };
  });
  app.put("/api/qa/causes/:id", async (req) => {
    await d.errors.setCauseActive(
      await P(req),
      id(req),
      z.object({ active: z.boolean() }).parse(req.body).active,
    );
    return { ok: true };
  });
  app.get("/api/qa/reviews/:id/findings", async (req) =>
    d.errors.findings(await P(req), id(req)),
  );
  app.post("/api/qa/reviews/:id/errors", async (req) =>
    d.errors.record(await P(req), id(req), req.body),
  );
  app.get("/api/qa/errors", async (req) =>
    d.errors.list(
      await P(req),
      z
        .object({ status: z.enum(["open", "corrected"]).optional() })
        .parse(req.query).status,
    ),
  );
  app.get("/api/qa/errors/mine", async (req) => d.errors.mine(await P(req)));
  app.post("/api/qa/errors/:id/correction", async (req) => {
    await d.errors.correct(
      await P(req),
      id(req),
      z.object({ text: z.string() }).parse(req.body).text,
    );
    return { ok: true };
  });
  app.get("/api/qa/accountability", async (req) =>
    d.errors.accountability(await P(req), today()),
  );
  app.get("/api/qa/report", async (req) =>
    d.reports.report(await P(req), req.query),
  );
  app.get("/api/qa/flag-rules", async (req) => d.flags.rules(await P(req)));
  app.post("/api/qa/flag-rules", async (req) => {
    await d.flags.addRule(await P(req), req.body);
    return { ok: true };
  });
  app.put("/api/qa/flag-rules/:id", async (req) => {
    await d.flags.setRuleEnabled(
      await P(req),
      id(req),
      z.object({ enabled: z.boolean() }).parse(req.body).enabled,
    );
    return { ok: true };
  });
  app.get("/api/qa/flag-lists", async (req) => d.flags.lists(await P(req)));
  app.post("/api/qa/flag-lists", async (req) =>
    d.flags.generateAs(await P(req), today()),
  );
  app.get("/api/qa/flag-lists/:id", async (req) =>
    d.flags.list(await P(req), id(req)),
  );
}
