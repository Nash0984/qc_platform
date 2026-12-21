// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Turns the two text files of an extract into a load: reads each with the layout its approved mapping declares, maps them to canonical cases, and returns what the extract store records. A refused file refuses the whole load.
 * @module iee/load_extract
 * @see docs/IEE_ADAPTERS_DESIGN.md
 * @remarks
 * Data handled: raw extract text passes through memory only; the case number is reduced to a keyed digest, with the key derived from the deployment's data key.
 * Access: none - pure computation; the caller checks iee:load.
 */
import { createHmac } from "node:crypto";
import { mapExtract, type FileLayout, type Mapping } from "./mapping.js";
import {
  readDelimited,
  readFixedWidth,
  readJsonLines,
  type ReadResult,
} from "./readers.js";
import type { LoadInput } from "./saved_extracts.js";

function readWith(text: string, l: FileLayout): ReadResult {
  if (l.format === "delimited")
    return readDelimited(text, {
      delimiter: l.delimiter,
      columns: l.columns,
      trailerCount: l.trailerCount,
    });
  if (l.format === "fixed")
    return readFixedWidth(text, { width: l.width, fields: l.fields });
  return readJsonLines(text, { columns: l.columns });
}

/** The keyed-digest key for case numbers, derived from the deployment's data key so it is never a code constant and never leaves the server. */
export const caseKeyFrom = (dataKey: Buffer): string =>
  createHmac("sha256", dataKey).update("iee-case-key-v1").digest("hex");

/** Reads both files with the layout the approved mapping declares and maps them. A file the reader refuses refuses the whole load (the error is thrown, nothing is returned). */
export function prepareLoad(
  mapping: Mapping,
  texts: { cases: string; members: string },
  sourceLabel: string,
  caseKey: string,
): LoadInput {
  const c = readWith(texts.cases, mapping.files.cases),
    m = readWith(texts.members, mapping.files.members);
  return {
    sourceLabel,
    mapping,
    fileTexts: [texts.cases, texts.members],
    mapped: mapExtract(mapping, { cases: c.rows, members: m.rows }, caseKey),
    readRejects: [
      { source: "cases", rejects: c.rejects },
      { source: "members", rejects: m.rejects },
    ],
  };
}
