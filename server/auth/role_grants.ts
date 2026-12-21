// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records and decides privileged-role requests with human approval and audit controls.
 * @module auth/role_grants
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: gate HG-14 enforces human approval, fresh authentication and user:admin separation; owner exceptions remain explicit and audited.
 */

import { randomUUID } from "node:crypto";
import { roleName } from "../config.js";
import type { Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import { type Principal } from "../policy/permissions.js";
import { roleKindError } from "./account_creation.js";
import {
  accountOf,
  confirmAsk,
  isBreakGlass,
  isLastDecider,
  lastDeciderError,
  leavesTooFewWatchers,
  lockDeciders,
  mustBeOn,
  refuseHandRoles,
  refuseRoleChange,
  refuseRoleKind,
  roleSet,
  rolesOf,
  writeRoles,
} from "./account_roles.js";
import {
  AuthError,
  type AuthResources,
  GRANT_DECIDED,
  GRANT_ID,
  LAST_WATCHERS,
  NO_GRANT,
  NO_USER,
  ROLES_CHANGED,
  SENDER_GONE,
  TURN_ON_SQL,
} from "./auth_context.js";
import { revokeSessions } from "./sessions.js";

/** Records a request: the full role set the account gets on approval (roles), the account's roles once this change is saved (roles_at_request), and its role_grant.request audit row in the caller's transaction. */
export async function requestGrant(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  roles: string[],
  actorId: string,
  rolesAtRequest: string[],
) {
  const id = randomUUID();
  await tx.query(
    "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, requested_by, roles_at_request) VALUES ($1,$2,$3,$4,$5,$6)",
    [
      id,
      resources.cfg.agencyId,
      userId,
      JSON.stringify(roles),
      actorId,
      roleSet(resources, rolesAtRequest),
    ],
  );
  const notify = await resources.audit.appendIn(tx, {
    actorId,
    action: "role_grant.request",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { request: id, roles },
  });
  return { id, notify };
}

/**
 * Closes, in the caller's transaction, the account's waiting role requests that ask for a role outside `keep` (all of them when `keep` is not given): status refused, the actor as decider when the actor is a person here, the reason, and a role_grant.decide audit row each.
 * So a later role change or a turn-off is never undone by approving an older request.
 */
export async function closeGrants(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  actorId: string,
  reason: string,
  keep?: string[],
): Promise<(() => void)[]> {
  const open = await q<{
    id: string;
    roles: string;
  }>(
    tx,
    "SELECT id, roles FROM role_grant_requests WHERE agency_id=$1 AND user_id=$2 AND status='pending' ORDER BY id FOR UPDATE",
    [resources.cfg.agencyId, userId],
  );
  const stale = open
    .map((g) => ({ id: g.id, roles: JSON.parse(g.roles) as string[] }))
    .filter((g) => !keep || g.roles.some((r) => !keep.includes(r)));
  if (!stale.length) return [];
  // A scheduled job acts as "system", which is no account, so the decider stays empty.
  const decider =
    (
      await one<{
        id: string;
      }>(tx, "SELECT id FROM users WHERE id=$1", [actorId])
    )?.id ?? null;
  const told: (() => void)[] = [];
  for (const g of stale) {
    await tx.query(
      "UPDATE role_grant_requests SET status='refused', decided_by=$3, decided_at=now(), reason=$4 WHERE id=$1 AND agency_id=$2 AND status='pending'",
      [g.id, resources.cfg.agencyId, decider, reason],
    );
    told.push(
      await resources.audit.appendIn(tx, {
        actorId,
        action: "role_grant.decide",
        resourceType: "user",
        resourceId: userId,
        outcome: "success",
        detail: { request: g.id, decision: "refuse", reason, roles: g.roles },
      }),
    );
  }
  return told;
}

/** Privileged role requests in this agency that wait for a decision, oldest first, with the names of the person and the requester. */
export async function pendingRoleGrants(
  resources: AuthResources,
  userId?: string,
) {
  const rows = await q<{
    id: string;
    userId: string;
    userName: string;
    roles: string;
    requestedBy: string;
    requestedByName: string;
    requestedAt: Date | string;
  }>(
    resources.db,
    `SELECT g.id, g.user_id AS "userId", u.display_name AS "userName", g.roles,
         g.requested_by AS "requestedBy", r.display_name AS "requestedByName", g.requested_at AS "requestedAt"
       FROM role_grant_requests g JOIN users u ON u.id=g.user_id JOIN users r ON r.id=g.requested_by
       WHERE g.agency_id=$1 AND g.status='pending' AND ($2::text IS NULL OR g.user_id=$2)
       ORDER BY g.requested_at, g.id`,
    [resources.cfg.agencyId, userId ?? null],
  );
  return rows.map((r) => ({
    ...r,
    roles: JSON.parse(r.roles) as string[],
    requestedAt: new Date(r.requestedAt).toISOString(),
  }));
}

/** The role that decides at a gate (HG-14 by default, role requests), from the settings, as words for the middle of a sentence with "a" or "an": "a security manager". */
export function deciderWords(
  resources: AuthResources,
  gateId = "HG-14",
): string {
  const n = roleName(resources.cfg, resources.policy.gate(gateId).requiredRole);
  // Lower-cases a capital that starts an ordinary word ("Security manager"); a name such as "QC director" stays.
  const mid = /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n;
  return `${/^[aeiou]/i.test(mid) ? "an" : "a"} ${mid}`;
}

/**
 * Refuses, with a role_grant.decide deny row, a person who may not decide role requests: not HG-14's required role, a service, no second factor at sign-in, or a holder of user:admin, since whoever can send a request must not decide one (NIST 800-53 AC-5).
 * A stale second factor passes here; the caller asks for a fresh one after the checks that need no second factor. Returns the gate decision.
 */
export async function mustDecideGrants(
  resources: AuthResources,
  p: Principal,
  request?: string,
  userId?: string,
) {
  const deny = async (why: string, message: string): Promise<never> => {
    await resources.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "role_grant.decide",
      resourceType: "user",
      resourceId: userId,
      outcome: "deny",
      detail: { request, reason: why },
    });
    throw new AuthError("forbidden", message, 403);
  };
  const who = deciderWords(resources);
  const gate = resources.policy.canDecide(p, "HG-14");
  if (!gate.allow && !gate.needsStepUp)
    return deny(
      gate.reason,
      `Only ${who} decides role requests. Ask one to decide this request.`,
    );
  if (resources.policy.has(p, "user:admin") && !resources.policy.soloOwner(p))
    return deny(
      "holds user:admin",
      `You can send role requests, so you cannot decide them. Ask ${who} who is not an administrator to decide this request.`,
    );
  return gate;
}

