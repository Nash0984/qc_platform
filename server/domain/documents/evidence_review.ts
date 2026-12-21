// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Case evidence review, with optional local extraction and independent human decisions.
 * @module domain/documents/evidence_review
 * @remarks
 * Data handled: evidence reasons, provenance, and income amounts stay in case records. Audit events contain IDs and status only.
 * Access: same-agency case access; `doc:verify` for evidence review and extraction.
 */
import { randomUUID } from "node:crypto";
import type { Audit } from "../../audit/chain.js";
import type { AgencyConfig } from "../../config.js";
import { one, q, type Db, type Queryable } from "../../db/client.js";
import type { Principal } from "../../policy/permissions.js";
import { daysInSampleMonth } from "../calc.js";
import type { CaseData, CaseService } from "../cases.js";
import { DomainError } from "../errors.js";
import {
  currentEvidenceDocuments,
  evidenceRules,
  readEvidenceReview,
  resolveEvidenceRule,
  revisionSourceStatus,
  type EvidenceCalculation,
  type StoredEvidenceReview,
} from "./evidence_rules.js";
import { decisionSchema, extractSchema } from "./evidence_decision_input.js";
import type {
  EvidenceApplication,
  EvidenceSource,
  WageSuggestion,
  EvidenceSheet,
} from "../../../contracts/case_evidence.js";
import { pictureHeader } from "./screen_file.js";
import type { DocumentService } from "./service.js";
import {
  MAX_OCR_BYTES,
  MAX_OCR_PIXELS,
  OCR_MEDIA,
  readWageImage,
} from "./wage_extraction.js";

interface CaseRow {
  version: number;
  sample_month: string;
  kind: string;
  case_type: string;
  cleared_by: string | null;
  data: string;
}

