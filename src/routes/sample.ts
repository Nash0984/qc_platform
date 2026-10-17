// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for sampling: sample frames, the drawn sample list, sampling plans, and the weighted payment error rate.
 * @module routes/sample
 * @remarks
 * Data handled: Sample lists carry case numbers and months drawn from the state's caseload (list upload up to about 4 MB), passed to `SampleService`. Nothing is sealed or redacted here.
 * Access: enforced in `SampleService` (sample:manage), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { SampleService } from "../domain/sampleService.js";

const FY = z.object({
  fy: z.coerce.number().int().min(2000).max(2100),
  caseType: z.enum(["Active", "Negative"]).optional(),
});

/** Sampling: frames, plans, the drawn list, and the weighted payment error rate. */
export function registerSampleRoutes(
  app: FastifyInstance,
  d: {
    svc: SampleService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.put("/api/sample/frames", async (req) => {
    await d.svc.setFrame(await d.principalOf(req), req.body);
    return { ok: true };
  });
  app.post("/api/sample/list", { bodyLimit: 4_000_000 }, async (req) =>
    d.svc.loadList(await d.principalOf(req), req.body),
  );
  app.put("/api/sample/plan", async (req) =>
    d.svc.setPlan(await d.principalOf(req), req.body),
  );
  app.get("/api/sample/plan", async (req) => {
    const q = FY.parse(req.query);
    return d.svc.plan(await d.principalOf(req), q.fy, q.caseType);
  });
  app.get("/api/payment-error-rate", async (req) =>
    d.svc.paymentErrorRate(await d.principalOf(req), FY.parse(req.query).fy),
  );
}
