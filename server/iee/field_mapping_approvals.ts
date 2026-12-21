// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The governed registry of each State's eligibility-system mapping: an agency administrator proposes one, the State QC Director approves or rejects it (gate HG-11, step-up, never the proposer), the approved version with the highest number is the one in force, and a State with none approved has none.
 * @module iee/field_mapping_approvals
 * @see docs/IEE_ADAPTERS_DESIGN.md; HG-11; SOD-6
 * @remarks
 * Data handled: A layout description (column names, units, code lists), reasons and user ids; no case or personal data.
 * Access: iee:configure to propose or withdraw (the proposer only); iee:configure or iee:read to view; gate HG-11 to approve or reject.
 */
import { randomUUID, createHash } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "../domain/errors.js";
import { validateText as text } from "../domain/validation.js";
import { mappingSchema, type Mapping } from "./mapping.js";

export interface MappingChange {
  id: string;
  stateCode: string;
  version: number | null;
  baseVersion: number;
  mappingSha256: string;
  testOnly: boolean;
  reason: string;
  status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
  proposedBy: string;
  proposedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
}
interface MappingRow {
  id: string;
  agency_id: string;
  state_code: string;
  version: number | null;
  base_version: number;
  mapping: string;
  mapping_sha256: string;
  test_only: boolean;
  reason: string;
  status: "proposed" | "active" | "superseded" | "rejected" | "withdrawn";
  proposed_by: string;
  proposed_at: Date;
  decided_by: string | null;
  decided_at: Date | null;
  decision_note: string | null;
}
const toChange = (r: MappingRow): MappingChange => ({
  id: r.id,
  stateCode: r.state_code,
  version: r.version,
  baseVersion: r.base_version,
  mappingSha256: r.mapping_sha256,
  testOnly: r.test_only,
  reason: r.reason,
  status: r.status,
  proposedBy: r.proposed_by,
  proposedAt: new Date(r.proposed_at).toISOString(),
  decidedBy: r.decided_by,
  decidedAt: r.decided_at ? new Date(r.decided_at).toISOString() : null,
  decisionNote: r.decision_note,
});

/** The digest a mapping is approved and later loaded under: over its canonical JSON, so key order cannot change it. */
export const mappingSha = (m: Mapping): string =>
  createHash("sha256")
    .update(JSON.stringify(sortKeys(m)))
    .digest("hex");
function sortKeys(v: unknown): unknown {
  return Array.isArray(v)
    ? v.map(sortKeys)
    : v && typeof v === "object"
      ? Object.fromEntries(
          Object.entries(v)
            .sort(([a], [b]) => (a < b ? -1 : 1))
            .map(([k, x]) => [k, sortKeys(x)]),
        )
      : v;
}

export class MappingRegistry {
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
    step = false,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "iee_mapping",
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
  private async row(id: string) {
    const r = await one<MappingRow>(
      this.db,
      "SELECT * FROM iee_mappings WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", "Mapping change not found", 404);
    return r;
  }

  /** The mapping in force for a State, or null: a State with none approved is unavailable, never another State's layout. */
  async active(
    stateCode: string,
  ): Promise<{ version: number; mapping: Mapping; sha256: string } | null> {
    const r = await one<MappingRow>(
      this.db,
      "SELECT * FROM iee_mappings WHERE agency_id=$1 AND state_code=$2 AND status='active' ORDER BY version DESC LIMIT 1",
      [this.cfg.agencyId, stateCode],
    );
    if (!r) return null;
    // A mapping approved before a rule tightened can fail today's check; say which version and what to do, instead of a raw parse error.
    const parsed = mappingSchema.safeParse(JSON.parse(r.mapping));
    if (!parsed.success)
      throw new DomainError(
        "bad_mapping",
        `The approved field mapping for ${stateCode} (version ${r.version}) no longer passes the mapping check: ${parsed.error.issues[0]?.message ?? "unknown problem"}. Propose a corrected mapping and have it approved, then load the extract again.`,
        409,
      );
    return {
      version: r.version!,
      mapping: parsed.data,
      sha256: r.mapping_sha256,
    };
  }

