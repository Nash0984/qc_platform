// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Enforces local factor enrollment, recovery and account notices.
 * @module auth/authenticators
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: factor recovery requires user:reset_sign_in and gate HG-13; enrollment, freshness and audit checks remain enforced.
 */

import { randomUUID } from "node:crypto";
import { one, q } from "../db/client.js";
import { type Principal } from "../policy/permissions.js";
import { confirmAsk } from "./account_roles.js";
import {
  type AuthResources,
  AuthError,
  Ctx,
  SessionInfo,
} from "./auth_context.js";
import { open, seal } from "./crypto.js";
import { deciderWords } from "./role_grants.js";
import { promote } from "./sessions.js";
import {
  clearFailedAttempts,
  denyLocked,
  denyReplay,
  recordFailedAttempt,
  refuseIfLocked,
} from "./sign_in_attempts.js";
import { checkTotp, newTotp, qrDataUrl } from "./totp.js";

/**
 * True when this person's second factor must be phishing resistant: a passkey or security key (NIST SP 800-63B-4 sec. 2.2.2; OMB M-22-09).
 * That is everyone, unless every role the person holds is in auth.mfa.appCodeRoles. A person with no role, or with one role not listed, needs a key. The break-glass administrator always does.
 */
export async function keyOnly(
  resources: AuthResources,
  userId: string,
): Promise<boolean> {
  const u = await one<{
    email: string;
  }>(resources.db, "SELECT email FROM users WHERE id=$1", [userId]);
  const bg = resources.cfg.breakGlass?.email.toLowerCase();
  if (bg && u?.email?.toLowerCase() === bg) return true;
  const allowed = resources.cfg.auth.mfa.appCodeRoles;
  if (!allowed.length) return true;
  const roles = (
    await q<{
      role_id: string;
    }>(resources.db, "SELECT role_id FROM user_roles WHERE user_id=$1", [
      userId,
    ])
  ).map((r) => r.role_id);
  return (
    roles.includes("software_owner") ||
    !(roles.length && roles.every((r) => allowed.includes(r)))
  );
}

async function refuseIfKeyOnly(
  resources: AuthResources,
  userId: string,
  what: string,
) {
  if (!(await keyOnly(resources, userId))) return;
  await resources.audit.append({
    actorId: userId,
    action: "auth.mfa",
    outcome: "deny",
    detail: { why: `${what} not allowed; passkey or security key required` },
  });
  throw new AuthError(
    "phishing_resistant_required",
    "This account must use a passkey or security key. If you lost yours, ask your security manager to reset your sign-in.",
    403,
  );
}

/** Whether the person already has a second factor they are allowed to use. For key-only accounts only a passkey or security key counts. */
export async function hasMfa(resources: AuthResources, userId: string) {
  if (await keyOnly(resources, userId))
    return !!(await one<{
      x: number;
    }>(
      resources.db,
      "SELECT 1 AS x FROM webauthn_credentials WHERE user_id=$1 LIMIT 1",
      [userId],
    ));
  const t = await one<{
    x: number;
  }>(
    resources.db,
    "SELECT 1 AS x FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL",
    [userId],
  );
  const w = await one<{
    x: number;
  }>(
    resources.db,
    "SELECT 1 AS x FROM webauthn_credentials WHERE user_id=$1 LIMIT 1",
    [userId],
  );
  return !!(t ?? w);
}

// ---------- TOTP ----------
/**
 * Adding a sign-in method: never from a session still waiting for its second sign-in step, and from a fully signed-in session only with a
 * second sign-in step within auth.mfa.stepUpMinutes, so a stolen session cannot add its own method (SEC-107; NIST SP 800-63B-4 sec. 4.1).
 */
export function mustMayAddMethod(resources: AuthResources, s: SessionInfo) {
  if (s.stage === "pending")
    throw new AuthError(
      "mfa_required",
      "Confirm your current second sign-in step first",
      403,
    );
  if (
    s.stage === "full" &&
    (!s.mfaAt ||
      Date.now() - s.mfaAt.getTime() >
        resources.cfg.auth.mfa.stepUpMinutes * 60000)
  )
    throw new AuthError(
      "step_up_required",
      "Confirm it is you with your current sign-in step, then add the new one.",
      401,
    );
}

/** Tells the person that a sign-in method was added to their account from a signed-in session (NIST SP 800-63B-4 sec. 4.6), in the account_notices list. */
export async function noteMethodAdded(
  resources: AuthResources,
  s: SessionInfo,
  method: "webauthn" | "totp",
) {
  if (s.stage !== "full") return;
  await resources.db.query(
    "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,'sign_in_method_added',$4)",
    [
      randomUUID(),
      resources.cfg.agencyId,
      s.userId,
      `A new sign-in method (${method === "totp" ? "an authenticator app" : "a passkey or security key"}) was added to your account. If you did not add it, tell your security manager now.`,
    ],
  );
}

