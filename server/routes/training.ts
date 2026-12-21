// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the training library: modules and lessons, taking a module, assignments, error-trend link, badges, certificates with their refresher reminder, and desk aids and handouts generated from the rule store with the module flags they raise.
 * @see X-17.5; X-19.13
 * @module routes/training
 * @remarks
 * Data handled: Staff training progress and attempt answers; no client data. Protection: none.
 * Access: enforced in `TrainingService` (training:author, training:verify, training:manage, user:admin) and `DeskAidService` (training:author to create; any signed-in person to read), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { TrainingService } from "../domain/training.js";
import type { DeskAidService } from "../domain/desk_aids.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Training library, taking a module, assignments, error-trend link and badges. */
export function registerTrainingRoutes(
  app: FastifyInstance,
  d: {
    svc: TrainingService;
    deskAids: DeskAidService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  // X-19.13: desk aids and handouts, generated from the rule store each time they are read.
  const AidId = z.object({ id: z.string().max(80) });
  /** Checked inside the handler, after sign-in, so a caller who is not signed in gets "sign in required" and not a 400. */
  const DeskAidInput = z
    .object({
      title: z.string().max(200),
      kind: z.enum(["desk_aid", "handout"]).optional(),
      ruleIds: z.array(z.string().max(120)).max(40),
      moduleId: z.string().max(80).optional(),
    })
    .strict();
  app.get(
    "/api/training/desk-aids",
    {
      schema: {
        operationId: "training.deskAidList",
        summary: "List desk aids and handouts",
      },
    },
    async (req) => d.deskAids.list(await P(req)),
  );
  app.post(
    "/api/training/desk-aids",
    {
      schema: {
        operationId: "training.deskAidCreate",
        summary: "Make a desk aid or handout from rules in the rule store",
      },
    },
    async (req) =>
      d.deskAids.create(await P(req), DeskAidInput.parse(req.body)),
  );
  app.get(
    "/api/training/desk-aids/:id",
    {
      schema: {
        operationId: "training.deskAidGet",
        summary:
          "Generate a desk aid with rule editions, manual sections and its training module",
        params: AidId,
      },
    },
    async (req) => d.deskAids.get(await P(req), AidId.parse(req.params).id),
  );
  app.get(
    "/api/training/modules-to-review",
    {
      schema: {
        operationId: "training.moduleFlagList",
        summary:
          "List training modules flagged because a desk aid they use changed",
        querystring: z.object({ moduleId: z.string().max(80).optional() }),
      },
    },
    async (req) =>
      d.deskAids.flags(
        await P(req),
        z.object({ moduleId: z.string().max(80).optional() }).parse(req.query)
          .moduleId,
      ),
  );
  app.post(
    "/api/training/modules-to-review/:id/review",
    {
      schema: {
        operationId: "training.moduleFlagReview",
        summary: "Mark a training module flag reviewed",
        params: AidId,
      },
    },
    async (req) =>
      d.deskAids.reviewFlag(await P(req), AidId.parse(req.params).id),
  );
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
