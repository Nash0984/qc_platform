// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resolves approved evidence requirements with the same scope as the case calculation.
 * @module domain/documents/evidence_rules
 * @remarks
 * Data handled: approved rule metadata and provenance for a case's verified wages.
 * Access: internal; callers enforce case permissions.
 */
import {z} from 'zod';
import {one, q, type Queryable} from '../../db/client.js';
import {RuleError, type Scope} from '../../rules/types.js';
import {DomainError} from '../errors.js';
import {proposalDigest} from '../rule_changes.js';
import type {Decided, RuleContext, Variance} from '../calc.js';
import type {
  EvidenceCalculationView,
  EvidenceReview,
  EvidenceRule,
  EvidenceSource,
  WageObservation,
} from '../../../contracts/case_evidence.js';
import {DOC_TYPES} from './reference.js';

const evidence = z
  .object({
    target: z.literal('case.sq.earned'),
    acceptedDocumentTypes: z
      .array(z.string())
      .max(50)
      .refine(values => values.every(value => DOC_TYPES.includes(value))),
    allowEmployerVerification: z.boolean(),
    instructions: z.string().trim().min(1).max(1800),
  })
  .strict();

const PREFIX = 'snap.qc.evidence.';

export function resolveEvidenceRule(
  ctx: RuleContext,
  id: string,
): EvidenceRule | null {
  if (!id.startsWith(PREFIX)) return null;
  try {
    const {rule} = ctx.rules.resolve(id, ctx.scope);
    if (
      rule.program !== 'SNAP' ||
      rule.kind !== 'parameter' ||
      rule.unit !== 'json' ||
      rule.source.tier > 1 ||
      !rule.changedBy ||
      !rule.source.snippet
    )
      return null;
    const parsed = evidence.safeParse(rule.value);
    if (!parsed.success) return null;
    return {
      id: rule.id,
      title: rule.title,
      jurisdiction: rule.jurisdiction,
      effective: rule.effective,
      citation: rule.source.citation,
      quote: rule.source.snippet,
      digest: proposalDigest(rule),
      ...parsed.data,
    };
  } catch (e) {
    if (
      e instanceof RuleError &&
      ['no_rule', 'ambiguous', 'unknown_jurisdiction'].includes(e.code)
    )
      return null;
    throw e;
  }
}

export function evidenceRules(ctx: RuleContext) {
  const requirements: EvidenceRule[] = [];
  const unresolved: string[] = [];
  for (const id of ctx.rules.ids().filter(id => id.startsWith(PREFIX))) {
    const rule = resolveEvidenceRule(ctx, id);
    if (rule) requirements.push(rule);
    else unresolved.push(id);
  }
  return {requirements, unresolved};
}

export interface EvidenceCalculation extends EvidenceCalculationView {
  previousCaseVersion: number;
  scope: Scope;
  result: Variance;
  proofs: Decided<Variance>['proofs'];
}

// Old decisions remain immutable. Their single reviewed payment belongs to
// the one source; new decisions store an ordered array in the same JSON field.
export type StoredEvidenceReview = Omit<EvidenceReview, 'sources' | 'fact'> & {
  source: EvidenceSource | EvidenceSource[];
  fact:
    | (NonNullable<EvidenceReview['fact']> & {
        payment?: Extract<WageObservation, {unit: 'cents/payment'}>;
      })
    | null;
};

export function readEvidenceReview<T extends StoredEvidenceReview>({
  source,
  fact,
  ...review
}: T) {
  const payment = fact?.payment;
  return {
    ...review,
    sources: Array.isArray(source)
      ? source
      : [{...source, ...(payment ? {observation: payment} : {})}],
    fact: fact
      ? {
          amountCents: fact.amountCents,
          unit: fact.unit,
          periodStart: fact.periodStart,
          periodEnd: fact.periodEnd,
        }
      : null,
  };
}

export async function currentWageFact(
  db: Queryable,
  agency: string,
  caseId: string,
  reviewId: string,
  ctx: RuleContext,
  lockDocument = false,
) {
  const stale = () =>
    new DomainError(
      'evidence_reverification_required',
      'The wage evidence or its governing standard changed. Re-verify it and apply the confirmed figure from Documents and income.',
      409,
    );
  const stored = await one<StoredEvidenceReview>(
    db,
    `SELECT r.* FROM case_evidence_reviews r
     WHERE r.agency_id=$1 AND r.case_id=$2 AND r.id=$3
       AND r.id=(SELECT l.id FROM case_evidence_reviews l
                 WHERE l.agency_id=r.agency_id AND l.case_id=r.case_id AND l.rule_id=r.rule_id
                 ORDER BY l.review_order DESC LIMIT 1)`,
    [agency, caseId, reviewId],
  );
  if (!stored?.fact || stored.outcome !== 'confirmed') throw stale();
  const decision = readEvidenceReview(stored);
  if (
    !decision.fact ||
    !decision.sources.length ||
    resolveEvidenceRule(ctx, decision.rule_id)?.digest !==
      decision.rule_version.digest
  )
    throw stale();
  const documents = decision.sources.filter(s => s.kind === 'document');
  const ids = [...new Set(documents.map(s => s.documentId))].sort();
  if (ids.length) {
    // Lock in document-ID order, then read versions in a separate statement so
    // a replacement that committed while acquiring the lock is visible.
    const current = await q<{id: string}>(
      db,
      `SELECT d.id FROM case_documents d
       WHERE d.agency_id=$1 AND d.case_id=$2 AND d.id=ANY($3::uuid[])
         AND d.state NOT IN ('disposed','superseded') ORDER BY d.id
       ${lockDocument ? 'FOR SHARE OF d' : ''}`,
      [agency, caseId, ids],
    );
    if (current.length !== ids.length) throw stale();
    const versions = await q<{
      document_id: string;
      version: number;
      content_hash: string;
      available: boolean;
    }>(
      db,
      `SELECT DISTINCT ON (document_id) document_id, version, content_hash, content IS NOT NULL AS available
       FROM case_document_versions WHERE agency_id=$1 AND document_id=ANY($2::uuid[])
       ORDER BY document_id, version DESC`,
      [agency, ids],
    );
    const byId = new Map(versions.map(v => [v.document_id, v]));
    for (const source of documents) {
      const version = byId.get(source.documentId);
      if (
        !version?.available ||
        version.version !== source.version ||
        version.content_hash !== source.contentHash
      )
        throw stale();
    }
  }
  return {...decision, fact: decision.fact};
}
