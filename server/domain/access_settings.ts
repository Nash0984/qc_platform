// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Editable access settings: the administrator proposes a change to what a role may do, the State QC director approves it, the security manager concurs, and it takes effect on its date. Every step is audited in the same transaction as the change; each decision locks the change row and checks the status it read, so two decisions at once never overwrite each other.
 * @module domain/access_settings
 * @see docs/ROLE_MODEL.md (Changing who sees what); policy/fixed_permission_limits.ts
 * @remarks
 * Data handled: user ids, role and permission names, free-text reasons. No case or personal data.
 * Access: access:read to view; access:propose (administrator); HG-8 approval (director, fresh step-up); HG-9 concurrence (security manager, fresh step-up). The security auditor only reads the audit trail and never approves.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "./errors.js";
import {
  applyChanges,
  checkLegalFloor,
  OPTIONAL_PERMISSIONS,
  type RoleChange,
} from "../policy/fixed_permission_limits.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** What a decider is told when another decision on the same change committed first. */
const DECIDED_MEANWHILE =
  "Someone else decided this change while you were looking at it. Refresh the list of changes, then decide again if it still waits.";
const Perm = z.string().regex(/^[a-z_]+(:[a-z_]+)+$/);
const ChangeSchema = z.object({
  role: z.string().min(1),
  add: z.array(Perm).default([]),
  remove: z.array(Perm).default([]),
});
const ProposalSchema = z.object({
  changes: z.array(ChangeSchema).min(1).max(20),
  reason: z.string().trim().min(10).max(1000),
  basisKind: z.enum(["legal", "operational"]),
  basisText: z.string().trim().min(10).max(1000),
  effectiveAt: z.string().datetime().optional(),
});
const NoteSchema = z.object({ note: z.string().trim().min(10).max(1000) });

