// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Access rules: what each role may do, the agency names of the roles that hold a permission, turning a typed review number or case number into the case id, who can see or work a case and what a refused person is told to do, the base for services that act on cases, human-gate decisions with step-up and separation of duties, analytics scope, and role compatibility.
 * @module policy/permissions
 * @see DE-8.1 and DE-8.2 (docs/TEST_MAP.md); gates HG-1 to HG-14 and rules SOD-1 to SOD-8 as configured in settings/policy/base.json
 * @remarks
 * Data handled: Uses ids, roles and case assignment only; no names, SSN, DOB, addresses or income. Protection: none needed.
 * Access: none - the Policy class is pure computation; it is the check that other code calls. mustReadCase and readableCaseIds read the case columns that check needs (CASE_REF_SQL) for the services that act on a case, and mustReadCase writes a deny audit row on the case when it refuses. caseIdFor reads case ids, review numbers and case numbers in the agency and checks no permission; the caller checks access. readableCaseIds reads no case for a person with `case:read:all` or `case:read:state`, who reads every case in the agency. A refusal tells a person whose role holds `case:work:assigned` to ask the role that holds `case:assign`, and anyone else to ask the agency's administrator. It decides case read scope from `case:read:all`, `case:read:state`, `case:read:unit`, `case:read:assigned`, `case:read:grade` (DQ-1, read only and only where the caller asks for review reads), `case:work:assigned` and `case:read:transmitted`, analytics scope from `analytics:read:state`, `analytics:read:office`, `analytics:read:unit` and `analytics:read:self`, and separation of duties from `case:clear`, `case:reopen`, `param:decide`, `second_look:configure`, `iee:configure` and `help:propose`.
 */
import { stageMarks, type StageMarks } from "../domain/stages.js";
import { type AgencyConfig, roleName } from "../config.js";
import { GRADE_READ, readsByGrade } from "./read_lower_grade_cases.js";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { Audit } from "../audit/chain.js";
import { DomainError } from "../domain/errors.js";
import { SOFTWARE_OWNER_ROLE } from "./software_owner.js";
import type { PracticeSandboxRole } from "../../shared/practice.js";

/** NIST SP 800-63B-4 sec. 2.2: a step-up needs authentication assurance level 2 or higher. */
const STEP_UP_AAL = 2;
/** The separation-of-duties action each proposer-bound gate checks: the person who proposed a change cannot decide it. */
const GATE_SOD_ACTION: Record<string, string | undefined> = {
  "HG-7": "param:decide",
  "HG-10": "second_look:configure",
  "HG-11": "iee:configure",
  "HG-12": "help:propose",
};
const MS_PER_MINUTE = 60_000;

export interface Principal {
  id: string;
  /** Database-backed visitor boundary; never supplied by a request or role mapping. */
  practice?: boolean;
  /** Simulated role inside the visitor's isolated practice sandbox; never grants real agency access. */
  practiceRole?: PracticeSandboxRole;
  /** Active sandbox epoch for the visitor's isolated practice tenant (incremented on reset). */
  practiceEpoch?: number;
  kind: "human" | "service";
  roles: string[];
  office?: string | null;
  /** The person's id in the eligibility system, set for IEE staff so their own and their team's cases can be found. */
  staffRef?: string | null;
  /** Reviewer grade (users.grade) and the supervisor the person reports to; together they decide grade reads (DQ-1). */
  grade?: string | null;
  supervisorId?: string | null;
  aal: number;
  mfaAt?: Date | null;
}
export interface CaseRef {
  id: string;
  reviewer_id: string | null;
  office: string;
  stage: number;
  cleared_by?: string | null;
  reviewer_supervisor_id?: string | null;
  /** Grade of the case's reviewer (users.grade). */
  reviewer_grade?: string | null;
  transmitted_at?: Date | string | null;
}
export interface Decision {
  allow: boolean;
  reason: string;
  rule?: string;
  needsStepUp?: boolean;
}

export class Policy {
  private marks: StageMarks;
  constructor(private cfg: AgencyConfig) {
    this.marks = stageMarks(cfg);
  }

  /** Effective role ids: practice visitors use only their simulated sandbox role, never user_roles. */
  effectiveRoles(p: Principal): string[] {
    if (p.practice) return [p.practiceRole ?? "qc_reviewer"];
    return p.roles;
  }

