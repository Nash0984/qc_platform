// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for the policy chat: ask a question (optionally about a case), list your own exchanges, check status, the administrator's off switch, and legal hold and the retention sweep for filed exchanges.
 * @module routes/policyChat
 * @see X-10.5; X-19.14
 * @remarks
 * Data handled: Questions and answers, which may refer to a case; passed to `PolicyChatService`. Nothing is sealed or redacted in this file.
 * Access: enforced in `PolicyChatService` (config:admin for the switch; audit:read where it applies) and `ChatRetentionService` (doc:legalhold for a hold; doc:dispose:approve for the sweep); status needs only a signed-in user.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { PolicyChatService } from "../domain/policyChat/service.js";
import type { ChatRetentionService } from "../domain/policyChat/retention.js";

/** Policy chat: ask (optionally about a case), see your exchanges, check status, and the administrator's off switch (X-10.5). */
export function registerPolicyChatRoutes(
  app: FastifyInstance,
  d: {
    svc: PolicyChatService;
    retention: ChatRetentionService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.post("/api/policy-chat/ask", async (req) =>
    d.svc.ask(await d.principalOf(req), req.body),
  );
  // Server-sent events: the sources arrive first, the finished answer last, so the screen is never blank while a model is working.
  app.post("/api/policy-chat/ask-stream", async (req, reply) => {
    const who = await d.principalOf(req);
    reply.hijack();
    const raw = reply.raw;
    const send = (event: string, data: unknown) =>
      raw.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    try {
      await d.svc.ask(who, req.body, (e) =>
        send(
          e.type,
          e.type === "sources"
            ? { passages: e.passages, computed: e.computed }
            : e.answer,
        ),
      );
    } catch (e: any) {
      send("problem", {
        message: String(e?.message ?? "The question could not be answered"),
        status: e?.status ?? 500,
      });
    }
    raw.end();
  });
  app.get("/api/policy-chat/threads", async (req) =>
    d.svc.threads(await d.principalOf(req)),
  );
  app.get("/api/policy-chat/threads/:id", async (req) =>
    d.svc.thread(
      await d.principalOf(req),
      z.object({ id: z.string().max(80) }).parse(req.params).id,
    ),
  );
  app.post("/api/policy-chat/exchanges/:id/decision", async (req) => {
    const b = z
      .object({ decision: z.string(), note: z.string().max(500).optional() })
      .strict()
      .parse(req.body);
    return d.svc.decide(
      await d.principalOf(req),
      z.object({ id: z.string().max(80) }).parse(req.params).id,
      b.decision,
      b.note,
    );
  });
  app.get("/api/policy-chat/exchanges", async (req) =>
    d.svc.list(
      await d.principalOf(req),
      z.object({ caseId: z.string().max(80).optional() }).parse(req.query)
        .caseId,
    ),
  );
  // X-19.14: legal hold and the retention sweep.
  const Exchange = z.object({ id: z.string().max(80) });
  const Hold = z.object({ reason: z.string().max(500) }).strict();
  app.post(
    "/api/policy-chat/exchanges/:id/hold",
    {
      schema: {
        operationId: "policyChat.holdPlace",
        summary: "Put a filed chat answer on legal hold",
        params: Exchange,
        body: Hold,
      },
    },
    async (req) =>
      d.retention.placeHold(
        await d.principalOf(req),
        Exchange.parse(req.params).id,
        Hold.parse(req.body).reason,
      ),
  );
  app.post(
    "/api/policy-chat/exchanges/:id/release",
    {
      schema: {
        operationId: "policyChat.holdRelease",
        summary: "End the legal hold on a filed chat answer",
        params: Exchange,
        body: Hold,
      },
    },
    async (req) =>
      d.retention.releaseHold(
        await d.principalOf(req),
        Exchange.parse(req.params).id,
        Hold.parse(req.body).reason,
      ),
  );
  app.post(
    "/api/policy-chat/retention/sweep",
    {
      schema: {
        operationId: "policyChat.retentionSweep",
        summary:
          "Remove filed chat answers past their retention date, off hold, with no open case, appeal or audit",
      },
    },
    async (req) => d.retention.sweep(await d.principalOf(req)),
  );
  app.get("/api/policy-chat/status", async (req) => {
    await d.principalOf(req);
    return d.svc.status();
  });
  app.post("/api/policy-chat/switch", async (req) => {
    const b = z
      .object({ enabled: z.boolean(), reason: z.string().max(300) })
      .strict()
      .parse(req.body);
    return d.svc.setSwitch(await d.principalOf(req), b.enabled, b.reason);
  });
}