export class AccessSettingsService {
  readonly policy: Policy;
  private readonly baseRoles: AgencyConfig["roles"];
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
  ) {
    this.policy = new Policy(cfg);
    this.baseRoles = JSON.parse(JSON.stringify(cfg.roles));
  }

  private async deny(
    p: Principal,
    action: string,
    why: string,
    status = 403,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "access_change",
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, status);
  }
  private requireHuman(p: Principal, perm: string, action: string) {
    if (p.kind !== "human" || !this.policy.has(p, perm))
      return this.deny(p, action, `requires ${perm}`);
    return undefined;
  }
  private async gate(p: Principal, gateId: "HG-8" | "HG-9", action: string) {
    const d = this.policy.canDecide(p, gateId);
    if (!d.allow) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: "access_change",
        outcome: "deny",
        detail: { reason: d.reason, gate: gateId },
      });
      throw new DomainError(
        d.needsStepUp ? "step_up_required" : "forbidden",
        d.reason,
        d.needsStepUp ? 401 : 403,
      );
    }
  }
  private parse<T>(schema: z.ZodType<T>, input: unknown): T {
    const r = schema.safeParse(input);
    if (!r.success)
      throw new DomainError(
        "invalid",
        r.error.issues
          .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
          .join("; "),
        400,
      );
    return r.data;
  }
  private async row(id: string) {
    const r = await one<{
      id: string;
      agency_id: string;
      version: number | null;
      changes: string;
      reason: string;
      basis_kind: "legal" | "operational";
      basis_text: string;
      effective_at: Date;
      status:
        | "proposed"
        | "approved"
        | "scheduled"
        | "active"
        | "rejected"
        | "withdrawn"
        | "superseded";
      rollback_of: string | null;
      proposed_by: string;
      proposed_at: Date;
      approved_by: string | null;
      approved_at: Date | null;
      concurred_by: string | null;
      concurred_at: Date | null;
      rejected_by: string | null;
      rejected_at: Date | null;
      decision_note: string | null;
      activated_at: Date | null;
    }>(this.db, "SELECT * FROM access_changes WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!r) throw new DomainError("not_found", "Access change not found", 404);
    return r;
  }
  private async floorOrRefuse(
    p: Principal,
    action: string,
    changes: RoleChange[],
    id?: string,
  ) {
    const f = checkLegalFloor(this.cfg, this.cfg.roles, changes);
    if (!f.ok) {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: "access_change",
        resourceId: id,
        outcome: "deny",
        detail: { reason: "legal floor", problems: f.problems },
      });
      throw new DomainError(
        "legal_floor",
        "This change goes below the legal floor or breaks a policy rule.",
        422,
        { problems: f.problems },
      );
    }
  }

  /** Roles as the State's files define them, and as they stand now with active changes applied. */
  async view(p: Principal) {
    if (p.kind !== "human" || !this.policy.has(p, "access:read"))
      return this.deny(p, "access.view", "requires access:read");
    const changes = await q<{
      id: string;
      agency_id: string;
      version: number | null;
      changes: string;
      reason: string;
      basis_kind: "legal" | "operational";
      basis_text: string;
      effective_at: Date;
      status:
        | "proposed"
        | "approved"
        | "scheduled"
        | "active"
        | "rejected"
        | "withdrawn"
        | "superseded";
      rollback_of: string | null;
      proposed_by: string;
      proposed_at: Date;
      approved_by: string | null;
      approved_at: Date | null;
      concurred_by: string | null;
      concurred_at: Date | null;
      rejected_by: string | null;
      rejected_at: Date | null;
      decision_note: string | null;
      activated_at: Date | null;
    }>(
      this.db,
      "SELECT * FROM access_changes WHERE agency_id=$1 ORDER BY proposed_at DESC",
      [this.cfg.agencyId],
    );
    const catalog = [
      ...new Set([
        ...Object.values(this.baseRoles).flatMap((r) => r.permissions),
        ...OPTIONAL_PERMISSIONS,
      ]),
    ].sort(comparePaths);
    return {
      catalog,
      baseline: this.baseRoles,
      effective: this.cfg.roles,
      changes: changes.map((c) => ({ ...c, changes: JSON.parse(c.changes) })),
    };
  }

  async propose(p: Principal, input: unknown): Promise<{ id: string }> {
    await this.requireHuman(p, "access:propose", "access.propose");
    const b = this.parse(ProposalSchema, input);
    const effective = b.effectiveAt ? new Date(b.effectiveAt) : new Date();
    if (b.effectiveAt && effective.getTime() < Date.now() - 60_000)
      throw new DomainError(
        "invalid",
        "The effective date cannot be in the past",
        400,
      );
    await this.floorOrRefuse(p, "access.propose", b.changes);
    const id = randomUUID();
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        "INSERT INTO access_changes (id,agency_id,changes,reason,basis_kind,basis_text,effective_at,proposed_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)",
        [
          id,
          this.cfg.agencyId,
          JSON.stringify(b.changes),
          b.reason,
          b.basisKind,
          b.basisText,
          effective.toISOString(),
          p.id,
        ],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "access.propose",
        resourceType: "access_change",
        resourceId: id,
        outcome: "success",
        detail: {
          changes: b.changes,
          basisKind: b.basisKind,
          reason: b.reason,
          effectiveAt: effective.toISOString(),
        },
      });
    });
    notify();
    return { id };
  }

  /** Propose the opposite of an active change. It goes through the same approvals as any other change. */
  async proposeRollback(
    p: Principal,
    id: string,
    input: unknown,
  ): Promise<{ id: string }> {
    await this.requireHuman(p, "access:propose", "access.rollback");
    const t = await this.row(id);
    if (t.status !== "active")
      throw new DomainError(
        "wrong_state",
        "Only an active change can be rolled back",
        409,
      );
    const b = this.parse(
      z.object({
        reason: z.string().trim().min(10).max(1000),
        basisKind: z.enum(["legal", "operational"]),
        basisText: z.string().trim().min(10).max(1000),
      }),
      input,
    );
    const inverse: RoleChange[] = (JSON.parse(t.changes) as RoleChange[]).map(
      (c) => ({ role: c.role, add: c.remove, remove: c.add }),
    );
    const { id: nid } = await this.propose(p, { changes: inverse, ...b });
    await this.db.query(
      "UPDATE access_changes SET rollback_of=$2 WHERE id=$1",
      [nid, id],
    );
    return { id: nid };
  }

  async approve(p: Principal, id: string, input: unknown): Promise<void> {
    await this.decide(p, id, input, "approve");
  }
  async concur(
    p: Principal,
    id: string,
    input: unknown,
  ): Promise<{ status: string; version: number }> {
    return (await this.decide(p, id, input, "concur"))!;
  }
  async reject(p: Principal, id: string, input: unknown): Promise<void> {
    await this.decide(p, id, input, "reject");
  }

  private async decide(
    p: Principal,
    id: string,
    input: unknown,
    kind: "approve" | "concur" | "reject",
  ) {
    const action = `access.${kind}`;
    const { note } = this.parse(NoteSchema, input);
    const r = await this.row(id);
    // Approval is the director's gate, concurrence the security manager's. Either may refuse at their own step.
    const rejecting = kind === "reject";
    const gate =
      kind === "approve"
        ? "HG-8"
        : kind === "concur"
          ? "HG-9"
          : r.status === "proposed"
            ? "HG-8"
            : "HG-9";
    await this.gate(p, gate, action);
    if (kind === "approve" && r.status !== "proposed")
      throw new DomainError(
        "wrong_state",
        "This change is not waiting for approval",
        409,
      );
    if (kind === "concur" && r.status !== "approved")
      throw new DomainError(
        "wrong_state",
        "This change is not waiting for concurrence",
        409,
      );
    if (rejecting && !["proposed", "approved"].includes(r.status))
      throw new DomainError(
        "wrong_state",
        "This change is already decided",
        409,
      );
    const involved = [r.proposed_by, r.approved_by].filter(Boolean);
    if (involved.includes(p.id) && !this.policy.soloOwner(p))
      return this.deny(
        p,
        action,
        "a person cannot sign off a change they proposed or already approved",
      );
    const changes = JSON.parse(r.changes) as RoleChange[];

    if (rejecting) {
      const notify = await this.db.transaction(async (tx) => {
        await this.claim(tx, id, r.status);
        await this.moved(
          tx.query(
            "UPDATE access_changes SET status='rejected', rejected_by=$2, rejected_at=now(), decision_note=$3 WHERE id=$1 AND status=$4",
            [id, p.id, note, r.status],
          ),
        );
        return this.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action,
          resourceType: "access_change",
          resourceId: id,
          outcome: "success",
          detail: { note, stage: r.status },
        });
      });
      notify();
      return;
    }
    // Re-check at every step: other changes or a new State file may have moved the floor since the proposal.
    await this.floorOrRefuse(p, action, changes, id);

    if (kind === "approve") {
      const notify = await this.db.transaction(async (tx) => {
        await this.claim(tx, id, "proposed");
        await this.moved(
          tx.query(
            "UPDATE access_changes SET status='approved', approved_by=$2, approved_at=now(), decision_note=$3 WHERE id=$1 AND status='proposed'",
            [id, p.id, note],
          ),
        );
        return this.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action,
          resourceType: "access_change",
          resourceId: id,
          outcome: "success",
          detail: { note },
        });
      });
      notify();
      return;
    }
    const due = new Date(r.effective_at).getTime() <= Date.now();
    const out = await this.db.transaction(async (tx) => {
      await this.claim(tx, id, "approved");
      const v = await one<{ v: number }>(
        tx,
        "SELECT COALESCE(MAX(version),0)+1 AS v FROM access_changes WHERE agency_id=$1",
        [this.cfg.agencyId],
      );
      await this.moved(
        tx.query(
          "UPDATE access_changes SET status=$2, concurred_by=$3, concurred_at=now(), version=$4, activated_at=$5 WHERE id=$1 AND status='approved'",
          [
            id,
            due ? "active" : "scheduled",
            p.id,
            v!.v,
            due ? new Date().toISOString() : null,
          ],
        ),
      );
      if (r.rollback_of)
        await tx.query(
          "UPDATE access_changes SET status='superseded' WHERE id=$1",
          [r.rollback_of],
        );
      const notify = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action,
        resourceType: "access_change",
        resourceId: id,
        outcome: "success",
        detail: {
          note,
          version: v!.v,
          status: due ? "active" : "scheduled",
          changes,
        },
      });
      return { notify, version: v!.v };
    });
    out.notify();
    await this.recompute();
    return { status: due ? "active" : "scheduled", version: out.version };
  }

  /**
   * Locks the change's row for the decision's transaction and refuses with 409 when another decision changed its status since it was read,
   * so a concurrence never overwrites a refusal or a second approval (the pattern of BreakGlassService.move).
   */
  private async claim(tx: Queryable, id: string, expected: string) {
    const r = await one<{ status: string }>(
      tx,
      "SELECT status FROM access_changes WHERE id=$1 AND agency_id=$2 FOR UPDATE",
      [id, this.cfg.agencyId],
    );
    if (r?.status !== expected)
      throw new DomainError("wrong_state", DECIDED_MEANWHILE, 409);
  }
  /** Refuses with 409 when the guarded UPDATE changed no row. */
  private async moved(update: Promise<{ affectedRows?: number }>) {
    if ((await update).affectedRows !== 1)
      throw new DomainError("wrong_state", DECIDED_MEANWHILE, 409);
  }

  async withdraw(p: Principal, id: string): Promise<void> {
    const r = await this.row(id);
    if (r.proposed_by !== p.id)
      return this.deny(
        p,
        "access.withdraw",
        "only the proposer can withdraw a change",
      );
    if (!["proposed", "approved"].includes(r.status))
      throw new DomainError(
        "wrong_state",
        "This change can no longer be withdrawn",
        409,
      );
    const notify = await this.db.transaction(async (tx) => {
      await tx.query(
        "UPDATE access_changes SET status='withdrawn' WHERE id=$1",
        [id],
      );
      return this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: "access.withdraw",
        resourceType: "access_change",
        resourceId: id,
        outcome: "success",
        detail: {},
      });
    });
    notify();
  }

  /** Makes scheduled changes active once their date arrives. Safe to call often. */
  async sweep(): Promise<number> {
    const due = await q<{ id: string }>(
      this.db,
      "SELECT id FROM access_changes WHERE agency_id=$1 AND status='scheduled' AND effective_at <= now()",
      [this.cfg.agencyId],
    );
    if (due.length > 0) {
      const notifiers = await this.db.transaction(async (tx) => {
        const ids = due.map((d) => d.id);
        await tx.query(
          "UPDATE access_changes SET status='active', activated_at=now() WHERE id = ANY($1)",
          [ids],
        );

        const cbs = [];
        for (const d of due) {
          const cb = await this.audit.appendIn(tx, {
            actorId: null,
            action: "access.activate",
            resourceType: "access_change",
            resourceId: d.id,
            outcome: "success",
            detail: { by: "schedule" },
          });
          cbs.push(cb);
        }
        return cbs;
      });

      for (const cb of notifiers) {
        cb();
      }
    }
    if (due.length) await this.recompute();
    return due.length;
  }

  /**
   * Rebuilds the roles in force: the State's files, then each active change in version order, each re-checked against the legal floor.
   * A stored change that no longer passes (the State's files moved under it) is skipped and audited, never applied.
   * The shared config object is updated in place so every part of the product sees the same roles.
   */
  async recompute(): Promise<{ applied: number; skipped: string[] }> {
    const rows = await q<{ id: string; changes: string }>(
      this.db,
      "SELECT id, changes FROM access_changes WHERE agency_id=$1 AND status='active' ORDER BY version ASC",
      [this.cfg.agencyId],
    );
    let roles: AgencyConfig["roles"] = JSON.parse(
      JSON.stringify(this.baseRoles),
    );
    const skipped: string[] = [];
    let applied = 0;
    for (const r of rows) {
      const changes = JSON.parse(r.changes) as RoleChange[];
      const f = checkLegalFloor(
        { ...this.cfg, roles: this.baseRoles },
        roles,
        changes,
      );
      if (!f.ok) {
        skipped.push(r.id);
        await this.audit.append({
          actorId: null,
          action: "access.skipped",
          resourceType: "access_change",
          resourceId: r.id,
          outcome: "deny",
          detail: { problems: f.problems },
        });
        continue;
      }
      roles = applyChanges(roles, changes).roles;
      applied++;
    }
    // The roles object is shared with every service that holds this configuration, so it is changed in place.
    for (const k of Object.keys(this.cfg.roles)) delete this.cfg.roles[k];
    for (const [k, v] of Object.entries(roles)) this.cfg.roles[k] = v;
    return { applied, skipped };
  }
}
