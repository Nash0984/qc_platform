// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scores how hard a piece of English text is to read, as a US school grade (Flesch-Kincaid), so a letter can be checked against the reading level the State sets.
 * @module domain/reading_level
 * @see X-13.1
 * @remarks
 * Data handled: text passed in only; nothing is stored here.
 * Access: none; a pure function.
 */

/** Counts syllables by vowel groups, with the usual adjustments for a silent final "e". It is an estimate, which is all a grade-level check needs. */
export function syllables(word: string): number {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const n = (
    w
      .replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '')
      .replace(/^y/, '')
      .match(/[aeiouy]{1,2}/g) ?? []
  ).length;
  return Math.max(1, n);
}

/** The Flesch-Kincaid grade of English text, to one decimal. Merge fields such as {{case_number}} are counted as one short word each. Null when there is nothing to score. */
export function gradeLevel(text: string): number | null {
  const clean = text.replace(/\{\{\s*[a-z_]+\s*\}\}/g, 'item');
  const words = clean.match(/[A-Za-z][A-Za-z'’-]*/g) ?? [];
  if (!words.length) return null;
  const sentences = Math.max(1, (clean.match(/[.!?]+(\s|$)/g) ?? []).length);
  const syl = words.reduce((a, w) => a + syllables(w), 0);
  const g =
    0.39 * (words.length / sentences) + 11.8 * (syl / words.length) - 15.59;
  return Math.round(Math.max(0, g) * 10) / 10;
}
