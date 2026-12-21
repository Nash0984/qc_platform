// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The three-way merge a case page uses when a save meets a newer record: it keeps each side's change where the two sides changed different parts, and refuses where both changed the same part differently.
 * @module lib/save_merge
 * @remarks
 * Data handled: the saved case fields passed in (findings, narratives, QC figures); no personal data is read or stored here.
 * Access: none - pure computation; the case page decides who may save.
 */
export const sameValue = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
const isPlain = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x);
/**
 * Three-way merge of one saved field: `base` is what the page showed when the change was made, `mine` the change, `theirs` the newest record.
 * Parts only one side changed are kept; objects merge key by key; lists merge item by item, or as items added or removed.
 * Null when both sides changed the same part in different ways, so the page refuses rather than overwrite.
 */
export function merge3(
  base: unknown,
  mine: unknown,
  theirs: unknown,
): { value: unknown } | null {
  if (sameValue(mine, base)) return { value: theirs };
  if (sameValue(theirs, base) || sameValue(mine, theirs))
    return { value: mine };
  if (Array.isArray(base) && Array.isArray(mine) && Array.isArray(theirs)) {
    if (base.length === mine.length && base.length === theirs.length) {
      const out: unknown[] = [];
      for (let i = 0; i < base.length; i++) {
        const m = merge3(base[i], mine[i], theirs[i]);
        if (!m) return null;
        out.push(m.value);
      }
      return { value: out };
    }
    const has = (xs: unknown[], x: unknown) => xs.some((y) => sameValue(x, y));
    if (mine.every((x) => has(base, x))) {
      const gone = base.filter((x) => !has(mine, x));
      return { value: theirs.filter((x) => !has(gone, x)) };
    }
    if (base.every((x) => has(mine, x)))
      return {
        value: (theirs as unknown[]).concat(
          (mine as unknown[]).filter((x) => !has(base, x)),
        ),
      };
    return null;
  }
  if (isPlain(base) && isPlain(mine) && isPlain(theirs)) {
    const out: Record<string, unknown> = {};
    for (const k of new Set([
      ...Object.keys(base),
      ...Object.keys(mine),
      ...Object.keys(theirs),
    ])) {
      const m = merge3(base[k], mine[k], theirs[k]);
      if (!m) return null;
      if (m.value !== undefined) out[k] = m.value;
    }
    return { value: out };
  }
  return null;
}