  permissionsOf(p: Principal): Set<string> {
    if (p.practice) {
      const s = new Set<string>(["practice:use"]);
      const simulated = p.practiceRole ?? "qc_reviewer";
      for (const perm of this.cfg.roles[simulated]?.permissions ?? [])
        s.add(perm);
      return s;
    }
    const s = new Set<string>();
    if (this.isSoftwareOwner(p)) {
      for (const role of Object.values(this.cfg.roles))
        if (role.kind === "human")
          for (const permission of role.permissions) s.add(permission);
      return s;
    }
    for (const r of p.roles)
      for (const perm of this.cfg.roles[r]?.permissions ?? []) s.add(perm);
    return s;
  }
  /** Ownership is an explicit human role, not a wildcard permission or an inferred first user. */
  isSoftwareOwner(p: Principal): boolean {
    return (
      !p.practice &&
      p.kind === "human" &&
      p.roles.includes(SOFTWARE_OWNER_ROLE) &&
      this.cfg.roles[SOFTWARE_OWNER_ROLE]?.kind === "human"
    );
  }
  /** Only the explicitly configured solo owner may approve their own work. MFA and state checks remain mandatory. */
  soloOwner(p: Principal): boolean {
    return this.isSoftwareOwner(p) && this.cfg.softwareOwnership.soloApproval;
  }
  has(p: Principal, perm: string) {
    return this.permissionsOf(p).has(perm);
  }
  /** Whether the principal holds at least one of these permissions. */
  hasAny(p: Principal, perms: readonly string[]) {
    const own = this.permissionsOf(p);
    return perms.some((x) => own.has(x));
  }

  /**
   * Can the principal see this case at all? Statewide, post-transmission-only roles never see case files.
   * `review: true` marks a caller that only reads; only then does a grade read (DQ-1) count. Callers that act on a case
   * after this check (letters, facts, members) leave it off, so a grade read never becomes a way to work someone else's case.
   */
  canReadCase(
    p: Principal,
    c: CaseRef,
    opts: { review?: boolean } = {},
  ): Decision {
    const perms = this.permissionsOf(p);
    return (
      this.agencyWideRead(perms) ??
      this.unitOrOwnRead(perms, p, c) ??
      (opts.review ? this.gradeRead(perms, p, c) : undefined) ??
      this.transmittedRead(p, c) ?? {
        allow: false,
        reason: "no case read permission for this case",
      }
    );
  }
  /** A supervisor's unit (the reviewers who report to them, plus the unassigned pool, which supervisors assign), or the reviewer's own assigned case. */
  private unitOrOwnRead(
    perms: Set<string>,
    p: Principal,
    c: CaseRef,
  ): Decision | undefined {
    if (
      perms.has("case:read:unit") &&
      (p.practice ||
        c.reviewer_id === null ||
        c.reviewer_supervisor_id === p.id)
    )
      return { allow: true, reason: "QC unit access", rule: "case:read:unit" };
    if (perms.has("case:read:assigned") && c.reviewer_id === p.id)
      return {
        allow: true,
        reason: "assigned reviewer",
        rule: "case:read:assigned",
      };
    return undefined;
  }
  /** A grade read (DQ-1): this person's grade reviews the case reviewer's grade in the same unit. Read only. */
  private gradeRead(
    perms: Set<string>,
    p: Principal,
    c: CaseRef,
  ): Decision | undefined {
    if (perms.has(GRADE_READ) && readsByGrade(this.cfg, p, c))
      return {
        allow: true,
        reason: "reviews this grade's work in the same unit, read only",
        rule: GRADE_READ,
      };
    return undefined;
  }
  /** Read-only, and only once results have gone to FNA (Memo 16-02). An office-scoped role sees only its own office. */
  private transmittedRead(p: Principal, c: CaseRef): Decision | undefined {
    if (!c.transmitted_at) return undefined;
    const inOffice =
      p.office !== null && p.office !== undefined && c.office === p.office;
    const reads = p.roles.some((r) => {
      const role = this.cfg.roles[r];
      return (
        role?.postTransmissionOnly &&
        role.permissions.includes("case:read:transmitted") &&
        (!role.officeScoped || inOffice)
      );
    });
    if (!reads) return undefined;
    return {
      allow: true,
      reason: "transmitted case, read only",
      rule: "case:read:transmitted",
    };
  }
  /** The rule that lets a person read every case in the agency (`case:read:all`, `case:read:state`), or undefined. canReadCase starts with it. */
  private agencyWideRead(perms: Set<string>): Decision | undefined {
    if (perms.has("case:read:all"))
      return {
        allow: true,
        reason: "federal or full read access",
        rule: "case:read:all",
      };
    if (perms.has("case:read:state"))
      return {
        allow: true,
        reason: "statewide QC access",
        rule: "case:read:state",
      };
    return undefined;
  }
  /** Whether canReadCase allows every case in the agency for this person, so a list needs no case filter. */
  readsEveryCase(p: Principal): boolean {
    return this.agencyWideRead(this.permissionsOf(p)) !== undefined;
  }

