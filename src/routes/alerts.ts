// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for alert rules (administrator) and a person's own alert inbox: acknowledge, snooze, escalate and delivery preference.
 * @module routes/alerts
 * @see DE-3.1 to DE-3.5 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: Alert text tied to case references; no names, SSN, DOB, addresses or income are handled in the route. Protection: none beyond the service.
 * Access: enforced in `AlertService` (alert:own, alert:manager, alert:admin), not here; each route hands the principal over.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { AlertService } from "../domain/alerts.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Alert rules (administrator) and a person's own alerts. */
export function registerAlertRoutes(
  app: FastifyInstance,
  d: {
    svc: AlertService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.get("/api/alert-rules", async (req) =>
    d.svc.listRules(await d.principalOf(req)),
  );
  app.post("/api/alert-rules", async (req) =>
    d.svc.createRule(await d.principalOf(req), req.body),
  );
  app.post("/api/alert-rules/defaults", async (req) =>
    d.svc.installDefaults(await d.principalOf(req)),
  );
  app.patch("/api/alert-rules/:id", async (req) => {
    const b = z
      .object({
        enabled: z.boolean().optional(),
        threshold: z.number().int().min(0).max(400).nullable().optional(),
        escalateAfterHours: z
          .number()
          .int()
          .min(1)
          .max(720)
          .nullable()
          .optional(),
        draftsPlan: z.boolean().optional(),
      })
      .strict()
      .parse(req.body);
    await d.svc.setRule(await d.principalOf(req), id(req), b);
    return { ok: true };
  });
  app.get("/api/alerts", async (req) => d.svc.inbox(await d.principalOf(req)));
  app.post("/api/alerts/:id/acknowledge", async (req) => {
    await d.svc.acknowledge(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/alerts/:id/snooze", async (req) => {
    await d.svc.snooze(
      await d.principalOf(req),
      id(req),
      z.object({ hours: z.number() }).parse(req.body).hours,
    );
    return { ok: true };
  });
  app.post("/api/alerts/:id/escalate", async (req) => {
    await d.svc.escalate(
      await d.principalOf(req),
      id(req),
      z.object({ note: z.string().max(300) }).parse(req.body).note,
    );
    return { ok: true };
  });
  app.put("/api/alert-preferences", async (req) => {
    await d.svc.setPreference(
      await d.principalOf(req),
      z
        .object({
          mode: z.enum(["individual", "digest"]),
          emailEnabled: z.boolean(),
        })
        .parse(req.body),
    );
    return { ok: true };
  });
}