  async propose(
    p: Principal,
    input: { stateCode: string; mapping: unknown; reason: string },
  ): Promise<{ id: string }> {
    if (p.kind !== "human" || !this.policy.has(p, "iee:configure"))
      return this.deny(
        p,
        "iee.mapping.propose",
        undefined,
        "no permission to propose an eligibility-system mapping",
      );
    const parsed = mappingSchema.safeParse(input.mapping);
    if (!parsed.success)
      throw new DomainError(
        "bad_mapping",
        "That mapping does not match the mapping layout",
        400,
      );
    const m = parsed.data;
    const code = String(input.stateCode ?? "").toUpperCase();
    if (!/^[A-Z]{2}$/.test(code) && !m.testOnly)
      throw new DomainError(
        "bad_mapping",
        "Use the two-letter State code",
        400,
      );
    if (m.state.toUpperCase() !== code)
      throw new DomainError(
        "bad_mapping",
        "The mapping names a different State than the one it was proposed for",
        400,
      );
    if (m.testOnly && this.cfg.environment === "production")
      throw new DomainError(
        "bad_mapping",
        "A test-only mapping cannot be proposed in a production deployment",
        400,
      );
    const why = text(
      input.reason,
      10,
      "Say why this mapping is being proposed (at least 10 characters)",
    );
    const base = (await this.active(code))?.version ?? 0;
    const id = randomUUID();
    const sha = mappingSha(m);
    await this.db.query(
      "INSERT INTO iee_mappings (id, agency_id, state_code, base_version, mapping, mapping_sha256, test_only, reason, proposed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [
        id,
        this.cfg.agencyId,
        code,
        base,
        JSON.stringify(m),
        sha,
        m.testOnly,
        why,
        p.id,
      ],
    );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.mapping.propose",
      resourceType: "iee_mapping",
      resourceId: id,
      outcome: "success",
      detail: {
        state: code,
        mapping: `${m.id}@${m.version}`,
        sha256: sha,
        baseVersion: base,
      },
    });
    return { id };
  }

  async list(p: Principal, stateCode?: string): Promise<MappingChange[]> {
    if (
      p.kind !== "human" ||
      !(this.policy.has(p, "iee:configure") || this.policy.has(p, "iee:read"))
    )
      return this.deny(
        p,
        "iee.mapping.read",
        undefined,
        "no permission to read eligibility-system mappings",
      );
    const rows = stateCode
      ? await q<MappingRow>(
          this.db,
          "SELECT * FROM iee_mappings WHERE agency_id=$1 AND state_code=$2 ORDER BY proposed_at DESC, id",
          [this.cfg.agencyId, stateCode.toUpperCase()],
        )
      : await q<MappingRow>(
          this.db,
          "SELECT * FROM iee_mappings WHERE agency_id=$1 ORDER BY proposed_at DESC, id",
          [this.cfg.agencyId],
        );
    return rows.map(toChange);
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await this.row(id);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        "iee.mapping.withdraw",
        id,
        "only the person who proposed a mapping can withdraw it",
      );
    const u = await this.db.query(
      "UPDATE iee_mappings SET status='withdrawn', decided_by=$2, decided_at=now() WHERE id=$1 AND status='proposed'",
      [id, p.id],
    );
    if (!u.affectedRows)
      throw new DomainError(
        "wrong_state",
        "This mapping has already been decided",
        409,
      );
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "iee.mapping.withdraw",
      resourceType: "iee_mapping",
      resourceId: id,
      outcome: "success",
    });
  }

  async decide(
    p: Principal,
    id: string,
    b: { approve: boolean; note?: string },
  ): Promise<{ status: "active" | "rejected"; version?: number }> {
    const r = await this.row(id);
    const dec = this.policy.canDecide(p, "HG-11", {
      proposedBy: r.proposed_by,
    });
    if (!dec.allow)
      return this.deny(
        p,
        b.approve ? "iee.mapping.approve" : "iee.mapping.reject",
        id,
        dec.reason,
        !!dec.needsStepUp,
      );
    if (r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This mapping has already been decided",
        409,
      );
    const note = text(
      b.note,
      10,
      "Say why you are approving or rejecting this mapping (at least 10 characters)",
    );
    if (!b.approve) {
      const u = await this.db.query(
        "UPDATE iee_mappings SET status='rejected', decided_by=$2, decided_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
        [id, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          "wrong_state",
          "This mapping has already been decided",
          409,
        );
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: "iee.mapping.reject",
        resourceType: "iee_mapping",
        resourceId: id,
        outcome: "success",
      });
      return { status: "rejected" };
    }
    if (((await this.active(r.state_code))?.version ?? 0) !== r.base_version)
      throw new DomainError(
        "stale",
        "This State's mapping has changed since this was proposed. Reject it and propose again from the current mapping",
        409,
      );
    if (
      createHash("sha256")
        .update(JSON.stringify(sortKeys(JSON.parse(r.mapping))))
        .digest("hex") !== r.mapping_sha256
    )
      throw new DomainError(
        "integrity",
        "The stored mapping does not match its recorded digest",
        409,
      );
    const done = await this.db.transaction(async (tx) => {
      const next = (
        await tx.query<{ v: number }>(
          "SELECT COALESCE(MAX(version),0)+1 AS v FROM iee_mappings WHERE agency_id=$1 AND state_code=$2",
          [this.cfg.agencyId, r.state_code],
        )
      ).rows[0].v;
      await tx.query(
        "UPDATE iee_mappings SET status='superseded' WHERE agency_id=$1 AND state_code=$2 AND status='active'",
        [this.cfg.agencyId, r.state_code],
      );
      const u = await tx.query(
        "UPDATE iee_mappings SET status='active', version=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1 AND status='proposed'",
        [id, next, p.id, note],
      );
      if (!u.affectedRows)
        throw new DomainError(
          "wrong_state",
          "This mapping has already been decided",
          409,
        );
      const fin = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "iee.mapping.approve",
        resourceType: "iee_mapping",
        resourceId: id,
        outcome: "success",
        detail: {
          state: r.state_code,
          version: next,
          sha256: r.mapping_sha256,
          proposedBy: r.proposed_by,
        },
      });
      return { fin, next };
    });
    done.fin();
    return { status: "active", version: done.next };
  }
}
