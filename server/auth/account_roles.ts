// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Changes account roles and status while protecting ownership and separation of duties.
 * @module auth/account_roles
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import { roleName } from "../config.js";
import type { Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import { roleKindError } from "./account_creation.js";
import {
  AuthError,
  type AuthResources,
  CLOSED_BY_ROLE_CHANGE,
  CLOSED_BY_ROLE_SET,
  CLOSED_BY_TURN_OFF,
  CLOSED_BY_TURN_ON,
  GRANT_WAITING,
  LAST_WATCHERS,
  NO_USER,
  TURN_ON_SQL,
} from "./auth_context.js";
import { keyOnly } from "./authenticators.js";
import { closeGrants, deciderWords, requestGrant } from "./role_grants.js";
import { revokeSessions } from "./sessions.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

// ---------- privileged role requests (SEC-101(c), NIST 800-53 AC-2 and AC-5) ----------
/** The privileged roles (accountManagement.privilegedRoles) in `roles` that the account does not hold yet. */
export function newlyPrivileged(
  resources: AuthResources,
  roles: string[],
  current: string[],
): string[] {
  const priv = resources.cfg.accountManagement.privilegedRoles;
  return roles.filter((r) => priv.includes(r) && !current.includes(r));
}

/** The account's roles now, read through `via`. */
export async function rolesOf(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
) {
  return (
    await q<{
      role_id: string;
    }>(via, "SELECT role_id FROM user_roles WHERE user_id=$1", [userId])
  ).map((r) => r.role_id);
}

/** The account's roles as role_grant_requests.roles_at_request keeps them: a sorted JSON list, so two sets compare as text. */
export function roleSet(resources: AuthResources, roles: string[]): string {
  return JSON.stringify([...roles].sort(comparePaths));
}

/** Whether giving the account `newRoles` (or turning it off, when not given) would leave fewer than two people to receive security notices (NIST 800-53 AC-2(12)(b)). */
export async function leavesTooFewWatchers(
  resources: AuthResources,
  userId: string,
  newRoles?: string[],
  via: Queryable = resources.db,
): Promise<boolean> {
  const am = resources.cfg.accountManagement;
  const watchRoles = [...am.notifyRoles, ...am.fallbackRoles];
  const isWatcher = !!(await one(
    via,
    "SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id = ANY($2)",
    [userId, watchRoles],
  ));
  if (!isWatcher || newRoles?.some((r) => watchRoles.includes(r))) return false;
  return (
    (await watchersLeftWithout(resources, userId, undefined, via)) <
    (resources.cfg.softwareOwnership.soloApproval ? 1 : 2)
  );
}

/** What to ask for before a decision that needs a fresh second factor: an app code too when this person may use one (auth.mfa.appCodeRoles). */
export async function confirmAsk(
  resources: AuthResources,
  userId: string,
  then: string,
): Promise<string> {
  return (await keyOnly(resources, userId))
    ? `Confirm it is you with your passkey or security key, then ${then}.`
    : `Confirm it is you with your passkey, security key or app code, then ${then}.`;
}

/** Whether this account is the agency's break-glass account (breakGlass.email), which changes only through server/auth/break_glass.ts. */
export async function isBreakGlass(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
) {
  const bg = resources.cfg.breakGlass?.email.toLowerCase();
  return (
    !!bg &&
    !!(await one(
      via,
      "SELECT 1 AS x FROM users WHERE id=$1 AND agency_id=$2 AND email=$3",
      [userId, resources.cfg.agencyId, bg],
    ))
  );
}

/** Why a hand turn-on of this account is refused, read through `via` (inside enableAccount's transaction too), or null when it is allowed. */
async function handEnableRefusal(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
) {
  const u = await one<{
    status: string;
    provisioned_by: string;
  }>(
    via,
    "SELECT status, provisioned_by FROM users WHERE id=$1 AND agency_id=$2",
    [userId, resources.cfg.agencyId],
  );
  const held = newlyPrivileged(
    resources,
    await rolesOf(resources, userId, via),
    [],
  );
  if (u?.status !== "disabled" || !held.length) return null;
  const names = held.map((r) => roleName(resources.cfg, r)).join(", ");
  return {
    held,
    error: new AuthError(
      "role_grant_required",
      u.provisioned_by === "scim" || u.provisioned_by === "sign_in"
        ? `This account has a privileged role (${names}) from the agency's sign-in system. Ask the identity team to turn it back on there.`
        : `This account has a privileged role (${names}), so ${deciderWords(resources)} must approve turning it back on. Choose Change role or grade, keep the role, and send the request.`,
      403,
    ),
  };
}

async function denyHandEnable(
  resources: AuthResources,
  userId: string,
  actorId: string,
  why: {
    held: string[];
  },
) {
  await resources.audit.append({
    actorId,
    action: "user.enable",
    resourceType: "user",
    resourceId: userId,
    outcome: "deny",
    detail: { reason: "privileged_role", roles: why.held },
  });
}

/**
 * Whether this account is the agency's last active holder of gate HG-14's role, so removing that role or turning the account off would leave nobody to decide privileged role requests.
 * Reads through `via`; the account itself counts as a holder whatever its status, so the check also works after the turn-off UPDATE inside the same transaction.
 */
export async function isLastDecider(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
) {
  const role = resources.policy.gate("HG-14").requiredRole;
  const holds = await one(
    via,
    "SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id=$2",
    [userId, role],
  );
  if (!holds) return false;
  const others = await one<{
    n: number;
  }>(
    via,
    `SELECT count(DISTINCT u.id)::int AS n FROM users u JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND u.id<>$2 AND u.status='active' AND u.kind='human' AND ur.role_id=$3`,
    [resources.cfg.agencyId, userId, role],
  );
  return (others?.n ?? 0) === 0;
}

/** Takes the per-agency transaction lock that every check of who still holds gate HG-14's role runs under (role removal and every turn-off), after the account row lock. */
export async function lockDeciders(resources: AuthResources, tx: Queryable) {
  await tx.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
    `last_decider:${resources.cfg.agencyId}`,
  ]);
}

