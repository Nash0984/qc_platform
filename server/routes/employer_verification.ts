// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for consent-based employer or payroll verification on a case.
 * @module routes/employer_verification
 * @see X-6.3
 * @remarks
 * Data handled: consent details, employer names and amounts for a case id; passed to `EmployerVerificationService`, which does the checks. No sealing or redaction here.
 * Access: enforced in `EmployerVerificationService` (case visibility to read, doc:verify to record), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { EmployerVerificationService } from "../domain/employer_verification.js";

const par = (req: FastifyRequest) => req.params as { id: string; rid?: string };

/** Consents, drafted request letters, the request log and the answers. */
export function registerEmployerVerificationRoutes(
  app: FastifyInstance,
  d: {
    svc: EmployerVerificationService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = d.principalOf;
  app.get("/api/cases/:id/employer-verification", async (req) =>
    d.svc.forCase(await P(req), par(req).id),
  );
  app.post("/api/cases/:id/employer-verification/consents", async (req) =>
    d.svc.recordConsent(await P(req), par(req).id, req.body),
  );
  app.post(
    "/api/cases/:id/employer-verification/consents/:rid/withdraw",
    async (req) => {
      await d.svc.withdrawConsent(
        await P(req),
        par(req).id,
        par(req).rid ?? "",
        req.body,
      );
      return { ok: true };
    },
  );
  app.post("/api/cases/:id/employer-verification/draft", async (req) =>
    d.svc.draftLetter(await P(req), par(req).id, req.body),
  );
  app.post("/api/cases/:id/employer-verification/requests", async (req) =>
    d.svc.logRequest(await P(req), par(req).id, req.body),
  );
  app.post(
    "/api/cases/:id/employer-verification/requests/:rid/response",
    async (req) => {
      await d.svc.recordResponse(
        await P(req),
        par(req).id,
        par(req).rid ?? "",
        req.body,
      );
      return { ok: true };
    },
  );
}
