// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Document requirements and electronic verification sources as reviewed data: lists, creates, seeds the federal defaults (`documents.requirementDefaults`) as unapproved candidates, approves and retires requirements, checks a source's legal basis, and sets a source's readiness. Approval and basis quotes must appear word for word in a stored source text.
 * @module domain/documents/requirements
 * @see settings/sources (stored source texts that approval quotes must match); settings/policy/base.json (`documents.requirementDefaults`); 7 CFR 273.10(c)(1)(ii)
 * @remarks
 * Data handled: none; requirement and source rows hold program rules and source names, not case data. Each change writes an audit entry through `DocumentService`; the start-up seed writes `document.requirement.seed` as the system.
 * Access: a person to list requirements and sources; `doc:requirements:edit` to create a requirement; `doc:requirements:approve` (not the author) to approve or retire one and to check a source's basis; `config:admin` to set source readiness.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../../db/client.js";
import { one, q } from "../../db/client.js";
import type { AgencyConfig } from "../../config.js";
import type { Principal } from "../../policy/permissions.js";
import { loadSourceManifest, documentText } from "../../rules/sources.js";
import { DomainError } from "../errors.js";
import { DOC_TYPES } from "./reference.js";
import type { DocumentService } from "./service.js";

const norm = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase();

const RequirementSchema = z
  .object({
    code: z.string().regex(/^[A-Z][A-Z0-9_.]{2,40}$/),
    kind: z.enum([
      "exemption",
      "income",
      "identity",
      "residence",
      "expense",
      "resource",
      "other",
    ]),
    title: z.string().trim().min(3).max(160),
    plainLanguage: z.string().trim().min(10).max(600),
    acceptedTypes: z.array(z.enum(DOC_TYPES as [string, ...string[]])).min(1),
    maxAgeDays: z.number().int().min(1).max(3660).nullable().default(null),
    ruleId: z.string().max(120).optional(),
  })
  .strict();

