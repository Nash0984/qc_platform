// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads the manual and regulation sections that a test or screen names in its `@see` line, so each can be proposed as a link to the manual page with that section number.
 * @module manual/citations
 * @see X-19.1
 * @remarks
 * Data handled: header text of source files; no personal data.
 * Access: none - pure text reading.
 */

/** A section number: groups of digits joined by single dots, with one dot allowed at the end ("621", "621.3", "621.3."). */
const isSectionNumber = (tok: string): boolean =>
  tok
    .replace(/\.$/, "")
    .split(".")
    .every((part) => /^\d+$/.test(part));

/** Section numbers named in one `@see` text: Handbook sections (`Handbook 310 s.1120, 1140`, `ss.621.3, 622`) and CFR sections (`7 CFR 273.9(d)(6)(i)` gives `273.9`). Order kept, repeats removed. */
export function citedSections(see: string): string[] {
  const out: string[] = [];
  const add = (s: string) => {
    const t = s.replace(/\.$/, "");
    if (t && !out.includes(t)) out.push(t);
  };
  for (const m of see.matchAll(/Handbook\s+\d{3}\s+ss?\.\s*([\d.,\s]+)/g))
    for (const tok of m[1].split(/[,\s]+/)) if (isSectionNumber(tok)) add(tok);
  for (const m of see.matchAll(/\bCFR\s+(\d{3}\.\d+)/g)) add(m[1]);
  return out;
}

/** Every `@see` line of a file header, joined. */
export function seeText(source: string): string {
  const head = source.slice(
    0,
    source.indexOf("*/") > 0 ? source.indexOf("*/") : 4000,
  );
  return [...head.matchAll(/^[ \t]*\*[ \t]*@see[ \t]+([^\r\n]+)$/gm)]
    .map((m) => m[1])
    .join("; ");
}