/**
 * The role of gate HG-14 (security manager) approves or refuses a privileged role request: a person with that role, a fresh second factor (auth.mfa.stepUpMinutes), no user:admin of their own, and neither the requester nor the person, except for an explicitly configured and audited solo software-owner exception.
 * Approval checks the account as it is now: the setRoles checks, the break-glass rule, roles unchanged since the request (roles_at_request, read before and again under the account row lock), and a requester who is still an active administrator.
 * Approve replaces the roles with the set the request holds (never leaving fewer than two security notice receivers or no holder of HG-14's role), through the same write as setRoles, turns a turned-off account back on, and ends the person's sessions. The decision, the role change, the turn-on and their audit rows commit together. Every refusal writes a role_grant.decide deny row.
 */
export async function decideRoleGrant(
  resources: AuthResources,
  p: Principal,
  id: string,
  decision: "approve" | "refuse",
  reason: string,
): Promise<{
  status: "approved" | "refused";
  roles: string[];
}> {
  const r = GRANT_ID.test(id)
    ? await one<{
        user_id: string;
        roles: string;
        roles_at_request: string;
        requested_by: string;
        status: string;
      }>(
        resources.db,
        "SELECT user_id, roles, roles_at_request, requested_by, status FROM role_grant_requests WHERE id=$1 AND agency_id=$2",
        [id, resources.cfg.agencyId],
      )
    : undefined;
  const deny = (why: string) =>
    resources.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "role_grant.decide",
      resourceType: "user",
      resourceId: r?.user_id,
      outcome: "deny",
      detail: { request: id, reason: why },
    });
  const refuse = async (why: string, err: AuthError): Promise<never> => {
    await deny(why);
    throw err;
  };
  const who = deciderWords(resources);
  const gate = await mustDecideGrants(resources, p, id, r?.user_id);
  if (!GRANT_ID.test(id))
    return refuse(
      "bad id",
      new AuthError(
        "invalid",
        "That is not a role request id. Refresh the list of role requests and try again.",
        400,
      ),
    );
  if (!r) return refuse("not_found", new AuthError("not_found", NO_GRANT, 404));
  if (r.requested_by === p.id && !resources.policy.soloOwner(p))
    return refuse(
      "own request",
      new AuthError(
        "own_request",
        `You asked for this role, so another person must decide. Ask another person who is ${who} to approve or refuse it.`,
        403,
      ),
    );
  if (r.user_id === p.id && !resources.policy.soloOwner(p))
    return refuse(
      "own account",
      new AuthError(
        "self",
        `This role is for your own account, so another person must decide. Ask another person who is ${who} to approve or refuse it.`,
        403,
      ),
    );
  if (gate.needsStepUp)
    return refuse(
      "step-up needed",
      new AuthError(
        "step_up_required",
        await confirmAsk(resources, p.id, "decide again"),
        401,
      ),
    );
  if (r.status !== "pending")
    return refuse(
      "wrong_state",
      new AuthError("wrong_state", GRANT_DECIDED, 409),
    );
  const roles = JSON.parse(r.roles) as string[];
  const changed = new AuthError("wrong_state", ROLES_CHANGED, 409);
  const sameRoles = async (via: Queryable) =>
    roleSet(resources, await rolesOf(resources, r.user_id, via)) ===
    r.roles_at_request;
  let notify: () => void;
  let given: string[] = roles;
  try {
    if (decision === "approve") {
      await checkGrant(resources, r.user_id, roles, p.id);
      if (!(await sameRoles(resources.db))) throw changed;
      await mustStillSend(resources, r.requested_by);
    }
    notify = await resources.db.transaction(async (tx) => {
      // The account row is locked, so a role change or a turn-off and this approval take turns.
      await tx.query(
        "SELECT id FROM users WHERE id=$1 AND agency_id=$2 FOR UPDATE",
        [r.user_id, resources.cfg.agencyId],
      );
      // The marker describes an actual self-request approval, not merely
      // that the owner's solo-approval mode is enabled. Independent owner
      // decisions and refusals must retain their ordinary classification.
      const soloOwnerApproval =
        decision === "approve" &&
        resources.policy.soloOwner(p) &&
        r.requested_by === p.id;
      const moved = await tx.query(
        "UPDATE role_grant_requests SET status=$3, decided_by=$4, decided_at=now(), reason=$5, solo_owner_approval=$6 WHERE id=$1 AND agency_id=$2 AND status='pending'",
        [
          id,
          resources.cfg.agencyId,
          decision === "approve" ? "approved" : "refused",
          p.id,
          reason,
          soloOwnerApproval,
        ],
      );
      if (moved.affectedRows !== 1)
        throw new AuthError("wrong_state", GRANT_DECIDED, 409);
      const told: (() => void)[] = [];
      if (decision === "approve") {
        if (!(await sameRoles(tx))) throw changed;
        const off = await mustBeOn(resources, r.user_id, tx, true);
        const current = await rolesOf(resources, r.user_id, tx);
        // The request holds the full role set asked for, so approval replaces the roles with it, as Change role does.
        const next = roles;
        given = next.filter((x) => !current.includes(x));
        const conflict = resources.policy.rolesAreCompatible(next);
        if (conflict) throw new AuthError("role_conflict", conflict, 400);
        await mustKeepWatchersAndDecider(
          resources,
          tx,
          r.user_id,
          current,
          next,
        );
        // The account and the sender may have changed since the first checks; read them again under the lock.
        await recheckUnderLock(resources, tx, r.user_id, next);
        await mustStillSend(resources, r.requested_by, tx);
        told.push(await writeRoles(resources, tx, r.user_id, next, p.id));
        if (off)
          told.push(await turnOnIn(resources, tx, r.user_id, p, reason, id));
        await revokeSessions(resources, r.user_id, tx); // role change forces re-authentication
      }
      told.push(
        await resources.audit.appendIn(tx, {
          actorId: p.id,
          actorRoles: p.roles,
          action: "role_grant.decide",
          resourceType: "user",
          resourceId: r.user_id,
          outcome: "success",
          detail: {
            request: id,
            decision,
            reason,
            roles,
            gate: "HG-14",
            ...(soloOwnerApproval
              ? {
                  soloApprovalEnabled: true,
                  ownerException: "SOFTWARE-OWNER-SOLO",
                }
              : {}),
          },
        }),
      );
      await tellRequester(resources, tx, r.requested_by, r.user_id, p.id, {
        decision,
        roles,
        reason,
      });
      return () => told.forEach((f) => f());
    });
  } catch (e) {
    // The refusal row is written after the rollback, so it stays.
    if (e instanceof AuthError) await deny(e.code);
    throw e;
  }
  notify();
  return {
    status: decision === "approve" ? "approved" : "refused",
    roles: decision === "approve" ? given : roles,
  };
}

