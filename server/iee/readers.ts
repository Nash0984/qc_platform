// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reads extract files from an eligibility system (delimited, fixed-width, JSON lines) into rows: a bad header, a wrong trailer count, an empty or binary file refuses the whole file, and a bad row is rejected by line number alone.
 * @module iee/readers
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: Raw extract text passes through memory only; nothing is written and rejects keep a reason and line number, never content.
 * Access: none - pure computation; reading is read-only and the caller decides who loads.
 */
export type Row = Record<string, string>;
export interface ReadResult {
  rows: Row[];
  rejects: { line: number; reason: string }[];
}
export class ExtractRefused extends Error {
  constructor(public reason: string) {
    super(`extract refused: ${reason}`);
    this.name = "ExtractRefused";
  }
}

export const LIMITS = { bytes: 256 * 1024 * 1024, fieldChars: 4000 } as const;

function splitLine(line: string, d: string, ln: number): string[] {
  const out: string[] = [];
  let f = "";
  let inQ = false;
  let afterQ = false;
  let start = true;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) {
      if (c === '"') {
        if (line[i + 1] === '"') {
          f += '"';
          i++;
        } else {
          inQ = false;
          afterQ = true;
        }
      } else f += c;
      continue;
    }
    if (c === d) {
      out.push(f);
      f = "";
      afterQ = false;
      start = true;
      continue;
    }
    if (afterQ) throw new Error(`text after a closing quote on line ${ln}`);
    if (c === '"') {
      if (!start)
        throw new Error(`quote inside an unquoted field on line ${ln}`);
      inQ = true;
      start = false;
      continue;
    }
    start = false;
    f += c;
  }
  if (inQ) throw new Error(`unterminated quote on line ${ln}`);
  out.push(f);
  return out;
}
const lines = (text: string) =>
  (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text).split(/\r\n|\n|\r/);
const guard = (text: string) => {
  if (text.length > LIMITS.bytes) throw new ExtractRefused("file_too_large");
  if (text.includes("\u0000"))
    throw new ExtractRefused("binary_or_wrong_encoding");
};

/** Delimited text. The header must match `columns` exactly; a bad header refuses the whole file, a bad row is rejected on its own. `trailerCount` (when the layout has one) must equal the data rows. */
export function readDelimited(
  text: string,
  o: { delimiter: string; columns: string[]; trailerCount?: number },
): ReadResult {
  guard(text);
  const ls = lines(text).filter((l, i, a) => l !== "" || i < a.length - 1);
  while (ls.length && ls[ls.length - 1] === "") ls.pop();
  if (!ls.length) throw new ExtractRefused("empty_file");
  let head: string[];
  try {
    head = splitLine(ls[0], o.delimiter, 1);
  } catch {
    throw new ExtractRefused("header_unreadable");
  }
  if (
    head.length !== o.columns.length ||
    head.some((h, i) => h.trim() !== o.columns[i])
  )
    throw new ExtractRefused("header_mismatch");
  const rows: Row[] = [];
  const rejects: ReadResult["rejects"] = [];
  for (let i = 1; i < ls.length; i++) {
    if (ls[i] === "") continue;
    try {
      const cells = splitLine(ls[i], o.delimiter, i + 1);
      if (cells.length !== o.columns.length) {
        rejects.push({ line: i + 1, reason: "column_count" });
        continue;
      }
      if (cells.some((c) => c.length > LIMITS.fieldChars)) {
        rejects.push({ line: i + 1, reason: "field_too_long" });
        continue;
      }
      rows.push(Object.fromEntries(o.columns.map((c, k) => [c, cells[k]])));
    } catch (e) {
      rejects.push({ line: i + 1, reason: (e as Error).message });
    }
  }
  if (
    o.trailerCount !== undefined &&
    o.trailerCount !== rows.length + rejects.length
  )
    throw new ExtractRefused("trailer_count_mismatch");
  return { rows, rejects };
}

/** Fixed-width text: each field is [name, start (0-based), length]. A line of the wrong length is rejected on its own. */
export function readFixedWidth(
  text: string,
  o: {
    fields: [string, number, number][];
    width: number;
    trailerCount?: number;
  },
): ReadResult {
  guard(text);
  const ls = lines(text);
  while (ls.length && ls[ls.length - 1] === "") ls.pop();
  if (!ls.length) throw new ExtractRefused("empty_file");
  const rows: Row[] = [];
  const rejects: ReadResult["rejects"] = [];
  ls.forEach((l, i) => {
    if (l.length !== o.width)
      rejects.push({ line: i + 1, reason: "record_length" });
    else
      rows.push(
        Object.fromEntries(
          o.fields.map(([n, s, w]) => [n, l.slice(s, s + w).trim()]),
        ),
      );
  });
  if (o.trailerCount !== undefined && o.trailerCount !== ls.length)
    throw new ExtractRefused("trailer_count_mismatch");
  return { rows, rejects };
}

/** One JSON object per line; values are kept as strings so the mapper sees the same shape from every transport. */
export function readJsonLines(
  text: string,
  o: { columns: string[] },
): ReadResult {
  guard(text);
  const ls = lines(text);
  while (ls.length && ls[ls.length - 1] === "") ls.pop();
  if (!ls.length) throw new ExtractRefused("empty_file");
  const rows: Row[] = [];
  const rejects: ReadResult["rejects"] = [];
  ls.forEach((l, i) => {
    try {
      const o2 = JSON.parse(l) as Record<string, unknown>;
      if (o2 === null || typeof o2 !== "object" || Array.isArray(o2))
        throw new Error("not_an_object");
      rows.push(
        Object.fromEntries(
          o.columns.map((c) => {
            const v = Object.hasOwn(o2, c) ? o2[c] : undefined;
            return [c, v === undefined || v === null ? "" : String(v)];
          }),
        ),
      );
    } catch {
      rejects.push({ line: i + 1, reason: "not_json_object" });
    }
  });
  return { rows, rejects };
}
