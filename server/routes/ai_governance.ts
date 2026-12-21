// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Narrow HTTP routes for agency AI inventory, assessment, review, decisions, and monitoring records.
 * @module routes/ai_governance
 * @remarks
 * Data handled: agency governance metadata, assessment evidence references, human decisions, feedback, and monitoring events; no case records or credentials.
 * Access: ai_governance:read, ai_governance:manage, ai_governance:review, ai_governance:decide, and ai_governance:feedback; domain services enforce agency ownership.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import {
  AiGovernanceAssessmentSchema,
  AiGovernanceDeterminationSchema,
  AiGovernanceEventSchema,
  AiGovernanceEventUpdateSchema,
  AiGovernanceIndependentReviewSchema,
  AiGovernanceScheduleSchema,
  AiGovernanceUseCaseSchema,
  AiGovernanceUseCaseUpdateSchema,
  type AiGovernanceService,
} from "../domain/ai_governance.js";

const idParams = z.object({ id: z.string().trim().min(1).max(100) });
const eventParams = idParams.extend({
  eventId: z.string().trim().min(1).max(100),
});
const idFrom = (req: FastifyRequest) => idParams.parse(req.params).id;

export function registerAiGovernanceRoutes(
  app: FastifyInstance,
  d: {
    svc: AiGovernanceService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/ai-governance", { schema: { tags: ["admin"] } }, async (req) =>
    d.svc.list(await d.principalOf(req)),
  );
  app.post(
    "/api/ai-governance",
    { schema: { tags: ["admin"], body: AiGovernanceUseCaseSchema } },
    async (req) => d.svc.create(await d.principalOf(req), req.body),
  );
  app.get(
    "/api/ai-governance/action-queue",
    { schema: { tags: ["admin"] } },
    async (req) => d.svc.actionQueue(await d.principalOf(req)),
  );
  app.get(
    "/api/ai-governance/:id",
    { schema: { tags: ["admin"], params: idParams } },
    async (req) => d.svc.detail(await d.principalOf(req), idFrom(req)),
  );
  app.put(
    "/api/ai-governance/:id",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceUseCaseUpdateSchema,
      },
    },
    async (req) =>
      d.svc.update(await d.principalOf(req), idFrom(req), req.body),
  );
  app.post(
    "/api/ai-governance/:id/assessments",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceAssessmentSchema,
      },
    },
    async (req) =>
      d.svc.createAssessment(await d.principalOf(req), idFrom(req), req.body),
  );
  app.post(
    "/api/ai-governance/:id/determinations",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceDeterminationSchema,
      },
    },
    async (req) =>
      d.svc.recordDetermination(
        await d.principalOf(req),
        idFrom(req),
        req.body,
      ),
  );
  app.post(
    "/api/ai-governance/:id/independent-reviews",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceIndependentReviewSchema,
      },
    },
    async (req) =>
      d.svc.recordIndependentReview(
        await d.principalOf(req),
        idFrom(req),
        req.body,
      ),
  );
  app.post(
    "/api/ai-governance/:id/monitoring-schedules",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceScheduleSchema,
      },
    },
    async (req) =>
      d.svc.createSchedule(await d.principalOf(req), idFrom(req), req.body),
  );
  app.post(
    "/api/ai-governance/:id/events",
    {
      schema: {
        tags: ["admin"],
        params: idParams,
        body: AiGovernanceEventSchema,
      },
    },
    async (req) =>
      d.svc.recordEvent(await d.principalOf(req), idFrom(req), req.body),
  );
  app.post(
    "/api/ai-governance/:id/events/:eventId/updates",
    {
      schema: {
        tags: ["admin"],
        params: eventParams,
        body: AiGovernanceEventUpdateSchema,
      },
    },
    async (req) =>
      d.svc.updateEvent(
        await d.principalOf(req),
        idFrom(req),
        eventParams.parse(req.params).eventId,
        req.body,
      ),
  );
}
