// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Finds the best rule and source-text passages for a policy question using plain keyword (BM25) ranking, with section references such as 273.9(d)(6) kept whole, over the rules in force on a date and the stored source documents. Every hit carries the id the answer must cite; no vector index is configured, and unknown ids from one are dropped.
 * @module domain/policy_chat/retrieval
 * @see settings/sources (stored source documents); rule records in force on the date asked about
 * @remarks
 * Data handled: none - policy text and rules only; the question text is supplied by the caller.
 * Access: none - pure computation; caller enforces access.
 */
import { currentJurisdictions } from "../../rules/jurisdictions.js";
import { RuleSet } from "../../rules/ruleset.js";
import { RuleError, type RuleRecord } from "../../rules/types.js";
import {
  loadSourceManifest,
  documentText,
  type SourceDocument,
} from "../../rules/sources.js";
import type { Passage } from "./provider.js";

const STOP = new Set(
  "a an and are as at be by can do does for from has have how i if in is it its may of on or our shall should that the their there this to was what when where which who will with you your must not".split(
    " ",
  ),
);
/** The ordinary words of a text: lower case, no stop words, a trailing plural "s" removed. */
const words = (s: string): string[] =>
  s
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOP.has(t))
    .map((t) =>
      t.length > 3 && t.endsWith("s") && !t.endsWith("ss") ? t.slice(0, -1) : t,
    );

/** A section reference: a number with a dot, then any parenthesized parts, as in 273.9(d)(6)(iii). */
const SECTION_REFERENCE = /\b\d+\.\d+(?:\([a-z0-9]+\))*/g;

/** Each section reference in a text, whole and cut back one part at a time, so a question about 273.9(d)(6) finds a passage that cites 273.9(d)(6)(iii), and the reverse. */
const referenceTokens = (s: string): string[] =>
  (s.match(SECTION_REFERENCE) ?? []).flatMap((ref) => {
    const parts = ref.split("(");
    return parts.map((_, i) => parts.slice(0, i + 1).join("("));
  });

export const tokens = (s: string): string[] => {
  const text = s.toLowerCase().normalize("NFKC");
  return [...words(text), ...referenceTokens(text)];
};

export interface Chunk {
  id: string;
  label: string;
  text: string;
  kind: "rule" | "source";
  citation: string;
  url?: string;
  jurisdiction?: string;
  authority?: CitedPassage["authority"];
}

export interface CitedPassage extends Passage {
  citation: string;
  url?: string;
  authority?:
    | {
        kind: "rule";
        jurisdiction: string;
        effectiveFrom: string;
        effectiveTo?: string;
      }
    | { kind: "manual"; edition: string; effectiveFrom?: string };
}

export const quoteChunk = (chunk: Chunk): CitedPassage => ({
  id: chunk.id,
  label: `${chunk.label} - ${chunk.citation}`,
  text: chunk.text.slice(0, CHUNK_LIMIT),
  citation: chunk.citation,
  ...(chunk.url ? { url: chunk.url } : {}),
  ...(chunk.authority ? { authority: chunk.authority } : {}),
});

export class Bm25 {
  private tf: Map<string, number>[] = [];
  private len: number[] = [];
  private df = new Map<string, number>();
  private avg = 0;
  constructor(readonly chunks: Chunk[]) {
    for (const c of chunks) {
      const t = tokens(c.label + " " + c.text);
      const m = new Map<string, number>();
      for (const w of t) m.set(w, (m.get(w) ?? 0) + 1);
      this.tf.push(m);
      this.len.push(t.length);
      for (const w of m.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1);
    }
    this.avg =
      this.len.reduce((a, b) => a + b, 0) / Math.max(1, this.len.length);
  }
  search(query: string, k: number): { chunk: Chunk; score: number }[] {
    const qs = [...new Set(tokens(query))];
    const N = this.chunks.length;
    const out: { chunk: Chunk; score: number }[] = [];
    for (let i = 0; i < N; i++) {
      let s = 0;
      for (const w of qs) {
        const f = this.tf[i].get(w);
        if (!f) continue;
        const idf = Math.log(
          1 + (N - (this.df.get(w) ?? 0) + 0.5) / ((this.df.get(w) ?? 0) + 0.5),
        );
        s +=
          (idf * (f * 2.5)) /
          (f + 1.5 * (0.25 + (0.75 * this.len[i]) / this.avg));
      }
      if (s > 0) out.push({ chunk: this.chunks[i], score: s });
    }
    return out
      .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, k);
  }
}

/** A State's own documents are shown only to that State; federal material (no jurisdiction) is shown to all. */
export const visibleTo = (c: Chunk, state?: string): boolean =>
  !c.jurisdiction || c.jurisdiction === state;

