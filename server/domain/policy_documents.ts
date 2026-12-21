// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Intake of policy documents (memos, transmittals, regulations) that may change a rule: someone registers one with its link and hash, and a director decides whether it applies and links the rule changes it led to. A document never changes a rule by itself.
 * @module domain/policy_documents
 * @see HG-7
 * @remarks
 * Data handled: document metadata (identifier, title, issuer, https link, sha256) and review notes; no personal data; every step is audited. Registering a document alerts the directors that it waits for review.
 * Access: `param:propose` to register; `config:read` or `param:propose` to list; the HG-7 gate (director, step-up, not the registrant) to review.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import type { AlertService } from "./alerts.js";

const text = (max: number) => z.string().trim().max(max);
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((d) => {
    const parsed = new Date(`${d}T00:00:00Z`);
    return (
      Number.isFinite(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === d
    );
  }, "Not a real date");
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" && !u.username && !u.password;
    } catch {
      return false;
    }
  }, "Use a plain https:// address");

export const DOC_TYPES = [
  "action_transmittal",
  "information_memo",
  "fna_memo",
  "qc_policy_memo",
  "regulation",
  "handbook",
  "other",
] as const;
export const RegisterSchema = z
  .object({
    docType: z.enum(DOC_TYPES),
    identifier: text(80).min(2),
    title: text(300).min(3),
    issuer: text(200).min(2),
    program: text(40).min(1),
    url: httpsUrl,
    sha256: z
      .string()
      .trim()
      .regex(
        /^sha256:[0-9a-f]{64}$/i,
        "Use sha256: followed by 64 hex characters",
      ),
    effectiveOn: isoDate.optional(),
  })
  .strict();

export class PolicyDocumentService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private alerts?: Pick<AlertService, "raiseManual">,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
    step = false,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "policy_document",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError(
      step ? "step_up_required" : "forbidden",
      why,
      step ? 401 : 403,
    );
  }
  private readable(p: Principal) {
    return (
      p.kind === "human" &&
      (this.policy.has(p, "config:read") || this.policy.has(p, "param:propose"))
    );
  }

  async register(p: Principal, input: unknown): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "policy_doc.register",
        undefined,
        "no permission to register policy documents",
      );
    const b = RegisterSchema.parse(input);
    if (
      await one(
        this.db,
        "SELECT 1 FROM policy_documents WHERE agency_id=$1 AND identifier=$2",
        [this.cfg.agencyId, b.identifier],
      )
    )
      throw new DomainError(
        "duplicate",
        `${b.identifier} is already registered`,
        409,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO policy_documents (id,agency_id,doc_type,identifier,title,issuer,program,url,sha256,effective_on,registered_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
      [
        id,
        this.cfg.agencyId,
        b.docType,
        b.identifier,
        b.title,
        b.issuer,
        b.program,
        b.url,
        b.sha256.toLowerCase(),
        b.effectiveOn ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "policy_doc.register",
      resourceType: "policy_document",
      resourceId: id,
      outcome: "success",
      detail: { identifier: b.identifier, docType: b.docType },
    });
    await this.alerts?.raiseManual(
      id,
      b.identifier,
      `New ${b.docType.replace(/_/g, " ")} registered and waiting for review: ${b.title}.`,
    );
    return { id };
  }

  async list(p: Principal, status?: string) {
    if (!this.readable(p))
      return this.deny(
        p,
        "policy_doc.list",
        undefined,
        "no permission to view policy documents",
      );
    const documents = await q<{
      id: string;
      docType: string;
      identifier: string;
      title: string;
      issuer: string;
      program: string;
      url: string;
      sha256: string;
      effectiveOn: string | null;
      status: string;
      registeredBy: string | null;
      registeredAt: Date;
      reviewedBy: string | null;
      reviewedAt: Date | null;
      reviewNote: string | null;
      linkedChanges: unknown;
      registeredById: string;
    }>(
      this.db,
      `SELECT d.id, d.doc_type AS "docType", d.identifier, d.title, d.issuer, d.program, d.url, d.sha256, d.effective_on AS "effectiveOn", d.status,
        ru.display_name AS "registeredBy", d.registered_at AS "registeredAt", vu.display_name AS "reviewedBy", d.reviewed_at AS "reviewedAt", d.review_note AS "reviewNote", d.linked_changes AS "linkedChanges", d.registered_by AS "registeredById"
      FROM policy_documents d LEFT JOIN users ru ON ru.id=d.registered_by LEFT JOIN users vu ON vu.id=d.reviewed_by
      WHERE d.agency_id=$1 AND ($2::text IS NULL OR d.status=$2) ORDER BY d.registered_at DESC LIMIT 200`,
      [this.cfg.agencyId, status ?? null],
    );
    return documents.map(({ registeredById, ...document }) => {
      const decision = this.policy.canDecide(p, "HG-7", {
        proposedBy: registeredById,
      });
      return {
        ...document,
        reviewable: decision.allow || decision.needsStepUp === true,
      };
    });
  }

  /** Decide whether a document applies. Applying needs a note; so does "not applicable", because the reason is what an auditor will ask for. */
  async review(
    p: Principal,
    id: string,
    b: { applies: boolean; note: string; linkedChanges?: string[] },
  ): Promise<{ status: "applies" | "not_applicable" }> {
    const d = await one<{
      id: string;
      agency_id: string;
      doc_type:
        | "action_transmittal"
        | "information_memo"
        | "fna_memo"
        | "qc_policy_memo"
        | "regulation"
        | "handbook"
        | "other";
      identifier: string;
      title: string;
      issuer: string;
      program: string;
      url: string;
      sha256: string;
      effective_on: Date | null;
      status: "pending_review" | "applies" | "not_applicable";
      registered_by: string;
      registered_at: Date;
      reviewed_by: string | null;
      reviewed_at: Date | null;
      review_note: string | null;
      linked_changes: unknown;
    }>(this.db, "SELECT * FROM policy_documents WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!d) throw new DomainError("not_found", "Document not found", 404);
    const dec = this.policy.canDecide(p, "HG-7", {
      proposedBy: d.registered_by,
    });
    if (!dec.allow)
      return this.deny(
        p,
        "policy_doc.review",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (d.status !== "pending_review")
      throw new DomainError(
        "wrong_state",
        "This document has already been reviewed",
        409,
      );
    const note = String(b.note ?? "")
      .trim()
      .slice(0, 2000);
    if (note.length < 5)
      throw new DomainError(
        "text_required",
        "Say why the document does or does not apply",
        400,
      );
    const links = [...new Set(b.linkedChanges ?? [])];
    if (links.length) {
      if (!b.applies)
        throw new DomainError(
          "bad_value",
          "A document that does not apply cannot be linked to rule changes",
          400,
        );
      const found = await q<{ id: string }>(
        this.db,
        "SELECT id FROM rule_changes WHERE agency_id=$1 AND id = ANY($2::text[])",
        [this.cfg.agencyId, links],
      );
      if (found.length !== links.length)
        throw new DomainError(
          "bad_value",
          "One of the linked rule changes does not exist",
          400,
        );
    }
    const status = b.applies ? "applies" : "not_applicable";
    const u = await this.db.query(
      "UPDATE policy_documents SET status=$2, reviewed_by=$3, reviewed_at=now(), review_note=$4, linked_changes=$5::jsonb WHERE id=$1 AND status='pending_review'",
      [id, status, p.id, note, JSON.stringify(links)],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This document has already been reviewed",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "policy_doc.review",
      resourceType: "policy_document",
      resourceId: id,
      outcome: "success",
      detail: { identifier: d.identifier, status, links },
    });
    return { status };
  }
}
