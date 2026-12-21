// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates accounts and validates initial credentials, roles and staff links.
 * @module auth/account_creation
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */

import { randomUUID } from "node:crypto";
import { roleName, rolesFor } from "../config.js";
import type { Queryable } from "../db/client.js";
import { one } from "../db/client.js";
import { newlyPrivileged, refuseIeeRoles } from "./account_roles.js";
import { type AuthResources, AuthError } from "./auth_context.js";
import { checkPasswordPolicy, hashPassword } from "./crypto.js";
import { currentPasswordMinimum } from "./password_minimum.js";
import { requestGrant } from "./role_grants.js";
import type { AuthService } from "./service.js";

// ---------- accounts ----------
/** Creates an account and returns its id. createAccount also returns any privileged role request it made. */
export async function createUser(
  resources: AuthResources,
  a: Parameters<AuthService["createAccount"]>[0],
) {
  return (await createAccount(resources, a)).id;
}

/** Creates an account. A privileged role an administrator gives by hand waits in a role request, which the result names (SEC-101(c)). */
export async function createAccount(
  resources: AuthResources,
  input: {
    email: string;
    name: string;
    password?: string;
    roles: string[];
    kind?: "human" | "service";
    office?: string;
    staffRef?: string;
    mustChange?: boolean;
    actorId?: string;
    supervisorId?: string;
    viaIdp?: boolean;
    /** Where the account came from. "scim" and "sign_in" accounts belong to the agency's identity provider: no platform password, roles from provider groups. */
    provisionedBy?: "admin" | "sign_in" | "scim";
    givenName?: string;
    familyName?: string;
    /** True only where another two-person control already covers the grant: the break-glass account is turned on only after two other people approve (server/auth/break_glass.ts). */
    twoPersonControl?: boolean;
    /** Create the account turned off, in the same INSERT, so it is never active before its own approval flow turns it on (the break-glass account). */
    disabled?: boolean;
    /** Runs first inside the account's transaction, for a check that must hold when the row is written (scripts/create_admin.ts locks and counts here). Throwing rolls the account back. */
    guard?: (tx: Queryable) => Promise<void>;
    /** What the user.create audit row names as the way the account came, when it is not `provisionedBy` (scripts/create_admin.ts: "create_admin"). */
    auditVia?: string;
  },
) {
  // The same role sent twice is one role.
  const a = { ...input, roles: [...new Set(input.roles)] };
  const kind = a.kind ?? "human";
  const fromIdp = a.provisionedBy === "scim" || a.provisionedBy === "sign_in";
  if (a.supervisorId) await checkSupervisor(resources, a.roles, a.supervisorId);
  const email = a.email.trim().toLowerCase();
  await refuseBreakGlassEmail(resources, email, a);
  checkNewRoles(resources, a.roles, kind, !!a.viaIdp);
  const hash = await newPasswordHash(
    resources,
    a.password,
    email,
    kind,
    fromIdp,
    a.actorId,
    a.twoPersonControl,
  );
  const id = randomUUID();
  // SEC-101(c): an administrator's hand-made account gets no privileged role until the role of gate HG-14 approves it (NIST 800-53 AC-5).
  const held = heldAtCreate(resources, a);
  const applied = a.roles.filter((r) => !held.includes(r));
  // With only privileged roles asked for, the account has no role until approval, so it waits turned off and approval turns it on.
  const off = !!a.disabled || (held.length > 0 && applied.length === 0);
  const actorId = a.actorId ?? null;
  const via = a.auditVia ?? a.provisionedBy ?? "admin";
  const row = accountRow(resources, id, email, kind, hash, {
    ...a,
    disabled: off,
  });
  // The account, its roles, the request for any held role and their audit rows commit together.
  const [notify, request] = await resources.db.transaction(async (tx) => {
    await a.guard?.(tx);
    await tx.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, password_hash, must_change_password, office, supervisor_id, staff_ref, provisioned_by, given_name, family_name, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)",
      row,
    );
    for (const r of applied)
      await tx.query(
        "INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$3)",
        [id, r, actorId],
      );
    const told = [
      await resources.audit.appendIn(tx, {
        actorId,
        action: "user.create",
        resourceType: "user",
        resourceId: id,
        outcome: "success",
        detail: {
          roles: applied,
          kind,
          via,
          ...(held.length ? { waiting: held } : {}),
          ...(off ? { status: "disabled" } : {}),
        },
      }),
    ];
    // The request keeps the full role set asked for, so approval gives exactly that set.
    const g = held.length
      ? await requestGrant(resources, tx, id, a.roles, a.actorId!, applied)
      : undefined;
    if (g) told.push(g.notify);
    return [() => told.forEach((f) => f()), g?.id] as const;
  });
  notify();
  return request ? { id, roleGrant: { id: request, roles: held } } : { id };
}

/**
 * The break-glass account (breakGlass.email) is made only by server/auth/break_glass.ts, which passes twoPersonControl, so no other path makes an account that signs in as it (CWE-863).
 * Refuses with 403 and a user.create deny audit row.
 */
async function refuseBreakGlassEmail(
  resources: AuthResources,
  email: string,
  a: {
    twoPersonControl?: boolean;
    actorId?: string;
    provisionedBy?: string;
  },
) {
  const bg = resources.cfg.breakGlass?.email.toLowerCase();
  if (!bg || email !== bg || a.twoPersonControl) return;
  // A person signing in, or the identity provider, gets no page name they cannot open.
  const fromIdp = a.provisionedBy === "scim" || a.provisionedBy === "sign_in";
  await resources.audit.append({
    actorId: a.actorId ?? null,
    action: "user.create",
    resourceType: "user",
    outcome: "deny",
    detail: { reason: "break_glass_account" },
  });
  throw new AuthError(
    "break_glass_account",
    fromIdp
      ? "This email address is kept for the agency emergency account, so no account can be made for it here. Ask your administrator to use another email address."
      : "This is the emergency account address. Set up the emergency account on the Emergency access page, or use another email address.",
    403,
  );
}

