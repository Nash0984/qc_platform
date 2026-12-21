// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Splits a policy question into its parts and names each part that no stored rule, source or manual passage covers, so a half-covered question is answered with the gap named.
 * @module domain/policy_chat/coverage
 * @see X-19.12
 * @remarks
 * Data handled: the question text supplied by the caller and policy passages; nothing is stored.
 * Access: none - pure computation; the caller enforces access.
 */
import { tokens, type Chunk } from "./retrieval.js";

/** Joins between two questions in one sentence: "..., and what is ...", "...; also how ...". */
const SENTENCE_BREAK = /[?;]+|\. /;
const CLAUSE_JOIN =
  /(?:, | )(?:and|also|plus) (?=(?:what|how|when|where|which|who|whom|whose|why|is|are|was|were|does|do|did|can|could|should|must|will|would|may)\b)/i;

/** The parts of a question, in the order asked. A part with no content words (only "and", "the", and so on) is dropped. */
export function questionParts(question: string): string[] {
  return question
    .replace(/\s+/g, " ")
    .split(SENTENCE_BREAK)
    .flatMap((piece) => piece.split(CLAUSE_JOIN))
    .map((s) => s.trim())
    .filter((s) => tokens(s).length > 0);
}

const chunkWords = new WeakMap<Chunk, Set<string>>();
const wordsOf = (c: Chunk) => {
  let w = chunkWords.get(c);
  if (!w) chunkWords.set(c, (w = new Set(tokens(`${c.label} ${c.text}`))));
  return w;
};

/**
 * The parts of a question that nothing covers. A part is covered when one passage found for it holds at least half of the part's content words
 * (rounded up), so a single shared word such as "household" does not count as cover. A one-part question is never split, because a question nothing covers
 * already gets no passages and no answer.
 */
export async function uncoveredParts(
  question: string,
  find: (part: string) => Promise<Chunk[]>,
): Promise<string[]> {
  const parts = questionParts(question);
  if (parts.length < 2) return [];
  const out: string[] = [];
  for (const part of parts) {
    const want = [...new Set(tokens(part))];
    const need = Math.ceil(want.length / 2);
    const hits = await find(part);
    const covered = hits.some(
      (c) => want.filter((w) => wordsOf(c).has(w)).length >= need,
    );
    if (!covered) {
      let end = part.length;
      while (end > 0 && /[\s,.]/.test(part[end - 1])) end--;
      out.push(part.slice(0, end));
    }
  }
  return out;
}