/** What an administrator is told when a role change would leave nobody to decide privileged role requests (gate HG-14). */
export function lastDeciderError(resources: AuthResources) {
  return new AuthError(
    "last_decider",
    `This would leave the agency with no active ${deciderWords(resources).replace(/^an? /, "")} to decide privileged role requests. Add a second one first: an administrator sends a role request for another person, and the current one approves it. Then remove the role.`,
    409,
  );
}

/** Writes the deny row for a role change refused because it would leave nobody to decide privileged role requests. */
async function denyLastDecider(
  resources: AuthResources,
  userId: string,
  actorId: string,
) {
  await resources.audit.append({
    actorId,
    action: "user.change",
    resourceType: "user",
    resourceId: userId,
    outcome: "deny",
    detail: {
      why: "nobody left to decide privileged role requests",
      gate: "HG-14",
    },
  });
}

/**
 * Refuses a decision for an account that is not active: turn it back on first. With `allowOff`, a turned-off account passes and the answer is true, because an approval turns it back on.
 * Reads through `via`, inside the decision's transaction.
 */
export async function mustBeOn(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
  allowOff = false,
): Promise<boolean> {
  const u = await one<{
    status: string;
  }>(via, "SELECT status FROM users WHERE id=$1 AND agency_id=$2", [
    userId,
    resources.cfg.agencyId,
  ]);
  if (!u) throw new AuthError("not_found", NO_USER, 404);
  if (allowOff && u.status === "disabled") return true;
  if (u.status !== "active")
    throw new AuthError(
      "account_off",
      "This account is not active. Turn it back on, then decide again.",
      409,
    );
  return false;
}

/** The account's kind and where its roles come from, in this agency only; undefined when no such account. One query for every role check. */
export function accountOf(
  resources: AuthResources,
  userId: string,
  q: Queryable = resources.db,
) {
  return one<{
    kind: "human" | "service";
    provisioned_by: "admin" | "sign_in" | "scim" | "seed";
  }>(q, "SELECT kind, provisioned_by FROM users WHERE id=$1 AND agency_id=$2", [
    userId,
    resources.cfg.agencyId,
  ]);
}

/** IEE staff roles belong to the eligibility system's own sign-in. Nobody here may grant them by hand. */
export function refuseIeeRoles(resources: AuthResources, roles: string[]) {
  const ieeRoles = roles.filter((r) => resources.roleDefs.get(r)?.staffScoped);
  if (ieeRoles.length)
    throw new AuthError(
      "iee_role_from_idp",
      `These roles come from the eligibility system sign-in: ${ieeRoles.map((r) => roleName(resources.cfg, r)).join(", ")}. Ask the eligibility system team to put the person in the matching group.`,
      400,
    );
}

/**
 * Replaces an account's roles with the set sent, as Change role means. A privileged role an administrator adds waits in role_grant_requests, which keeps the whole set; the rest of the change applies now, and approval replaces the roles with the set.
 * On a turned-off account, sending a set that keeps a privileged role also makes a request, with no role added, whose approval turns the account back on (gate HG-14).
 */
