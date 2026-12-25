// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Parses unambiguous date and integer constants from captured source bodies as data.
 * @module rules/captured_source_constants
 * @remarks
 * Data handled: captured public TypeScript source files indexed by source-occurrences.json.
 * Access: read-only data parser; never executes or evaluates captured source code.
 * Constants with conflicting values across captured revisions are never guessed;
 * they are recorded separately so callers can report the exact conflict.
 */
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import {
  referenceDataPath,
  referenceDataRoot,
} from "../reference_data_storage/reference_data_location.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

export interface CapturedConstant<T> {
  value: T;
  sourceBodySha256s: string[];
}

export interface CapturedSourceConstants {
  unanimousDates: ReadonlyMap<string, CapturedConstant<string>>;
  conflictingDates: ReadonlyMap<string, string[]>;
  unanimousIntegers: ReadonlyMap<string, CapturedConstant<number>>;
  conflictingIntegers: ReadonlyMap<string, number[]>;
}

interface SourceBodyEntry {
  sha256: string;
  file: string;
  storageEncoding?: string;
}

interface SourceOccurrencesIndex {
  bodies?: SourceBodyEntry[];
  occurrences?: { path?: string; memberPath?: string; sha256: string }[];
}

const DATE_CONST_RE =
  /^(?:export )?const ([A-Z][A-Z0-9_]{1,80})(?: ?: ?Date)? ?= ?new Date\( ?['"](\d{4}-\d{2}-\d{2})['"] ?\)/;

const INT_CONST_RE =
  /^(?:export )?const ([A-Z][A-Z0-9_]{1,80})(?: ?: ?number)? ?= ?(-?\d[\d_]*)(?: ?;| ?\/\/|$)/;

const SNIPPET_EFFECTIVE_DATE_CONST_RE =
  /\beffectiveDate\s*:\s*([A-Z][A-Z0-9_]{1,80})\b/;

const SNIPPET_TAX_YEAR_CONST_RE = /\btaxYear\s*:\s*([A-Z][A-Z0-9_]{1,80})\b/;

const LOGIC_TEMPLATE_TOKEN_RE = /\$\{([A-Z][A-Z0-9_]{1,80})\}/g;

const validIsoDate = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === value
  );
};

let cachedRoot: string | undefined;
let cachedConstants: CapturedSourceConstants | undefined;

/**
 * The source files saved only as JSON or JSON lines. No line of JSON can start a TypeScript constant, so they are not opened.
 * One of them, a workbook export, is 60 MB unzipped. Reading it added about 200 MB and could stop a server with 512 MB.
 */
function jsonOnlyBodies(index: SourceOccurrencesIndex): Set<string> {
  const json = new Set<string>();
  const other = new Set<string>();
  for (const { path, memberPath, sha256 } of index.occurrences ?? [])
    (/\.jsonl?$/i.test(memberPath ?? path ?? "") ? json : other).add(sha256);
  return new Set([...json].filter((sha256) => !other.has(sha256)));
}

function readBodyText(entry: SourceBodyEntry): string | null {
  const filePath = referenceDataPath(
    `research/rules-mining/jawnarch-axioms/${entry.file}`,
  );
  if (!existsSync(filePath)) return null;
  const raw = readFileSync(filePath);
  const decoded = entry.storageEncoding === "gzip" ? gunzipSync(raw) : raw;
  return decoded.toString("utf8");
}

function loadConstants(): CapturedSourceConstants {
  const root = referenceDataRoot();
  if (cachedConstants && cachedRoot === root) return cachedConstants;

  const indexPath = referenceDataPath(
    "research/rules-mining/jawnarch-axioms/source-occurrences.json",
  );
  const dateValues = new Map<string, Map<string, Set<string>>>();
  const intValues = new Map<string, Map<number, Set<string>>>();

  if (existsSync(indexPath)) {
    const index = JSON.parse(
      readFileSync(indexPath, "utf8"),
    ) as SourceOccurrencesIndex;
    const jsonOnly = jsonOnlyBodies(index);
    for (const entry of index.bodies ?? []) {
      if (jsonOnly.has(entry.sha256)) continue;
      const text = readBodyText(entry);
      if (!text) continue;

      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim().replace(/\s+/g, " ");
        const dateMatch = DATE_CONST_RE.exec(line);
        if (dateMatch) {
          const [, name, isoDate] = dateMatch;
          if (!validIsoDate(isoDate)) continue;
          let byValue = dateValues.get(name);
          if (!byValue) {
            byValue = new Map();
            dateValues.set(name, byValue);
          }
          let bodies = byValue.get(isoDate);
          if (!bodies) {
            bodies = new Set();
            byValue.set(isoDate, bodies);
          }
          bodies.add(entry.sha256);
          continue;
        }

        const intMatch = INT_CONST_RE.exec(line);
        if (intMatch) {
          const [, name, rawInt] = intMatch;
          const parsed = Number(rawInt.replaceAll("_", ""));
          if (!Number.isSafeInteger(parsed)) continue;
          let byValue = intValues.get(name);
          if (!byValue) {
            byValue = new Map();
            intValues.set(name, byValue);
          }
          let bodies = byValue.get(parsed);
          if (!bodies) {
            bodies = new Set();
            byValue.set(parsed, bodies);
          }
          bodies.add(entry.sha256);
        }
      }
    }
  }

  const unanimousDates = new Map<string, CapturedConstant<string>>();
  const conflictingDates = new Map<string, string[]>();
  for (const [name, byValue] of dateValues.entries()) {
    if (byValue.size === 1) {
      const [[value, bodies]] = [...byValue.entries()];
      unanimousDates.set(name, {
        value,
        sourceBodySha256s: [...bodies].sort(comparePaths),
      });
    } else {
      conflictingDates.set(name, [...byValue.keys()].sort(comparePaths));
    }
  }

  const unanimousIntegers = new Map<string, CapturedConstant<number>>();
  const conflictingIntegers = new Map<string, number[]>();
  for (const [name, byValue] of intValues.entries()) {
    if (byValue.size === 1) {
      const [[value, bodies]] = [...byValue.entries()];
      unanimousIntegers.set(name, {
        value,
        sourceBodySha256s: [...bodies].sort(comparePaths),
      });
    } else {
      conflictingIntegers.set(
        name,
        [...byValue.keys()].sort((a, b) => a - b),
      );
    }
  }

  cachedRoot = root;
  cachedConstants = {
    unanimousDates,
    conflictingDates,
    unanimousIntegers,
    conflictingIntegers,
  };
  return cachedConstants;
}

