// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Groups the keyword-search passages of each stored source document into sections of about 500 to 1,500 tokens, cut at regulation section headings where it can, for the policy chat's meaning-based search. Each section keeps the ids of the passages it covers.
 * @module domain/policy_chat/sections
 * @see settings/sources (stored source documents)
 * @remarks
 * Data handled: none - policy text only.
 * Access: none - pure computation.
 */
import type {Chunk} from './retrieval.js';

/** One section of a source document: the passages it covers and their joined text, which is what gets embedded. */
export interface Section {
  /** sec:<source id>#<n>, numbered in document order. */
  id: string;
  sourceId: string;
  citation: string;
  jurisdiction?: string;
  /** The first section heading inside the text, such as "§ 275.11 sampling"; absent when the text has none. */
  heading?: string;
  /** The keyword-search passage ids (src:<source id>#<n>) the section covers, in order. */
  passageIds: string[];
  text: string;
}

/**
 * Section size in characters. Embedding guidance puts a retrieval chunk at about 500 to 1,500 tokens; at about 4 characters
 * per token for English text (OpenAI tokenizer guide), a section is closed once it reaches 2,000 characters at a heading
 * and always before it would pass 6,000.
 */
export const SECTION_MIN_CHARS = 2000;
export const SECTION_MAX_CHARS = 6000;

/**
 * A regulation section heading in the stored (lower-case) text: "§ 275.11 sampling" and "§ 273.9 income and deductions" match;
 * "§ 275.11(b)", "see 275.11" and "§ 275.11 and 275.12" do not, because a heading has a title word, not a joining word, after the number.
 * https://regex101.com/?flavor=javascript&regex=%C2%A7%5Cs%3F%5Cd%2B%5C.%5Cd%2B%5Ba-z%5D%3F%20(%3F!(%3Fand%7Cor%7Cthrough%7Cto%7Cof%7Cin)%5Cb)%5Ba-z%5D%5B%5E.%5D%7B0%2C80%7D&flags=g&testString=%C2%A7%20275.11%20sampling.%0A%C2%A7%20275.11(b)%0Asee%20275.11%0A%C2%A7%20275.11%20and%20275.12
 */
const HEADING =
  /§\s?\d+\.\d+[a-z]? (?!(?:and|or|through|to|of|in)\b)[a-z][^.]{0,80}/;

/** The source id inside a passage id: src:ecfr-7cfr-275#12 gives ecfr-7cfr-275. */
const sourceOf = (passageId: string): string =>
  passageId.slice('src:'.length, passageId.lastIndexOf('#'));

/**
 * Cuts each document's passages into sections. A new section starts at a passage that holds a heading once the current
 * section has SECTION_MIN_CHARS, or at any passage that would push it past SECTION_MAX_CHARS. Sections never cross documents.
 * Passages carry one sentence of overlap already (retrieval.ts sourceChunks), so sections add none.
 */
export function sectionsOf(passages: readonly Chunk[]): Section[] {
  const out: Section[] = [];
  let group: Chunk[] = [];
  let numberInSource = 0;
  let source = '';
  const close = (): void => {
    if (!group.length) return;
    const text = group.map(c => c.text).join(' ');
    const first = group[0];
    out.push({
      id: `sec:${source}#${numberInSource++}`,
      sourceId: source,
      citation: first.citation,
      jurisdiction: first.jurisdiction,
      heading: HEADING.exec(text)?.[0].trim(),
      passageIds: group.map(c => c.id),
      text,
    });
    group = [];
  };
  for (const c of passages.filter(p => p.kind === 'source')) {
    const from = sourceOf(c.id);
    if (from !== source) {
      close();
      source = from;
      numberInSource = 0;
    }
    const size = group.reduce((n, g) => n + g.text.length + 1, 0);
    const atHeading = HEADING.test(c.text) && size >= SECTION_MIN_CHARS;
    if (group.length && (atHeading || size + c.text.length > SECTION_MAX_CHARS))
      close();
    group.push(c);
  }
  close();
  return out;
}
