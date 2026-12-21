// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for fair hearings and notice clocks: notices, hearing requests, scheduling, continuances, interpreter requests, decisions, and the day counts the State sets.
 * @module routes/hearings
 * @see 7 CFR 273.15
 * @remarks
 * Data handled: Ids, dates and decision text are passed to `HearingService` and `NoticeClockService`; this file does no sealing or redaction.
 * Access: enforced in the services (hearing:manage, hearing:decide, hearing:configure), not here; the benefit-cut guard needs hearing:manage or hearing:decide.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { HearingService } from "../domain/hearings.js";
import type { NoticeClockService } from "../domain/notice_clocks.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;
const body = (req: FastifyRequest) =>
  req.body as Partial<
    Record<
      "note" | "reason" | "recordRef" | "decidedOn" | "on" | "askedBy",
      string
    >
  >;

/** Hearings, notices and notice settings. */
export function registerHearingRoutes(
  app: FastifyInstance,
  d: {
    svc: HearingService;
    clocks: NoticeClockService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/notice-settings", async (req) => d.clocks.view(await P(req)));
  app.put("/api/notice-settings", async (req) => {
    await d.clocks.set(await P(req), req.body);
    return { ok: true };
  });
  app.get("/api/notices", async (req) => d.svc.notices(await P(req)));
  app.post("/api/notices", async (req) =>
    d.svc.recordNotice(await P(req), req.body),
  );
  app.get("/api/hearings", async (req) => d.svc.list(await P(req)));
  app.post("/api/hearings", async (req) =>
    d.svc.request(await P(req), req.body),
  );
  app.get("/api/hearings/guard/:id", async (req) =>
    d.svc.reductionBlocked(await P(req), id(req)),
  );
  app.post("/api/hearings/:id/opt-out", async (req) => {
    await d.svc.optOutAidPending(await P(req), id(req), body(req).note);
    return { ok: true };
  });
  app.post("/api/hearings/:id/schedule", async (req) => {
    await d.svc.schedule(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/hearings/:id/continuances", async (req) =>
    d.svc.requestContinuance(
      await P(req),
      id(req),
      body(req).reason,
      body(req).askedBy,
    ),
  );
  app.post("/api/hearing-continuances/:id/decide", async (req) => {
    await d.svc.decideContinuance(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/hearings/:id/interpreter", async (req) =>
    d.svc.requestInterpreter(await P(req), id(req), req.body),
  );
  app.post("/api/hearings/:id/held", async (req) => {
    await d.svc.markHeld(await P(req), id(req), body(req).recordRef);
    return { ok: true };
  });
  app.post("/api/hearings/:id/decision", async (req) => {
    await d.svc.draftDecision(await P(req), id(req), req.body);
    return { ok: true };
  });
  app.post("/api/hearings/:id/decision/approve", async (req) =>
    d.svc.approveDecision(await P(req), id(req), body(req)?.decidedOn),
  );
  app.post("/api/hearings/:id/compliance", async (req) => {
    await d.svc.recordCompliance(await P(req), id(req), body(req)?.on);
    return { ok: true };
  });
  app.post("/api/hearings/:id/withdraw", async (req) => {
    await d.svc.withdraw(await P(req), id(req));
    return { ok: true };
  });
}
