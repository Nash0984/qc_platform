// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines the model-provider interface behind the policy chat, a placeholder provider that is never configured, and the check a model's answer must pass: cite only what it was given, cite something, and state no number not in the supplied material.
 * @module domain/policy_chat/provider
 * @see X-10
 * @remarks
 * Data handled: passages and computed case values (dollar amounts and codes, no names) are handed to whichever provider the State configures; the placeholder sends nothing.
 * Access: none - pure computation; caller enforces access.
 */
export interface Passage {
  id: string;
  label: string;
  text: string;
}
export interface ComputedFact {
  id: string;
  label: string;
  value: string;
}
/** `earlier` holds the person's previous questions in the same conversation, oldest first; it carries no answers, so a model never builds on its own earlier wording. */
export interface ComposeInput {
  question: string;
  rulesInForceOn: string;
  passages: Passage[];
  computed: ComputedFact[];
  earlier?: string[];
  /** X-19.12: parts of the question no supplied passage covers. The answer must say so and must not answer them. */
  notCoveredBySources?: string[];
}
export interface ComposeOutput {
  text: string;
  cites: string[];
}

export interface ModelProvider {
  readonly id: string;
  /** False until credentials and a model are set up. The chat then answers from the rules engine and the sources alone. */
  configured(): boolean;
  compose(input: ComposeInput): Promise<ComposeOutput>;
  /** Uses the provider's native stream; the caller still checks the complete output before display. */
  composeStream?(input: ComposeInput): Promise<ComposeOutput>;
}

export class PlaceholderProvider implements ModelProvider {
  readonly id = "placeholder";
  configured(): boolean {
    return false;
  }
  async compose(): Promise<ComposeOutput> {
    throw new Error("No model provider has been chosen for this deployment");
  }
}

/** Register a real provider here and name it in config (policyChat.provider); until the State chooses one the placeholder is used. */
export const PROVIDERS: Record<string, () => ModelProvider> = {
  placeholder: () => new PlaceholderProvider(),
};
export function providerFor(
  id: string,
  extra: Record<string, () => ModelProvider> = {},
): ModelProvider {
  const all = new Map(Object.entries({ ...PROVIDERS, ...extra }));
  const make = all.get(id);
  if (!make) throw new Error(`Unknown policy chat provider "${id}"`);
  return make();
}

const NUM = /\d[\d,]*(?:\.\d+)?/g;
const norm = (s: string) => s.replace(/,/g, "").replace(/^0+(?=\d)/, "");
/**
 * What a model's answer must satisfy before it is shown: it cites only what it was given, cites at least one thing, and states no number
 * that is not in the material it was given. Anything else is thrown away and the sources are shown on their own, with the reason logged.
 */
export function checkModelOutput(
  out: ComposeOutput,
  input: ComposeInput,
): string | null {
  const allowedIds = new Set([
    ...input.passages.map((p) => p.id),
    ...input.computed.map((c) => c.id),
  ]);
  if (!out.text.trim()) return "empty answer";
  if (!out.cites.length) return "no citations";
  const bad = out.cites.find((c) => !allowedIds.has(c));
  if (bad) return `cites "${bad}", which was not supplied`;
  const material = [
    ...input.passages.map((p) => p.text),
    ...input.computed.map((c) => `${c.label} ${c.value}`),
    input.question,
    input.rulesInForceOn,
  ].join(" ");
  const known = new Set((material.match(NUM) ?? []).map(norm));
  const stray = (out.text.match(NUM) ?? [])
    .map(norm)
    .find((n) => !known.has(n));
  if (stray)
    return `states the number ${stray}, which is not in the supplied material`;
  return null;
}
