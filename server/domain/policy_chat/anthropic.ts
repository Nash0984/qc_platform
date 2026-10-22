// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Hosted model providers for the policy chat: Anthropic, OpenAI, Google Gemini, and any OpenAI-compatible service (Azure OpenAI, OpenRouter, Together, Groq, a State's own server). Each is registered but stays off until the State names it in config (policyChat.provider) and its API key is in the environment. A provider only words the supplied passages; the service checks its output before anyone sees it. A provider calls only a host on the deployment's outboundHosts list (X-21.1).
 * @module domain/policy_chat/anthropic
 * @see X-10; S-15; X-21.1
 * @remarks
 * Data handled: sends the question, earlier questions in the thread, cited rule and source passages, and case figures (dollar amounts and codes, no names) to the chosen service. The State must approve that data flow before it names a provider.
 * Access: none - pure computation; the caller enforces access. API keys are read from the environment and never stored or logged.
 */
import type {ComposeInput, ComposeOutput, ModelProvider} from './provider.js';
import {SYSTEM, materialFor, readModelJson} from './model_prompt.js';
import {checkOutbound} from '../../outbound.js';

/** Where each hosted provider is reached when the State gives no baseUrl. */
const DEFAULT_BASE: Record<string, string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com',
};

/** X-21.1: the address a named provider calls, or undefined for a provider that runs in-process (such as "placeholder"). Read by the start-up check that the host is on outboundHosts. */
export function hostedProviderUrl(
  provider: string,
  baseUrl?: string,
): string | undefined {
  if (provider === 'openai-compatible') return baseUrl;
  return DEFAULT_BASE[provider];
}

export interface HostedOptions {
  model?: string;
  apiKey?: string | undefined;
  fetchFn?: typeof fetch;
  baseUrl?: string;
  /** X-21.1: the deployment's outboundHosts. With none given, every call is refused. */
  outboundHosts?: readonly string[];
}

/** Shared plumbing: one JSON POST with a timeout, and a clear error that never includes the key. */
abstract class Hosted implements ModelProvider {
  abstract readonly id: string;
  protected abstract keyName: string;
  constructor(protected opts: HostedOptions = {}) {}
  protected key(): string | undefined {
    return this.opts.apiKey ?? process.env[this.keyName];
  }
  configured(): boolean {
    return !!this.key();
  }
  protected async post<T>(
    url: string,
    headers: Record<string, string>,
    body: unknown,
  ): Promise<T> {
    checkOutbound(url, this.opts.outboundHosts ?? []);
    const res = await (this.opts.fetchFn ?? fetch)(url, {
      method: 'POST',
      headers: {'content-type': 'application/json', ...headers},
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`${this.id} returned ${res.status}`);
    return (await res.json()) as T;
  }
  protected need(): string {
    const k = this.key();
    if (!k) throw new Error(`${this.keyName} is not set`);
    return k;
  }
  abstract compose(input: ComposeInput): Promise<ComposeOutput>;
}

export const DEFAULT_MODEL = 'claude-sonnet-5-5';
export class AnthropicProvider extends Hosted {
  readonly id: string;
  protected keyName = 'ANTHROPIC_API_KEY';
  constructor(o: HostedOptions = {}) {
    super(o);
    this.id = `anthropic:${o.model ?? DEFAULT_MODEL}`;
  }
  async compose(input: ComposeInput): Promise<ComposeOutput> {
    const b = await this.post<{content?: {type: string; text: string}[]}>(
      `${this.opts.baseUrl ?? DEFAULT_BASE.anthropic}/v1/messages`,
      {'x-api-key': this.need(), 'anthropic-version': '2023-06-01'},
      {
        model: this.opts.model ?? DEFAULT_MODEL,
        max_tokens: 700,
        temperature: 0,
        system: SYSTEM,
        messages: [{role: 'user', content: materialFor(input)}],
      },
    );
    return readModelJson(
      (b.content ?? [])
        .filter(x => x.type === 'text')
        .map(x => x.text)
        .join(''),
    );
  }
}

/** OpenAI's chat completions API, which many other services copy. `label` and `keyName` let the same class serve those services. */
export class OpenAiProvider extends Hosted {
  readonly id: string;
  protected keyName: string;
  constructor(
    o: HostedOptions & {
      label?: string;
      keyName?: string;
      defaultModel?: string;
    } = {},
  ) {
    super(o);
    this.keyName = o.keyName ?? 'OPENAI_API_KEY';
    this.id = `${o.label ?? 'openai'}:${o.model ?? o.defaultModel ?? 'gpt-5'}`;
    this.model = o.model ?? o.defaultModel ?? 'gpt-5';
  }
  private model: string;
  async compose(input: ComposeInput): Promise<ComposeOutput> {
    const b = await this.post<{
      choices?: {message?: {content?: unknown}}[];
    }>(
      `${this.opts.baseUrl ?? DEFAULT_BASE.openai}/chat/completions`,
      {authorization: `Bearer ${this.need()}`},
      {
        model: this.model,
        temperature: 0,
        max_tokens: 700,
        messages: [
          {role: 'system', content: SYSTEM},
          {role: 'user', content: materialFor(input)},
        ],
      },
    );
    return readModelJson(String(b.choices?.[0]?.message?.content ?? ''));
  }
}

export class GeminiProvider extends Hosted {
  readonly id: string;
  protected keyName = 'GEMINI_API_KEY';
  constructor(o: HostedOptions = {}) {
    super(o);
    this.id = `gemini:${o.model ?? 'gemini-2.5-pro'}`;
  }
  async compose(input: ComposeInput): Promise<ComposeOutput> {
    const model = this.opts.model ?? 'gemini-2.5-pro';
    const b = await this.post<{
      candidates?: {content?: {parts?: {text?: string}[]}}[];
    }>(
      `${this.opts.baseUrl ?? DEFAULT_BASE.gemini}/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {'x-goog-api-key': this.need()},
      {
        systemInstruction: {parts: [{text: SYSTEM}]},
        contents: [{role: 'user', parts: [{text: materialFor(input)}]}],
        generationConfig: {temperature: 0, maxOutputTokens: 700},
      },
    );
    return readModelJson(
      (b.candidates?.[0]?.content?.parts ?? []).map(x => x.text ?? '').join(''),
    );
  }
}

/** Every hosted provider by the name a State uses in config. "openai-compatible" needs policyChat.baseUrl and reads OPENAI_COMPATIBLE_API_KEY. */
export function hostedProviders(
  cfg: {model?: string | undefined; baseUrl?: string | undefined} = {},
  outboundHosts: readonly string[] = [],
): Record<string, () => ModelProvider> {
  return {
    anthropic: () => new AnthropicProvider({model: cfg.model, outboundHosts}),
    openai: () => new OpenAiProvider({model: cfg.model, outboundHosts}),
    gemini: () => new GeminiProvider({model: cfg.model, outboundHosts}),
    'openai-compatible': () =>
      new OpenAiProvider({
        model: cfg.model,
        outboundHosts,
        baseUrl: cfg.baseUrl,
        label: 'openai-compatible',
        keyName: 'OPENAI_COMPATIBLE_API_KEY',
        defaultModel: 'default',
      }),
  };
}