/** Returns unambiguous and conflicting constants parsed as data from captured source bodies. */
export function capturedSourceConstants(): CapturedSourceConstants {
  return loadConstants();
}

export type RecoveredSnippetDate =
  | {
      status: "resolved";
      constantName: string;
      date: string;
      sourceBodySha256s: string[];
    }
  | {
      status: "conflicting";
      constantName: string;
      values: string[];
    }
  | { status: "none" };

/** Resolves an `effectiveDate: CONSTANT` reference in a captured source snippet without eval. */
export function recoverSnippetEffectiveDate(
  snippet: string,
): RecoveredSnippetDate {
  const match = SNIPPET_EFFECTIVE_DATE_CONST_RE.exec(snippet);
  if (!match) return { status: "none" };
  const constantName = match[1];
  const constants = loadConstants();
  const unanimous = constants.unanimousDates.get(constantName);
  if (unanimous) {
    return {
      status: "resolved",
      constantName,
      date: unanimous.value,
      sourceBodySha256s: unanimous.sourceBodySha256s,
    };
  }
  const conflicting = constants.conflictingDates.get(constantName);
  if (conflicting) {
    return { status: "conflicting", constantName, values: conflicting };
  }
  return { status: "none" };
}

export type RecoveredSnippetTaxYear =
  | {
      status: "resolved";
      constantName: string;
      year: number;
      sourceBodySha256s: string[];
    }
  | {
      status: "conflicting";
      constantName: string;
      values: number[];
    }
  | { status: "none" };

/** Resolves a `taxYear: CONSTANT` reference in a captured source snippet without eval. */
export function recoverSnippetTaxYear(
  snippet: string,
): RecoveredSnippetTaxYear {
  const match = SNIPPET_TAX_YEAR_CONST_RE.exec(snippet);
  if (!match) return { status: "none" };
  const constantName = match[1];
  const constants = loadConstants();
  const unanimous = constants.unanimousIntegers.get(constantName);
  if (unanimous && unanimous.value >= 1900 && unanimous.value <= 2100) {
    return {
      status: "resolved",
      constantName,
      year: unanimous.value,
      sourceBodySha256s: unanimous.sourceBodySha256s,
    };
  }
  const conflicting = constants.conflictingIntegers.get(constantName);
  if (conflicting) {
    return { status: "conflicting", constantName, values: conflicting };
  }
  return { status: "none" };
}

export interface ResolvedLogicTemplate {
  logic: string;
  resolvedConstants: {
    name: string;
    value: number;
    sourceBodySha256s: string[];
  }[];
  conflictingConstant: { name: string; values: number[] } | null;
}

/** Substitutes unanimous captured integer constants for `${CONST}` tokens in Z3 logic as data. */
export function resolveLogicTemplateTokens(
  source: string,
): ResolvedLogicTemplate {
  if (!source.includes("${")) {
    return { logic: source, resolvedConstants: [], conflictingConstant: null };
  }
  const constants = loadConstants();
  const resolved = new Map<
    string,
    { name: string; value: number; sourceBodySha256s: string[] }
  >();
  let conflictingConstant: { name: string; values: number[] } | null = null;
  const logic = source.replace(
    LOGIC_TEMPLATE_TOKEN_RE,
    (full, name: string) => {
      const unanimous = constants.unanimousIntegers.get(name);
      if (unanimous) {
        resolved.set(name, {
          name,
          value: unanimous.value,
          sourceBodySha256s: unanimous.sourceBodySha256s,
        });
        return String(unanimous.value);
      }
      const conflicting = constants.conflictingIntegers.get(name);
      if (conflicting && !conflictingConstant) {
        conflictingConstant = { name, values: conflicting };
      }
      return full;
    },
  );
  return {
    logic,
    resolvedConstants: [...resolved.values()],
    conflictingConstant,
  };
}
