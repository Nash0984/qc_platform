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
import { OVERLAP_LIMIT, type Chunk } from "./retrieval.js";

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
 * A regulation section heading in the stored (lower-case) text. eCFR text puts a heading at the start of the text, after a sentence ends,
 * or after the bracketed Federal Register history of the section before ("... oct. 17, 1996] § 273.7 work provisions"), or after a subpart title ("subpart a-administration § 275.1 general scope and purpose").
 * "§ 275.11 sampling" there matches; "§ 275.11(b)", "see 275.11", "§ 275.11 and 275.12" and a cross-reference inside a sentence
 * ("as defined in § 271.2 for purposes of this part", "the time limit of § 273.24 shall") do not.
 */
const HEADING =
  /(?<=^|[.\]]\s|subpart [a-z]+-[^.§]{1,80}\s)§\s?\d+\.\d+[a-z]? (?!(?:and|or|through|to|of|in)\b)[a-z][^.]{0,80}/;

/**
 * Joins a group's passages without the sentence each one repeats from the passage before (retrieval.ts sourceChunks carries
 * one sentence of overlap), so the embedded text holds each sentence once. The repeat is the longest start of the passage,
 * ending before a space and at most OVERLAP_LIMIT characters, that the passage before ends with as a whole sentence (after ".", ";" or ":", where sourceChunks splits).
 */
export function joinWithoutOverlap(group: readonly Chunk[]): string {
  let text = group[0]?.text ?? "";
  for (let i = 1; i < group.length; i++) {
    const prev = group[i - 1].text,
      cur = group[i].text;
    let cut = 0;
    for (
      let k = cur.indexOf(" ");
      k > 0 && k <= OVERLAP_LIMIT;
      k = cur.indexOf(" ", k + 1)
    ) {
      const head = cur.slice(0, k);
      if (
        prev.endsWith(head) &&
        (prev.length === k || /[.;:]\s$/.test(prev.slice(0, prev.length - k)))
      )
        cut = k + 1;
    }
    text += ` ${cur.slice(cut)}`;
  }
  return text;
}

/** The source id inside a passage id: src:ecfr-7cfr-275#12 gives ecfr-7cfr-275. */
const sourceOf = (passageId: string): string =>
  passageId.slice("src:".length, passageId.lastIndexOf("#"));

/**
 * Cuts each document's passages into sections. A new section starts at a passage that holds a heading once the current
 * section has SECTION_MIN_CHARS, or at any passage that would push it past SECTION_MAX_CHARS. Sections never cross documents.
 * The sentence each passage repeats from the one before is left out of the section text (joinWithoutOverlap).
 */
export function sectionsOf(passages: readonly Chunk[]): Section[] {
  const out: Section[] = [];
  let group: Chunk[] = [];
  let numberInSource = 0;
  let source = "";
  const close = (): void => {
    if (!group.length) return;
    const text = joinWithoutOverlap(group);
    const first = group[0];
    out.push({
      id: `sec:${source}#${numberInSource++}`,
      sourceId: source,
      citation: first.citation,
      jurisdiction: first.jurisdiction,
      heading: HEADING.exec(text)?.[0].trim(),
      passageIds: group.map((c) => c.id),
      text,
    });
    group = [];
  };
  for (const c of passages.filter((p) => p.kind === "source")) {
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
