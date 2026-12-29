// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The legal floor for editable access settings: what no State may change about a role's permissions, and the check that proves a proposed change stays above it.
 * @module policy/fixed_permission_limits
 * @see docs/ROLE_MODEL.md; QC Policy Memo 16-02; QC Policy Memo 17-01; 7 CFR 277.18(m)
 * @remarks
 * Data handled: none - role and permission names only.
 * Access: none - a pure check; callers enforce who may propose, approve or concur. It names the permissions it protects: software:own, access:read, access:notices, access:propose, access:approve, policy:concur, audit:read, audit:verify, ops:read, breakglass:approve, user:admin, config:admin, case:read:all, case:read:state, case:clear, case:return, case:reopen, case:amend, case:assign, analytics:read:state, analytics:read:unit, finding:read:own, finding:read:team, training:author, training:manage.
 */
import { type AgencyConfig, rolesFor, validateInvariants } from "../config.js";

/** One requested change to one role. */
export interface RoleChange {
  role: string;
  add: string[];
  remove: string[];
}

/** Permissions the editor can never add, remove or hand to another role: they are how the process polices itself. */
const GOVERNANCE = (p: string) =>
  p.startsWith("access:") ||
  p.startsWith("breakglass:") ||
  p.startsWith("audit:") ||
  p === "policy:concur" ||
  p === "user:admin" ||
  p === "config:admin";

/** Permissions that work or decide a case, or release results. The administrator, the auditor and the security manager can never hold them. */
/** The one case permission a committee-type role may be given: read-only, for cases already transmitted to FNA. */
export const TRANSMITTED_READ = "case:read:transmitted";
/** Permissions a State may add that no role holds in the shared policy (so they are not found by looking at the roles). */
export const OPTIONAL_PERMISSIONS = [TRANSMITTED_READ];
const CASE_POWER = (p: string) =>
  (p.startsWith("case:") && p !== TRANSMITTED_READ) ||
  p.startsWith("suggestion:") ||
  p.startsWith("exception:") ||
  p.startsWith("transmit:") ||
  p.startsWith("doc:write") ||
  p.startsWith("finding");

/** Memo 17-01: an agency may not restrict federal reviewer access. These stay, whatever an agency prefers. */
export const FEDERAL_REVIEWER_MINIMUM = [
  "case:read:all",
  "analytics:read:state",
];

/** SOD-1, SOD-2 and SOD-8 (Memo 16-02 bias rule): the person who reviewed a case does not clear, amend or reopen it, so the reviewer role never holds those powers. */
const REVIEWER_NEVER = (p: string) =>
  p === "case:clear" ||
  p === "case:return" ||
  p === "case:reopen" ||
  p.startsWith("case:amend") ||
  p === "case:assign" ||
  p.startsWith("transmit:") ||
  p === "case:read:state" ||
  p === "case:read:all";

const AUDITOR_ONLY_READS = new Set([
  "audit:read",
  "audit:verify",
  "ops:read",
  "access:read",
  "access:notices",
]);

export interface FloorResult {
  ok: boolean;
  problems: string[];
}

/** Apply changes to a copy of the roles. Unknown roles and no-op changes are reported, never ignored. */
export function applyChanges(
  roles: AgencyConfig["roles"],
  changes: RoleChange[],
): { roles: AgencyConfig["roles"]; problems: string[] } {
  const out: AgencyConfig["roles"] = JSON.parse(JSON.stringify(roles));
  const problems: string[] = [];
  for (const c of changes) {
    if (
      c.role === "software_owner" ||
      [...c.add, ...c.remove].includes("software:own")
    )
      problems.push(
        "Software ownership is reserved for trusted operator setup and cannot be changed through agency access settings.",
      );
    const r = Object.hasOwn(out, c.role) ? out[c.role] : undefined;
    if (!r) {
      problems.push(`unknown role ${c.role}`);
      continue;
    }
    if (!c.add.length && !c.remove.length)
      problems.push(`${c.role}: the change adds and removes nothing`);
    for (const p of c.add) {
      if (r.permissions.includes(p))
        problems.push(`${c.role} already holds ${p}`);
      else r.permissions.push(p);
    }
    for (const p of c.remove) {
      if (!r.permissions.includes(p))
        problems.push(`${c.role} does not hold ${p}`);
      else r.permissions = r.permissions.filter((x) => x !== p);
    }
  }
  return { roles: out, problems };
}

/**
 * Checks a proposed set of roles against the legal floor and the configuration's own invariants.
 * `before` is what is in force now; `after` is what would be in force. Every problem is returned, not just the first.
 */