export async function setRoles(
  resources: AuthResources,
  userId: string,
  asked: string[],
  actorId: string,
  viaIdp = false,
) {
  // The same role sent twice is one role.
  const roles = [...new Set(asked)];
  if (roles.includes("software_owner"))
    throw new AuthError(
      "owner_operator_only",
      "Software ownership cannot be granted or removed through account role changes. Use trusted operator setup.",
      403,
    );
  const target = await accountOf(resources, userId);
  if (!viaIdp) refuseHandRoles(resources, roles, target?.provisioned_by);
  await refuseRoleChange(resources, userId, roles, actorId, viaIdp);
  if (!target) throw new AuthError("not_found", NO_USER, 404);
  await refuseRoleKind(resources, userId, roles, actorId, target.kind);
  // SEC-101(c): a privileged role added by hand waits for the role of gate HG-14; the rest of the change applies now (NIST 800-53 AC-5).
  // The change, closing older requests, any new request and their audit entries commit together, so the account watch never misses a role change (NIST 800-53 AC-2(h)).
  let done: readonly [() => void, boolean, string | undefined, string[]];
  try {
    done = await resources.db.transaction(async (tx) => {
      // The account row is locked, so two role changes at once take turns and both read the roles the other wrote.
      const locked = await one<{
        status: string;
      }>(tx, "SELECT status FROM users WHERE id=$1 FOR UPDATE", [userId]);
      const before = await rolesOf(resources, userId, tx);
      // Decide this only after locking the user: a concurrent trusted claim must not be erased by an earlier group-sync read.
      if (before.includes("software_owner")) {
        if (!viaIdp)
          throw new AuthError(
            "owner_operator_only",
            "Software ownership cannot be removed through account role changes. Use trusted operator setup.",
            403,
          );
        roles.push("software_owner");
      }
      const held = viaIdp ? [] : newlyPrivileged(resources, roles, before);
      // A turned-off account keeps its privileged roles off until a second person approves turning it back on.
      const turnOn =
        !viaIdp &&
        locked?.status === "disabled" &&
        newlyPrivileged(resources, roles, []).length > 0;
      const asks = held.length
        ? held
        : turnOn
          ? newlyPrivileged(resources, roles, [])
          : [];
      const rest = roles.filter((r) => !held.includes(r));
      // With only privileged roles asked for, the account keeps its roles while they wait, never an empty list; approval then replaces them with the set asked for.
      const applied = rest.length || !held.length ? rest : before;
      // A request that only turns the account back on changes no role now.
      const changes =
        (!held.length && !turnOn) ||
        applied.length !== before.length ||
        applied.some((r) => !before.includes(r));
      if (
        changes &&
        (await leavesTooFewWatchers(resources, userId, applied, tx))
      )
        throw new AuthError("last_watchers", LAST_WATCHERS, 409);
      // A hand change never takes the role of gate HG-14 from its last active holder, or nobody could approve a privileged role again.
      const decider = resources.policy.gate("HG-14").requiredRole;
      if (
        !viaIdp &&
        changes &&
        before.includes(decider) &&
        !applied.includes(decider)
      ) {
        // Two removals at once take turns on a per-agency lock, so they cannot each see the other as the holder left.
        await lockDeciders(resources, tx);
        if (await isLastDecider(resources, userId, tx))
          throw lastDeciderError(resources);
      }
      const told = viaIdp
        ? []
        : await closeGrants(
            resources,
            tx,
            userId,
            actorId,
            CLOSED_BY_ROLE_CHANGE,
            roles,
          );
      // A request that still waits was sent against the roles before this change, so it closes too.
      if (!viaIdp && changes)
        told.push(
          ...(await closeGrants(
            resources,
            tx,
            userId,
            actorId,
            CLOSED_BY_ROLE_SET,
          )),
        );
      // One request waits per account (index role_grant_requests_one_waiting).
      if (
        asks.length &&
        (await one(
          tx,
          "SELECT 1 AS x FROM role_grant_requests WHERE agency_id=$1 AND user_id=$2 AND status='pending'",
          [resources.cfg.agencyId, userId],
        ))
      )
        throw new AuthError("exists", GRANT_WAITING, 409);
      if (changes)
        told.push(await writeRoles(resources, tx, userId, applied, actorId));
      // The request keeps the whole set asked for, so approval gives the person exactly the roles the administrator chose.
      const g = asks.length
        ? await requestGrant(
            resources,
            tx,
            userId,
            roles,
            actorId,
            changes ? applied : before,
          )
        : undefined;
      if (g) told.push(g.notify);
      if (changes) await revokeSessions(resources, userId, tx); // role change forces re-authentication
      return [() => told.forEach((f) => f()), changes, g?.id, asks] as const;
    });
  } catch (e) {
    if (e instanceof AuthError && e.code === "last_watchers")
      await resources.audit.append({
        actorId,
        action: "user.change",
        resourceType: "user",
        resourceId: userId,
        outcome: "deny",
        detail: { why: "too few left to receive security notices" },
      });
    if (e instanceof AuthError && e.code === "last_decider")
      await denyLastDecider(resources, userId, actorId);
    // Two requests for one account sent at the same moment: the unique index lets one through.
    if (
      (
        e as {
          code?: string;
        }
      ).code === "23505"
    )
      throw new AuthError("exists", GRANT_WAITING, 409);
    throw e;
  }
  const [notify, , request, held] = done;
  notify();
  return request ? { roleGrant: { id: request, roles: held } } : {};
}

