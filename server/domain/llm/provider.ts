// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shared, white-label LLM adapter used by any server-side product service.
 * @module domain/llm/provider
 * @see X-21.1
 * @remarks
 * Data handled: the caller's prompt and provider response; callers must minimize
 * and approve what they send. Credentials are read from trusted runtime
 * configuration and are never logged. The adapter has no tools or case access.
 * Access: none - callers enforce authorization and validate model output.
 */
import { checkOutbound } from "../../outbound.js";

export const DEFAULT_LLM_MODELS = {
  anthropic: "claude-sonnet-5-5",
  openai: "gpt-5",
  gemini: "gemini-2.5-pro",
  "openai-compatible": "default",
} as const;

const DEFAULT_BASE: Record<string, string> = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com",
};

function responseText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function validateRequest(request: LlmRequest): void {
  if (
    !request ||
    typeof request.system !== "string" ||
    typeof request.user !== "string" ||
    request.system.length > 100_000 ||
    request.user.length > 1_000_000 ||
    (request.maxOutputTokens !== undefined &&
      (!Number.isInteger(request.maxOutputTokens) ||
        request.maxOutputTokens < 1 ||
        request.maxOutputTokens > 8192)) ||
    (request.temperature !== undefined &&
      (!Number.isFinite(request.temperature) ||
        request.temperature < 0 ||
        request.temperature > 2))
  ) {
    throw new Error("Invalid LLM request");
  }
}

function normalizeBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Invalid LLM provider base URL");
  }
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== "https:" &&
      !(url.protocol === "http:" && localHosts.has(url.hostname)))
  ) {
    throw new Error("LLM provider base URL must use approved HTTPS");
  }
  let href = url.href;
  while (href.endsWith("/")) href = href.slice(0, -1);
  return href;
}

export type LlmProviderName =
  "anthropic" | "openai" | "gemini" | "openai-compatible";

export interface WhiteLabelLlmConfig {
  provider: LlmProviderName;
  model?: string;
  /** Required for OpenAI-compatible services. Never accept it from a user prompt or request body. */
  baseUrl?: string;
}

export interface LlmRequest {
  system: string;
  user: string;
  maxOutputTokens?: number;
  temperature?: number;
}

/** Generic text-generation boundary; feature-specific prompts and validation stay with each caller. */
export interface LlmProvider {
  readonly id: string;
  configured(): boolean;
  generate(request: LlmRequest): Promise<string>;
  /** Native provider stream. Callers still validate the complete output before displaying it. */
  stream(request: LlmRequest, signal?: AbortSignal): AsyncIterable<string>;
}

export interface LlmProviderOptions {
  model?: string;
  /** Supply only from trusted server-side secret management, never from a request. */
  apiKey?: string;
  /** Test seam. Production callers should use the platform fetch implementation. */
  fetchFn?: typeof fetch;
  baseUrl?: string;
  /** Every provider host must be explicitly approved by the deployment. */
  outboundHosts?: readonly string[];
}

