// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records each loaded extract (file digests, mapping version, canonical cases, rejects by reason) in append-only tables, recognises a repeat load of the same bytes, refuses test-only mappings in production, and audits every load and refusal.
 * @module iee/saved_extracts
 * @see docs/IEE_ADAPTERS_DESIGN.md; server/db/schema.sql
 * @remarks
 * Data handled: Canonical case facts keyed by a keyed digest of the case number; no names, case numbers, addresses, dates of birth or identifiers; rejects hold reasons only.
 * Access: iee:load to record an extract (qc_director), iee:read to list or read one; a service account cannot do either, and every refusal is audited.
 */
import { randomUUID, createHash } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "../domain/errors.js";
import { caseSchema, type CanonicalCase } from "./canonical.js";
import type { Mapping, MapResult } from "./mapping.js";
import { MappingRegistry, mappingSha } from "./field_mapping_approvals.js";
import type { ReadResult } from "./readers.js";

export interface LoadInput {
  sourceLabel: string;
  mapping: Mapping;
  fileTexts: string[];
  mapped: MapResult;
  readRejects: { source: string; rejects: ReadResult["rejects"] }[];
}
export interface ExtractRow {
  id: string;
  sourceLabel: string;
  mappingId: string;
  mappingVersion: number;
  filesSha256: string;
  nCases: number;
  nRejects: number;
  loadedAt: string;
}

interface ExtractTableRow {
  id: string;
  agency_id: string;
  source_label: string;
  mapping_id: string;
  mapping_version: number;
  files_sha256: string;
  n_cases: number;
  n_rejects: number;
  loaded_by: string;
  loaded_at: Date;
}

