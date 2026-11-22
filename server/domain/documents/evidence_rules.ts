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
import {one, type Queryable} from '../../db/client.js';
import {RuleError, type Scope} from '../../rules/types.js';
import {DomainError} from '../errors.js';
import {proposalDigest} from '../rule_changes.js';
import type {Decided, RuleContext, Variance} from '../calc.js';
import type {
  EvidenceCalculationView,
  EvidenceReview,
  EvidenceRule,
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
  const decision = await one<EvidenceReview>(
    db,
    `SELECT r.* FROM case_evidence_reviews r
     WHERE r.agency_id=$1 AND r.case_id=$2 AND r.id=$3
       AND r.id=(SELECT l.id FROM case_evidence_reviews l
                 WHERE l.agency_id=r.agency_id AND l.case_id=r.case_id AND l.rule_id=r.rule_id
                 ORDER BY l.review_order DESC LIMIT 1)`,
    [agency, caseId, reviewId],
  );
  if (!decision?.fact || decision.outcome !== 'confirmed') throw stale();
  if (
    resolveEvidenceRule(ctx, decision.rule_id)?.digest !==
    decision.rule_version.digest
  )
    throw stale();
  const source = decision.source;
  if (source.kind === 'document') {
    // Serialize frozen results and applications with replacement and disposal.
    const doc = await one(
      db,
      `SELECT d.id FROM case_documents d
       WHERE d.agency_id=$1 AND d.case_id=$2 AND d.id=$3 AND d.state NOT IN ('disposed','superseded')
       ${lockDocument ? 'FOR SHARE OF d' : ''}`,
      [agency, caseId, source.documentId],
    );
    if (!doc) throw stale();
    const version = await one<{
      version: number;
      content_hash: string;
      available: boolean;
    }>(
      db,
      `SELECT version, content_hash, content IS NOT NULL AS available FROM case_document_versions
       WHERE agency_id=$1 AND document_id=$2 ORDER BY version DESC LIMIT 1`,
      [agency, source.documentId],
    );
    if (
      !version?.available ||
      version.version !== source.version ||
      version.content_hash !== source.contentHash
    )
      throw stale();
  }
  return {...decision, fact: decision.fact};
}