interface ProviderSpec {
  keyName: string;
  defaultBase?: string;
  endpoint(base: string, model: string): string;
  streamEndpoint(base: string, model: string): string;
  headers(key: string): Record<string, string>;
  body(model: string, request: LlmRequest): unknown;
  streamBody(model: string, request: LlmRequest): unknown;
  text(response: unknown): string;
  streamText(event: unknown): string[];
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function textParts(value: unknown): string[] {
  if (typeof value === "string") return value ? [value] : [];
  if (!Array.isArray(value)) return [];
  return value.flatMap((part) => {
    const item = record(part);
    return typeof item?.text === "string" && item.text ? [item.text] : [];
  });
}

const specs: Record<LlmProviderName, ProviderSpec> = {
  anthropic: {
    keyName: "ANTHROPIC_API_KEY",
    defaultBase: DEFAULT_BASE.anthropic,
    endpoint: (base) => `${base}/v1/messages`,
    streamEndpoint: (base) => `${base}/v1/messages`,
    headers: (key) => ({ "x-api-key": key, "anthropic-version": "2023-06-01" }),
    body: (model, r) => ({
      model,
      max_tokens: r.maxOutputTokens ?? 700,
      temperature: r.temperature ?? 0,
      system: r.system,
      messages: [{ role: "user", content: r.user }],
    }),
    streamBody: (model, r) => ({
      model,
      max_tokens: r.maxOutputTokens ?? 700,
      temperature: r.temperature ?? 0,
      system: r.system,
      messages: [{ role: "user", content: r.user }],
      stream: true,
    }),
    text: (response) =>
      (
        (response as { content?: { type: string; text: string }[] }).content ??
        []
      )
        .filter((part) => part.type === "text")
        .map((part) => part.text)
        .join(""),
    streamText: (event) => {
      const item = record(event);
      const delta = record(item?.delta);
      return item?.type === "content_block_delta" &&
        delta?.type === "text_delta" &&
        typeof delta.text === "string"
        ? [delta.text]
        : [];
    },
  },
  openai: {
    keyName: "OPENAI_API_KEY",
    defaultBase: DEFAULT_BASE.openai,
    endpoint: (base) => `${base}/chat/completions`,
    streamEndpoint: (base) => `${base}/chat/completions`,
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    body: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        { role: "system", content: r.system },
        { role: "user", content: r.user },
      ],
    }),
    streamBody: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        { role: "system", content: r.system },
        { role: "user", content: r.user },
      ],
      stream: true,
    }),
    text: (response) =>
      responseText(
        (response as { choices?: { message?: { content?: unknown } }[] })
          .choices?.[0]?.message?.content,
      ),
    streamText: (event) => {
      const item = record(event);
      const choices = Array.isArray(item?.choices) ? item.choices : [];
      return choices.flatMap((choice) =>
        textParts(record(record(choice)?.delta)?.content),
      );
    },
  },
  gemini: {
    keyName: "GEMINI_API_KEY",
    defaultBase: DEFAULT_BASE.gemini,
    endpoint: (base, model) =>
      `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    streamEndpoint: (base, model) =>
      `${base}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
    headers: (key) => ({ "x-goog-api-key": key }),
    body: (_model, r) => ({
      systemInstruction: { parts: [{ text: r.system }] },
      contents: [{ role: "user", parts: [{ text: r.user }] }],
      generationConfig: {
        temperature: r.temperature ?? 0,
        maxOutputTokens: r.maxOutputTokens ?? 700,
      },
    }),
    streamBody: (_model, r) => ({
      systemInstruction: { parts: [{ text: r.system }] },
      contents: [{ role: "user", parts: [{ text: r.user }] }],
      generationConfig: {
        temperature: r.temperature ?? 0,
        maxOutputTokens: r.maxOutputTokens ?? 700,
      },
    }),
    text: (response) =>
      (
        (
          response as {
            candidates?: { content?: { parts?: { text?: string }[] } }[];
          }
        ).candidates?.[0]?.content?.parts ?? []
      )
        .map((part) => part.text ?? "")
        .join(""),
    streamText: (event) => {
      const item = record(event);
      const candidates = Array.isArray(item?.candidates) ? item.candidates : [];
      return candidates.flatMap((candidate) =>
        textParts(record(record(candidate)?.content)?.parts),
      );
    },
  },
  "openai-compatible": {
    keyName: "OPENAI_COMPATIBLE_API_KEY",
    endpoint: (base) => `${base}/chat/completions`,
    streamEndpoint: (base) => `${base}/chat/completions`,
    headers: (key) => ({ authorization: `Bearer ${key}` }),
    body: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        { role: "system", content: r.system },
        { role: "user", content: r.user },
      ],
    }),
    streamBody: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        { role: "system", content: r.system },
        { role: "user", content: r.user },
      ],
      stream: true,
    }),
    text: (response) =>
      responseText(
        (response as { choices?: { message?: { content?: unknown } }[] })
          .choices?.[0]?.message?.content,
      ),
    streamText: (event) => {
      const item = record(event);
      const choices = Array.isArray(item?.choices) ? item.choices : [];
      return choices.flatMap((choice) =>
        textParts(record(record(choice)?.delta)?.content),
      );
    },
  },
};

interface SseFrame {
  event: string;
  data: string;
}

async function* readSse(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<SseFrame> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let size = 0;
  const frame = (block: string): SseFrame | undefined => {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (!line || line.startsWith(":")) continue;
      const separator = line.indexOf(":");
      const field = separator < 0 ? line : line.slice(0, separator);
      const value =
        separator < 0 ? "" : line.slice(separator + 1).replace(/^ /, "");
      if (field === "event") event = value;
      if (field === "data") data.push(value);
    }
    return data.length ? { event, data: data.join("\n") } : undefined;
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (value) {
        size += value.byteLength;
        if (size > 1_000_000)
          throw new Error("LLM stream exceeded the size limit");
        buffer += decoder.decode(value, { stream: true });
      } else if (done) {
        buffer += decoder.decode();
      }
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer))) {
        const block = buffer.slice(0, boundary.index);
        buffer = buffer.slice(boundary.index + boundary[0].length);
        const parsed = frame(block);
        if (parsed) yield parsed;
      }
      if (done) {
        const parsed = frame(buffer);
        if (parsed) yield parsed;
        return;
      }
      if (buffer.length > 1_000_000)
        throw new Error("LLM stream frame exceeded the size limit");
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

