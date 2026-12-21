// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scores how hard a piece of English text is to read, as a US school grade (Flesch-Kincaid), so a letter can be checked against the reading level the State sets, and splits text into sentences so the copy gate (scripts/check_copy.ts) can hold each one to the copy standard's 25 word limit.
 * @module domain/reading_level
 * @see X-13.1
 * @remarks
 * Data handled: text passed in only; nothing is stored here.
 * Access: none; a pure function.
 */

/** The longest sentence the copy standard allows, in words (docs/COPY_STANDARD.md, "Reading level and sentences"). */
export const MAX_SENTENCE_WORDS = 25;

/** A web address is read as one link, not scored as a long word, so the length of a configured address never changes a result. */
const WEB_ADDRESS = /\bhttps?:\/\/\S*[^\s.,;:!?)"'”]/gi;

/** Splits prose into sentences at a full stop, question mark or exclamation mark that is followed by a capital letter, a digit, a quote or a bracket. A web address keeps its own last character, so a full stop after it ends the sentence. A web address counts as one word. An abbreviation such as "e.g." before a capital letter splits early, which can only make a sentence look shorter. */
export function sentences(text: string): string[] {
  return text
    .replace(WEB_ADDRESS, "link")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?]["”')\]]?) (?=["“'([]?[A-Z0-9])/)
    .filter((s) => /[A-Za-z]/.test(s));
}

/** The number of words in a sentence: each space-separated piece that holds a letter or a digit, so "7 CFR 273.10(c)" is three words and a merge field is one. A dash on its own is not a word. */
export function wordCount(sentence: string): number {
  return (
    sentence.replace(/\{\{[^{}]*\}\}/g, "item").match(/\S+/g) ?? []
  ).filter((w) => /[A-Za-z0-9]/.test(w)).length;
}

/** Counts syllables by vowel groups, with the usual adjustments for a silent final "e". It is an estimate, which is all a grade-level check needs. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const n = (
    w
      .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "")
      .replace(/^y/, "")
      .match(/[aeiouy]{1,2}/g) ?? []
  ).length;
  return Math.max(1, n);
}

/** The Flesch-Kincaid grade of English text, to one decimal. Merge fields such as {{case_number}} are counted as one short word each, and web addresses are not scored. Null when there is nothing to score. */
export function gradeLevel(text: string): number | null {
  const clean = text
    .replace(WEB_ADDRESS, " ")
    .replace(/\{\{\s*[a-z_]+\s*\}\}/g, "item");
  const words = clean.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  if (!words.length) return null;
  const sentences = Math.max(
    1,
    clean
      .split(/\s+/)
      .filter((token) => token.length > 0 && /[.!?]$/.test(token)).length,
  );
  const syl = words.reduce((a, w) => a + syllables(w), 0);
  const g =
    0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
  return Math.round(Math.max(0, g) * 10) / 10;
}
