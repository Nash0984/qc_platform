// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Benefits mailroom transfer, staff queue and case handoff routes.
 * @module routes/mailroom
 * @remarks Data handled: agency scans, receipt provenance and staff actions.
 * Access: all routes use the application identity and MailroomService checks.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { MailroomService } from "../domain/mailroom/service.js";
import * as form from "../domain/mailroom/manifest.js";

const id = (req: FastifyRequest) =>
  z
    .string()
    .uuid()
    .parse((req.params as { id: string }).id);
const file = (req: FastifyRequest) => (req.params as { name: string }).name;
export function registerMailroomRoutes(
  app: FastifyInstance,
  svc: MailroomService,
  who: (r: FastifyRequest) => Promise<Principal>,
  uploadLimit: number,
) {
  app.post(
    "/api/mailroom/batches",
    {
      bodyLimit: 1024 * 1024,
      config: { openapiBody: form.manifest },
      schema: {
        summary: "Register the authorized delivery manifest",
      },
    },
    async (r) => svc.receive(await who(r), r.body),
  );
  app.get(
    "/api/mailroom/batches/:id",
    {
      schema: {
        summary: "Read the internal intake acknowledgment",
      },
    },
    async (r) => svc.status(await who(r), id(r)),
  );
  app.put(
    "/api/mailroom/batches/:id/scans/:name",
    {
      bodyLimit: uploadLimit,
      config: { openapiBody: form.scan },
      schema: {
        summary: "Transfer one PDF original in a registered delivery",
      },
    },
    async (r) => svc.receiveFile(await who(r), id(r), file(r), r.body),
  );
  app.get("/api/mailroom/batches/:id/scans/:name", async (r, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return svc.original(await who(r), id(r), file(r));
  });
  app.get("/api/mailroom/work", async (r) => {
    const query = z
      .object({
        mode: z.enum(["open", "resolved"]).default("open"),
        filter: z.enum(["all", "urgent", "uncertain"]).default("all"),
        destination: z
          .enum(["all", "priority", "matching", "general", "escalation"])
          .default("all"),
        offset: z.coerce.number().int().min(0).max(1000000).default(0),
      })
      .strict()
      .parse(r.query);
    return svc.list(
      await who(r),
      query.mode,
      query.offset,
      query.filter,
      query.destination,
    );
  });
  app.get("/api/mailroom/work/:id", async (r) =>
    svc.detail(await who(r), id(r)),
  );
  app.post(
    "/api/mailroom/work/:id/read-scan",
    {
      config: { openapiBody: form.readScan },
      schema: {
        summary:
          "Read selected scan pages locally to suggest possible expedited review",
      },
    },
    async (r) => svc.readScan(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/pages", async (r) =>
    svc.correct(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/screen", async (r) =>
    svc.screen(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/match", async (r) =>
    svc.match(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/route", async (r) =>
    svc.route(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/handoff", async (r) =>
    svc.attach(await who(r), id(r), r.body),
  );
  app.post("/api/mailroom/work/:id/resolve", async (r) =>
    svc.resolve(await who(r), id(r), r.body),
  );
  app.post(
    "/api/mailroom/work/:id/filing-reassignment",
    { config: { openapiBody: form.filingReassignment } },
    async (r) => svc.correctFiling(await who(r), id(r), r.body, true),
  );
  app.get("/api/mailroom/work/:id/withdrawn-scan", async (r, reply) => {
    reply.header("Cache-Control", "private, no-store");
    return svc.withdrawnScan(await who(r), id(r));
  });
  app.post(
    "/api/mailroom/work/:id/close-disposed-filing",
    { config: { openapiBody: form.filingWithdrawal } },
    async (r) => svc.correctFiling(await who(r), id(r), r.body, false),
  );
  app.get("/api/mailroom/settings", async (r) =>
    svc.queueSettings(await who(r)),
  );
  app.get("/api/mailroom/settings/history", async (r) =>
    svc.settingsHistory(await who(r)),
  );
  app.put("/api/mailroom/settings", async (r) =>
    svc.configure(await who(r), r.body),
  );
  app.get("/api/cases/:id/mailroom-evidence", async (r) =>
    svc.evidence(await who(r), (r.params as { id: string }).id),
  );
  app.get("/api/cases/:id/mailroom-filing-notices", async (r) =>
    svc.filingNotices(await who(r), (r.params as { id: string }).id),
  );
  app.post(
    "/api/cases/:id/mailroom-evidence/:documentId/withdraw",
    { config: { openapiBody: form.filingWithdrawal } },
    async (r) => {
      const p = await who(r);
      const params = r.params as { id: string; documentId: string };
      return svc.withdraw(
        p,
        params.id,
        z.uuid().parse(params.documentId),
        r.body,
      );
    },
  );
}