export class CaseEvidenceService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private docs: DocumentService,
    private cases: CaseService,
  ) {}

  private get agency() {
    return this.cfg.agencyId;
  }

  private async caseRow(db: Queryable, id: string, lock = false) {
    const row = await one<CaseRow>(
      db,
      `SELECT version,sample_month,kind,case_type,cleared_by,data
      FROM cases WHERE agency_id=$1 AND id=$2 ${lock ? "FOR UPDATE" : ""}`,
      [this.agency, id],
    );
    if (!row) throw new DomainError("not_found", "Case not found", 404);
    return { ...row, data: JSON.parse(row.data) as CaseData };
  }

  private supported(c: Awaited<ReturnType<CaseEvidenceService["caseRow"]>>) {
    return (
      c.kind === "qc" &&
      c.case_type === "Active" &&
      c.data.face.program === "SNAP"
    );
  }

  private async need(p: Principal, caseId: string, action: string) {
    await this.docs.human(p, "doc:verify", action);
    await this.docs.caseFor(p, caseId, action);
  }

  private rule(
    c: Awaited<ReturnType<CaseEvidenceService["caseRow"]>>,
    s: { ruleId: string; ruleDigest: string },
  ) {
    if (c.cleared_by)
      throw new DomainError(
        "case_cleared",
        "The cleared review is locked.",
        409,
      );
    const rule = this.supported(c)
      ? resolveEvidenceRule(this.cases.qc.context(c.sample_month), s.ruleId)
      : null;
    if (rule?.digest !== s.ruleDigest)
      throw new DomainError(
        "evidence_rule_unresolved",
        "No matching approved evidence rule is in force. Reload the sheet before recording a decision.",
        409,
      );
    return rule;
  }

  async reviewSheet(
    p: Principal,
    caseId: string,
  ): Promise<EvidenceSheet<EvidenceCalculation>> {
    const access = await this.docs.caseFor(p, caseId, "case.evidence.read", {
      review: true,
    });
    const c = await this.caseRow(this.db, caseId);
    const ctx = this.cases.qc.context(c.sample_month);
    const reviews = await q<
      StoredEvidenceReview & { reviewer_name: string | null }
    >(
      this.db,
      `SELECT r.*,u.display_name AS reviewer_name FROM case_evidence_reviews r
       LEFT JOIN users u ON u.id=r.reviewed_by AND u.agency_id=r.agency_id
       WHERE r.agency_id=$1 AND r.case_id=$2 ORDER BY r.review_order DESC`,
      [this.agency, caseId],
    );
    const applications = await q<EvidenceApplication<EvidenceCalculation>>(
      this.db,
      `SELECT a.case_version,a.review_id,a.applied_by,a.applied_at,a.calculation,u.display_name AS applier_name,
         (SELECT json_agg(json_build_object('round',f.round,'frozenAt',f.frozen_at,'ruleSetHash',f.rule_set_hash,
                                           'calculation',f.evidence_calculation))
          FROM case_results f WHERE f.agency_id=a.agency_id AND f.case_id=a.case_id AND f.evidence_review_id=a.review_id) AS frozen_rounds
       FROM case_evidence_applications a LEFT JOIN users u ON u.id=a.applied_by AND u.agency_id=a.agency_id
       WHERE a.agency_id=$1 AND a.case_id=$2 ORDER BY a.case_version DESC`,
      [this.agency, caseId],
    );
    const supported = this.supported(c);
    const rules = supported
      ? evidenceRules(ctx)
      : { requirements: [], unresolved: [] };
    const canVerify =
      p.kind === "human" &&
      this.docs.policy.has(p, "doc:verify") &&
      this.docs.policy.canReadCase(p, access).allow &&
      !c.cleared_by;
    const history = reviews.map(readEvidenceReview);
    const withdrawnDocuments = new Set(
      (
        await q<{ prior_document_id: string }>(
          this.db,
          "SELECT prior_document_id FROM mailroom_filing_corrections WHERE agency_id=$1 AND prior_case_id=$2",
          [this.agency, caseId],
        )
      ).map((row) => row.prior_document_id),
    );
    const affected = new Set(
      history
        .filter((r) =>
          r.sources.some(
            (s) =>
              s.kind === "document" && withdrawnDocuments.has(s.documentId),
          ),
        )
        .map((r) => r.id),
    );
    const latest = canVerify
      ? rules.requirements.flatMap((rule) => {
          const review = history.find((r) => r.rule_id === rule.id);
          return review ? [{ rule, review }] : [];
        })
      : [];
    const documents = await currentEvidenceDocuments(
      this.db,
      this.agency,
      caseId,
      latest.flatMap(({ review }) => review.sources),
    );
    return {
      scope: ctx.scope,
      supported,
      periodEnd: `${c.sample_month}-${daysInSampleMonth(ctx.scope.rulesInForceOn)}`,
      caseVersion: c.version,
      currentAmountCents: c.data.sq.earned,
      appliedReviewId: c.data.wageEvidenceReviewId ?? null,
      canVerify,
      canApply:
        p.kind === "human" && this.docs.policy.canWorkCase(p, access).allow,
      ...rules,
      reviews: history.map((review) =>
        affected.has(review.id)
          ? {
              ...review,
              sources: [],
              fact: null,
              reason: "",
              withdrawnSource: true,
            }
          : review,
      ),
      revisionSources: Object.fromEntries(
        latest.map(({ rule, review }) => [
          review.id,
          (affected.has(review.id) ? [] : review.sources).map((source) =>
            revisionSourceStatus(
              source,
              rule,
              review.rule_version.digest === rule.digest,
              p.id,
              source.kind === "document"
                ? documents.get(source.documentId)
                : undefined,
            ),
          ),
        ]),
      ),
      applications: applications.filter(
        (application) => !affected.has(application.review_id),
      ),
    };
  }

  private async document(
    db: Queryable,
    caseId: string,
    id: string,
    expectedVersion: number,
    lock = false,
    allowPendingScan = false,
  ) {
    const doc = await one<{
      doc_type: string;
      title: string;
      period_start: string | null;
      period_end: string | null;
    }>(
      db,
      `SELECT doc_type,title,period_start::text,period_end::text FROM case_documents
       WHERE agency_id=$1 AND case_id=$2 AND id=$3 AND state NOT IN ('disposed','superseded') ${lock ? "FOR UPDATE" : ""}`,
      [this.agency, caseId, id],
    );
    if (!doc)
      throw new DomainError(
        "not_found",
        "Evidence document not found on this case.",
        404,
      );
    const v = await one<{
      version: number;
      file_name: string;
      content_hash: string;
      media_type: string;
      uploaded_by: string;
      has_content: boolean;
      available: boolean;
      scanned: boolean;
      size_bytes: number;
    }>(
      db,
      `SELECT version,file_name,content_hash,media_type,uploaded_by,
              (content IS NOT NULL) AS has_content,
              (content IS NOT NULL AND scan_status='clean' AND scan_completed_at IS NOT NULL) AS available,
              (scan_status='clean' AND scan_completed_at IS NOT NULL AND malware_scanned_at IS NOT NULL) AS scanned,
              size_bytes
            FROM case_document_versions WHERE agency_id=$1 AND document_id=$2 ORDER BY version DESC LIMIT 1`,
      [this.agency, id],
    );
    if (
      !v?.has_content ||
      (!allowPendingScan && !v.available) ||
      v.version !== expectedVersion
    )
      throw new DomainError(
        "evidence_version_changed",
        "A different document version is now current. Reload and review that version.",
        409,
      );
    return { ...doc, ...v };
  }

  async extract(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, "case.evidence.extract");
    const b = extractSchema.parse(input);
    const rule = this.rule(await this.caseRow(this.db, caseId), b);
    const file = await this.document(
      this.db,
      caseId,
      b.documentId,
      b.version,
      false,
      true,
    );
    if (!rule.acceptedDocumentTypes.includes(file.doc_type))
      throw new DomainError(
        "wrong_type",
        "This kind of document is not listed under the current evidence standard.",
        422,
      );
    if (!file.scanned) return { status: "no_scan_receipt" } as const;
    if (!OCR_MEDIA.includes(file.media_type) || file.size_bytes > MAX_OCR_BYTES)
      return { status: "unsupported" } as const;
    const original = await this.docs.download(p, b.documentId, b.version);
    const bytes = Buffer.from(original.contentBase64, "base64");
    const header = await pictureHeader(bytes);
    if (!header || header.width * header.height > MAX_OCR_PIXELS)
      return { status: "unsupported" } as const;
    const result = await readWageImage(bytes);
    const extractionId = result.status === "suggestion" ? randomUUID() : null;
    const notify = await this.db.transaction(async (tx) => {
      await this.document(tx, caseId, b.documentId, b.version, true);
      if (result.status === "suggestion")
        await tx.query(
          `INSERT INTO case_wage_extractions (id,agency_id,document_id,document_version,requested_by,suggestion)
           VALUES ($1,$2,$3,$4,$5,$6::jsonb)`,
          [
            extractionId,
            this.agency,
            b.documentId,
            b.version,
            p.id,
            JSON.stringify(result.suggestion),
          ],
        );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.evidence.extract",
        resourceType: "case",
        resourceId: caseId,
        outcome: result.status === "suggestion" ? "success" : "failure",
        detail: {
          documentId: b.documentId,
          version: b.version,
          extractionId,
          status: result.status,
        },
      });
    });
    notify();
    return { ...result, extractionId, version: b.version };
  }

  async decide(p: Principal, caseId: string, input: unknown) {
    await this.need(p, caseId, "case.evidence.decide");
    const b = decisionSchema.parse(input);
    const id = randomUUID();
    const notify = await this.db.transaction(async (tx) => {
      const c = await this.caseRow(tx, caseId, true);
      if (c.version !== b.caseVersion)
        throw new DomainError(
          "conflict",
          "The case changed. Reload it before recording the decision.",
          409,
        );
      const rule = this.rule(c, b);
      if (
        b.fact &&
        (b.fact.periodStart !== `${c.sample_month}-01` ||
          b.fact.periodEnd !==
            `${c.sample_month}-${daysInSampleMonth(b.fact.periodStart)}`)
      )
        throw new DomainError(
          "wrong_period",
          "Confirm the whole monthly figure used for this sample month, not an individual payment.",
          422,
        );
      const latest = await one<StoredEvidenceReview>(
        tx,
        `SELECT * FROM case_evidence_reviews WHERE agency_id=$1 AND case_id=$2 AND rule_id=$3
         ORDER BY review_order DESC LIMIT 1`,
        [this.agency, caseId, rule.id],
      );
      if ((latest?.id ?? null) !== b.previousReviewId)
        throw new DomainError(
          "evidence_decision_changed",
          "Another decision was recorded. Reload the sheet and review the latest evidence before saving.",
          409,
        );
      const prior = latest && readEvidenceReview(latest);
      const refs = b.sources.map((ref) => {
        if (ref.kind !== "carried") {
          const { reviewed, ...manual } = ref;
          if (prior && !reviewed)
            throw new DomainError(
              "wage_source_review_required",
              "Review each new document or employer contact before recording the revised decision.",
              422,
            );
          return { ref: manual, carried: undefined };
        }
        const source = prior?.sources[ref.sourceIndex];
        if (!prior || !source || prior.rule_version.digest !== rule.digest)
          throw new DomainError(
            "wage_source_not_current",
            "That source cannot be carried forward from the latest decision under this standard.",
            409,
          );
        const carried = {
          source,
          from: { reviewId: prior.id, sourceIndex: ref.sourceIndex },
        };
        return {
          ref:
            source.kind === "document"
              ? { ...source, extractionId: source.extraction?.id }
              : source,
          carried,
        };
      });
      const documents = new Map<
        string,
        Awaited<ReturnType<typeof this.document>>
      >();
      for (const ref of refs
        .map((entry) => entry.ref)
        .filter((s) => s.kind === "document")
        .sort((a, b) => a.documentId.localeCompare(b.documentId))) {
        const id = ref.documentId.toLowerCase();
        if (!documents.has(id))
          documents.set(
            id,
            await this.document(tx, caseId, id, ref.version, true),
          );
      }
      const sources: EvidenceSource[] = [];
      const seen = new Set<string>();
      const documentPages = new Map<string, Set<number>>();
      for (const { ref, carried } of refs) {
        if (carried) {
          const { status } = revisionSourceStatus(
            carried.source,
            rule,
            true,
            p.id,
            ref.kind === "document"
              ? documents.get(ref.documentId.toLowerCase())
              : undefined,
          );
          if (status !== "unchanged" && status !== "check_contact")
            throw new DomainError(
              "wage_source_not_current",
              "That source cannot be carried forward. Reload the sheet and review the current evidence.",
              409,
            );
        }
        if (ref.kind === "employer") {
          if (!rule.allowEmployerVerification)
            throw new DomainError(
              "wrong_source",
              "The approved rule does not list employer verification.",
              422,
            );
          const key = JSON.stringify([
            ref.employerName?.toLowerCase(),
            ref.reference.toLowerCase(),
            ref.observedOn,
          ]);
          if (seen.has(key))
            throw new DomainError(
              "duplicate_source",
              "The same employer contact was attached more than once.",
              422,
            );
          seen.add(key);
          sources.push(
            carried ? { ...carried.source, carriedFrom: carried.from } : ref,
          );
          continue;
        }
        const documentId = ref.documentId.toLowerCase();
        const d = documents.get(documentId)!;
        if (d.version !== ref.version)
          throw new DomainError(
            "evidence_version_changed",
            "A different document version is now current. Reload and review that version.",
            409,
          );
        if (d.uploaded_by === p.id)
          throw new DomainError(
            "own_upload",
            "The person who uploaded this document version cannot verify it.",
            403,
          );
        if (
          b.outcome === "confirmed" &&
          !rule.acceptedDocumentTypes.includes(d.doc_type)
        )
          throw new DomainError(
            "wrong_type",
            "This kind of document is not accepted under the current rule.",
            422,
          );
        const extracted = ref.extractionId
          ? await one<{ suggestion: WageSuggestion }>(
              tx,
              "SELECT suggestion FROM case_wage_extractions WHERE agency_id=$1 AND document_id=$2 AND document_version=$3 AND id=$4",
              [this.agency, documentId, ref.version, ref.extractionId],
            )
          : null;
        if (ref.extractionId && !extracted)
          throw new DomainError(
            "wrong_extraction",
            "The suggestion is not from this document version.",
            422,
          );
        if (
          extracted &&
          ref.page !== undefined &&
          ref.page !== extracted.suggestion.page
        )
          throw new DomainError(
            "wrong_page",
            "The suggestion does not match that page.",
            422,
          );
        if (extracted && b.fact && ref.observation?.unit !== "cents/payment")
          throw new DomainError(
            "payment_review_required",
            "Confirm or correct the extracted payment amount and date, or discard the suggestion and continue manually.",
            422,
          );
        const page = extracted?.suggestion.page ?? ref.page;
        const pages = documentPages.get(documentId) ?? new Set<number>();
        if (pages.has(page ?? 0) || (pages.size && (!page || pages.has(0))))
          throw new DomainError(
            "duplicate_source",
            "Attach a document once, or identify a different page for each record in it.",
            422,
          );
        pages.add(page ?? 0);
        documentPages.set(documentId, pages);
        sources.push(
          carried
            ? { ...carried.source, carriedFrom: carried.from }
            : {
                kind: "document",
                documentId,
                version: ref.version,
                title: d.title,
                contentHash: d.content_hash,
                page,
                declaredPeriodStart: d.period_start,
                declaredPeriodEnd: d.period_end,
                employerName: ref.employerName,
                payFrequency: ref.payFrequency,
                observation: ref.observation,
                ...(extracted && ref.extractionId
                  ? {
                      extraction: {
                        id: ref.extractionId,
                        suggestion: extracted.suggestion,
                      },
                    }
                  : {}),
              },
        );
      }
      if (
        b.fact &&
        (!sources.some((s) => s.observation) ||
          sources.some((s) => !s.employerName || !s.payFrequency))
      )
        throw new DomainError(
          "wage_source_details_required",
          "Identify the employer and pay frequency for each source (or mark frequency unknown), and record at least one reviewed source amount.",
          422,
        );
      await tx.query(
        `INSERT INTO case_evidence_reviews (id,agency_id,case_id,case_version,rule_id,rule_version,source,outcome,fact,reason,reviewed_by)
                      VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7::jsonb,$8,$9::jsonb,$10,$11)`,
        [
          id,
          this.agency,
          caseId,
          c.version,
          rule.id,
          JSON.stringify(rule),
          JSON.stringify(sources),
          b.outcome,
          b.fact ? JSON.stringify(b.fact) : null,
          b.reason,
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "case.evidence.decide",
        resourceType: "case",
        resourceId: caseId,
        outcome: "success",
        detail: {
          id,
          ruleId: rule.id,
          ruleDigest: rule.digest,
          caseVersion: c.version,
          decision: b.outcome,
        },
      });
    });
    notify();
    return { id };
  }
}