class HostedLlmProvider implements LlmProvider {
  readonly id: string;
  private readonly model: string;
  private readonly spec: ProviderSpec;

  constructor(
    private readonly name: LlmProviderName,
    private readonly options: LlmProviderOptions,
  ) {
    this.spec = specs[name];
    this.model = options.model ?? DEFAULT_LLM_MODELS[name];
    this.id = `${name}:${this.model}`;
  }

  private key(): string | undefined {
    return this.options.apiKey ?? process.env[this.spec.keyName];
  }

  configured(): boolean {
    return !!this.key();
  }

  async generate(request: LlmRequest): Promise<string> {
    const key = this.key();
    if (!key) throw new Error(`${this.spec.keyName} is not set`);
    validateRequest(request);
    const configuredBase = this.options.baseUrl ?? this.spec.defaultBase;
    if (!configuredBase)
      throw new Error("This LLM provider requires a configured base URL");
    const base = normalizeBaseUrl(configuredBase);
    const url = this.spec.endpoint(base, this.model);
    checkOutbound(url, this.options.outboundHosts ?? []);
    const response = await (this.options.fetchFn ?? fetch)(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...this.spec.headers(key),
      },
      body: JSON.stringify(this.spec.body(this.model, request)),
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok)
      throw new Error(`${this.name} returned ${response.status}`);
    const text = this.spec.text(await response.json());
    if (text.length > 1_000_000)
      throw new Error(`${this.name} response exceeded the size limit`);
    return text;
  }

  async *stream(
    request: LlmRequest,
    signal?: AbortSignal,
  ): AsyncGenerator<string> {
    const key = this.key();
    if (!key) throw new Error(`${this.spec.keyName} is not set`);
    validateRequest(request);
    const configuredBase = this.options.baseUrl ?? this.spec.defaultBase;
    if (!configuredBase)
      throw new Error("This LLM provider requires a configured base URL");
    const base = normalizeBaseUrl(configuredBase);
    const url = this.spec.streamEndpoint(base, this.model);
    checkOutbound(url, this.options.outboundHosts ?? []);
    const timeout = AbortSignal.timeout(30_000);
    const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const response = await (this.options.fetchFn ?? fetch)(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...this.spec.headers(key),
      },
      body: JSON.stringify(this.spec.streamBody(this.model, request)),
      signal: requestSignal,
    });
    if (!response.ok)
      throw new Error(`${this.name} returned ${response.status}`);

    if (!response.headers.get("content-type")?.includes("text/event-stream")) {
      const text = this.spec.text(await response.json());
      if (text.length > 1_000_000)
        throw new Error(`${this.name} response exceeded the size limit`);
      if (text) yield text;
      return;
    }
    if (!response.body)
      throw new Error(`${this.name} returned an empty stream`);

    for await (const item of readSse(response.body)) {
      if (item.event === "error")
        throw new Error(`${this.name} reported a stream error`);
      if (item.data === "[DONE]") break;
      let parsed: unknown;
      try {
        parsed = JSON.parse(item.data);
      } catch {
        throw new Error(`${this.name} returned an invalid stream event`);
      }
      for (const text of this.spec.streamText(parsed)) yield text;
    }
  }
}

/** Create a reusable provider for any authorized server-side feature. */
export function createLlmProvider(
  name: LlmProviderName,
  options: LlmProviderOptions = {},
): LlmProvider {
  return new HostedLlmProvider(name, options);
}

/** Resolve a tenant's non-secret provider settings against trusted deployment secrets. */
export function createConfiguredLlmProvider(
  config: WhiteLabelLlmConfig,
  outboundHosts: readonly string[],
): LlmProvider {
  return createLlmProvider(config.provider, {
    model: config.model,
    baseUrl: config.baseUrl,
    outboundHosts,
  });
}

/** Stable endpoint lookup used by deployment validation without requiring credentials. */
export function hostedProviderUrl(
  provider: string,
  baseUrl?: string,
): string | undefined {
  if (provider === "openai-compatible") return baseUrl;
  return DEFAULT_BASE[provider];
}
