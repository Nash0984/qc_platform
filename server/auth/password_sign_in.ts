// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Validates explicitly enabled local password sign-in and password changes.
 * @module auth/password_sign_in
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import { one } from "../db/client.js";
import { rolesOf } from "./account_roles.js";
import {
  type AuthResources,
  AuthError,
  Ctx,
  SessionInfo,
} from "./auth_context.js";
import { hasMfa, keyOnly, mustMayAddMethod } from "./authenticators.js";
import {
  checkPasswordPolicy,
  hashPassword,
  needsRehash,
  verifyPassword,
} from "./crypto.js";
import { currentPasswordMinimum } from "./password_minimum.js";
import { newSession } from "./sessions.js";
import { recordFailedAttempt, refuseIfLocked } from "./sign_in_attempts.js";

/** Why a platform-held password may not be used for this email, or null when it may. Decided from configuration alone, so the answer says nothing about which accounts exist. */
export function localSignInRefusal(
  resources: AuthResources,
  email: string,
): string | null {
  const mode = resources.cfg.auth.localSignIn;
  if (mode === "demo") return null;
  const bg = resources.cfg.breakGlass?.email.toLowerCase();
  if (mode === "break_glass_only" && bg && email === bg) return null;
  return mode === "off"
    ? "Sign in with your agency account. Password sign-in is turned off."
    : "Sign in with your agency account. Password sign-in here is only for the break-glass administrator.";
}

// ---------- login ----------
export async function login(
  resources: AuthResources,
  emailRaw: string,
  password: string,
  ctx: Ctx,
) {
  const email = emailRaw.trim().toLowerCase();
  const why = localSignInRefusal(resources, email);
  if (why && !resources.cfg.softwareOwnership.localSignIn) {
    await resources.audit.append({
      action: "auth.login",
      outcome: "deny",
      detail: { email, why: `localSignIn ${resources.cfg.auth.localSignIn}` },
    });
    throw new AuthError("local_signin_off", why, 403);
  }
  const u = await one<{
    id: string;
    agency_id: string;
    email: string;
    display_name: string;
    kind: "human" | "service";
    password_hash: string | null;
    status: "active" | "disabled" | "pending";
    failed_attempts: number;
    locked_until: Date | null;
    must_change_password: boolean;
    idp_issuer: string | null;
    idp_subject: string | null;
    office: string | null;
    staff_ref: string | null;
    staff_manager_ref: string | null;
    supervisor_id: string | null;
    grade: string | null;
    given_name: string | null;
    family_name: string | null;
    provisioned_by: "admin" | "sign_in" | "scim" | "seed";
    scim_external_id: string | null;
    last_active_at: Date | null;
    updated_at: Date;
    created_at: Date;
  }>(resources.db, "SELECT * FROM users WHERE agency_id=$1 AND email=$2", [
    resources.cfg.agencyId,
    email,
  ]);
  const lockedUntil = u?.locked_until ? new Date(u.locked_until) : null;
  const ok = await verifyPassword(
    password,
    u?.kind === "human" ? u.password_hash : null,
    resources.cfg.auth.password.pbkdf2Iterations,
  );
  const generic = new AuthError(
    "invalid_credentials",
    "Email or password is incorrect",
    401,
  );
  if (
    why &&
    (!u || !(await rolesOf(resources, u.id)).includes("software_owner"))
  ) {
    await resources.audit.append({
      action: "auth.login",
      outcome: "deny",
      detail: { why: "local sign-in reserved for software owner" },
    });
    throw generic;
  }
  if (u?.status !== "active") {
    await resources.audit.append({
      action: "auth.login",
      outcome: "failure",
      detail: { email, why: "unknown or inactive" },
    });
    throw generic;
  }
  const isLocked = Boolean(lockedUntil && lockedUntil.getTime() > Date.now());
  if (!ok) {
    const lock = isLocked ? false : await recordFailedAttempt(resources, u.id);
    await resources.audit.append({
      actorId: u.id,
      action: "auth.login",
      outcome: "failure",
      detail: { why: "bad password", locked: isLocked || !!lock },
    });
    throw generic;
  }
  if (isLocked) {
    await resources.audit.append({
      actorId: u.id,
      action: "auth.login",
      outcome: "deny",
      detail: { why: "locked" },
    });
    throw new AuthError(
      "locked",
      "Account is temporarily locked. Try again later.",
      423,
    );
  }
  // A person with an authenticator app keeps the count until the app code is right, so password sign-in cannot reset the guesses against the code.
  await resources.db.query(
    `UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1
         AND NOT EXISTS (SELECT 1 FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL)`,
    [u.id],
  );
  // Replace an earlier scheme (scrypt) or a lower iteration count while the password is in hand.
  const iterations = resources.cfg.auth.password.pbkdf2Iterations;
  if (needsRehash(u.password_hash!, iterations)) {
    await resources.db.query("UPDATE users SET password_hash=$2 WHERE id=$1", [
      u.id,
      await hashPassword(password, iterations),
    ]);
    await resources.audit.append({
      actorId: u.id,
      action: "auth.password.rehash",
      outcome: "success",
      detail: { scheme: "pbkdf2-sha512", iterations },
    });
  }
  const mfaConfigured = await hasMfa(resources, u.id);
  const stage: "pending" | "enroll" = mfaConfigured ? "pending" : "enroll";
  const s = await newSession(resources, u.id, stage, ctx);
  await resources.audit.append({
    actorId: u.id,
    action: "auth.password",
    outcome: "success",
    detail: { next: stage },
  });
  return {
    ...s,
    stage,
    keyOnly: await keyOnly(resources, u.id),
    mustChangePassword: !!u.must_change_password,
  };
}

