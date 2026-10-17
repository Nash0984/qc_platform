// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the living policy manual: split profiles, books, the book view, search, edition comparison, page flags, and the tests and screens linked to a section.
 * @module routes/manual
 * @see X-19.1; X-19.2; X-19.4
 * @remarks
 * Data handled: public policy text and staff notes; a flag may carry a case id; passed to `ManualService`. Nothing is sealed or redacted here.
 * Access: enforced in `ManualService` (case:read:assigned, config:read, param:propose, and the HG-7 gate for deciding a flag), not here.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { ManualService } from "../domain/manual.js";

const id = (req: FastifyRequest) => (req.params as { id: string }).id;

/** The living policy manual: any policy document read as a book, with its rules beside the text. */
export function registerManualRoutes(
  app: FastifyInstance,
  d: {
    svc: ManualService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const P = (req: FastifyRequest) => d.principalOf(req);
  app.get("/api/manual/profiles", async (req) => d.svc.profiles(await P(req)));
  app.put("/api/manual/profiles", async (req) =>
    d.svc.saveProfile(
      await P(req),
      z
        .object({
          id: z.string().max(80).optional(),
          name: z.string(),
          profile: z.unknown(),
        })
        .parse(req.body),
    ),
  );
  app.get("/api/manual/books", async (req) => d.svc.books(await P(req)));
  app.post("/api/manual/books", async (req) =>
    d.svc.loadBook(await P(req), req.body),
  );
  app.get("/api/manual/books/:id", async (req) =>
    d.svc.book(await P(req), id(req)),
  );
  app.get("/api/manual/search", async (req) => {
    const q = z.object({ q: z.string().min(2).max(500) }).parse(req.query);
    return d.svc.search(await P(req), q.q);
  });
  app.post("/api/manual/compare", async (req) => {
    const b = z
      .object({
        oldId: z.string().max(80),
        newId: z.string().max(80),
        raise: z.boolean().optional(),
      })
      .parse(req.body);
    return d.svc.compare(await P(req), b.oldId, b.newId, b.raise);
  });
  app.post("/api/manual/links", async (req) =>
    d.svc.addLink(await P(req), req.body),
  );
  app.post("/api/manual/links/import", async (req) =>
    d.svc.importLinks(await P(req), req.body),
  );
  app.delete("/api/manual/links/:id", async (req) => {
    await d.svc.removeLink(await P(req), id(req));
    return { ok: true };
  });
  app.get("/api/manual/flags", async (req) =>
    d.svc.flags(
      await P(req),
      z
        .object({
          status: z.enum(["open", "accepted", "dismissed"]).optional(),
        })
        .parse(req.query).status,
    ),
  );
  app.post("/api/manual/flags", async (req) =>
    d.svc.flag(await P(req), req.body),
  );
  app.post("/api/manual/flags/:id/decide", async (req) =>
    d.svc.decideFlag(
      await P(req),
      id(req),
      z.object({ accept: z.boolean(), note: z.string() }).parse(req.body),
    ),
  );
}
