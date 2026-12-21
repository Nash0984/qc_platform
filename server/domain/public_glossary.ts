// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Keeps the public glossary: versioned plain-language definitions of program terms for an agency. Staff draft an entry, send it for review, a second person approves it, and an approved entry can be retired. Each step writes an event row and an audit entry.
 * @module domain/public_glossary
 * @remarks
 * Data handled: glossary text and source links, which are not personal data, and the staff user id of each author, approver and actor, which is kept with each version and event. No client data. Every query is limited to the agency id, and each write is audited.
 * Access: human staff only. `language:manage` to list, save a draft and send it for review; `letter:approve` to approve or retire an entry and to list. The person who wrote an entry cannot approve it, unless the agency has a solo owner.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { one, q, type Db } from "../db/client.js";
import { DomainError } from "./errors.js";
import { Policy, type Principal } from "../policy/permissions.js";

const Source = z.strictObject({
  label: z.string().trim().min(2).max(160),
  url: z.url({ protocol: /^https$/ }),
});
const GlossaryInput = z.strictObject({
  key: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9_:]{1,79}$/),
  jurisdiction: z.string().trim().min(2).max(40),
  program: z.string().trim().min(2).max(80),
  term: z.string().trim().min(2).max(160),
  definition: z.string().trim().min(2).max(4000),
  sources: z.array(Source).min(1).max(10),
});

type Status = "draft" | "in_review" | "approved" | "retired";
interface VersionRow {
  id: string;
  key: string;
  version: number;
  jurisdiction: string;
  program: string;
  term: string;
  definition: string;
  sources: { label: string; url: string }[];
  status: Status;
  authoredBy: string;
  approvedBy: string | null;
  approvedAt: Date | null;
  createdAt: Date;
}
interface EventRow {
  id: string;
  key: string;
  version: number;
  action: "drafted" | "submitted" | "approved" | "retired";
  actorId: string;
  createdAt: Date;
}

export class PublicGlossaryService {
  private readonly policy: Policy;