  /**
   * What a person refused a case is told to do (docs/COPY_STANDARD.md, Errors). A person who works assigned cases asks the role that assigns them
   * (`case:assign`, named as the agency names it); anyone else, and anyone in an agency where no role assigns cases, asks the agency's administrator for a role that includes the case.
   */
  /** The agency's names for the roles that hold a permission, for the middle of a sentence and joined with "or" ("QC supervisor or state QC director"), or null when no role holds it. */
  roleNamesHolding(perm: string): string | null {
    const names = Object.entries(this.cfg.roles)
      .filter(([, d]) => d.permissions.includes(perm))
      .map(([r]) => roleName(this.cfg, r))
      // Mid-sentence words: "Policy staff" becomes "policy staff"; "QC supervisor" stays.
      .map((n) =>
        /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n,
      );
    if (!names.length) return null;
    return names.length < 3
      ? names.join(" or ")
      : `${names.slice(0, -1).join(", ")} or ${names[names.length - 1]}`;
  }
  caseRefusal(p: Principal): string {
    const holds = (role: string, perm: string) =>
      !!this.cfg.roles[role]?.permissions.includes(perm);
    const assigner = Object.keys(this.cfg.roles).find((r) =>
      holds(r, "case:assign"),
    );
    if (assigner && p.roles.some((r) => holds(r, "case:work:assigned")))
      return `Ask your ${roleName(this.cfg, assigner)} to assign this case to you, then try again.`;
    return "Ask your agency's administrator for a role that includes this case, then try again.";
  }

  canWorkCase(p: Principal, c: CaseRef): Decision {
    if (!this.has(p, "case:work:assigned"))
      return { allow: false, reason: "role cannot work cases" };
    if (c.reviewer_id !== p.id)
      return {
        allow: false,
        reason: "case is assigned to a different reviewer",
      };
    if (c.stage >= this.marks.supervisory_review)
      return {
        allow: false,
        reason: "case is locked after it is sent for supervisory review",
      };
    return { allow: true, reason: "assigned reviewer, case open" };
  }

  gate(id: string) {
    return this.cfg.humanGates.find((g) => g.id === id)!;
  }

  /** Whether the person confirmed a second factor within auth.mfa.stepUpMinutes, at AAL2 or higher. canDecide uses it for gates with stepUp. */
  hasFreshStepUp(p: Principal, now: Date = new Date()): boolean {
    if (p.aal < STEP_UP_AAL || !p.mfaAt) return false;
    return (
      now.getTime() - p.mfaAt.getTime() <=
      this.cfg.auth.mfa.stepUpMinutes * MS_PER_MINUTE
    );
  }