/** Document requirements and electronic verification sources, kept as reviewed data. Permission checks and audit rows go through `DocumentService`. */
export class DocumentRequirementService {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private docs: DocumentService,
  ) {}
  private get t() {
    return this.cfg.agencyId;
  }

  // ---- requirements (data, not code) ----
  async listRequirements(p: Principal) {
    if (p.kind !== "human")
      return this.docs.deny(p, "document.requirement.list", "people only");
    const rows = await q<{
      id: string;
      agency_id: string;
      code: string;
      kind:
        | "exemption"
        | "income"
        | "identity"
        | "residence"
        | "expense"
        | "resource"
        | "other";
      title: string;
      plain_language: string;
      accepted_types: string[];
      max_age_days: number | null;
      basis: string | null;
      basis_source_id: string | null;
      basis_quote: string | null;
      rule_id: string | null;
      status: "candidate" | "approved" | "retired";
      origin: string;
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM document_requirements WHERE agency_id=$1 ORDER BY code",
      [this.t],
    );
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      kind: r.kind,
      title: r.title,
      plainLanguage: r.plain_language,
      acceptedTypes: r.accepted_types,
      maxAgeDays: r.max_age_days,
      status: r.status,
      origin: r.origin,
      basisSourceId: r.basis_source_id,
      basisQuote: r.basis_quote,
      approvedBy: r.approved_by,
    }));
  }
  async createRequirement(p: Principal, input: unknown) {
    await this.docs.human(
      p,
      "doc:requirements:edit",
      "document.requirement.create",
    );
    const b = RequirementSchema.parse(input);
    if (
      await one(
        this.db,
        "SELECT 1 FROM document_requirements WHERE agency_id=$1 AND code=$2",
        [this.t, b.code],
      )
    )
      throw new DomainError(
        "exists",
        "A requirement with that code exists",
        409,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,max_age_days,rule_id,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)",
      [
        id,
        this.t,
        b.code,
        b.kind,
        b.title,
        b.plainLanguage,
        b.acceptedTypes,
        b.maxAgeDays,
        b.ruleId ?? null,
        p.id,
      ],
    );
    await this.docs.log(p, "document.requirement.create", id, { code: b.code });
    return { id };
  }
  /** Adds each default requirement (`documents.requirementDefaults`) the agency does not have, as an unapproved candidate with its basis and quote filled in. A second person still approves it, and approval checks the quote again. A code the agency already holds is left alone, so an agency's own requirement or window wins. Returns the codes added. */
  async seedDefaults(): Promise<string[]> {
    const added: string[] = [];
    for (const d of this.cfg.documents.requirementDefaults) {
      const unknown = d.acceptedTypes.filter((t) => !DOC_TYPES.includes(t));
      if (unknown.length)
        throw new DomainError(
          "unknown_document_type",
          `Default requirement ${d.code} names unknown document types: ${unknown.join(", ")}`,
          500,
        );
      await this.quoteInSource(d.sourceId, d.quote);
      const id = randomUUID();
      const row = await one<{ id: string }>(
        this.db,
        "INSERT INTO document_requirements (id,agency_id,code,kind,title,plain_language,accepted_types,max_age_days,basis,basis_source_id,basis_quote,origin,authored_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'default','system') ON CONFLICT (agency_id,code) DO NOTHING RETURNING id",
        [
          id,
          this.t,
          d.code,
          d.kind,
          d.title,
          d.plainLanguage,
          d.acceptedTypes,
          d.maxAgeDays,
          d.basis,
          d.sourceId,
          d.quote,
        ],
      );
      if (!row) continue;
      await this.docs.logSystem("document.requirement.seed", id, {
        code: d.code,
      });
      added.push(d.code);
    }
    return added;
  }
  /** The quote must appear, word for word, in a stored source text. Approval is by someone other than the author. */
  private async quoteInSource(sourceId: string, quote: string): Promise<void> {
    const doc = loadSourceManifest().find((d) => d.id === sourceId);
    if (!doc)
      throw new DomainError(
        "unknown_source",
        `No stored source "${sourceId}"`,
        400,
      );
    if (quote.trim().length < 25)
      throw new DomainError(
        "quote_too_short",
        "Quote at least 25 characters so the match means something",
        400,
      );
    if (!norm(documentText(doc)).includes(norm(quote)))
      throw new DomainError(
        "quote_not_found",
        "That text does not appear in the stored source",
        422,
      );
  }
  async approveRequirement(p: Principal, id: string, input: unknown) {
    await this.docs.human(
      p,
      "doc:requirements:approve",
      "document.requirement.approve",
    );
    const b = z
      .object({
        basis: z.string().trim().min(3).max(200),
        sourceId: z.string().min(1).max(120),
        quote: z.string().min(1).max(2000),
      })
      .strict()
      .parse(input);
    const r = await one<{
      id: string;
      agency_id: string;
      code: string;
      kind:
        | "exemption"
        | "income"
        | "identity"
        | "residence"
        | "expense"
        | "resource"
        | "other";
      title: string;
      plain_language: string;
      accepted_types: string[];
      max_age_days: number | null;
      basis: string | null;
      basis_source_id: string | null;
      basis_quote: string | null;
      rule_id: string | null;
      status: "candidate" | "approved" | "retired";
      origin: string;
      authored_by: string;
      approved_by: string | null;
      approved_at: Date | null;
      created_at: Date;
    }>(
      this.db,
      "SELECT * FROM document_requirements WHERE id=$1 AND agency_id=$2",
      [id, this.t],
    );
    if (!r) throw new DomainError("not_found", "Requirement not found", 404);
    if (r.status === "approved")
      throw new DomainError("wrong_state", "Already approved", 409);
    if (r.authored_by === p.id)
      return this.docs.deny(
        p,
        "document.requirement.approve",
        "the author cannot approve their own requirement",
        id,
      );
    await this.quoteInSource(b.sourceId, b.quote);
    await this.db.query(
      "UPDATE document_requirements SET status='approved', basis=$2, basis_source_id=$3, basis_quote=$4, approved_by=$5, approved_at=now() WHERE id=$1",
      [id, b.basis, b.sourceId, b.quote.trim(), p.id],
    );
    await this.docs.log(p, "document.requirement.approve", id, {
      code: r.code,
      sourceId: b.sourceId,
    });
  }
  async retireRequirement(p: Principal, id: string, reason: string) {
    await this.docs.human(
      p,
      "doc:requirements:approve",
      "document.requirement.retire",
    );
    if (reason.trim().length < 5)
      throw new DomainError("reason_required", "Give a reason", 400);
    const r = await one<{ code: string }>(
      this.db,
      "SELECT code FROM document_requirements WHERE id=$1 AND agency_id=$2",
      [id, this.t],
    );
    if (!r) throw new DomainError("not_found", "Requirement not found", 404);
    await this.db.query(
      "UPDATE document_requirements SET status='retired' WHERE id=$1",
      [id],
    );
    await this.docs.log(p, "document.requirement.retire", id, {
      code: r.code,
      reason: reason.trim(),
    });
  }

  // ---- verification sources ----
  async listSources(p: Principal) {
    if (p.kind !== "human")
      return this.docs.deny(p, "document.source.list", "people only");
    const rows = await q<{
      agency_id: string;
      source_id: string;
      display_name: string;
      regulatory_basis: string;
      degradation: string;
      activation_path: string;
      readiness: "unconfigured" | "sandbox" | "live";
      readiness_reason: string | null;
      changed_by: string | null;
      changed_at: Date | null;
      basis_source_id: string | null;
      basis_quote: string | null;
    }>(
      this.db,
      "SELECT * FROM verification_sources WHERE agency_id=$1 ORDER BY source_id",
      [this.t],
    );
    return rows.map((r) => ({
      sourceId: r.source_id,
      displayName: r.display_name,
      regulatoryBasis: r.regulatory_basis,
      degradation: r.degradation,
      activationPath: r.activation_path,
      readiness: r.readiness,
      readinessReason: r.readiness_reason,
      basisChecked: !!r.basis_source_id,
    }));
  }
  async checkSourceBasis(p: Principal, sourceId: string, input: unknown) {
    await this.docs.human(
      p,
      "doc:requirements:approve",
      "document.source.basis",
    );
    const b = z
      .object({
        storedSourceId: z.string().min(1).max(120),
        quote: z.string().min(1).max(2000),
      })
      .strict()
      .parse(input);
    if (
      !(await one(
        this.db,
        "SELECT 1 FROM verification_sources WHERE agency_id=$1 AND source_id=$2",
        [this.t, sourceId],
      ))
    )
      throw new DomainError("not_found", "Unknown verification source", 404);
    await this.quoteInSource(b.storedSourceId, b.quote);
    await this.db.query(
      "UPDATE verification_sources SET basis_source_id=$3, basis_quote=$4 WHERE agency_id=$1 AND source_id=$2",
      [this.t, sourceId, b.storedSourceId, b.quote.trim()],
    );
    await this.docs.log(p, "document.source.basis", sourceId, {
      storedSourceId: b.storedSourceId,
    });
  }
  /** Nothing goes live without a checked basis. Readiness is a governed decision with a reason, never an environment variable. */
  async setReadiness(p: Principal, sourceId: string, input: unknown) {
    await this.docs.human(p, "config:admin", "document.source.readiness");
    const b = z
      .object({
        readiness: z.enum(["unconfigured", "sandbox", "live"]),
        reason: z.string().trim().min(5).max(300),
      })
      .strict()
      .parse(input);
    const s = await one<{
      agency_id: string;
      source_id: string;
      display_name: string;
      regulatory_basis: string;
      degradation: string;
      activation_path: string;
      readiness: "unconfigured" | "sandbox" | "live";
      readiness_reason: string | null;
      changed_by: string | null;
      changed_at: Date | null;
      basis_source_id: string | null;
      basis_quote: string | null;
    }>(
      this.db,
      "SELECT * FROM verification_sources WHERE agency_id=$1 AND source_id=$2",
      [this.t, sourceId],
    );
    if (!s)
      throw new DomainError("not_found", "Unknown verification source", 404);
    if (b.readiness === "live" && !s.basis_source_id)
      throw new DomainError(
        "basis_unchecked",
        "A source cannot go live until its legal basis is checked against a stored source text",
        409,
      );
    await this.db.query(
      "UPDATE verification_sources SET readiness=$3, readiness_reason=$4, changed_by=$5, changed_at=now() WHERE agency_id=$1 AND source_id=$2",
      [this.t, sourceId, b.readiness, b.reason, p.id],
    );
    await this.docs.log(p, "document.source.readiness", sourceId, {
      readiness: b.readiness,
      reason: b.reason,
    });
  }
}