export function checkLegalFloor(
  cfg: AgencyConfig,
  before: AgencyConfig["roles"],
  changes: RoleChange[],
): FloorResult {
  const { roles: after, problems } = applyChanges(before, changes);
  const known = new Set([
    ...Object.values(cfg.roles).flatMap((r) => r.permissions),
    ...OPTIONAL_PERMISSIONS,
  ]);
  for (const c of changes) {
    for (const p of [...c.add, ...c.remove]) {
      if (GOVERNANCE(p))
        problems.push(
          `${p} cannot be changed here: it controls who may change access, audit it or approve emergency access`,
        );
    }
    for (const p of c.add)
      if (!known.has(p))
        problems.push(`${p} is not a permission this product defines`);
  }
  problems.push(...standingProblems(cfg, after));
  return { ok: problems.length === 0, problems: [...new Set(problems)] };
}

/** The floor as it stands: roles as they are, with nothing proposed. Used to prove every State's merged policy sits on it. */
export function standingProblems(
  cfg: AgencyConfig,
  after: AgencyConfig["roles"],
): string[] {
  const problems: string[] = [];
  const has = (role: string, test: (p: string) => boolean) =>
    (after[role]?.permissions ?? []).filter(test);

  for (const [role, r] of Object.entries(after))
    if (r.permissions.includes(TRANSMITTED_READ) && !r.postTransmissionOnly)
      problems.push(
        `${role} may not hold ${TRANSMITTED_READ}: only committee-type roles that see results after transmission can, and only to read`,
      );
  for (const p of FEDERAL_REVIEWER_MINIMUM)
    if (after.fna_reviewer && !after.fna_reviewer.permissions.includes(p))
      problems.push(
        `fna_reviewer must keep ${p}: an agency may not restrict federal reviewer access (Memo 17-01)`,
      );
  for (const role of ["system_admin", "security_auditor", "security_manager"]) {
    const bad = has(role, CASE_POWER);
    if (bad.length)
      problems.push(
        `${role} may never work, decide or release cases (${bad.join(", ")})`,
      );
  }
  for (const reviewerRole of rolesFor(cfg, "reviewer")) {
    const rev = has(reviewerRole, REVIEWER_NEVER);
    if (rev.length)
      problems.push(
        `${reviewerRole} may never hold ${rev.join(", ")}: a reviewer cannot clear, amend or release their own case (separation of duties)`,
      );
  }
  const aud = has("security_auditor", (p) => !AUDITOR_ONLY_READS.has(p));
  if (aud.length)
    problems.push(
      `security_auditor is read-only and independent; it cannot hold ${aud.join(", ")}`,
    );
  for (const [role, r] of Object.entries(after)) {
    if (r.postTransmissionOnly) {
      // finding:read:own and finding:read:team on a staff-scoped role are the post-transmission reads themselves: the findings service returns only cases already sent to FNA.
      const bad = r.permissions.filter(
        (p) =>
          CASE_POWER(p) && !(r.staffScoped && p.startsWith("finding:read:")),
      );
      if (bad.length)
        problems.push(
          `${role} sees results only after transmission to FNA (Memo 16-02) and cannot hold ${bad.join(", ")}`,
        );
    }
  }
  const tr = has(
    "trainer",
    (p) =>
      CASE_POWER(p) ||
      p.startsWith("ca:") ||
      p.startsWith("finding:") ||
      p.startsWith("analytics:"),
  );
  if (tr.length)
    problems.push(
      `trainer writes and publishes lessons only; it cannot hold ${tr.join(", ")} (corrective action plans are a separate QC procedure)`,
    );
  for (const [role, r] of Object.entries(after)) {
    if (
      r.permissions.some((p) => p.startsWith("finding:read:")) &&
      !r.staffScoped
    )
      problems.push(
        `${role} may not hold finding:read permissions: only roles signed in through the eligibility system and scoped to their own or their team's cases may`,
      );
    if (r.staffScoped && r.permissions.includes("analytics:read:unit"))
      problems.push(
        `${role} is limited to its own results and statewide totals`,
      );
  }
  // Roles that exist to police the process keep what polices it (a change may not quietly disable the check on itself).
  const protectedKeep: Record<string, string[]> = {
    security_auditor: ["audit:read", "audit:verify"],
    security_manager: ["policy:concur", "breakglass:approve"],
    qc_director: ["access:approve", "breakglass:approve"],
    system_admin: ["access:propose"],
  };
  for (const [role, keep] of Object.entries(protectedKeep))
    for (const p of keep)
      if (after[role] && !after[role].permissions.includes(p))
        problems.push(`${role} must keep ${p}`);

  problems.push(...validateInvariants({ ...cfg, roles: after }));
  return problems;
}
