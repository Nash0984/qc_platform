// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The instructions and message layout every hosted model provider shares, and the reader of the JSON a model must return, so each provider differs only in how it calls its service.
 * @module domain/policy_chat/model_prompt
 * @see X-10; S-15
 * @remarks
 * Data handled: builds text from the question, earlier questions, cited passages and case figures (dollar amounts and codes, no names); nothing is stored here.
 * Access: none - pure computation; the caller enforces access.
 */
import type {ComposeInput, ComposeOutput} from './provider.js';

export const SYSTEM = `You word answers for state SNAP quality control staff. Use ONLY the passages and computed values supplied. Rules:
1. Never calculate. Quote computed values exactly as given.
2. State no number that is not in the supplied material.
3. Cite every statement with the ids of the passages or values it rests on.
4. If the material does not answer the question, say so plainly and cite nothing you did not use. Name each part listed as not covered, and do not answer it.
5. Write plain language at about an 8th grade reading level, in short sentences.
6. You advise only. You never decide a finding, a computation or a stage.
Reply with one JSON object and nothing else: {"text": "<answer>", "cites": ["<id>", ...]}`;

/** The one user message every provider sends: earlier questions, the question, computed values, then passages, each with the id the answer must cite. */
export function materialFor(input: ComposeInput): string {
  return [
    ...(input.earlier?.length
      ? [`Earlier questions in this conversation: ${input.earlier.join(' | ')}`]
      : []),
    `Question (as of ${input.rulesInForceOn}): ${input.question}`,
    ...(input.notCoveredBySources?.length
      ? [
          `Not covered by any stored rule, source or manual passage: ${input.notCoveredBySources.join(' | ')}`,
        ]
      : []),
    'Computed values:',
    ...input.computed.map(c => `[${c.id}] ${c.label}: ${c.value}`),
    'Passages:',
    ...input.passages.map(p => `[${p.id}] ${p.label}\n${p.text}`),
  ].join('\n');
}

/** Reads the model's reply. Anything that is not the asked-for JSON shape is an engine error, so the chat refuses (X-19.12). */
export function readModelJson(raw: string): ComposeOutput {
  const json = raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1);
  let out: {text?: unknown; cites?: unknown};
  try {
    out = JSON.parse(json);
  } catch {
    throw new Error('The model did not return the JSON shape asked for');
  }
  if (typeof out.text !== 'string' || !Array.isArray(out.cites))
    throw new Error('The model reply is missing text or cites');
  return {text: out.text, cites: out.cites.map(String)};
}
