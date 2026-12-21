// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for language access: the State's languages, legal wording sections, the reading limit and word list, household language choices, interpreter requests and the language report.
 * @module routes/language_access
 * @see X-11.1, X-13.1, X-13.2
 * @remarks
 * Data handled: Language choices and interpreter requests are tied to case ids; this file passes ids and bodies to `LanguageAccessService` and does no sealing or redaction.
 * Access: enforced in `LanguageAccessService` (language:manage to change; letter, call or language permissions to view), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { LanguageAccessService } from "../domain/language_access.js";

const par = (req: FastifyRequest) =>
  req.params as { id: string; key?: string; kind?: string };

/** Language access: languages, legal wording, reading limit, word list, household language choices, interpreter requests and the report. */
export function registerLanguageAccessRoutes(
  app: FastifyInstance,
  d: {
    svc: LanguageAccessService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/language-access/languages", async (req) =>
    d.svc.list(await P(req)),
  );
  app.get("/api/language-access/library", async () => d.svc.library());
  app.put("/api/language-access/languages/:id", async (req) => {
    await d.svc.setLanguage(await P(req), par(req).id, req.body);
    return { ok: true };
  });
  app.get("/api/language-access/languages/:id/sections", async (req) =>
    d.svc.sections(await P(req), par(req).id),
  );
  app.put("/api/language-access/languages/:id/sections/:key", async (req) => {
    await d.svc.setSection(
      await P(req),
      par(req).id,
      par(req).key ?? "",
      req.body,
    );
    return { ok: true };
  });
  app.put("/api/language-access/reading-limit", async (req) => {
    await d.svc.setMaxGrade(
      await P(req),
      (req.body as { maxGrade?: unknown }).maxGrade,
    );
    return { ok: true };
  });
  app.get("/api/language-access/terms", async (req) =>
    d.svc.terms(await P(req)),
  );
  app.put("/api/language-access/terms/:id", async (req) => {
    await d.svc.setTerm(await P(req), par(req).id, req.body);
    return { ok: true };
  });
  app.get(
    "/api/language-access/cases/:id/preference",
    async (req) => (await d.svc.preference(await P(req), par(req).id)) ?? {},
  );
  app.put("/api/language-access/cases/:id/preference", async (req) => {
    await d.svc.setPreference(await P(req), par(req).id, req.body);
    return { ok: true };
  });
  app.get("/api/language-access/interpreter-requests", async (req) =>
    d.svc.requests(await P(req), (req.query as { status?: string }).status),
  );
  app.post("/api/language-access/interpreter-requests", async (req) =>
    d.svc.createRequest(await P(req), req.body),
  );
  app.post("/api/language-access/interpreter-requests/:id/book", async (req) =>
    d.svc.retryBooking(await P(req), par(req).id),
  );
  app.put(
    "/api/language-access/interpreter-requests/:id/status",
    async (req) => {
      await d.svc.setRequestStatus(
        await P(req),
        par(req).id,
        (req.body as { status?: unknown }).status,
      );
      return { ok: true };
    },
  );
  app.get("/api/language-access/interpreter-options", async (req) =>
    d.svc.options(await P(req)),
  );
  app.put("/api/language-access/interpreter-options/:kind/:id", async (req) => {
    await d.svc.setOption(
      await P(req),
      par(req).kind ?? "",
      par(req).id,
      req.body,
    );
    return { ok: true };
  });
  app.get("/api/language-access/report", async (req) =>
    d.svc.report(await P(req)),
  );
}
