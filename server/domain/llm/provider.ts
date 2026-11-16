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
import {checkOutbound} from '../../outbound.js';

export const DEFAULT_LLM_MODELS = {
  anthropic: 'claude-sonnet-5-5',
  openai: 'gpt-5',
  gemini: 'gemini-2.5-pro',
  'openai-compatible': 'default',
} as const;

const DEFAULT_BASE: Record<string, string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com',
};

function responseText(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function normalizeBaseUrl(value: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid LLM provider base URL');
  }
  const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && localHosts.has(url.hostname)))
  ) {
    throw new Error('LLM provider base URL must use approved HTTPS');
  }
  return url.href.replace(/\/+$/, '');
}

export type LlmProviderName =
  'anthropic' | 'openai' | 'gemini' | 'openai-compatible';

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
  headers(key: string): Record<string, string>;
  body(model: string, request: LlmRequest): unknown;
  text(response: unknown): string;
}

const specs: Record<LlmProviderName, ProviderSpec> = {
  anthropic: {
    keyName: 'ANTHROPIC_API_KEY',
    defaultBase: DEFAULT_BASE.anthropic,
    endpoint: base => `${base}/v1/messages`,
    headers: key => ({'x-api-key': key, 'anthropic-version': '2023-06-01'}),
    body: (model, r) => ({
      model,
      max_tokens: r.maxOutputTokens ?? 700,
      temperature: r.temperature ?? 0,
      system: r.system,
      messages: [{role: 'user', content: r.user}],
    }),
    text: response =>
      ((response as {content?: {type: string; text: string}[]}).content ?? [])
        .filter(part => part.type === 'text')
        .map(part => part.text)
        .join(''),
  },
  openai: {
    keyName: 'OPENAI_API_KEY',
    defaultBase: DEFAULT_BASE.openai,
    endpoint: base => `${base}/chat/completions`,
    headers: key => ({authorization: `Bearer ${key}`}),
    body: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        {role: 'system', content: r.system},
        {role: 'user', content: r.user},
      ],
    }),
    text: response =>
      responseText(
        (response as {choices?: {message?: {content?: unknown}}[]}).choices?.[0]
          ?.message?.content,
      ),
  },
  gemini: {
    keyName: 'GEMINI_API_KEY',
    defaultBase: DEFAULT_BASE.gemini,
    endpoint: (base, model) =>
      `${base}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    headers: key => ({'x-goog-api-key': key}),
    body: (_model, r) => ({
      systemInstruction: {parts: [{text: r.system}]},
      contents: [{role: 'user', parts: [{text: r.user}]}],
      generationConfig: {
        temperature: r.temperature ?? 0,
        maxOutputTokens: r.maxOutputTokens ?? 700,
      },
    }),
    text: response =>
      (
        (
          response as {
            candidates?: {content?: {parts?: {text?: string}[]}}[];
          }
        ).candidates?.[0]?.content?.parts ?? []
      )
        .map(part => part.text ?? '')
        .join(''),
  },
  'openai-compatible': {
    keyName: 'OPENAI_COMPATIBLE_API_KEY',
    endpoint: base => `${base}/chat/completions`,
    headers: key => ({authorization: `Bearer ${key}`}),
    body: (model, r) => ({
      model,
      temperature: r.temperature ?? 0,
      max_tokens: r.maxOutputTokens ?? 700,
      messages: [
        {role: 'system', content: r.system},
        {role: 'user', content: r.user},
      ],
    }),
    text: response =>
      responseText(
        (response as {choices?: {message?: {content?: unknown}}[]}).choices?.[0]
          ?.message?.content,
      ),
  },
};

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
    if (
      !request ||
      typeof request.system !== 'string' ||
      typeof request.user !== 'string' ||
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
      throw new Error('Invalid LLM request');
    }
    const configuredBase = this.options.baseUrl ?? this.spec.defaultBase;
    if (!configuredBase)
      throw new Error('This LLM provider requires a configured base URL');
    const base = normalizeBaseUrl(configuredBase);
    const url = this.spec.endpoint(base, this.model);
    checkOutbound(url, this.options.outboundHosts ?? []);
    const response = await (this.options.fetchFn ?? fetch)(url, {
      method: 'POST',
      headers: {'content-type': 'application/json', ...this.spec.headers(key)},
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
  if (provider === 'openai-compatible') return baseUrl;
  return DEFAULT_BASE[provider];
}