/** Roles an administrator may not set by hand: IEE staff roles, and any role on an account whose roles come from the agency's sign-in. */
export function refuseHandRoles(
  resources: AuthResources,
  roles: string[],
  provisionedBy: "admin" | "sign_in" | "scim" | "seed" | undefined,
) {
  refuseIeeRoles(resources, roles);
  if (provisionedBy === "scim" || provisionedBy === "sign_in")
    throw new AuthError(
      "role_from_idp",
      "This person's roles come from their groups in the agency's sign-in system. Ask the identity team to change the groups.",
      400,
    );
}

/** Refuses, with a deny audit row, roles whose duties conflict and a hand-made change to one's own roles. */
export async function refuseRoleChange(
  resources: AuthResources,
  userId: string,
  roles: string[],
  actorId: string,
  viaIdp: boolean,
) {
  const deny = (reason: string) =>
    resources.audit.append({
      actorId,
      action: "user.roles",
      resourceType: "user",
      resourceId: userId,
      outcome: "deny",
      detail: { reason },
    });
  const conflict = resources.policy.rolesAreCompatible(roles);
  if (conflict) {
    await deny(conflict);
    throw new AuthError("role_conflict", conflict, 400);
  }
  // Nobody changes their own roles by hand, the same rule as setGrade (server/domain/staff.ts).
  if (!viaIdp && userId === actorId) {
    await deny("self_grant");
    throw new AuthError(
      "self_role_change",
      "Another administrator must change your roles. Ask one to make the change.",
      403,
    );
  }
}

/** Each role must be for the account's kind, as createUser checks, so a service key never carries a person's case access (CWE-266). */
export async function refuseRoleKind(
  resources: AuthResources,
  userId: string,
  roles: string[],
  actorId: string,
  kind: "human" | "service",
) {
  const wrong = roles.find((r) => resources.roleDefs.get(r)?.kind !== kind);
  if (!wrong) return;
  await resources.audit.append({
    actorId,
    action: "user.roles",
    resourceType: "user",
    resourceId: userId,
    outcome: "deny",
    detail: { reason: "role_kind", role: wrong, kind },
  });
  throw roleKindError(resources, wrong, kind);
}

/** Replaces the account's roles and writes the audit entry in the same transaction. Returns the audit notifier. */
export async function writeRoles(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  roles: string[],
  actorId: string,
) {
  const before = (
    await q<{
      role_id: string;
    }>(tx, "SELECT role_id FROM user_roles WHERE user_id=$1", [userId])
  ).map((r) => r.role_id);
  await tx.query("DELETE FROM user_roles WHERE user_id=$1", [userId]);
  for (const r of roles)
    await tx.query(
      "INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$3)",
      [userId, r, actorId],
    );
  return resources.audit.appendIn(tx, {
    actorId,
    action: "user.roles",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    // Added and removed roles let the security role see a change in need-to-know (NIST 800-53 AC-2(h)(3)).
    detail: {
      roles,
      added: roles.filter((r) => !before.includes(r)),
      removed: before.filter((r) => !roles.includes(r)),
    },
  });
}

/**
 * Switches an account off (NIST 800-53 AC-2(3)): every session ends, the provider link stays so the account can be switched back on,
 * and the audit entry says who and why. The security role hears of it from the account watch (AC-2(h)).
 */
