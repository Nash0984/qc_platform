// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the training library: modules and lessons, taking a module, assignments, error-trend link, badges, and certificates with their refresher reminder.
 * @see X-17.5
 * @module routes/training
 * @remarks
 * Data handled: Staff training progress and attempt answers; no client data. Protection: none.
 * Access: enforced in `TrainingService` (training:author, training:verify, training:manage, user:admin), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { TrainingService } from "../domain/training.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Training library, taking a module, assignments, error-trend link and badges. */
export function registerTrainingRoutes(
  app: FastifyInstance,
  d: {
    svc: TrainingService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/training/modules", async (req) => {
    const qs = z
      .object({
        element: z.coerce.number().int().optional(),
        status: z.enum(["draft", "published", "retired"]).optional(),
      })
      .parse(req.query);
    return d.svc.list(await P(req), qs);
  });
  app.post("/api/training/modules", async (req) =>
    d.svc.createModule(await P(req), req.body),
  );
  app.get("/api/training/modules/:id", async (req) =>
    d.svc.get(await P(req), id(req)),
  );
  app.post("/api/training/modules/:id/lessons", async (req) => {
    await d.svc.addLesson(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/training/lessons/:id/verify", async (req) => {
    await d.svc.verifyLesson(
      await P(req),
      id(req),
      z.object({ note: z.string() }).parse(req.body).note,
    );
    return { ok: true };
  });
  app.post("/api/training/modules/:id/publish", async (req) => {
    await d.svc.publish(await P(req), id(req));
    return { ok: true };
  });
  app.post("/api/training/modules/:id/retire", async (req) => {
    await d.svc.retire(await P(req), id(req));
    return { ok: true };
  });
  app.post("/api/training/modules/:id/attempt", async (req) =>
    d.svc.attempt(
      await P(req),
      id(req),
      z
        .object({ answers: z.record(z.string(), z.array(z.number().int())) })
        .parse(req.body).answers,
    ),
  );
  app.post("/api/training/modules/:id/read", async (req) => {
    await d.svc.markRead(await P(req), id(req));
    return { ok: true };
  });
  app.post("/api/training/modules/:id/reset", async (req) => {
    await d.svc.resetAttempts(
      await P(req),
      id(req),
      z.object({ userId: z.string() }).parse(req.body).userId,
    );
    return { ok: true };
  });
  app.post("/api/training/modules/:id/push", async (req) =>
    d.svc.push(await P(req), id(req), req.body),
  );
  app.get("/api/training/modules/:id/push-log", async (req) =>
    d.svc.pushLog(await P(req), id(req)),
  );
  app.get("/api/training/mine", async (req) => d.svc.mine(await P(req)));
  app.get("/api/training/progress", async (req) =>
    d.svc.progress(await P(req)),
  );
  app.get("/api/training/error-trends", async (req) => {
    const b = z
      .object({ endMonth: z.string(), months: z.coerce.number() })
      .parse(req.query);
    return d.svc.errorTrends(await P(req), b.endMonth, b.months);
  });
  app.get("/api/training/certificates/mine", async (req) =>
    d.svc.myCertificates(await P(req)),
  );
  app.post("/api/training/certificates/refresher-sweep", async (req) =>
    d.svc.runRefresherSweep(await P(req)),
  );
  app.post("/api/training/badges", async (req) =>
    d.svc.createBadge(await P(req), req.body),
  );
  app.get("/api/training/badges/mine", async (req) =>
    d.svc.myBadges(await P(req)),
  );
}
