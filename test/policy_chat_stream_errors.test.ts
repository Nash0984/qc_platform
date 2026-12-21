// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the policy chat stream shows a reader a written message for a known error and a fixed sentence for any other error, so a provider failure never reaches the screen.
 * @module policy_chat_stream_errors.test
 * @remarks
 * Data handled: synthetic questions and invented error text only.
 * Access: none - a stand-in chat service replaces the real one, so no rule, case or provider is read.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import {
  serializerCompiler,
  validatorCompiler,
} from "@fastify/type-provider-zod";
import { DomainError } from "../server/domain/errors.js";
import { registerPolicyChatRoutes } from "../server/routes/policy_chat.js";
import type { Principal } from "../server/policy/permissions.js";

async function streamWith(failure: Error): Promise<string> {
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerPolicyChatRoutes(app, {
    svc: {
      ask: () => Promise.reject(failure),
    } as never,
    retention: {} as never,
    principalOf: () => Promise.resolve({} as Principal),
  });
  const res = await app.inject({
    method: "POST",
    url: "/api/policy-chat/ask-stream",
    payload: {},
  });
  await app.close();
  return res.body;
}

test("an unknown error shows a fixed sentence and keeps its text off the screen", async () => {
  const body = await streamWith(
    new Error("upstream key sk-test-123 rejected by provider.example"),
  );
  assert.match(body, /The question could not be answered\. Try again\./);
  assert.doesNotMatch(body, /sk-test-123|provider\.example/);
});

test("a known error shows its own message and status", async () => {
  const body = await streamWith(
    new DomainError("no_permission", "You cannot ask questions here.", 403),
  );
  assert.match(body, /You cannot ask questions here\./);
  assert.match(body, /"status":403/);
});
