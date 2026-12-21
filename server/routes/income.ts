// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for income verification review: a case's income lines and their flags, adding a line, reading lines from the extract, recording a verification, and the State's income settings.
 * @module routes/income
 * @see X-6.1; X-6.2
 * @remarks
 * Data handled: income labels and amounts, verification method, date and notes; passed to the income service, which audits each action.
 * Access: enforced in the service (case visibility, doc:verify, doc:requirements:approve), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { IncomeService } from "../domain/income.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;
const lineId = (req: FastifyRequest) =>
  (req.params as { lineId: string }).lineId;

/** Income lines, verifications and the State's income settings. */
export function registerIncomeRoutes(
  app: FastifyInstance,
  d: {
    svc: IncomeService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = d.principalOf;
  app.get("/api/cases/:id/income", async (req) =>
    d.svc.list(
      await P(req),
      id(req),
      z.object({ rulesInForceOn: z.string().optional() }).parse(req.query)
        .rulesInForceOn,
    ),
  );
  app.post("/api/cases/:id/income", async (req) =>
    d.svc.add(await P(req), id(req), req.body),
  );
  app.post("/api/cases/:id/income/import", async (req) =>
    d.svc.importFromExtract(await P(req), id(req)),
  );
  app.post("/api/cases/:id/income/:lineId/verification", async (req) =>
    d.svc.verify(await P(req), id(req), lineId(req), req.body),
  );
  app.get("/api/income-settings", async (req) => d.svc.settings(await P(req)));
  app.put("/api/income-settings/restricted", async (req) => {
    await d.svc.setRestricted(await P(req), req.body);
    return { ok: true };
  });
  app.put("/api/income-settings", async (req) => {
    await d.svc.setSettings(await P(req), req.body);
    return { ok: true };
  });
}