export async function startTotpEnroll(
  resources: AuthResources,
  s: SessionInfo,
  email: string,
) {
  await refuseIfKeyOnly(resources, s.userId, "authenticator app");
  mustMayAddMethod(resources, s);
  const { secretBase32, uri } = newTotp(resources.cfg.brand.product, email);
  await resources.db.query(
    "INSERT INTO totp_secrets (user_id, secret_enc, confirmed_at, last_counter) VALUES ($1,$2,NULL,NULL) ON CONFLICT (user_id) DO UPDATE SET secret_enc=$2, confirmed_at=NULL, last_counter=NULL WHERE totp_secrets.confirmed_at IS NULL",
    [s.userId, seal(resources.key, secretBase32)],
  );
  const row = await one<{
    confirmed_at: Date | null;
  }>(resources.db, "SELECT confirmed_at FROM totp_secrets WHERE user_id=$1", [
    s.userId,
  ]);
  if (row!.confirmed_at)
    throw new AuthError(
      "already_enrolled",
      "An authenticator is already registered",
      409,
    );
  return { secret: secretBase32, uri, qr: await qrDataUrl(uri) };
}

export async function confirmTotpEnroll(
  resources: AuthResources,
  s: SessionInfo,
  code: string,
  _ctx: Ctx,
) {
  await refuseIfKeyOnly(resources, s.userId, "authenticator app");
  mustMayAddMethod(resources, s);
  const row = await one<{
    user_id: string;
    secret_enc: string;
    confirmed_at: Date | null;
    last_counter: number | null;
  }>(resources.db, "SELECT * FROM totp_secrets WHERE user_id=$1", [s.userId]);
  if (!row || row.confirmed_at)
    throw new AuthError("no_enrollment", "No enrollment in progress", 400);
  const counter = checkTotp(open(resources.key, row.secret_enc), code);
  if (counter === null) {
    await resources.audit.append({
      actorId: s.userId,
      action: "auth.mfa.enroll",
      outcome: "failure",
    });
    throw new AuthError("bad_code", "That code is not valid", 401);
  }
  await resources.db.query(
    "UPDATE totp_secrets SET confirmed_at=now(), last_counter=$2 WHERE user_id=$1",
    [s.userId, counter],
  );
  await promote(resources, s.idHash, 2);
  await resources.audit.append({
    actorId: s.userId,
    action: "auth.mfa.enroll",
    outcome: "success",
    detail: {
      method: "totp",
      allowedBecause: resources.cfg.auth.mfa.appCodeReason,
    },
  });
  await noteMethodAdded(resources, s, "totp");
  return { ok: true as const };
}

export async function verifyTotp(
  resources: AuthResources,
  s: SessionInfo,
  code: string,
  purpose: "login" | "stepup",
) {
  await refuseIfKeyOnly(resources, s.userId, "authenticator app code");
  await refuseIfLocked(resources, s.userId, `auth.mfa.${purpose}`);
  const row = await one<{
    user_id: string;
    secret_enc: string;
    confirmed_at: Date | null;
    last_counter: number | null;
  }>(
    resources.db,
    "SELECT * FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL",
    [s.userId],
  );
  const fail = async () => {
    const lock = await recordFailedAttempt(resources, s.userId);
    await resources.audit.append({
      actorId: s.userId,
      action: `auth.mfa.${purpose}`,
      outcome: "failure",
      detail: { locked: !!lock },
    });
    throw new AuthError("bad_code", "That code is not valid", 401);
  };
  if (!row) return fail();
  const counter = checkTotp(open(resources.key, row.secret_enc), code);
  if (counter === null) return fail();
  if (row.last_counter !== null && counter <= Number(row.last_counter))
    return denyReplay(resources, s.userId, purpose);
  // One statement claims the code, so two requests with the same right code cannot both pass the replay check above.
  const claimed = await one<{
    user_id: string;
  }>(
    resources.db,
    `UPDATE totp_secrets SET last_counter=$2 WHERE user_id=$1
         AND (last_counter IS NULL OR last_counter < $2) RETURNING user_id`,
    [s.userId, counter],
  );
  if (!claimed) return denyReplay(resources, s.userId, purpose);
  if (!(await clearFailedAttempts(resources, s.userId)))
    return denyLocked(resources, s.userId, `auth.mfa.${purpose}`);
  await promote(resources, s.idHash, 2);
  await resources.audit.append({
    actorId: s.userId,
    action: `auth.mfa.${purpose}`,
    outcome: "success",
    detail: {
      method: "totp",
      allowedBecause: resources.cfg.auth.mfa.appCodeReason,
    },
  });
}

