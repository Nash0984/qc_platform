// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Policy-chat adapter: supplies evidence-constrained prompts to the shared white-label LLM provider layer and parses its untrusted reply.
 * @module domain/policy_chat/anthropic
 * @see X-10; S-15; X-21.1
 * @remarks
 * Data handled: passages and computed case values (dollar amounts and codes,
 * no names) are sent only to the configured service. The State must approve
 * that data flow. Credentials are read from runtime secrets, never logged.
 * Access: none - callers enforce authorization; model output is validated by
 * the policy-chat service before display.
 */
import {
  createLlmProvider,
  type LlmProvider,
  type LlmProviderName,
  type LlmProviderOptions,
} from '../llm/provider.js';
import type {ComposeInput, ComposeOutput, ModelProvider} from './provider.js';
import {SYSTEM, materialFor, readModelJson} from './model_prompt.js';

export const DEFAULT_MODEL = 'claude-sonnet-5-5';

export type HostedOptions = LlmProviderOptions;

abstract class PolicyChatHostedProvider implements ModelProvider {
  abstract readonly id: string;
  private readonly llm: LlmProvider;

  constructor(name: LlmProviderName, options: HostedOptions = {}) {
    this.llm = createLlmProvider(name, options);
  }

  configured(): boolean {
    return this.llm.configured();
  }

  async compose(input: ComposeInput): Promise<ComposeOutput> {
    return readModelJson(
      await this.llm.generate({system: SYSTEM, user: materialFor(input)}),
    );
  }

  async composeStream(input: ComposeInput): Promise<ComposeOutput> {
    const chunks: string[] = [];
    for await (const chunk of this.llm.stream({
      system: SYSTEM,
      user: materialFor(input),
    }))
      chunks.push(chunk);
    return readModelJson(chunks.join(''));
  }
}

export class AnthropicProvider extends PolicyChatHostedProvider {
  readonly id: string;
  constructor(options: HostedOptions = {}) {
    super('anthropic', options);
    this.id = `anthropic:${options.model ?? DEFAULT_MODEL}`;
  }
}

export class OpenAiProvider extends PolicyChatHostedProvider {
  readonly id: string;
  constructor(
    options: HostedOptions & {
      label?: string;
      keyName?: string;
      defaultModel?: string;
    } = {},
  ) {
    // Legacy policy-chat compatibility: custom OpenAI-compatible credentials
    // remain sourced from the existing server environment setting.
    const name =
      options.label === 'openai-compatible' ? 'openai-compatible' : 'openai';
    super(name, {
      ...options,
      ...(options.keyName && name === 'openai-compatible'
        ? {apiKey: options.apiKey ?? process.env[options.keyName]}
        : {}),
    });
    this.id = `${options.label ?? 'openai'}:${options.model ?? options.defaultModel ?? (name === 'openai-compatible' ? 'default' : 'gpt-5')}`;
  }
}

export class GeminiProvider extends PolicyChatHostedProvider {
  readonly id: string;
  constructor(options: HostedOptions = {}) {
    super('gemini', options);
    this.id = `gemini:${options.model ?? 'gemini-2.5-pro'}`;
  }
}

/** Provider factories used by the existing per-agency policy-chat configuration. */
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
      }),
  };
}
