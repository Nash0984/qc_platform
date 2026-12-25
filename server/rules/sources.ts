// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Finds the stored copies of the documents rules are quoted from (settings/sources), confirms each copy matches its digest, and confirms a tier 0 or 1 rule's quoted passage appears in them. Node only.
 * @module rules/sources
 * @see settings/sources/manifest.json; docs/rules-layout.md
 * @remarks
 * Data handled: none - public policy documents and rule records only.
 * Access: none - reads local files.
 */
import { referenceDataPath } from "../reference_data_storage/reference_data_location.js";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { personApproval } from "./provenance.js";
import type { RuleRecord } from "./types.js";

/** Who approved a rule, in the words its record holds, or null when no person approved it. */
export function approverOf(source: RuleRecord["source"]): string | null {
  return personApproval(source.verifiedBy);
}

export interface SourceDocument {
  id: string;
  title: string;
  documentType: string;
  /** Two-letter State code when the document is one State's; absent for federal material, which every State sees. */ jurisdiction?: string;
  citation: string;
  url: string;
  retrievedAt: string;
  note?: string;
  edition?: string;
  /** Stored original (XML or text). Absent when only the extracted text is kept. */
  file?: string;
  /** Digest of the document as read: the stored original when there is one, otherwise the original that was supplied. */
  sha256: string;
  /** Extracted text kept in place of an original that is not stored, and its own digest. */
  textFile?: string;
  textSha256?: string;
}

/** The folder of stored source documents. Read at each call, so a start-up that moved the reference data to the cache folder is seen. */
export const sourcesDir = () => referenceDataPath("settings/sources");

export function loadSourceManifest(dir = sourcesDir()): SourceDocument[] {
  return JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"))
    .sources as SourceDocument[];
}

const digest = (b: Buffer) =>
  "sha256:" + createHash("sha256").update(b).digest("hex");

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};
function decode(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(Number.parseInt(h, 16)),
    )
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);
}

/** Lower-case, one-space text with quotes and dashes made plain, so a quote still matches after layout and punctuation differences. */
export function normalizeText(t: string): string {
  return t
    .normalize("NFKC")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** The searchable text of a stored document. XML has its tags removed; text is used as it is. */
export function documentText(doc: SourceDocument, dir = sourcesDir()): string {
  const file = doc.textFile ?? doc.file!;
  const raw = readFileSync(join(dir, file), "utf8");
  return normalizeText(
    file.endsWith(".xml") ? decode(raw.replace(/<[^<>]+>/g, " ")) : raw,
  );
}

/** Problems with the stored copies themselves: a missing file, or a file that no longer matches its recorded digest. */
export function manifestProblems(
  docs = loadSourceManifest(),
  dir = sourcesDir(),
): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const d of docs) {
    if (ids.has(d.id)) out.push(`${d.id}: listed twice`);
    ids.add(d.id);
    if (!d.file && !d.textFile) {
      out.push(`${d.id}: names no stored file`);
      continue;
    }
    try {
      if (d.file) {
        if (digest(readFileSync(join(dir, d.file))) !== d.sha256)
          out.push(`${d.id}: stored file ${d.file} does not match its digest`);
      }
      if (
        d.textFile &&
        digest(readFileSync(join(dir, d.textFile))) !== d.textSha256
      )
        out.push(
          `${d.id}: stored text ${d.textFile} does not match its digest`,
        );
    } catch {
      out.push(`${d.id}: stored file is missing`);
    }
  }
  return out;
}

/**
 * Problems tying tier 0 and 1 rules to the stored copies: every governing source must be one of the stored documents (same digest, name and address),
 * and the rule's quoted passage must be found in at least one of them.
 */
export function ruleSourceProblems(
  rules: RuleRecord[],
  docs = loadSourceManifest(),
  dir = sourcesDir(),
): string[] {
  const byDigest = new Map(docs.map((d) => [d.sha256, d]));
  const text = new Map<string, string>();
  const textOf = (d: SourceDocument) => {
    if (!text.has(d.id)) text.set(d.id, documentText(d, dir));
    return text.get(d.id)!;
  };
  const out: string[] = [];
  for (const r of rules) {
    if (r.source.tier > 1) continue;
    const gov = r.source.governing ?? [];
    if (!gov.length) {
      out.push(`${r.id}: tier ${r.source.tier} but names no governing sources`);
      continue;
    }
    const found: SourceDocument[] = [];
    for (const g of gov) {
      if (g.readOnline === true) continue; // read at its address; no stored copy to match the quote against
      const d = byDigest.get(g.sha256 ?? "");
      if (!d) {
        out.push(
          `${r.id}: governing source "${g.identity}" is not a stored document (digest ${(g.sha256 ?? "").slice(0, 18)}…)`,
        );
        continue;
      }
      if (d.id !== g.identity)
        out.push(
          `${r.id}: governing source "${g.identity}" has the digest of stored document "${d.id}"; use that name`,
        );
      if (d.url !== g.url)
        out.push(
          `${r.id}: governing source "${g.identity}" address differs from the stored document's`,
        );
      found.push(d);
    }
    const snip = normalizeText(r.source.snippet ?? "");
    if (!snip) out.push(`${r.id}: no quoted passage`);
    else if (found.length && !found.some((d) => textOf(d).includes(snip)))
      out.push(
        `${r.id}: quoted passage is not in any of its governing documents`,
      );
  }
  return out;
}
