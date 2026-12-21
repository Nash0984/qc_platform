// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Tests the application-wide, feature-neutral LLM provider boundary.
 * @module llm_provider.test
 * @remarks
 * Data handled: synthetic prompts, fake credentials and stubbed provider responses only.
 * Access: creates no listeners or database connections; all outbound requests are stubbed.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createConfiguredLlmProvider,
  createLlmProvider,
} from "../server/domain/llm/provider.js";

test("shared adapter serves feature-neutral prompts through Anthropic", async () => {
  let requestUrl = "";
  let request: RequestInit | undefined;
  const provider = createLlmProvider("anthropic", {
    apiKey: "synthetic-test-key", // test-only fake key
    outboundHosts: ["api.anthropic.com"],
    fetchFn: (url, init) => {
      requestUrl =
        typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
      request = init;
      return Promise.resolve(
        Response.json({
          content: [{ type: "text", text: '{"result":"synthetic"}' }],
        }),
      );
    },
  });

  assert.equal(provider.configured(), true);
  assert.equal(
    await provider.generate({
      system: "Only classify this synthetic sample.",
      user: '{"sample":"not a case record"}',
    }),
    '{"result":"synthetic"}',
  );
  assert.equal(requestUrl, "https://api.anthropic.com/v1/messages");
  assert.equal(
    new Headers(request?.headers).get("x-api-key"),
    "synthetic-test-key",
  );
  assert.equal(typeof request?.body, "string");
  assert.match(request?.body as string, /not a case record/);
});

test("shared adapter supports tenant-selected OpenAI-compatible endpoints", async () => {
  let requestUrl = "";
  const provider = createLlmProvider("openai-compatible", {
    model: "tenant-model",
    apiKey: "synthetic-tenant-key", // test-only fake key
    baseUrl: "https://llm.tenant.example/v1/",
    outboundHosts: ["llm.tenant.example"],
    fetchFn: (url, init) => {
      requestUrl =
        typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
      assert.equal(typeof init?.body, "string");
      assert.match(init?.body as string, /tenant-model/);
      return Promise.resolve(
        Response.json({
          choices: [{ message: { content: "synthetic model output" } }],
        }),
      );
    },
  });

  assert.equal(provider.id, "openai-compatible:tenant-model");
  assert.equal(
    await provider.generate({ system: "Classify.", user: "Synthetic." }),
    "synthetic model output",
  );
  assert.equal(requestUrl, "https://llm.tenant.example/v1/chat/completions");
});

test("shared adapter reads native text streams from every configured provider", async () => {
  const encoder = new TextEncoder();
  const streamed = (event: string) =>
    new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          for (const byte of encoder.encode(event))
            controller.enqueue(Uint8Array.of(byte));
          controller.close();
        },
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
  const fixtures = [
    {
      name: "anthropic" as const,
      host: "api.anthropic.com",
      payload:
        'event: content_block_delta\r\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"checked "}}\r\n\r\n',
      expectedUrl: "https://api.anthropic.com/v1/messages",
    },
    {
      name: "openai" as const,
      host: "api.openai.com",
      payload:
        'data: {"choices":[{"delta":{"content":"checked "}}]}\n\ndata: [DONE]\n\n',
      expectedUrl: "https://api.openai.com/v1/chat/completions",
    },
    {
      name: "gemini" as const,
      host: "generativelanguage.googleapis.com",
      payload:
        'data: {"candidates":[{"content":{"parts":[{"text":"checked "}]}}]}\n\n',
      expectedUrl:
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:streamGenerateContent?alt=sse",
    },
    {
      name: "openai-compatible" as const,
      host: "llm.tenant.example",
      baseUrl: "https://llm.tenant.example/v1",
      payload: 'data: {"choices":[{"delta":{"content":"checked "}}]}\n\n',
      expectedUrl: "https://llm.tenant.example/v1/chat/completions",
    },
  ];
  for (const fixture of fixtures) {
    let requestUrl = "";
    let requestBody = "";
    const provider = createLlmProvider(fixture.name, {
      apiKey: "test-only-key",
      baseUrl: fixture.baseUrl,
      outboundHosts: [fixture.host],
      fetchFn: (url, init) => {
        requestUrl =
          typeof url === "string"
            ? url
            : url instanceof URL
              ? url.href
              : url.url;
        requestBody = typeof init?.body === "string" ? init.body : "";
        return Promise.resolve(streamed(fixture.payload));
      },
    });
    const chunks: string[] = [];
    for await (const chunk of provider.stream({
      system: "Explain only the supplied evidence.",
      user: "A source-backed question.",
    }))
      chunks.push(chunk);
    assert.equal(chunks.join(""), "checked ", fixture.name);
    assert.equal(requestUrl, fixture.expectedUrl, fixture.name);
    if (fixture.name !== "gemini")
      assert.match(requestBody, /"stream":true/, fixture.name);
  }
});

