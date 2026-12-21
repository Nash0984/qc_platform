// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Register of where each model or rule list comes from and the license or written permission that lets the State use it. A source is recorded before any list built on it can be approved, and a record is ended, never edited.
 * @module domain/model_sources
 * @see X-3.5
 * @remarks
 * Data handled: source name, license identifier, terms link, a SHA-256 of the permission letter or license text, and a note; no personal data; every step is audited.
 * Access: `param:propose` to record or end a source; `config:read` or `param:propose` to list.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";

const text = (max: number) => z.string().trim().max(max);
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
const digest = z
  .string()
  .trim()
  .regex(/^sha256:[0-9a-f]{64}$/i, "Use sha256: followed by 64 hex characters");

export const ModelSourceSchema = z.discriminatedUnion("basis", [
  z
    .object({
      basis: z.literal("open_license"),
      name: text(120).min(2),
      licenseId: text(60).min(2),
      termsUrl: httpsUrl,
      evidenceSha256: digest.optional(),
      note: text(500).optional(),
    })
    .strict(),
  z
    .object({
      basis: z.literal("written_permission"),
      name: text(120).min(2),
      evidenceSha256: digest,
      termsUrl: httpsUrl.optional(),
      note: text(500).optional(),
    })
    .strict(),
  z
    .object({
      basis: z.literal("own_work"),
      name: text(120).min(2),
      note: text(500).optional(),
    })
    .strict(),
]);

export class ModelSourceService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: Principal,
    action: string,
    id: string | undefined,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "model_source",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  private readable(p: Principal) {
    return (
      p.kind === "human" &&
      (this.policy.has(p, "config:read") || this.policy.has(p, "param:propose"))
    );
  }

  async record(p: Principal, input: unknown): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "model_source.record",
        undefined,
        "no permission to record model sources",
      );
    const b = ModelSourceSchema.parse(input);
    if (
      await one(
        this.db,
        "SELECT 1 FROM model_sources WHERE agency_id=$1 AND name=$2",
        [this.cfg.agencyId, b.name],
      )
    )
      throw new DomainError(
        "duplicate",
        `${b.name} is already recorded. End the old record first if the terms changed.`,
        409,
      );
    const id = randomUUID();
    await this.db.query(
      "INSERT INTO model_sources (id,agency_id,name,basis,license_id,terms_url,evidence_sha256,note,recorded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        b.name,
        b.basis,
        b.basis === "open_license" ? b.licenseId : null,
        "termsUrl" in b ? (b.termsUrl ?? null) : null,
        "evidenceSha256" in b && b.evidenceSha256
          ? b.evidenceSha256.toLowerCase()
          : null,
        b.note ?? null,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "model_source.record",
      resourceType: "model_source",
      resourceId: id,
      outcome: "success",
      detail: { name: b.name, basis: b.basis },
    });
    return { id };
  }

  async list(p: Principal) {
    if (!this.readable(p))
      return this.deny(
        p,
        "model_source.list",
        undefined,
        "no permission to view model sources",
      );
    return q(
      this.db,
      'SELECT id, name, basis, license_id AS "licenseId", terms_url AS "termsUrl", evidence_sha256 AS "evidenceSha256", note, recorded_by AS "recordedBy", recorded_at AS "recordedAt", ended_at AS "endedAt" FROM model_sources WHERE agency_id=$1 ORDER BY name',
      [this.cfg.agencyId],
    );
  }

  async end(p: Principal, id: string, note: string): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "param:propose"))
      return this.deny(
        p,
        "model_source.end",
        id,
        "no permission to end model sources",
      );
    const u = await this.db.query(
      "UPDATE model_sources SET ended_by=$3, ended_at=now(), note=coalesce(note || E'\\n', '') || $4 WHERE id=$1 AND agency_id=$2 AND ended_at IS NULL",
      [id, this.cfg.agencyId, p.id, note.slice(0, 500)],
    );
    if (!u.affectedRows)
      throw new DomainError("not_found", "No open record with that id", 404);
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "model_source.end",
      resourceType: "model_source",
      resourceId: id,
      outcome: "success",
      detail: {},
    });
  }

  /** True when a named source has an open record. Used before a list built on that source can be approved. */
  async isRecorded(name: string): Promise<boolean> {
    return !!(await one(
      this.db,
      "SELECT 1 FROM model_sources WHERE agency_id=$1 AND name=$2 AND ended_at IS NULL",
      [this.cfg.agencyId, name],
    ));
  }
}
