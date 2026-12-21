// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the security role's notices and the access reviews: list and acknowledge notices, list reviews, read one review's accounts, and keep or remove an account.
 * @module routes/account_watch
 * @see NIST SP 800-53 Rev. 5 AC-2(h), AC-2(j), AC-2(12); docs/ACCOUNT_MANAGEMENT.md
 * @remarks
 * Data handled: staff names, email addresses, roles, offices and dates of last use; notice text. No case data.
 * Access: access:notices to read (security manager, security auditor); access:review to acknowledge or decide (security manager). The service enforces both and refuses anything about the caller's own account.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { AccountWatch } from "../domain/account_watch.js";

export function registerAccountWatchRoutes(
  app: FastifyInstance,
  d: {
    watch: AccountWatch;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  const id = (req: FastifyRequest, k = "id") =>
    (req.params as Record<string, string>)[k];
  app.get("/api/security/notices", async (req) =>
    d.watch.notices(
      await d.principalOf(req),
      (req.query as { open?: string } | undefined)?.open === "1",
    ),
  );
  app.post("/api/security/notices/:id/acknowledge", async (req) => {
    await d.watch.acknowledge(await d.principalOf(req), id(req));
    return { ok: true };
  });
  app.get("/api/access-reviews", async (req) =>
    d.watch.reviewList(await d.principalOf(req)),
  );
  app.get("/api/access-reviews/:id", async (req) =>
    d.watch.reviewItems(await d.principalOf(req), id(req)),
  );
  app.post("/api/access-reviews/:id/accounts/:userId", async (req) => {
    const b = z
      .object({
        decision: z.enum(["keep", "remove"]),
        note: z.string().trim().max(500).optional(),
      })
      .parse(req.body);
    await d.watch.decide(
      await d.principalOf(req),
      id(req),
      id(req, "userId"),
      b.decision,
      b.note || undefined,
    );
    return { ok: true };
  });
}