/** One BM25 index per (rule set, date, state). The rule array is the cache key by identity, so a reloaded rule set builds a fresh index and the old one is freed. */
const ruleIndexes = new WeakMap<RuleRecord[], Map<string, Bm25>>();
export function ruleIndex(
  rules: RuleRecord[],
  rulesInForceOn: string,
  state?: string,
): Bm25 {
  let byKey = ruleIndexes.get(rules);
  if (!byKey) ruleIndexes.set(rules, (byKey = new Map()));
  const key = `${rulesInForceOn}|${state ?? ""}`;
  let idx = byKey.get(key);
  if (!idx) {
    if (byKey.size >= 24) byKey.clear();
    byKey.set(key, (idx = new Bm25(ruleChunks(rules, rulesInForceOn, state))));
  }
  return idx;
}

export function ruleChunks(
  rules: RuleRecord[],
  rulesInForceOn: string,
  jurisdiction?: string,
): Chunk[] {
  const tree = currentJurisdictions();
  const ruleSet = new RuleSet(rules, tree);
  return ruleSet.ids().flatMap((id) => {
    let r: RuleRecord;
    try {
      r = ruleSet.resolve(id, { rulesInForceOn, jurisdiction }).rule;
    } catch (e) {
      if (e instanceof RuleError && ["no_rule", "ambiguous"].includes(e.code))
        return [];
      throw e;
    }
    return [ruleChunk(r, tree.get(r.jurisdiction).name)];
  });
}

export function ruleChunk(r: RuleRecord, jurisdiction: string): Chunk {
  return {
    id: `rule:${r.id}`,
    kind: "rule",
    label: `${r.title} (${jurisdiction} rule, tier ${r.source.tier})`,
    text: [
      r.title,
      r.source.snippet ?? "",
      r.kind === "parameter" ? `value ${JSON.stringify(r.value)}` : "",
    ]
      .filter(Boolean)
      .join(". "),
    citation: r.source.citation,
    url: r.source.url,
    authority: {
      kind: "rule",
      jurisdiction,
      effectiveFrom: r.effective.from,
      ...(r.effective.to ? { effectiveTo: r.effective.to } : {}),
    },
  };
}

let sourceIndex: Bm25 | undefined;

/** The most characters in one passage, and the longest last sentence carried into the next passage. */
export const CHUNK_LIMIT = 900;
export const OVERLAP_LIMIT = 300;

/** Words that end in a period without ending a sentence, such as "U.S." or "Pub.", and a single capital letter. A split after one would cut a name or a citation in half. */
const ABBREVIATION =
  /(?:\b(?:u\.s|pub|no|nos|sec|secs|stat|reg|regs|inc|dept|fed|ch|pt|subpt|para|vol|vs|e\.g|i\.e|etc|cf|id|approx|dr|mr|mrs|ms)|\b[a-z])\.$/i;

/** Joins a piece back to the one before it when that one ends in an abbreviation. */
const joinAfterAbbreviations = (pieces: string[]): string[] => {
  const out: string[] = [];
  for (const piece of pieces) {
    const last = out[out.length - 1];
    if (last !== undefined && ABBREVIATION.test(last.trimEnd()))
      out[out.length - 1] = `${last} ${piece}`;
    else out.push(piece);
  }
  return out;
};

/** Cuts a piece longer than the passage limit at the last space before the limit, so no passage is longer than the limit. */
const withinLimit = (piece: string): string[] => {
  const out: string[] = [];
  let rest = piece;
  while (rest.length > CHUNK_LIMIT) {
    const space = rest.lastIndexOf(" ", CHUNK_LIMIT);
    const at = space > 0 ? space : CHUNK_LIMIT;
    out.push(rest.slice(0, at).trim());
    rest = rest.slice(at).trim();
  }
  out.push(rest);
  return out;
};