/**
 * The person sets their own password. Needed before anything else after signing in with a password an administrator set (must_change_password),
 * and open to any fully signed-in person with a platform password. The current password is checked and counts toward the lockout; the new one
 * meets auth.password, differs from the current one, and is hashed with hashPassword. The flag clears, the person's other sessions end, and
 * auth.password.change is audited (NIST SP 800-63B-4 sec. 3.1.1.2).
 */
export async function changePassword(
  resources: AuthResources,
  s: SessionInfo,
  current: string,
  next: string,
): Promise<{
  stage: SessionInfo["stage"];
}> {
  const u = await one<{
    email: string;
    kind: "human" | "service";
    password_hash: string | null;
    must_change_password: boolean;
  }>(
    resources.db,
    "SELECT email, kind, password_hash, must_change_password FROM users WHERE id=$1 AND agency_id=$2",
    [s.userId, resources.cfg.agencyId],
  );
  if (u?.kind !== "human" || !u.password_hash)
    throw new AuthError(
      "no_password",
      "Your account has no password here. You sign in through your agency's sign-in.",
      400,
    );
  if (!u.must_change_password && s.stage !== "full")
    throw new AuthError(
      "mfa_required",
      "Finish your second sign-in step first",
      403,
    );
  // A locked account stops guessing here as at sign-in; a voluntary change from a full session needs a recent second step, so a stolen session cannot set a new password (NIST SP 800-63B-4 sec. 4.1).
  await refuseIfLocked(resources, s.userId, "auth.password.change");
  if (!u.must_change_password) mustMayAddMethod(resources, s);
  const iterations = resources.cfg.auth.password.pbkdf2Iterations;
  if (!(await verifyPassword(current, u.password_hash, iterations))) {
    const lock = await recordFailedAttempt(resources, s.userId);
    await resources.audit.append({
      actorId: s.userId,
      action: "auth.password.change",
      outcome: "failure",
      detail: { why: "current password wrong", locked: !!lock },
    });
    throw new AuthError(
      "bad_password",
      "Your current password is not right. Enter the password you signed in with.",
      401,
    );
  }
  const issues = checkPasswordPolicy(
    next,
    u.email,
    await currentPasswordMinimum(
      resources.db,
      resources.cfg.agencyId,
      resources.cfg.auth.password.minLength,
    ),
    resources.cfg.auth.password.denyCommon,
  );
  if (next === current)
    issues.push("Choose a password that is different from your current one");
  if (issues.length) {
    await resources.audit.append({
      actorId: s.userId,
      action: "auth.password.change",
      outcome: "deny",
      detail: { why: "weak password", rules: issues.length },
    });
    throw new AuthError("weak_password", `${issues.join(". ")}.`, 400);
  }
  const hash = await hashPassword(next, iterations);
  const notify = await resources.db.transaction(async (tx) => {
    await tx.query(
      "UPDATE users SET password_hash=$2, must_change_password=false, failed_attempts=0, locked_until=NULL, updated_at=now() WHERE id=$1",
      [s.userId, hash],
    );
    // Other sessions end; this one goes on to its second sign-in step (NIST SP 800-63B-4 sec. 4.2).
    await tx.query(
      "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND id_hash<>$2 AND revoked_at IS NULL",
      [s.userId, s.idHash],
    );
    return resources.audit.appendIn(tx, {
      actorId: s.userId,
      action: "auth.password.change",
      outcome: "success",
      detail: { firstSignIn: u.must_change_password, scheme: "pbkdf2-sha512" },
    });
  });
  notify();
  return { stage: s.stage };
}