/** The privileged roles a new account waits for: only on an account an administrator makes by hand, outside the provider and any other two-person control. */
function heldAtCreate(
  resources: AuthResources,
  a: Parameters<AuthService["createAccount"]>[0],
) {
  const byHand =
    !!a.actorId &&
    (a.provisionedBy ?? "admin") === "admin" &&
    !a.viaIdp &&
    !a.twoPersonControl;
  return byHand ? newlyPrivileged(resources, a.roles, []) : [];
}

/** The users row for a new account, in the column order of createAccount's INSERT. */
function accountRow(
  resources: AuthResources,
  id: string,
  email: string,
  kind: "human" | "service",
  hash: string | null,
  a: Parameters<AuthService["createAccount"]>[0],
) {
  return [
    id,
    resources.cfg.agencyId,
    email,
    a.name,
    kind,
    hash,
    !!a.mustChange,
    a.office ?? null,
    a.supervisorId ?? null,
    a.staffRef ?? null,
    a.provisionedBy ?? "admin",
    a.givenName ?? null,
    a.familyName ?? null,
    a.disabled ? "disabled" : "active",
  ];
}

/** A supervisor may be named only for a QC reviewer, and must be an active QC supervisor in this agency. */
async function checkSupervisor(
  resources: AuthResources,
  roles: string[],
  supervisorId: string,
) {
  if (!roles.some((r) => rolesFor(resources.cfg, "reviewer").includes(r)))
    throw new AuthError(
      "bad_supervisor",
      "Only a QC reviewer reports to a supervisor",
      400,
    );
  const supervisorRoles = rolesFor(resources.cfg, "supervisor");
  const rolePlaceholders = supervisorRoles.map((_, i) => `$${i + 3}`).join(",");
  const sup = await one(
    resources.db,
    `SELECT 1 AS x FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id IN (${rolePlaceholders}) WHERE u.id=$1 AND u.agency_id=$2 AND u.status='active'`,
    [supervisorId, resources.cfg.agencyId, ...supervisorRoles],
  );
  if (!sup)
    throw new AuthError(
      "bad_supervisor",
      "Supervisor must be an active QC supervisor in this agency",
      400,
    );
}

/** A new account's roles must not conflict, must not be eligibility-system staff roles unless they come from the provider, and must match the account kind. */
function checkNewRoles(
  resources: AuthResources,
  roles: string[],
  kind: "human" | "service",
  viaIdp: boolean,
) {
  if (roles.includes("software_owner"))
    throw new AuthError(
      "owner_operator_only",
      "Software ownership is assigned by the trusted operator setup, never through signup or role provisioning.",
      403,
    );
  const conflict = resources.policy.rolesAreCompatible(roles);
  if (conflict) throw new AuthError("role_conflict", conflict, 400);
  if (!viaIdp) refuseIeeRoles(resources, roles);
  const wrong = roles.find((r) => resources.roleDefs.get(r)?.kind !== kind);
  if (wrong) throw roleKindError(resources, wrong, kind);
}

/** What an administrator is told when a role is for the other kind of account, in the role's display name. */
export function roleKindError(
  resources: AuthResources,
  role: string,
  kind: "human" | "service",
) {
  const name = roleName(resources.cfg, role);
  return new AuthError(
    "role_kind",
    kind === "service"
      ? `${name} is a role for people, and this is a service account. Choose a service role, then save again.`
      : `${name} is a role for service accounts, and this account is for a person. Choose a role for people, then save again.`,
    400,
  );
}

/** The stored password hash for a new account: none for service accounts and accounts from the agency's identity provider, otherwise a password that meets the policy. */
async function newPasswordHash(
  resources: AuthResources,
  password: string | undefined,
  email: string,
  kind: "human" | "service",
  fromIdp: boolean,
  actorId?: string,
  twoPersonControl?: boolean,
): Promise<string | null> {
  if (fromIdp && password)
    throw new AuthError(
      "password_not_allowed",
      "Accounts from the agency's identity provider have no password here. Leave the password out.",
      400,
    );
  if (kind !== "human" || fromIdp) return null;
  const providerConfigured =
    resources.cfg.auth.oidc.providers.length +
      resources.cfg.auth.saml.providers.length >
    0;
  const breakGlass =
    email === resources.cfg.breakGlass?.email.trim().toLowerCase() &&
    twoPersonControl === true;
  const localDemo =
    !providerConfigured &&
    resources.cfg.auth.localSignIn === "demo" &&
    resources.cfg.environment !== "production";
  // An administrator must not create staff accounts that cannot be bound to
  // the configured identity source. Local demo credentials stay test-only.
  if (actorId && !localDemo && !breakGlass) {
    throw new AuthError(
      providerConfigured
        ? "federated_provisioning_required"
        : "local_signin_disabled",
      providerConfigured
        ? "Staff accounts and roles come from the agency's identity provider. Use its group mapping or SCIM provisioning."
        : "This deployment does not allow local staff accounts. Configure agency sign-in first.",
      400,
    );
  }
  if (!password)
    throw new AuthError("password_required", "A password is required", 400);
  const issues = checkPasswordPolicy(
    password,
    email,
    await currentPasswordMinimum(
      resources.db,
      resources.cfg.agencyId,
      resources.cfg.auth.password.minLength,
    ),
    resources.cfg.auth.password.denyCommon,
  );
  if (issues.length)
    throw new AuthError("weak_password", issues.join("; "), 400);
  return hashPassword(password, resources.cfg.auth.password.pbkdf2Iterations);
}