/**
 * An approval that replaces the roles may remove a role the agency needs kept: it never leaves fewer than two people to receive security notices,
 * and never takes gate HG-14's role from its last active holder. Read in the approval's transaction.
 */
async function mustKeepWatchersAndDecider(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  current: string[],
  next: string[],
) {
  if (await leavesTooFewWatchers(resources, userId, next, tx))
    throw new AuthError("last_watchers", LAST_WATCHERS, 409);
  const decider = resources.policy.gate("HG-14").requiredRole;
  if (current.includes(decider) && !next.includes(decider)) {
    await lockDeciders(resources, tx);
    if (await isLastDecider(resources, userId, tx))
      throw lastDeciderError(resources);
  }
}

/** Tells the administrator who sent a role request how it was decided, in the decision's transaction. They see it on their next page load (account_notices kind role_request_decided). */
async function tellRequester(
  resources: AuthResources,
  tx: Queryable,
  requester: string,
  userId: string,
  deciderId: string,
  d: {
    decision: "approve" | "refuse";
    roles: string[];
    reason: string;
  },
) {
  const name = async (id: string) =>
    (
      await one<{
        display_name: string;
      }>(tx, "SELECT display_name FROM users WHERE id=$1", [id])
    )?.display_name ?? "the person";
  const who = await name(deciderId);
  const person = await name(userId);
  const roles = d.roles.map((r) => roleName(resources.cfg, r)).join(", ");
  const message =
    d.decision === "approve"
      ? `${who} approved your role request for ${person}. Their roles are now: ${roles}. Reason: ${d.reason}`
      : `${who} refused your role request for ${person} (${roles}). Their roles did not change. Reason: ${d.reason}`;
  await tx.query(
    "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,'role_request_decided',$4)",
    [randomUUID(), resources.cfg.agencyId, requester, message],
  );
}

