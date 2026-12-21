// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Resolves approved evidence requirements with the same scope as the case calculation.
 * @module domain/documents/evidence_rules
 * @remarks
 * Data handled: approved rule metadata and provenance for a case's verified wages.
 * Access: internal; callers enforce case permissions.
 */
import { z } from "zod";
import { one, q, type Queryable } from "../../db/client.js";
import { RuleError, type Scope } from "../../rules/types.js";
import { DomainError } from "../errors.js";
import { proposalDigest } from "../rule_changes.js";
import type { Decided, RuleContext, Variance } from "../calc.js";
import type {
  EvidenceCalculationView,
  EvidenceReview,
  EvidenceRevisionSource,
  EvidenceRule,
  EvidenceSource,
  WageObservation,
} from "../../../contracts/case_evidence.js";
import { DOC_TYPES } from "./reference.js";
import { comparePaths } from "../../reference_data_storage/reference_manifest.js";

const evidence = z
  .object({
    target: z.literal("case.sq.earned"),
    acceptedDocumentTypes: z
      .array(z.string())
      .max(50)
      .refine((values) => values.every((value) => DOC_TYPES.includes(value))),
    allowEmployerVerification: z.boolean(),
    instructions: z.string().trim().min(1).max(1800),
  })
  .strict();

const PREFIX = "snap.qc.evidence.";

export function resolveEvidenceRule(
  ctx: RuleContext,
  id: string,
): EvidenceRule | null {
  if (!id.startsWith(PREFIX)) return null;
  try {
    const { rule } = ctx.rules.resolve(id, ctx.scope);
    if (
      rule.program !== "SNAP" ||
      rule.kind !== "parameter" ||
      rule.unit !== "json" ||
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
      ["no_rule", "ambiguous", "unknown_jurisdiction"].includes(e.code)
    )
      return null;
    throw e;
  }
}

export function evidenceRules(ctx: RuleContext) {
  const requirements: EvidenceRule[] = [];
  const unresolved: string[] = [];
  for (const id of ctx.rules.ids().filter((id) => id.startsWith(PREFIX))) {
    const rule = resolveEvidenceRule(ctx, id);
    if (rule) requirements.push(rule);
    else unresolved.push(id);
  }
  return { requirements, unresolved };
}

export interface EvidenceCalculation extends EvidenceCalculationView {
  previousCaseVersion: number;
  scope: Scope;
  result: Variance;
  proofs: Decided<Variance>["proofs"];
}

// Old decisions remain immutable. Their single reviewed payment belongs to
// the one source; new decisions store an ordered array in the same JSON field.
export type StoredEvidenceReview = Omit<EvidenceReview, "sources" | "fact"> & {
  source: EvidenceSource | EvidenceSource[];
  fact:
    | (NonNullable<EvidenceReview["fact"]> & {
        payment?: Extract<WageObservation, { unit: "cents/payment" }>;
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
      : [{ ...source, ...(payment ? { observation: payment } : {}) }],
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

interface EvidenceDocumentVersion {
  version: number;
  content_hash: string;
  available: boolean;
  doc_type: string;
  uploaded_by: string;
}

export async function currentEvidenceDocuments(
  db: Queryable,
  agency: string,
  caseId: string,
  sources: EvidenceSource[],
  lockDocument = false,
) {
  const ids = [
    ...new Set(
      sources.flatMap((s) => (s.kind === "document" ? [s.documentId] : [])),
    ),
  ].sort(comparePaths);
  if (!ids.length) return new Map<string, EvidenceDocumentVersion>();
  // Read versions after acquiring the document locks so we see a replacement
  // that committed while waiting for a lock.
  const documents = await q<{ id: string; doc_type: string }>(
    db,
    `SELECT d.id, d.doc_type FROM case_documents d
     WHERE d.agency_id=$1 AND d.case_id=$2 AND d.id=ANY($3::uuid[])
       AND d.state NOT IN ('disposed','superseded') ORDER BY d.id
     ${lockDocument ? "FOR SHARE OF d" : ""}`,
    [agency, caseId, ids],
  );
  const versions = await q<
    Omit<EvidenceDocumentVersion, "doc_type"> & { document_id: string }
  >(
    db,
    `SELECT DISTINCT ON (document_id) document_id, version, content_hash, uploaded_by,
        (content IS NOT NULL AND scan_status='clean' AND scan_completed_at IS NOT NULL) AS available
     FROM case_document_versions WHERE agency_id=$1 AND document_id=ANY($2::uuid[])
     ORDER BY document_id, version DESC`,
    [agency, documents.map((d) => d.id)],
  );
  const types = new Map(documents.map((d) => [d.id, d.doc_type]));
  return new Map(
    versions.map((v) => [
      v.document_id,
      { ...v, doc_type: types.get(v.document_id)! },
    ]),
  );
}

function matchesDocument(
  source: Extract<EvidenceSource, { kind: "document" }>,
  version: EvidenceDocumentVersion | undefined,
) {
  return (
    !!version?.available &&
    version.version === source.version &&
    version.content_hash === source.contentHash
  );
}

export function revisionSourceStatus(
  source: EvidenceSource,
  rule: EvidenceRule,
  sameRule: boolean,
  reviewerId: string,
  version?: EvidenceDocumentVersion,
): EvidenceRevisionSource {
  if (source.kind === "employer")
    return {
      status:
        sameRule && rule.allowEmployerVerification
          ? "check_contact"
          : "review_again",
    };
  if (!version?.available) return { status: "unavailable" };
  if (
    version.uploaded_by === reviewerId ||
    !rule.acceptedDocumentTypes.includes(version.doc_type)
  )
    return { status: "review_again" };
  if (!matchesDocument(source, version))
    return { status: "replaced", version: version.version };
  return { status: sameRule ? "unchanged" : "review_again" };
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
      "evidence_reverification_required",
      "The wage evidence or its governing standard changed. Re-verify it and apply the confirmed figure from Documents and income.",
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
  if (!stored?.fact || stored.outcome !== "confirmed") throw stale();
  const decision = readEvidenceReview(stored);
  if (
    !decision.fact ||
    !decision.sources.length ||
    resolveEvidenceRule(ctx, decision.rule_id)?.digest !==
      decision.rule_version.digest
  )
    throw stale();
  const versions = await currentEvidenceDocuments(
    db,
    agency,
    caseId,
    decision.sources,
    lockDocument,
  );
  if (
    decision.sources.some(
      (source) =>
        source.kind === "document" &&
        !matchesDocument(source, versions.get(source.documentId)),
    )
  )
    throw stale();
  return { ...decision, fact: decision.fact };
}