  constructor(
    private readonly db: Db,
    private readonly cfg: AgencyConfig,
    private readonly audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async requireManage(p: Principal, action: string): Promise<void> {
    if (p.kind === "human" && this.policy.has(p, "language:manage")) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "public_glossary",
      outcome: "deny",
      detail: { reason: "language:manage required" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to maintain public glossary entries.",
      403,
    );
  }

  private async requireApprove(p: Principal, action: string): Promise<void> {
    if (p.kind === "human" && this.policy.has(p, "letter:approve")) return;
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "public_glossary",
      outcome: "deny",
      detail: { reason: "letter:approve required" },
    });
    throw new DomainError(
      "forbidden",
      "You do not have permission to approve public glossary entries.",
      403,
    );
  }

  async list(p: Principal): Promise<{
    versions: VersionRow[];
    events: EventRow[];
    jurisdictions: string[];
  }> {
    if (
      p.kind !== "human" ||
      !this.policy.hasAny(p, ["language:manage", "letter:approve"])
    ) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "glossary.list",
        resourceType: "public_glossary",
        outcome: "deny",
        detail: { reason: "glossary access required" },
      });
      throw new DomainError(
        "forbidden",
        "You do not have permission to view public glossary entries.",
        403,
      );
    }
    const versions = await q<VersionRow>(
      this.db,
      `SELECT id, entry_key AS "key", version, jurisdiction, program, term,
              definition, sources, status, authored_by AS "authoredBy",
              approved_by AS "approvedBy", approved_at AS "approvedAt",
              created_at AS "createdAt"
         FROM public_glossary_versions
        WHERE agency_id=$1
        ORDER BY entry_key, version DESC`,
      [this.cfg.agencyId],
    );
    const events = await q<EventRow>(
      this.db,
      `SELECT id, entry_key AS "key", version, action,
              actor_id AS "actorId", created_at AS "createdAt"
         FROM public_glossary_events
        WHERE agency_id=$1
        ORDER BY created_at DESC, id DESC`,
      [this.cfg.agencyId],
    );
    return {
      versions,
      events,
      jurisdictions: [
        ...new Set(
          [this.cfg.brand.jurisdictionId, "US"].filter(
            (id): id is string => !!id,
          ),
        ),
      ],
    };
  }

  async saveDraft(
    p: Principal,
    input: unknown,
  ): Promise<{ id: string; version: number }> {
    await this.requireManage(p, "glossary.draft");
    const b = GlossaryInput.parse(input);
    const id = randomUUID();
    return this.db.transaction(async (tx) => {
      await tx.query(
        "SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))",
        [this.cfg.agencyId, b.key],
      );
      const next = await one<{ version: number }>(
        tx,
        "SELECT COALESCE(MAX(version), 0) + 1 AS version FROM public_glossary_versions WHERE agency_id=$1 AND entry_key=$2",
        [this.cfg.agencyId, b.key],
      );
      const version = Number(next?.version ?? 1);
      await tx.query(
        `INSERT INTO public_glossary_versions
          (id, agency_id, entry_key, version, jurisdiction, program, term,
           definition, sources, status, authored_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10)`,
        [
          id,
          this.cfg.agencyId,
          b.key,
          version,
          b.jurisdiction,
          b.program,
          b.term,
          b.definition,
          JSON.stringify(b.sources),
          p.id,
        ],
      );
      await tx.query(
        `INSERT INTO public_glossary_events
          (id, agency_id, entry_id, entry_key, version, action, actor_id)
         VALUES ($1,$2,$3,$4,$5,'drafted',$6)`,
        [randomUUID(), this.cfg.agencyId, id, b.key, version, p.id],
      );
      await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "glossary.draft",
        resourceType: "public_glossary_version",
        resourceId: id,
        outcome: "success",
        detail: { key: b.key, version },
      });
      return { id, version };
    });
  }

  async submit(p: Principal, id: string): Promise<void> {
    await this.requireManage(p, "glossary.submit");
    await this.db.transaction(async (tx) => {
      const version = await one<{ id: string; key: string; version: number }>(
        tx,
        `UPDATE public_glossary_versions
            SET status='in_review'
          WHERE id=$1 AND agency_id=$2 AND status='draft'
          RETURNING id, entry_key AS key, version`,
        [id, this.cfg.agencyId],
      );
      if (!version)
        throw new DomainError(
          "wrong_state",
          "Only a draft can be sent for review.",
          409,
        );
      await tx.query(
        `INSERT INTO public_glossary_events
          (id, agency_id, entry_id, entry_key, version, action, actor_id)
         VALUES ($1,$2,$3,$4,$5,'submitted',$6)`,
        [
          randomUUID(),
          this.cfg.agencyId,
          id,
          version.key,
          version.version,
          p.id,
        ],
      );
      await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "glossary.submit",
        resourceType: "public_glossary_version",
        resourceId: id,
        outcome: "success",
        detail: { key: version.key, version: version.version },
      });
    });
  }

  async approve(p: Principal, id: string): Promise<void> {
    await this.requireApprove(p, "glossary.approve");
    const current = await one<{
      id: string;
      key: string;
      version: number;
      authoredBy: string;
      status: Status;
    }>(
      this.db,
      `SELECT id, entry_key AS key, version, authored_by AS "authoredBy", status
         FROM public_glossary_versions
        WHERE id=$1 AND agency_id=$2`,
      [id, this.cfg.agencyId],
    );
    if (!current) throw new DomainError("not_found", "Draft not found.", 404);
    if (current.status !== "in_review")
      throw new DomainError(
        "wrong_state",
        "Only an entry sent for review can be approved.",
        409,
      );
    if (current.authoredBy === p.id && !this.policy.soloOwner(p))
      throw new DomainError(
        "separation_of_duties",
        "The person who wrote this entry cannot approve it.",
        403,
      );
    await this.db.transaction(async (tx) => {
      await tx.query(
        `UPDATE public_glossary_versions SET status='retired'
          WHERE agency_id=$1 AND entry_key=$2 AND status='approved'`,
        [this.cfg.agencyId, current.key],
      );
      await tx.query(
        `UPDATE public_glossary_versions
            SET status='approved', approved_by=$2, approved_at=now()
          WHERE id=$1 AND agency_id=$3`,
        [id, p.id, this.cfg.agencyId],
      );
      await tx.query(
        `INSERT INTO public_glossary_events
          (id, agency_id, entry_id, entry_key, version, action, actor_id)
         VALUES ($1,$2,$3,$4,$5,'approved',$6)`,
        [
          randomUUID(),
          this.cfg.agencyId,
          id,
          current.key,
          current.version,
          p.id,
        ],
      );
      await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "glossary.approve",
        resourceType: "public_glossary_version",
        resourceId: id,
        outcome: "success",
        detail: { key: current.key, version: current.version },
      });
    });
  }

  async retire(p: Principal, key: string): Promise<void> {
    await this.requireApprove(p, "glossary.retire");
    const entryKey = z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z][a-z0-9_:]{1,79}$/)
      .parse(key);
    await this.db.transaction(async (tx) => {
      const current = await one<{ id: string; version: number }>(
        tx,
        `SELECT id, version FROM public_glossary_versions
          WHERE agency_id=$1 AND entry_key=$2 AND status='approved'
          ORDER BY version DESC LIMIT 1 FOR UPDATE`,
        [this.cfg.agencyId, entryKey],
      );
      if (!current)
        throw new DomainError("not_found", "Approved entry not found.", 404);
      await tx.query(
        `UPDATE public_glossary_versions SET status='retired'
          WHERE agency_id=$1 AND entry_key=$2 AND status='approved'`,
        [this.cfg.agencyId, entryKey],
      );
      await tx.query(
        `INSERT INTO public_glossary_events
          (id, agency_id, entry_id, entry_key, version, action, actor_id)
         VALUES ($1,$2,$3,$4,$5,'retired',$6)`,
        [
          randomUUID(),
          this.cfg.agencyId,
          current.id,
          entryKey,
          current.version,
          p.id,
        ],
      );
      await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "glossary.retire",
        resourceType: "public_glossary_version",
        resourceId: current.id,
        outcome: "success",
        detail: { key: entryKey, version: current.version },
      });
    });
  }
}