export async function disableAccount(
  resources: AuthResources,
  userId: string,
  by: {
    actorId: string;
    reason: string;
  },
): Promise<boolean> {
  // Turning an account off is never refused (NIST 800-53 AC-2(3), AC-2(h)), even for the last active holder of gate HG-14's role.
  // The audit row then says lastDecider, and the account watch tells the security role; npm run admin:create -- --security-manager makes a new one.
  let last = false;
  const done = await changeStatus(
    resources,
    userId,
    by,
    "user.disable",
    "UPDATE users SET status='disabled', updated_at=now() WHERE id=$1 AND agency_id=$2 AND status<>'disabled' RETURNING id",
    // A service account's keys stop working with it, and its waiting role requests close (SEC-101(c)).
    async (tx) => {
      await tx.query(
        "UPDATE api_keys SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
        [userId],
      );
      return closeGrants(resources, tx, userId, by.actorId, CLOSED_BY_TURN_OFF);
    },
    // After the row lock, the per-agency lock: two turn-offs at once both see the holder count and both write the marker.
    async (tx) => {
      await lockDeciders(resources, tx);
      last = await isLastDecider(resources, userId, tx);
    },
    () => (last ? { lastDecider: true } : {}),
  );
  if (done) await revokeSessions(resources, userId);
  return done;
}

/** Switches an account back on. Its inactivity clock starts again, so it is not switched off again at once. */
export async function enableAccount(
  resources: AuthResources,
  userId: string,
  by: {
    actorId: string;
    reason: string;
  },
): Promise<boolean> {
  // A turned-off account with a privileged role comes back on only through a role request that gate HG-14 approves (NIST 800-53 AC-5, AC-2(7)).
  // Checked under the account row lock, so a role given in between is seen.
  let refused: {
    held: string[];
    error: AuthError;
  } | null = null;
  try {
    // A waiting request was sent while the account was off, so it closes (SEC-101(c)).
    return await changeStatus(
      resources,
      userId,
      by,
      "user.enable",
      TURN_ON_SQL,
      (tx) => closeGrants(resources, tx, userId, by.actorId, CLOSED_BY_TURN_ON),
      async (tx) => {
        refused = await handEnableRefusal(resources, userId, tx);
        if (refused) throw refused.error;
      },
    );
  } catch (e) {
    // The deny row is written after the rollback, so it stays.
    const why = refused as {
      held: string[];
      error: AuthError;
    } | null;
    if (why && e === why.error)
      await denyHandEnable(resources, userId, by.actorId, why);
    throw e;
  }
}

/** Closes the account's waiting role requests when its agency's identity provider turns it off or on (server/auth/provisioning.ts), in the caller's transaction. */
export async function closeGrantsOnStatus(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  actorId: string,
  active: boolean,
): Promise<() => void> {
  const told = await closeGrants(
    resources,
    tx,
    userId,
    actorId,
    active ? CLOSED_BY_TURN_ON : CLOSED_BY_TURN_OFF,
  );
  return () => told.forEach((f) => f());
}

/** Runs one account status change and its audit entry in one transaction (NIST 800-53 AC-2(h)). Returns false when the account was already in that state. */
async function changeStatus(
  resources: AuthResources,
  userId: string,
  by: {
    actorId: string;
    reason: string;
  },
  action: "user.disable" | "user.enable",
  sql: string,
  alsoIn?: (tx: Queryable) => Promise<(() => void)[]>,
  first?: (tx: Queryable) => Promise<void>,
  more?: () => Record<string, unknown>,
): Promise<boolean> {
  const notify = await resources.db.transaction(async (tx) => {
    // `first` runs under the account row lock, before the change.
    if (first) {
      await tx.query(
        "SELECT id FROM users WHERE id=$1 AND agency_id=$2 FOR UPDATE",
        [userId, resources.cfg.agencyId],
      );
      await first(tx);
    }
    const hit = await one<{
      id: string;
    }>(tx, sql, [userId, resources.cfg.agencyId]);
    if (!hit) return null;
    const also = (await alsoIn?.(tx)) ?? [];
    const own = await resources.audit.appendIn(tx, {
      actorId: by.actorId,
      action,
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: { reason: by.reason, ...more?.() },
    });
    return () => [own, ...also].forEach((f) => f());
  });
  if (!notify) return false;
  notify();
  return true;
}

/**
 * Who would still receive security notices if this person lost their account or their notice roles: at least two people must remain,
 * so a notice about either of them still reaches someone (NIST 800-53 AC-2(12)(b), AC-2(h)). Returns the count left.
 */
export async function watchersLeftWithout(
  resources: AuthResources,
  userId: string,
  keepRoles?: string[],
  via: Queryable = resources.db,
): Promise<number> {
  const am = resources.cfg.accountManagement;
  const roles = [...am.notifyRoles, ...am.fallbackRoles];
  const rows = await q<{
    id: string;
  }>(
    via,
    `SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND u.status='active' AND u.kind='human' AND ur.role_id = ANY($2)`,
    [resources.cfg.agencyId, roles],
  );
  const left = rows.filter((r) => r.id !== userId).length;
  return keepRoles?.some((r) => roles.includes(r)) ? left + 1 : left;
}
