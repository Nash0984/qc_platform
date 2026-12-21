// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks failed sign-in attempts and enforces lockout and replay refusals.
 * @module auth/sign_in_attempts
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import { one } from "../db/client.js";
import { type AuthResources, AuthError } from "./auth_context.js";

/** Counts one failed attempt in a single statement, so parallel guesses cannot read the same count. A wrong attempt older than `windowMinutes` no longer counts. Returns the lock end when this attempt reached the limit. */
export async function recordFailedAttempt(
  resources: AuthResources,
  userId: string,
): Promise<Date | null> {
  const { maxFailures, lockMinutes, windowMinutes } =
    resources.cfg.auth.lockout;
  const now = Date.now();
  const until = new Date(now + lockMinutes * 60000);
  const windowStart = new Date(now - windowMinutes * 60000);
  // The count in force is the stored one unless the last wrong attempt fell outside the window.
  const live =
    "(CASE WHEN last_failed_at IS NULL OR last_failed_at < $4 THEN 0 ELSE failed_attempts END)";
  const row = await one<{
    locked_until: string | null;
    reached: boolean;
  }>(
    resources.db,
    `UPDATE users SET
         failed_attempts = CASE WHEN ${live}+1 >= $2 THEN 0 ELSE ${live}+1 END,
         locked_until = CASE WHEN ${live}+1 >= $2 THEN $3 ELSE locked_until END,
         last_failed_at = $5
       WHERE id=$1
       RETURNING locked_until, (failed_attempts = 0) AS reached`,
    [userId, maxFailures, until, windowStart, new Date(now)],
  );
  return row?.reached && row.locked_until ? new Date(row.locked_until) : null;
}

/** Records a refused attempt on a locked account and throws. */
export async function denyLocked(
  resources: AuthResources,
  userId: string,
  action: string,
): Promise<never> {
  await resources.audit.append({
    actorId: userId,
    action,
    outcome: "deny",
    detail: { why: "locked" },
  });
  throw new AuthError(
    "locked",
    "Account is temporarily locked. Try again later.",
    423,
  );
}

/** Records a replayed authenticator code and throws. */
export async function denyReplay(
  resources: AuthResources,
  userId: string,
  purpose: "login" | "stepup",
): Promise<never> {
  await resources.audit.append({
    actorId: userId,
    action: `auth.mfa.${purpose}`,
    outcome: "failure",
    detail: { why: "replay" },
  });
  throw new AuthError(
    "code_reused",
    "That code was already used. Wait for the next one.",
    401,
  );
}

/** Refuses a second-factor check while the account is locked, so a session opened before the lock cannot keep guessing. */
export async function refuseIfLocked(
  resources: AuthResources,
  userId: string,
  action: string,
): Promise<void> {
  const row = await one<{
    locked_until: string | null;
  }>(resources.db, "SELECT locked_until FROM users WHERE id=$1", [userId]);
  if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now())
    await denyLocked(resources, userId, action);
}

/** Clears the failed-attempt count after a right second factor, in one statement that does nothing while a lock is active. Returns false when a lock began after the early check. */
export async function clearFailedAttempts(
  resources: AuthResources,
  userId: string,
): Promise<boolean> {
  const row = await one<{
    id: string;
  }>(
    resources.db,
    `UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1
         AND (locked_until IS NULL OR locked_until <= $2) RETURNING id`,
    [userId, new Date(Date.now())],
  );
  return !!row;
}
