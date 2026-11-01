// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The rules of the Add a finding form: which natures an element allows, that changing the element clears a nature that no longer fits, and which of items 12, 13, 14, 17, 18 and 19 the reviewer still has to choose before a finding can be saved.
 * @module pages/finding_form
 * @see Handbook 310 Appendix C, items 12-19
 * @remarks
 * Data handled: none - code numbers only.
 * Access: none - pure computation; the case page decides who may add a finding.
 */
export interface FindingChoices {
  elem?: number;
  nature?: number;
  cause?: number;
  discovery?: number;
  verified?: number;
  occurrence?: number;
}

/** The numbers of the FNS-380-1 items a reviewer must choose, with the choice each one is read from. */
const CHOSEN_ITEMS: [item: number, key: keyof FindingChoices][] = [
  [12, 'elem'],
  [13, 'nature'],
  [14, 'cause'],
  [17, 'discovery'],
  [18, 'verified'],
  [19, 'occurrence'],
];

/** The natures the chosen element allows, or every nature when no element is chosen or the element has no list of its own. */
export function allowedNatures(
  byElement: Record<string, number[]>,
  all: Record<string, string>,
  elem?: number,
): string[] {
  const own = elem === undefined ? undefined : byElement[String(elem)];
  return own ? own.map(String) : Object.keys(all);
}

/** The chosen nature when the element still allows it; otherwise nothing is chosen, so changing the element clears a nature that no longer fits. */
export function chosenNature(
  allowed: string[],
  nature?: number,
): number | undefined {
  return nature !== undefined && allowed.includes(String(nature))
    ? nature
    : undefined;
}

/** The item numbers still to choose, in order. Empty when the finding can be saved. */
export function itemsToChoose(
  v: FindingChoices,
  nature: number | undefined,
): number[] {
  return CHOSEN_ITEMS.filter(
    ([, key]) => (key === 'nature' ? nature : v[key]) === undefined,
  ).map(([item]) => item);
}

/** "items 13 and 17", "items 12, 13 and 19" or "item 14": the numbers in plain words. */
export function itemsInWords(items: number[]): string {
  if (items.length === 1) return `item ${items[0]}`;
  return `items ${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}
