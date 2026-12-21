// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Emergency-access routes: whether the account is set up, provision the sealed account, request and approve use, and close it.
 * @module routes/break_glass
 * @remarks
 * Data handled: A sealed account password arrives once in a request body and goes straight to the service.
 * Access: permissions are checked in the break-glass service.
 */
import type { Hub } from "./hub.js";
import { z } from "zod";

export function registerBreakGlassRoutes(h: Hub): void {
  const { app, bg, principalOf } = h;
  app.get("/api/break-glass", async (req) => bg.list(await principalOf(req)));
  app.get("/api/break-glass/state", async (req) =>
    bg.state(await principalOf(req)),
  );
  app.post("/api/break-glass/provision", async (req) =>
    bg.provision(
      await principalOf(req),
      z.object({ password: z.string() }).parse(req.body).password,
    ),
  );
  app.post("/api/break-glass/requests", async (req) =>
    bg.request(
      await principalOf(req),
      z.object({ reason: z.string() }).parse(req.body).reason,
    ),
  );
  app.post(
    "/api/break-glass/requests/:id/approve",
    {
      schema: {
        body: z.object({ reason: z.string().optional() }).optional(),
      },
    },
    async (req) =>
      bg.approve(
        await principalOf(req),
        (req.params as { id: string }).id,
        (req.body as { reason?: unknown } | undefined)?.reason,
      ),
  );
  app.post("/api/break-glass/requests/:id/close", async (req) => {
    await bg.close(await principalOf(req), (req.params as { id: string }).id);
    return { ok: true };
  });
}