export class IeeExtractStore {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
  }

  private async deny(
    p: { id: string; roles: string[] },
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "iee_extract",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }

  /** Refuses (and audits) anyone who may not load, before any file is read or mapped. */
  async assertCanLoad(p: Principal): Promise<void> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:load"))
      await this.deny(p, "iee.load", "no permission to load an IEE extract");
  }

  /** Records one extract. Loading the same bytes again returns the extract already recorded (same id) and writes nothing. A test-only mapping is refused in production. */
  async record(
    p: Principal,
    input: LoadInput,
  ): Promise<ExtractRow & { alreadyLoaded: boolean }> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:load"))
      return this.deny(p, "iee.load", "no permission to load an IEE extract");
    return this.insert({ id: p.id, roles: p.roles }, input);
  }
  /** X-4.4: a load the schedule runs as the system. It skips the person check but keeps every other one: the mapping must be the approved one, and the same bytes are never loaded twice. */
  async recordScheduled(
    input: LoadInput,
    scheduleLabel: string,
    enabledBy: string,
  ): Promise<ExtractRow & { alreadyLoaded: boolean }> {
    // The extract is recorded against the person who turned the schedule on; the audit entry names the schedule.
    return this.insert(
      { id: `schedule:${scheduleLabel}`, roles: ["service"] },
      input,
      enabledBy,
    );
  }
  private async insert(
    p: { id: string; roles: string[] },
    input: LoadInput,
    loadedBy: string = p.id,
  ): Promise<ExtractRow & { alreadyLoaded: boolean }> {
    if (input.mapping.testOnly && this.cfg.environment === "production")
      throw new DomainError(
        "invalid",
        "A test-only mapping cannot be loaded in production",
        400,
      );
    if (!input.mapping.testOnly) {
      const active = await new MappingRegistry(
        this.db,
        this.cfg,
        this.audit,
      ).active(input.mapping.state.toUpperCase());
      if (!active || active.sha256 !== mappingSha(input.mapping))
        return this.deny(
          p,
          "iee.load",
          `this mapping is not the one approved for ${input.mapping.state}`,
        );
    }
    const h = createHash("sha256");
    for (const t of input.fileTexts)
      h.update(createHash("sha256").update(t).digest("hex"));
    const sha = h.digest("hex");
    const label = input.sourceLabel.trim();
    if (!label)
      throw new DomainError("invalid", "Name the source of this extract", 400);
    const existing = await one<ExtractTableRow>(
      this.db,
      "SELECT * FROM iee_extracts WHERE agency_id=$1 AND source_label=$2 AND files_sha256=$3",
      [this.cfg.agencyId, label, sha],
    );
    if (existing) return { ...this.shape(existing), alreadyLoaded: true };
    const id = randomUUID();
    const rejects = [
      ...input.readRejects.flatMap((r) =>
        r.rejects.map((x) => ({
          source: r.source,
          line: x.line,
          reason: x.reason,
        })),
      ),
      ...input.mapped.rejects.map((x) => ({
        source: x.source,
        line: null,
        reason: x.reason,
      })),
    ];
    await this.db.query(
      "INSERT INTO iee_extracts (id, agency_id, source_label, mapping_id, mapping_version, files_sha256, n_cases, n_rejects, loaded_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        label,
        input.mapping.id,
        input.mapping.version,
        sha,
        input.mapped.cases.length,
        rejects.length,
        loadedBy,
      ],
    );
    for (const c of input.mapped.cases)
      await this.db.query(
        "INSERT INTO iee_cases (id, extract_id, agency_id, case_key, canonical) VALUES ($1,$2,$3,$4,$5)",
        [randomUUID(), id, this.cfg.agencyId, c.caseKey, JSON.stringify(c)],
      );
    for (const r of rejects)
      await this.db.query(
        "INSERT INTO iee_rejects (id, extract_id, source, line_no, reason) VALUES ($1,$2,$3,$4,$5)",
        [randomUUID(), id, r.source, r.line, r.reason],
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.load",
      resourceType: "iee_extract",
      resourceId: id,
      outcome: "success",
      detail: {
        source: label,
        mapping: `${input.mapping.id}@${input.mapping.version}`,
        sha256: sha,
        cases: input.mapped.cases.length,
        rejects: rejects.length,
      },
    });
    return {
      ...this.shape(
        (await one<ExtractTableRow>(
          this.db,
          "SELECT * FROM iee_extracts WHERE id=$1",
          [id],
        ))!,
      ),
      alreadyLoaded: false,
    };
  }

  private shape(r: ExtractTableRow): ExtractRow {
    return {
      id: r.id,
      sourceLabel: r.source_label,
      mappingId: r.mapping_id,
      mappingVersion: r.mapping_version,
      filesSha256: r.files_sha256,
      nCases: r.n_cases,
      nRejects: r.n_rejects,
      loadedAt: new Date(r.loaded_at).toISOString(),
    };
  }

  async list(p: Principal): Promise<ExtractRow[]> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:read"))
      return this.deny(p, "iee.list", "no permission to read IEE extracts");
    return (
      await q<ExtractTableRow>(
        this.db,
        "SELECT * FROM iee_extracts WHERE agency_id=$1 ORDER BY loaded_at DESC, id",
        [this.cfg.agencyId],
      )
    ).map((r) => this.shape(r));
  }

  /** Why rows were rejected, by source, line and reason only: never the row itself. */
  async rejects(
    p: Principal,
    extractId: string,
  ): Promise<{ source: string; line: number | null; reason: string }[]> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:read"))
      return this.deny(p, "iee.read", "no permission to read IEE extracts");
    return (
      await q<{ source: string; line_no: number | null; reason: string }>(
        this.db,
        "SELECT r.source, r.line_no, r.reason FROM iee_rejects r JOIN iee_extracts e ON e.id=r.extract_id WHERE r.extract_id=$1 AND e.agency_id=$2 ORDER BY r.source, r.line_no NULLS LAST, r.id LIMIT 500",
        [extractId, this.cfg.agencyId],
      )
    ).map((r) => ({ source: r.source, line: r.line_no, reason: r.reason }));
  }

  /** The canonical cases of one extract, re-validated on the way out: a stored record that no longer parses is an error, not an empty case. */
  async cases(p: Principal, extractId: string): Promise<CanonicalCase[]> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:read"))
      return this.deny(p, "iee.read", "no permission to read IEE extracts");
    const rows = await q<{ canonical: string }>(
      this.db,
      "SELECT canonical FROM iee_cases WHERE extract_id=$1 AND agency_id=$2 ORDER BY case_key",
      [extractId, this.cfg.agencyId],
    );
    return rows.map((r) => caseSchema.parse(JSON.parse(r.canonical)));
  }
}