/**
 * Resets another person's second factors after a lost passkey or security key: their passkeys, security keys and authenticator app are removed and every session they hold ends.
 * The person then signs in with their password or agency sign-in and must register a new passkey before any case data (the existing enroll stage).
 * Needs user:reset_sign_in and gate HG-13 (security manager, fresh second factor, written reason); never on one's own account. The change and its audit entry commit together (auth.mfa.reset).
 */
export async function resetSignIn(
  resources: AuthResources,
  p: Principal,
  userId: string,
  reason: string,
): Promise<{
  passkeys: number;
  appCode: boolean;
  sessions: number;
}> {
  const refuse = async (why: string, err: AuthError): Promise<never> => {
    await resources.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "auth.mfa.reset",
      resourceType: "user",
      resourceId: userId,
      outcome: "deny",
      detail: { why },
    });
    throw err;
  };
  if (!resources.policy.has(p, "user:reset_sign_in"))
    return refuse(
      "requires user:reset_sign_in",
      new AuthError(
        "forbidden",
        `Only ${deciderWords(resources, "HG-13")} can reset a sign-in. Ask one to do it.`,
        403,
      ),
    );
  const gate = resources.policy.canDecide(p, "HG-13");
  if (!gate.allow)
    return refuse(
      gate.reason,
      gate.needsStepUp
        ? new AuthError(
            "step_up_required",
            await confirmAsk(resources, p.id, "reset the sign-in again"),
            401,
          )
        : new AuthError(
            "forbidden",
            `Only ${deciderWords(resources, "HG-13")} who signed in with a second factor can reset a sign-in. Sign in again with your passkey or security key, or ask another person to do it.`,
            403,
          ),
    );
  if (userId === p.id && !resources.policy.soloOwner(p))
    return refuse(
      "own account",
      new AuthError(
        "self",
        `You cannot reset your own sign-in. Ask another person who is ${deciderWords(resources, "HG-13")} to do it.`,
        403,
      ),
    );
  const target = await one<{
    kind: "human" | "service";
  }>(resources.db, "SELECT kind FROM users WHERE id=$1 AND agency_id=$2", [
    userId,
    resources.cfg.agencyId,
  ]);
  if (target?.kind !== "human")
    throw new AuthError("not_found", "No staff account has that id.", 404);
  const { done, notify } = await resources.db.transaction(async (tx) => {
    const keys = await tx.query(
      "DELETE FROM webauthn_credentials WHERE user_id=$1",
      [userId],
    );
    const app = await tx.query("DELETE FROM totp_secrets WHERE user_id=$1", [
      userId,
    ]);
    const ended = await tx.query(
      "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
      [userId],
    );
    const done = {
      passkeys: keys.affectedRows ?? 0,
      appCode: (app.affectedRows ?? 0) > 0,
      sessions: ended.affectedRows ?? 0,
    };
    // Account recovery SHALL notify the subscriber (NIST SP 800-63B-4 sec. 4.2.3). The person sees it after their next sign-in.
    await tx.query(
      "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,'sign_in_reset',$4)",
      [
        randomUUID(),
        resources.cfg.agencyId,
        userId,
        "Your security manager reset your sign-in. Your old passkeys, security keys and authenticator app no longer work. If you did not ask for this, tell your security manager now.",
      ],
    );
    const notify = await resources.audit.appendIn(tx, {
      actorId: p.id,
      actorRoles: p.roles,
      action: "auth.mfa.reset",
      resourceType: "user",
      resourceId: userId,
      outcome: "success",
      detail: { reason, gate: "HG-13", ...done },
    });
    return { done, notify };
  });
  notify();
  return done;
}

/** Unread notices about the person's own account, newest first (NIST SP 800-63C-4 sec. 3.8). */
export async function accountNotices(resources: AuthResources, userId: string) {
  return q<{
    id: string;
    kind:
      | "identity_linked"
      | "identity_removed"
      | "account_disabled"
      | "account_enabled"
      | "inactivity_warning"
      | "sign_in_reset"
      | "role_request_decided"
      | "sign_in_method_added";
    message: string;
    createdAt: Date;
  }>(
    resources.db,
    'SELECT id, kind, message, created_at AS "createdAt" FROM account_notices WHERE agency_id=$1 AND user_id=$2 AND read_at IS NULL ORDER BY created_at DESC LIMIT 20',
    [resources.cfg.agencyId, userId],
  );
}

/** Marks one of the person's own notices as read. Nobody can mark another person's. */
export async function markNoticeRead(
  resources: AuthResources,
  userId: string,
  id: string,
) {
  await resources.db.query(
    "UPDATE account_notices SET read_at=now() WHERE id=$1 AND user_id=$2 AND agency_id=$3 AND read_at IS NULL",
    [id, userId, resources.cfg.agencyId],
  );
}
