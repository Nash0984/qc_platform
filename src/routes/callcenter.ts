// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the optional call-center module: phone-system call intake, a live screen-pop event stream for staff, and the callback queue.
 * @module routes/callcenter
 * @remarks
 * Data handled: Caller details from the phone system and callback requests pass through to `CallCenterService`; the service matches callers by keyed hash and masks names in the screen pop. Nothing is sealed or redacted in this file.
 * Access: enforced in `CallCenterService` (call:handle; intake:call for inbound calls), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { CallCenterService } from "../domain/callcenter.js";
import type { Hub } from "./hub.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** Optional call-center module: phone-system intake, live screen pop, callback queue. */
export function registerCallCenterRoutes(
  app: FastifyInstance,
  d: {
    svc: CallCenterService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
    openStream: Hub["openStream"];
  },
): void {
  app.get("/api/calls/menu", async () => d.svc.menu());
  app.post("/api/calls/inbound", async (req) =>
    d.svc.inbound(await d.principalOf(req), req.body),
  );
  app.get("/api/calls/stream", async (req, reply) => {
    const p = await d.principalOf(req);
    await d.openStream(req, reply, (send) => d.svc.subscribe(p, send));
  });
  app.post("/api/calls/:id/answer", async (req) => {
    await d.svc.answer(
      await d.principalOf(req),
      id(req),
      z
        .object({ recording: z.enum(["given", "declined", "not_asked"]) })
        .parse(req.body).recording,
    );
    return { ok: true };
  });
  app.post("/api/calls/:id/complete", async (req) => {
    await d.svc.complete(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.get("/api/callbacks", async (req) =>
    d.svc.callbacks(await d.principalOf(req)),
  );
  app.post("/api/callbacks", async (req) =>
    d.svc.requestCallback(await d.principalOf(req), req.body),
  );
  app.post("/api/callbacks/:id/claim", async (req) => {
    await d.svc.claimCallback(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.post("/api/callbacks/:id/finish", async (req) => {
    await d.svc.finishCallback(
      await d.principalOf(req),
      id(req),
      z.object({ outcome: z.string() }).parse(req.body).outcome,
    );
    return { ok: true };
  });
}
