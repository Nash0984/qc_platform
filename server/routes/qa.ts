// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for pre-sample QA: the number of reviews per worker, the uploaded list, the monthly draw, the drawn reviews, and starting a review.
 * @module routes/qa
 * @see X-2.1; X-2.2
 * @remarks
 * Data handled: case numbers in an uploaded list; passed to `QaSamplingService`, which stores them and audits each action.
 * Access: enforced in `QaSamplingService` (sample:manage, people only), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { QaSamplingService } from "../domain/qa_sampling.js";
import type { QaReviewService } from "../domain/qa_reviews.js";

/** Pre-sample QA: reviews of cases that were not drawn for the QC sample. */
export function registerQaRoutes(
  app: FastifyInstance,
  d: {
    svc: QaSamplingService;
    reviewsSvc: QaReviewService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/qa/settings", async (req) => d.svc.settings(await P(req)));
  app.put("/api/qa/settings", async (req) => {
    await d.svc.setCount(
      await P(req),
      z.object({ perWorkerCount: z.number() }).parse(req.body).perWorkerCount,
    );
    return { ok: true };
  });
  app.post("/api/qa/pool", async (req) =>
    d.svc.loadPool(await P(req), req.body),
  );
  app.post("/api/qa/draws", async (req) => d.svc.draw(await P(req), req.body));
  app.get("/api/qa/draws", async (req) => d.svc.draws(await P(req)));
  app.post("/api/qa/reviews/:id/start", async (req) =>
    d.reviewsSvc.start(
      await P(req),
      (req.params as { id: string }).id,
      req.body,
    ),
  );
  app.get("/api/qa/reviews", async (req) =>
    d.svc.reviews(
      await P(req),
      z.object({ period: z.string() }).parse(req.query).period,
    ),
  );
}
