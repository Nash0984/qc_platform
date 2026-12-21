// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP route that returns the signed-in reviewer's task list.
 * @see DB-9
 * @module routes/reviewer_tasks
 * @remarks
 * Data handled: household head name and review number, passed from `ReviewerTaskService`.
 * Access: enforced in `ReviewerTaskService`, not here.
 */
/**
 * HTTP route for the signed-in reviewer's task list.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { ReviewerTaskService } from "../domain/reviewer_tasks.js";

export function registerReviewerTaskRoutes(
  app: FastifyInstance,
  d: {
    svc: ReviewerTaskService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/my-tasks", async (req) => d.svc.mine(await d.principalOf(req)));
}