/** Source documents are chunked once per process into passages of up to 900 characters on sentence boundaries. The stored text is lower case, so a sentence ends at a period, colon or semicolon followed by a space, unless the word before it is an abbreviation. Each passage starts with the last sentence of the one before it, so an answer that sits across a boundary is still whole in one passage. */
export function sourceChunks(
  docs: SourceDocument[] = loadSourceManifest(),
): Chunk[] {
  const out: Chunk[] = [];
  for (const d of docs) {
    let text: string;
    try {
      text = documentText(d);
    } catch {
      continue;
    }
    let sentences: string[] = [];
    let fresh = 0; // sentences added since the last passage was cut; the carried sentence does not count
    let n = 0;
    const flush = () => {
      const passage = sentences.join(" ").trim();
      if (fresh > 0 && passage.length > 0)
        out.push({
          id: `src:${d.id}#${n++}`,
          kind: "source",
          label: `${d.title}`,
          text: passage,
          citation: d.citation,
          url: d.url,
          jurisdiction: d.jurisdiction,
        });
      const last = sentences[sentences.length - 1];
      sentences =
        fresh > 0 && last !== undefined && last.length <= OVERLAP_LIMIT
          ? [last]
          : [];
      fresh = 0;
    };
    for (const piece of joinAfterAbbreviations(
      text.split(/(?<=[.;:])\s+(?=[a-z(§0-9])/),
    ).flatMap(withinLimit)) {
      if (
        sentences.length &&
        sentences.join(" ").length + piece.length + 1 > CHUNK_LIMIT
      ) {
        if (fresh > 0) flush();
        // A carried sentence that would push the passage over the limit is dropped.
        if (sentences.join(" ").length + piece.length + 1 > CHUNK_LIMIT)
          sentences = [];
      }
      sentences.push(piece);
      fresh++;
    }
    flush();
  }
  return out;
}
export function sources(): Bm25 {
  return (sourceIndex ??= new Bm25(sourceChunks()));
}

/**
 * Vector-index port. No embedder is configured (placeholder): nothing is blended and
 * results are BM25 only. A real index must return chunk ids that exist in rule/source chunks;
 * unknown ids are dropped, so a stale index cannot inject uncited text.
 */
export interface VectorIndex {
  id: string;
  configured(): boolean;
  search(question: string, max: number): { id: string; score: number }[];
}
export const PlaceholderVectorIndex: VectorIndex = {
  id: "placeholder",
  configured: () => false,
  search: () => [],
};
let vectorIndex: VectorIndex = PlaceholderVectorIndex;
/** @public Extension point: a deployment sets its vector index here at start-up. No caller in this repo yet. */
export function setVectorIndex(v: VectorIndex): void {
  vectorIndex = v;
}

/** Extract a short term from an explicit definition question, not from earlier turns. */
function definitionTerm(question: string): string | undefined {
  const normalized = question.toLowerCase().normalize("NFKC").trim();
  // The manual supplies its reading context before the question. Titles may contain colons.
  const q = normalized.startsWith("about section ")
    ? normalized.replace(/^about section .+?:\s+(?=(?:what |define ))/, "")
    : normalized;
  const term =
    /^what does (?:the term )?(.+?) mean\b/.exec(q)?.[1] ??
    /^(?:define |what (?:is|are|counts as) )([^?.!,;]+?)(?=\s+(?:in|under|for|when)\b|[?.!,;]|$)/.exec(
      q,
    )?.[1];
  const subject = term?.replace(/^(?:a|an|the)\s+/, "").trim();
  return subject &&
    /^[a-z][a-z0-9-]*(?: +[a-z0-9][a-z0-9-]*){0,5}$/.test(subject)
    ? subject
    : undefined;
}

/** Prefer an actual definition to a passage that only discusses the term. */
function directDefinitions(question: string, jurisdiction?: string): Chunk[] {
  const subject = definitionTerm(question);
  if (!subject) return [];
  const clause = new RegExp(
    `(?:^|[.;:]\\s+)(?:the term\\s+)?${subject.replace(/ +/g, "\\s+")}\\s+(?:means|is defined as)\\b`,
  );
  const chunks = sources().chunks.filter(
    (c) => visibleTo(c, jurisdiction) && clause.test(c.text),
  );
  if (chunks.length === 0) return [];
  const seen = new Set<string>();
  return new Bm25(chunks)
    .search(question, chunks.length)
    .map((hit) => hit.chunk)
    .filter((c) => {
      const sourceId = c.id.split("#")[0];
      if (seen.has(sourceId)) return false;
      seen.add(sourceId);
      return true;
    })
    .slice(0, 2);
}

/** Best passages for a question: rules in force first (they are what the engine runs), then source text. */
export function retrieve(
  question: string,
  rules: RuleRecord[],
  rulesInForceOn: string,
  state: string | undefined,
  max: number,
  extraTerms = "",
): CitedPassage[] {
  const q = `${question} ${extraTerms}`;
  const r = ruleIndex(rules, rulesInForceOn, state).search(
    q,
    Math.ceil(max / 2),
  );
  const s = sources()
    .search(q, max * 8)
    .filter((x) => visibleTo(x.chunk, state))
    .slice(0, max);
  const picked = [...r, ...s.filter((x) => x.score > 0)].sort(
    (a, b) => b.score - a.score,
  );
  if (vectorIndex.configured()) {
    const known = new Map(
      [
        ...ruleIndex(rules, rulesInForceOn, state).chunks,
        ...sources().chunks.filter((c) => visibleTo(c, state)),
      ].map((c) => [c.id, c]),
    );
    const seen = new Set(picked.map((p) => p.chunk.id));
    for (const v of vectorIndex.search(q, max)) {
      const c = known.get(v.id);
      if (c && !seen.has(v.id)) {
        picked.push({ chunk: c, score: v.score });
        seen.add(v.id);
      }
    }
  }
  const definitions = directDefinitions(question, state);
  const exactIds = new Set(definitions.map((c) => c.id));
  return [
    ...definitions,
    ...picked.map((hit) => hit.chunk).filter((c) => !exactIds.has(c.id)),
  ]
    .slice(0, max)
    .map(quoteChunk);
}
export function citationFor(
  id: string,
  rules: RuleRecord[],
): { id: string; citation: string; url?: string } {
  if (id.startsWith("rule:")) {
    const r = rules.find((x) => x.id === id.slice(5));
    return { id, citation: r?.source.citation ?? id, url: r?.source.url };
  }
  const c = sources().chunks.find((x) => x.id === id);
  return { id, citation: c?.citation ?? id, url: c?.url };
}
