import { createHash } from 'node:crypto';
import type { RuleRecord } from './types.js';

export const hashSnippet = (snippet: string): string => createHash('sha256').update(snippet, 'utf8').digest('hex');

/** Problems with a rule's quoted source: a stored hash that does not match the quote means the passage was edited after it was checked. */
export function snippetProblems(r: RuleRecord): string[] {
  const { snippet, snippetHash } = r.source;
  if (snippetHash && !snippet) return [`${r.id}: has a snippetHash but no snippet`];
  if (snippet && snippetHash && hashSnippet(snippet) !== snippetHash) return [`${r.id}: snippet does not match its recorded hash`];
  return [];
}

/** Throws if any rule's quoted source no longer matches its hash. Run before rules are loaded or seeded. */
export function assertSnippetsIntact(rules: RuleRecord[]): void {
  const bad = rules.flatMap(snippetProblems);
  if (bad.length) throw new Error(`Rule source check failed:\n - ${bad.join('\n - ')}`);
}
