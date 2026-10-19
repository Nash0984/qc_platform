// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Finds the best rule and source-text passages for a policy question using plain keyword (BM25) ranking over the rules in force on a date and the stored source documents. Every hit carries the id the answer must cite; no vector index is configured, and unknown ids from one are dropped.
 * @module domain/policy_chat/retrieval
 * @see settings/sources (stored source documents); rule records in force on the date asked about
 * @remarks
 * Data handled: none - policy text and rules only; the question text is supplied by the caller.
 * Access: none - pure computation; caller enforces access.
 */
import {deliveredJurisdictions} from '../../rules/jurisdictions.js';
import type {RuleRecord} from '../../rules/types.js';
import {
  loadSourceManifest,
  documentText,
  type SourceDocument,
} from '../../rules/sources.js';
import type {Passage} from './provider.js';

const STOP = new Set(
  'a an and are as at be by can do does for from has have how i if in is it its may of on or our shall should that the their there this to was what when where which who will with you your must not'.split(
    ' ',
  ),
);
export const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .normalize('NFKC')
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 1 && !STOP.has(t))
    .map(t =>
      t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t,
    );

export interface Chunk {
  id: string;
  label: string;
  text: string;
  kind: 'rule' | 'source';
  citation: string;
  url?: string;
  jurisdiction?: string;
}

export class Bm25 {
  private tf: Map<string, number>[] = [];
  private len: number[] = [];
  private df = new Map<string, number>();
  private avg = 0;
  constructor(readonly chunks: Chunk[]) {
    for (const c of chunks) {
      const t = tokens(c.label + ' ' + c.text);
      const m = new Map<string, number>();
      for (const w of t) m.set(w, (m.get(w) ?? 0) + 1);
      this.tf.push(m);
      this.len.push(t.length);
      for (const w of m.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1);
    }
    this.avg =
      this.len.reduce((a, b) => a + b, 0) / Math.max(1, this.len.length);
  }
  search(query: string, k: number): {chunk: Chunk; score: number}[] {
    const qs = [...new Set(tokens(query))];
    const N = this.chunks.length;
    const out: {chunk: Chunk; score: number}[] = [];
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
      if (s > 0) out.push({chunk: this.chunks[i], score: s});
    }
    return out
      .sort((a, b) => b.score - a.score || a.chunk.id.localeCompare(b.chunk.id))
      .slice(0, k);
  }
}

/** A State's own documents are shown only to that State; federal material (no jurisdiction) is shown to all. */
export const visibleTo = (c: Chunk, state?: string): boolean =>
  !c.jurisdiction || c.jurisdiction === state;
const inForce = (r: RuleRecord, rulesInForceOn: string) =>
  r.status === 'active' &&
  r.effective.from <= rulesInForceOn &&
  (!r.effective.to || r.effective.to >= rulesInForceOn);

/** One BM25 index per (rule set, date, state). The rule array is the cache key by identity, so a reloaded rule set builds a fresh index and the old one is freed. */
const ruleIndexes = new WeakMap<RuleRecord[], Map<string, Bm25>>();
export function ruleIndex(
  rules: RuleRecord[],
  rulesInForceOn: string,
  state?: string,
): Bm25 {
  let byKey = ruleIndexes.get(rules);
  if (!byKey) ruleIndexes.set(rules, (byKey = new Map()));
  const key = `${rulesInForceOn}|${state ?? ''}`;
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
  const tree = deliveredJurisdictions();
  const reach = new Set(
    jurisdiction && tree.has(jurisdiction)
      ? tree.chain(jurisdiction).map(l => l.id)
      : tree.roots(),
  );
  return rules
    .filter(r => inForce(r, rulesInForceOn) && reach.has(r.jurisdiction))
    .map(r => ({
      id: `rule:${r.id}`,
      kind: 'rule' as const,
      label: `${r.title} (${tree.has(r.jurisdiction) ? tree.get(r.jurisdiction).name : r.jurisdiction} rule, tier ${r.source.tier})`,
      text: [
        r.title,
        r.source.snippet ?? '',
        r.kind === 'parameter' ? `value ${JSON.stringify(r.value)}` : '',
      ]
        .filter(Boolean)
        .join('. '),
      citation: r.source.citation,
      url: r.source.url,
    }));
}

let sourceIndex: Bm25 | undefined;
/** Source documents are chunked once per process into passages of about 900 characters on paragraph boundaries. */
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
    let buf = '';
    let n = 0;
    const flush = () => {
      if (buf.trim().length > 60)
        out.push({
          id: `src:${d.id}#${n++}`,
          kind: 'source',
          label: `${d.title}`,
          text: buf.trim(),
          citation: d.citation,
          url: d.url,
          jurisdiction: d.jurisdiction,
        });
      buf = '';
    };
    for (const para of text.split(/(?<=[.;:])\s{1,}(?=[A-Z(§0-9])/)) {
      if (buf.length + para.length > 900) flush();
      buf += (buf ? ' ' : '') + para;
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
  search(question: string, max: number): {id: string; score: number}[];
}
export const PlaceholderVectorIndex: VectorIndex = {
  id: 'placeholder',
  configured: () => false,
  search: () => [],
};
let vectorIndex: VectorIndex = PlaceholderVectorIndex;
/** @public Extension point: a deployment sets its vector index here at start-up. No caller in this repo yet. */
export function setVectorIndex(v: VectorIndex): void {
  vectorIndex = v;
}

/** Best passages for a question: rules in force first (they are what the engine runs), then source text. */
export function retrieve(
  question: string,
  rules: RuleRecord[],
  rulesInForceOn: string,
  state: string | undefined,
  max: number,
  extraTerms = '',
): Passage[] & {_meta?: never} {
  const q = `${question} ${extraTerms}`;
  const r = ruleIndex(rules, rulesInForceOn, state).search(
    q,
    Math.ceil(max / 2),
  );
  const s = sources()
    .search(q, max * 8)
    .filter(x => visibleTo(x.chunk, state))
    .slice(0, max);
  let picked = [...r, ...s.filter(x => x.score > 0)].sort(
    (a, b) => b.score - a.score,
  );
  if (vectorIndex.configured()) {
    const known = new Map(
      [
        ...ruleIndex(rules, rulesInForceOn, state).chunks,
        ...sources().chunks.filter(c => visibleTo(c, state)),
      ].map(c => [c.id, c]),
    );
    const seen = new Set(picked.map(p => p.chunk.id));
    for (const v of vectorIndex.search(q, max)) {
      const c = known.get(v.id);
      if (c && !seen.has(v.id)) {
        picked.push({chunk: c, score: v.score});
        seen.add(v.id);
      }
    }
  }
  picked = picked.slice(0, max);
  return picked.map(({chunk}) => ({
    id: chunk.id,
    label: `${chunk.label} - ${chunk.citation}`,
    text: chunk.text.slice(0, 900),
  }));
}
export function citationFor(
  id: string,
  rules: RuleRecord[],
): {id: string; citation: string; url?: string} {
  if (id.startsWith('rule:')) {
    const r = rules.find(x => x.id === id.slice(5));
    return {id, citation: r?.source.citation ?? id, url: r?.source.url};
  }
  const c = sources().chunks.find(x => x.id === id);
  return {id, citation: c?.citation ?? id, url: c?.url};
}