  /** Evaluates a human-gate decision: right role, human principal, AAL2, fresh step-up, and separation of duties. */
  canDecide(
    p: Principal,
    gateId: string,
    ctx: { case?: CaseRef; now?: Date; proposedBy?: string } = {},
  ): Decision {
    const g = this.gate(gateId);
    if (!g) return { allow: false, reason: `unknown gate ${gateId}` };
    return (
      this.gateIdentityRefusal(p, g, ctx.now) ??
      this.gateSeparationRefusal(p, g.id, ctx) ?? {
        allow: true,
        reason: "human gate satisfied",
        rule: g.id,
      }
    );
  }
  /** The first of the gate's person checks that fails (human, required role, AAL2, fresh step-up), or undefined when all pass. */
  private gateIdentityRefusal(
    p: Principal,
    g: { id: string; requiredRole: string; stepUp?: boolean },
    now?: Date,
  ): Decision | undefined {
    const refuse = (
      reason: string,
      extra: Partial<Decision> = {},
    ): Decision => ({
      allow: false,
      reason,
      rule: g.id,
      ...extra,
    });
    if (p.kind !== "human")
      return refuse("only a human may make this decision");
    if (
      !this.effectiveRoles(p).includes(g.requiredRole) &&
      !this.isSoftwareOwner(p)
    )
      return refuse(`requires role ${g.requiredRole}`);
    if (p.aal < STEP_UP_AAL)
      return refuse("multi-factor authentication required");
    if (g.stepUp && !this.hasFreshStepUp(p, now))
      return refuse("recent multi-factor confirmation required", {
        needsStepUp: true,
      });
    return undefined;
  }
  /** The separation-of-duties refusal for the gates that have one (HG-3 on the case, the others on the proposer), or undefined. */
  private gateSeparationRefusal(
    p: Principal,
    gateId: string,
    ctx: { case?: CaseRef; proposedBy?: string },
  ): Decision | undefined {
    if (gateId === "HG-3" && ctx.case) {
      const sod = this.sod(p, "case:clear", ctx.case);
      return sod.allow ? undefined : sod;
    }
    const action = Object.hasOwn(GATE_SOD_ACTION, gateId)
      ? GATE_SOD_ACTION[gateId]
      : undefined;
    if (!action) return undefined;
    const sod = this.sod(p, action, undefined, { proposedBy: ctx.proposedBy });
    return sod.allow ? undefined : sod;
  }

  sod(
    p: Principal,
    action: string,
    c?: CaseRef,
    extra: { proposedBy?: string } = {},
  ): Decision {
    if (this.soloOwner(p))
      return {
        allow: true,
        reason: "explicit solo software-owner approval",
        rule: "SOFTWARE-OWNER-SOLO",
      };
    for (const r of this.cfg.separationOfDuties.filter(
      (x) => x.action === action,
    )) {
      if (
        r.rule === "actor-is-not-case-reviewer" &&
        c &&
        c.reviewer_id === p.id
      )
        return { allow: false, reason: r.text, rule: r.id };
      if (
        r.rule === "actor-is-not-proposer" &&
        extra.proposedBy &&
        extra.proposedBy === p.id
      )
        return { allow: false, reason: r.text, rule: r.id };
    }
    return { allow: true, reason: "no separation-of-duties conflict" };
  }

  /** Statewide roles flagged postTransmissionOnly may only see results for transmitted cases. */
  analyticsScope(p: Principal): "state" | "office" | "unit" | "self" | "none" {
    const perms = this.permissionsOf(p);
    if (perms.has("analytics:read:state")) return "state";
    if (perms.has("analytics:read:unit")) return "unit";
    if (perms.has("analytics:read:office")) return "office";
    if (perms.has("analytics:read:self")) return "self";
    return "none";
  }
  /** IEE staff see results about their own cases ('self') or their team's ('team'). Anyone else gets null. */
  staffScope(p: Principal): "self" | "team" | null {
    const scopes = new Set(
      p.roles.map((r) => this.cfg.roles[r]?.staffScoped).filter(Boolean),
    );
    return scopes.has("team") ? "team" : scopes.has("self") ? "self" : null;
  }
  postTransmissionOnly(p: Principal): boolean {
    return (
      p.roles.length > 0 &&
      p.roles.every((r) => !!this.cfg.roles[r]?.postTransmissionOnly)
    );
  }

  /** Why these roles cannot be held together, in the roles' display names with what to do next, or null when they can. Also kept as the audit deny reason. */
  rolesAreCompatible(roles: string[]): string | null {
    const name = (r: string) => roleName(this.cfg, r);
    for (const [a, b] of this.cfg.roleExclusions)
      if (roles.includes(a) && roles.includes(b))
        return `One person cannot hold both ${name(a)} and ${name(b)}. Choose one of the two roles, then save again.`;
    const kinds = new Set(roles.map((r) => this.cfg.roles[r]?.kind));
    if (kinds.size > 1)
      return "One account cannot have both a role for people and a role for service accounts. Choose roles of one kind, then save again.";
    for (const r of roles)
      if (!Object.hasOwn(this.cfg.roles, r))
        return `${name(r)} is not a role in this agency. Choose a role from the list, then save again.`;
    return null;
  }
}