test("shared adapter rejects malformed or oversized provider streams without exposing their contents", async () => {
  const bad = createLlmProvider("openai", {
    apiKey: "test-only-key",
    outboundHosts: ["api.openai.com"],
    fetchFn: () =>
      Promise.resolve(
        new Response("data: private provider response\n\n", {
          headers: { "content-type": "text/event-stream" },
        }),
      ),
  });
  await assert.rejects(
    async () => {
      for await (const _chunk of bad.stream({
        system: "Classify.",
        user: "x",
      })) {
        // Consume the stream to exercise event decoding.
      }
    },
    (error) =>
      error instanceof Error &&
      error.message === "openai returned an invalid stream event" &&
      !error.message.includes("private provider response"),
  );

  const oversized = createLlmProvider("openai", {
    apiKey: "test-only-key",
    outboundHosts: ["api.openai.com"],
    fetchFn: () =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(new Uint8Array(1_000_001));
              controller.close();
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
      ),
  });
  await assert.rejects(async () => {
    for await (const _chunk of oversized.stream({
      system: "Classify.",
      user: "x",
    })) {
      // Consume the stream to exercise the response-size limit.
    }
  }, /size limit/);
});

test("tenant provider settings select a shared adapter without exposing secrets", () => {
  const provider = createConfiguredLlmProvider(
    { provider: "anthropic", model: "tenant-selected-model" },
    ["api.anthropic.com"],
  );
  assert.equal(provider.id, "anthropic:tenant-selected-model");
  assert.equal(provider.configured(), !!process.env.ANTHROPIC_API_KEY);
});

test("shared adapter fails closed on unapproved hosts and does not expose keys", async () => {
  let calls = 0;
  const blocked = createLlmProvider("anthropic", {
    apiKey: "synthetic-secret", // test-only fake key
    fetchFn: () => {
      calls++;
      return Promise.resolve(Response.json({}));
    },
  });
  await assert.rejects(
    () => blocked.generate({ system: "Classify.", user: "Synthetic." }),
    (error: { code?: string; message?: string }) =>
      error.code === "OUTBOUND_HOST_BLOCKED" &&
      !error.message?.includes("synthetic-secret"),
  );
  assert.equal(calls, 0);

  const failed = createLlmProvider("anthropic", {
    apiKey: "synthetic-secret", // test-only fake key
    outboundHosts: ["api.anthropic.com"],
    fetchFn: () =>
      Promise.resolve(new Response("private provider detail", { status: 503 })),
  });
  await assert.rejects(
    () => failed.generate({ system: "Classify.", user: "Synthetic." }),
    (error: { message?: string }) =>
      error.message === "anthropic returned 503" &&
      !error.message.includes("synthetic-secret"),
  );

  for (const baseUrl of [
    "http://llm.tenant.example/v1",
    "https://user:password@llm.tenant.example/v1",
  ]) {
    const invalid = createLlmProvider("openai-compatible", {
      apiKey: "synthetic-secret", // test-only fake key
      baseUrl,
      outboundHosts: ["llm.tenant.example"],
      fetchFn: () => {
        calls++;
        return Promise.resolve(Response.json({}));
      },
    });
    await assert.rejects(() =>
      invalid.generate({ system: "Classify.", user: "Synthetic." }),
    );
  }
  assert.equal(calls, 0);
});