/** What the decider is told about a request for the break-glass account, which changes only through its own two-approver flow (CWE-863). */
function breakGlassGrantError() {
  return new AuthError(
    "break_glass_account",
    "This is the emergency account. Refuse this request; the emergency account changes only on the Emergency access page.",
    403,
  );
}

/** The administrator who sent a request must still be an active administrator when it is approved. Reads through `via`, inside the approval's transaction too. */
async function mustStillSend(
  resources: AuthResources,
  requestedBy: string,
  via: Queryable = resources.db,
) {
  const by = await one<{
    status: string;
    kind: "human" | "service";
  }>(via, "SELECT status, kind FROM users WHERE id=$1 AND agency_id=$2", [
    requestedBy,
    resources.cfg.agencyId,
  ]);
  const roles = await rolesOf(resources, requestedBy, via);
  if (
    by?.status !== "active" ||
    !resources.policy.has(
      {
        id: requestedBy,
        kind: by.kind,
        roles,
        office: null,
        aal: 1,
        mfaAt: null,
      },
      "user:admin",
    )
  )
    throw new AuthError("wrong_state", SENDER_GONE, 409);
}

/**
 * The approval's checks on the account that can change between the first read and the write, read again under the account row lock: the break-glass rule, roles from the identity provider, and roles for the account's kind. Writes no audit row; the caller writes the deny row after the rollback.
 */
async function recheckUnderLock(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  next: string[],
) {
  if (await isBreakGlass(resources, userId, tx)) throw breakGlassGrantError();
  const target = await accountOf(resources, userId, tx);
  if (!target) throw new AuthError("not_found", NO_USER, 404);
  refuseHandRoles(resources, next, target.provisioned_by);
  const wrong = next.find(
    (r) => resources.roleDefs.get(r)?.kind !== target.kind,
  );
  if (wrong) throw roleKindError(resources, wrong, target.kind);
}

/** Turns an approved request's account back on inside the approval's transaction, with its user.enable audit row (gate HG-14). Returns the audit notifier. */
async function turnOnIn(
  resources: AuthResources,
  tx: Queryable,
  userId: string,
  p: Principal,
  reason: string,
  request: string,
) {
  await tx.query(TURN_ON_SQL, [userId, resources.cfg.agencyId]);
  return resources.audit.appendIn(tx, {
    actorId: p.id,
    actorRoles: p.roles,
    action: "user.enable",
    resourceType: "user",
    resourceId: userId,
    outcome: "success",
    detail: { reason, gate: "HG-14", request },
  });
}

/** The checks setRoles makes, for the account's roles plus the requested ones, and the break-glass rule, with a deny audit row where setRoles writes one. */
async function checkGrant(
  resources: AuthResources,
  userId: string,
  roles: string[],
  actorId: string,
) {
  const target = await accountOf(resources, userId);
  if (!target) throw new AuthError("not_found", NO_USER, 404);
  // The break-glass account is turned on and given roles only through its own two-approver flow (CWE-863).
  if (await isBreakGlass(resources, userId)) throw breakGlassGrantError();
  await mustBeOn(resources, userId, resources.db, true);
  // The request holds the full role set the account gets on approval.
  const next = roles;
  refuseHandRoles(resources, next, target.provisioned_by);
  await refuseRoleChange(resources, userId, next, actorId, false);
  await refuseRoleKind(resources, userId, next, actorId, target.kind);
}