/** The case columns Policy.canReadCase needs, with the reviewer's supervisor and grade. Callers add the WHERE clause. */
export const CASE_REF_SQL =
  "SELECT c.id, c.reviewer_id, c.office, c.stage, c.cleared_by, c.transmitted_at, u.supervisor_id AS reviewer_supervisor_id, u.grade AS reviewer_grade FROM cases c LEFT JOIN users u ON u.id=c.reviewer_id";

/**
 * The case id for what a person typed: the case id itself, the review number (260001) or the agency's case number (SYN-...), in this agency only.
 * A case number shared by more than one review asks for the review number, so the wrong review is never picked.
 */
export async function caseIdFor(
  db: Queryable,
  agencyId: string,
  typed: string,
): Promise<string> {
  const ref = typed.trim();
  const rows = await q<{ id: string; how: number }>(
    db,
    "SELECT id, CASE WHEN id=$2 THEN 0 WHEN review_no=$2 THEN 1 ELSE 2 END AS how FROM cases WHERE agency_id=$1 AND (id=$2 OR review_no=$2 OR case_number=$2) ORDER BY how, id LIMIT 3",
    [agencyId, ref],
  );
  if (!rows.length)
    throw new DomainError(
      "not_found",
      `No case in this agency has the review number or case number "${ref}". Check the number and try again.`,
      404,
    );
  if (rows[0].how === 2 && rows.length > 1)
    throw new DomainError(
      "ambiguous_case",
      `Case number "${ref}" has more than one review. Enter the review number.`,
      409,
    );
  return rows[0].id;
}

/** What a service needs to check a case: its database, agency, rules and audit log. */
export interface CaseCheck {
  db: Queryable;
  agencyId: string;
  policy: Policy;
  audit: Pick<Audit, "append">;
}

/** A service that acts on cases: it holds the agency's rules (`policy`) and the CaseCheck that mustReadCase and readableCaseIds take (`cases`). */
export abstract class CaseAccessService {
  readonly policy: Policy;
  protected readonly cases: CaseCheck;
  constructor(
    protected db: Db,
    protected cfg: AgencyConfig,
    protected audit: Audit,
  ) {
    this.policy = new Policy(cfg);
    this.cases = {
      db,
      get agencyId() {
        return cfg.agencyId;
      },
      policy: this.policy,
      audit,
    };
  }
}

/**
 * Loads the case and checks the person may see it (Policy.canReadCase): `{review: true}` for a caller that only reads, nothing for one that acts on the case.
 * A missing case is 404. A refusal is a deny audit row on the case with the policy's reason, then 403 with a next step.
 */
export async function mustReadCase(
  ctx: CaseCheck,
  p: Principal,
  caseId: string,
  action: string,
  opts: { review?: boolean } = {},
): Promise<void> {
  const c = await one<CaseRef>(
    ctx.db,
    `${CASE_REF_SQL} WHERE c.id=$1 AND c.agency_id=$2`,
    [caseId, ctx.agencyId],
  );
  if (!c)
    throw new DomainError(
      "not_found",
      "No case in this agency has that id. Check the case link and try again.",
      404,
    );
  const d = ctx.policy.canReadCase(p, c, opts);
  if (d.allow) return;
  await ctx.audit.append({
    actorId: p.id,
    actorRoles: p.roles,
    action,
    resourceType: "case",
    resourceId: caseId,
    outcome: "deny",
    detail: { reason: d.reason, rule: d.rule },
  });
  throw new DomainError("forbidden", ctx.policy.caseRefusal(p), 403);
}

/**
 * The ids of this agency's cases the person may read, for a list query to filter on before its row limit: canReadCase for each case, with `{review: true}` for a list that only reads and nothing for one whose rows the person acts on.
 * Null when the person reads every case in the agency (Policy.readsEveryCase), so the list skips the filter: write `($n::text[] IS NULL OR case_id = ANY($n))`.
 */
export async function readableCaseIds(
  ctx: Omit<CaseCheck, "audit">,
  p: Principal,
  opts: { review?: boolean } = {},
): Promise<string[] | null> {
  if (ctx.policy.readsEveryCase(p)) return null;
  const refs = await q<CaseRef>(
    ctx.db,
    `${CASE_REF_SQL} WHERE c.agency_id=$1`,
    [ctx.agencyId],
  );
  return refs
    .filter((c) => ctx.policy.canReadCase(p, c, opts).allow)
    .map((c) => c.id);
}
