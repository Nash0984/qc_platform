// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for rules-grounded chat, the shared LLM-assistance switch, and retention of filed exchanges.
 * @module routes/policy_chat
 * @see X-10.5; X-19.14
 * @remarks
 * Data handled: Questions and answers, which may refer to a case; passed to `PolicyChatService`. Nothing is sealed or redacted in this file.
 * Access: enforced in `PolicyChatService` (config:admin for the switch; audit:read where it applies) and `ChatRecordKeepingService` (doc:hold for a hold; doc:dispose:approve for the sweep); status needs only a signed-in user.
 */
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import type { PolicyChatService } from "../domain/policy_chat/service.js";
import type { ChatRecordKeepingService } from "../domain/policy_chat/retention.js";
import { DomainError } from "../domain/errors.js";

/** The unified manual conversation uses rule-engine facts; its LLM switch is shared across LLM-backed services. */
export function registerPolicyChatRoutes(
  app: FastifyInstance,
  d: {
    svc: PolicyChatService;
    retention: ChatRecordKeepingService;
    principalOf: (req: FastifyRequest) => Promise<Principal>;
  },
): void {
  app.post("/api/policy-chat/ask", async (req) =>
    d.svc.ask(await d.principalOf(req), req.body),
  );
  // Sources arrive first. Model text is sent only after output checks pass and the exchange is filed to the audit chain.
  app.post("/api/policy-chat/ask-stream", async (req, reply) => {
    const who = await d.principalOf(req);
    reply.hijack();
    const raw = reply.raw;
    const send = (event: string, data: unknown) =>
      new Promise<void>((resolve, reject) => {
        raw.write(
          `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
          (error) => (error ? reject(error) : resolve()),
        );
      });
    raw.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    try {
      await d.svc.ask(who, req.body, async (e) => {
        const data =
          e.type === "sources"
            ? {
                passages: e.passages,
                computed: e.computed,
                rulesInForceOn: e.rulesInForceOn,
              }
            : e.type === "answer_delta"
              ? { text: e.text }
              : e.answer;
        await send(e.type, data);
      });
    } catch (e) {
      // A DomainError carries a message written for the reader. Any other error shows a fixed sentence and its cause goes to the server log.
      const known = e instanceof DomainError;
      if (!known) req.log.error({ err: e }, "policy chat stream failed");
      if (!raw.destroyed && !raw.writableEnded)
        await send("problem", {
          message: known
            ? e.message
            : "The question could not be answered. Try again.",
          status: known ? e.status : 500,
        }).catch(() => undefined);
    }
    if (!raw.destroyed && !raw.writableEnded) raw.end();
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
  // X-19.14: hold and the retention sweep.
  const Exchange = z.object({ id: z.string().max(80) });
  const Hold = z.object({ reason: z.string().max(500) }).strict();
  app.post(
    "/api/policy-chat/records/:id/hold",
    {
      schema: {
        operationId: "policyChat.holdPlace",
        summary: "Put a filed chat answer on hold",
        params: Exchange,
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
    "/api/policy-chat/records/:id/release",
    {
      schema: {
        operationId: "policyChat.holdRelease",
        summary: "End the hold on a filed chat answer",
        params: Exchange,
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
    "/api/policy-chat/records/delete-expired",
    {
      schema: {
        operationId: "policyChat.deleteExpired",
        summary:
          "Remove filed chat answers past their retention date, off hold, with no open case, appeal or audit",
      },
    },
    async (req) => d.retention.sweep(await d.principalOf(req)),
  );
  app.get("/api/policy-chat/status", async (req) => {
    return d.svc.status(await d.principalOf(req));
  });
  app.post("/api/policy-chat/switch", async (req) => {
    const b = z
      .object({ enabled: z.boolean(), reason: z.string().max(300) })
      .strict()
      .parse(req.body);
    return d.svc.setSwitch(await d.principalOf(req), b.enabled, b.reason);
  });
  const LlmSwitch = z
    .object({ enabled: z.boolean(), reason: z.string().trim().min(5).max(300) })
    .strict();
  app.post(
    "/api/llm/switch",
    {
      config: { openapiBody: LlmSwitch },
      schema: {
        operationId: "llm.switch",
        summary: "Set the shared language-model assistance switch",
      },
    },
    async (req) => {
      const b = LlmSwitch.parse(req.body);
      return d.svc.setLlmSwitch(await d.principalOf(req), b.enabled, b.reason);
    },
  );
}
