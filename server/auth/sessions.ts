// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Creates, validates, refreshes and ends QC sessions, including provider reauthentication.
 * @module auth/sessions
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import type { Queryable } from "../db/client.js";
import { one } from "../db/client.js";
import { type Principal } from "../policy/permissions.js";
import {
  type AuthResources,
  Ctx,
  PASSWORD_FIRST,
  SessionInfo,
} from "./auth_context.js";
import { sha256, token } from "./crypto.js";
import { principalOf } from "./principals.js";

export async function newSession(
  resources: AuthResources,
  userId: string,
  stage: "pending" | "enroll" | "full",
  ctx: Ctx,
  aal = 1,
  idpProvider?: string,
  /** Whether the full session followed successful second-factor verification. */
  secondFactorDone = true,
  /** The provider's signed authentication time when it supplied the factor. */
  factorVerifiedAt?: Date,
) {
  const tok = token(32),
    csrf = token(16);
  const abs = new Date(
    Date.now() + resources.cfg.auth.session.absoluteHours * 3600000,
  );
  await resources.db.query(
    "INSERT INTO sessions (id_hash, user_id, absolute_expires, stage, aal, csrf, ip, ua, mfa_at, idp_provider, idp_checked_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)",
    [
      sha256(tok),
      userId,
      abs,
      stage,
      aal,
      csrf,
      ctx.ip ?? null,
      (ctx.ua ?? "").slice(0, 200),
      stage === "full" && secondFactorDone
        ? (factorVerifiedAt ?? new Date())
        : null,
      idpProvider ?? null,
      idpProvider ? new Date() : null,
    ],
  );
  return { token: tok, csrf };
}

/**
 * The provider has just confirmed the person behind a session that was already fully signed in (DE-7.4).
 * The session keeps its second factor, assurance level, 8-hour end time and CSRF token. Its session token is replaced,
 * as OWASP's Session Management Cheat Sheet asks after any re-authentication, and the old token stops working. The CSRF token stays,
 * so other open tabs, which share the new cookie, keep working without a reload.
 * Returns null when the session is gone, ended, past its end time, from another provider, for another person or not fully signed in.
 */
export async function confirmFromProvider(
  resources: AuthResources,
  oldHash: string,
  userId: string,
  providerId: string,
): Promise<{
  token: string;
  csrf: string;
} | null> {
  const tok = token(32);
  const r = await one<{
    csrf: string;
  }>(
    resources.db,
    `UPDATE sessions SET id_hash=$1, idp_checked_at=now(), last_seen=now()
        WHERE id_hash=$2 AND user_id=$3 AND idp_provider=$4 AND stage='full'
          AND revoked_at IS NULL AND absolute_expires > now()
          AND last_seen > now() - make_interval(mins => $5)
        RETURNING csrf`,
    [
      sha256(tok),
      oldHash,
      userId,
      providerId,
      resources.cfg.auth.session.idleMinutes,
    ],
  );
  return r ? { token: tok, csrf: r.csrf } : null;
}

/** Rotates a same-provider session after the provider proves a fresh, trusted second-factor event. */
export async function confirmStepUpFromProvider(
  resources: AuthResources,
  oldHash: string,
  userId: string,
  providerId: string,
  authenticatedAt: Date,
): Promise<{
  token: string;
  csrf: string;
} | null> {
  const tok = token(32);
  const r = await one<{
    csrf: string;
  }>(
    resources.db,
    `UPDATE sessions SET id_hash=$1, idp_checked_at=now(), last_seen=now(),
         aal=GREATEST(aal,2), mfa_at=$5
        WHERE id_hash=$2 AND user_id=$3 AND idp_provider=$4 AND stage='full'
          AND revoked_at IS NULL AND absolute_expires > now()
          AND last_seen > now() - make_interval(mins => $6)
        RETURNING csrf`,
    [
      sha256(tok),
      oldHash,
      userId,
      providerId,
      authenticatedAt,
      resources.cfg.auth.session.idleMinutes,
    ],
  );
  return r ? { token: tok, csrf: r.csrf } : null;
}

/** Ends one session by its stored hash (used when a provider round trip for it fails or returns another person). */
export async function endSession(
  resources: AuthResources,
  idHash: string,
): Promise<string | undefined> {
  const r = await one<{
    user_id: string;
  }>(
    resources.db,
    "UPDATE sessions SET revoked_at=now() WHERE id_hash=$1 AND revoked_at IS NULL RETURNING user_id",
    [idHash],
  );
  return r?.user_id;
}

/**
 * A fully signed-in session used from another network address or browser than it last saw (NIST SP 800-53 AC-2(12), session binding is not required by IRS Publication 1075).
 * One statement swaps the stored values and returns the old ones, so two parallel requests write one entry. The entry names the old and new values; the SIEM export leaves detail out.
 */
async function noteContextChange(
  resources: AuthResources,
  s: { id_hash: string; user_id: string },
  seen: { ip?: string | null; ua?: string | null },
): Promise<void> {
  const ip = seen.ip ?? null;
  const ua = (seen.ua ?? "").slice(0, 200);
  const changed = await one<{ old_ip: string | null; old_ua: string | null }>(
    resources.db,
    `WITH old AS (SELECT id_hash, ip, ua FROM sessions WHERE id_hash=$1 FOR UPDATE)
     UPDATE sessions SET ip=$2, ua=$3 FROM old
     WHERE sessions.id_hash=old.id_hash AND (old.ip IS DISTINCT FROM $2 OR old.ua IS DISTINCT FROM $3)
     RETURNING old.ip AS old_ip, old.ua AS old_ua`,
    [s.id_hash, ip, ua],
  );
  if (!changed) return;
  await resources.audit.append({
    actorId: s.user_id,
    action: "session.context_changed",
    outcome: "success",
    detail: {
      networkChanged: changed.old_ip !== ip,
      browserChanged: (changed.old_ua ?? "") !== ua,
      from: { ip: changed.old_ip, ua: changed.old_ua },
      to: { ip, ua },
    },
  });
}

export async function getSession(
  resources: AuthResources,
  tok: string | undefined,
  /** The network address and browser of this request. When either differs from what the session last saw, one `session.context_changed` entry is written and the session records the new values. Nobody is signed out. */
  seen?: { ip?: string | null; ua?: string | null },
): Promise<
  | (SessionInfo & {
      principal: Principal;
      user: {
        id: string;
        email: string;
        display_name: string;
        office: string | null;
        status: "active" | "disabled" | "pending";
        /** The person signed in with a password an administrator set and must choose their own before anything else. */
        must_change_password: boolean;
      };
    })
  | null
> {
  if (!tok) return null;
  const s = await one<{
    id_hash: string;
    user_id: string;
    created_at: Date;
    last_seen: Date;
    absolute_expires: Date;
    stage: "pending" | "enroll" | "full";
    aal: number;
    mfa_at: Date | null;
    csrf: string;
    ip: string | null;
    ua: string | null;
    revoked_at: Date | null;
    idp_provider: string | null;
    idp_checked_at: Date | null;
  }>(
    resources.db,
    "SELECT * FROM sessions WHERE id_hash=$1 AND revoked_at IS NULL",
    [sha256(tok)],
  );
  if (!s) return null;
  const now = Date.now();
  const idle = resources.cfg.auth.session.idleMinutes * 60000;
  const recheckDueAt = s.idp_checked_at
    ? new Date(
        new Date(s.idp_checked_at).getTime() +
          resources.cfg.auth.session.idpRecheckMinutes * 60000,
      )
    : null;
  const recheckDue = !!recheckDueAt && recheckDueAt.getTime() <= now;
  if (
    new Date(s.absolute_expires).getTime() < now ||
    new Date(s.last_seen).getTime() + idle < now
  ) {
    await resources.db.query(
      "UPDATE sessions SET revoked_at=now() WHERE id_hash=$1",
      [s.id_hash],
    );
    return null;
  }
  // A provider removed from the agency's configuration can never confirm the person again, so its sessions end.
  if (recheckDue && !providerConfigured(resources, s.idp_provider)) {
    await endSession(resources, s.id_hash);
    await resources.audit.append({
      actorId: s.user_id,
      action: "auth.recheck",
      outcome: "failure",
      detail: { provider: s.idp_provider, reason: "provider_removed" },
    });
    return null;
  }
  if (s.stage === "full" && seen) await noteContextChange(resources, s, seen);
  // A session waiting for its provider is not in use, so a refused request does not reset the idle clock.
  if (!recheckDue) {
    await resources.db.query(
      "UPDATE sessions SET last_seen=now() WHERE id_hash=$1",
      [s.id_hash],
    );
    // Signed-in use keeps the account active (AC-2(3)(d)). Kept to the hour, so most requests write nothing.
    if (s.stage === "full") {
      const r = await resources.db.query(
        "UPDATE users SET last_active_at=now() WHERE id=$1 AND (last_active_at IS NULL OR last_active_at < now() - interval '1 hour')",
        [s.user_id],
      );
      // Signing in answers an inactivity warning, so it is not shown afterwards.
      if (r.affectedRows)
        await resources.db.query(
          "UPDATE account_notices SET read_at=now() WHERE user_id=$1 AND kind='inactivity_warning' AND read_at IS NULL",
          [s.user_id],
        );
    }
  }
  const user = await one<{
    id: string;
    email: string;
    display_name: string;
    office: string | null;
    status: "active" | "disabled" | "pending";
    must_change_password: boolean;
  }>(
    resources.db,
    "SELECT id, email, display_name, office, status, must_change_password FROM users WHERE id=$1 AND agency_id=$2",
    [s.user_id, resources.cfg.agencyId],
  );
  if (user?.status !== "active") return null;
  const mfaAt = s.mfa_at ? new Date(s.mfa_at) : null;
  const principal = await principalOf(
    resources,
    s.user_id,
    s.stage === "full" ? s.aal : 1,
    mfaAt,
  );
  return {
    idHash: s.id_hash,
    userId: s.user_id,
    stage: s.stage,
    aal: s.aal,
    mfaAt,
    csrf: s.csrf,
    idpProvider: s.idp_provider ?? null,
    recheckDueAt,
    recheckDue,
    principal,
    user,
  };
}

/**
 * Read-only check for a long-lived connection (an event stream): the session still exists, is not ended, idle or past its end time,
 * its person is active, and its hourly provider check is not due. Does not touch the idle clock.
 */
export async function sessionStillValid(
  resources: AuthResources,
  idHash: string,
): Promise<boolean> {
  const s = await one<{
    idp_checked_at: Date | null;
  }>(
    resources.db,
    `SELECT s.idp_checked_at FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id_hash=$1 AND s.revoked_at IS NULL AND s.stage='full' AND s.absolute_expires > now()
          AND s.last_seen > now() - make_interval(mins => $2) AND u.status='active'
          AND u.agency_id=$3`,
    [idHash, resources.cfg.auth.session.idleMinutes, resources.cfg.agencyId],
  );
  if (!s) return false;
  return (
    !s.idp_checked_at ||
    new Date(s.idp_checked_at).getTime() +
      resources.cfg.auth.session.idpRecheckMinutes * 60000 >
      Date.now()
  );
}

function providerConfigured(
  resources: AuthResources,
  id: string | null,
): boolean {
  return (
    resources.cfg.auth.oidc.providers.some((p) => p.id === id) ||
    resources.cfg.auth.saml.providers.some((p) => p.id === id)
  );
}

/** Ends every open session of the account; pass the caller's transaction to end them in the same commit as the change that needs it. */
export async function revokeSessions(
  resources: AuthResources,
  userId: string,
  via: Queryable = resources.db,
) {
  await via.query(
    "UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL",
    [userId],
  );
}

export async function logout(
  resources: AuthResources,
  idHash: string,
  userId: string,
) {
  await resources.db.query(
    "UPDATE sessions SET revoked_at=now() WHERE id_hash=$1",
    [idHash],
  );
  await resources.audit.append({
    actorId: userId,
    action: "auth.logout",
    outcome: "success",
  });
}

/** Makes the session fully signed in. Refused while the person must still set their own password, so a password an administrator set never reaches case data. */
export async function promote(
  resources: AuthResources,
  idHash: string,
  aal: number,
) {
  const r = await resources.db.query(
    `UPDATE sessions SET stage='full', aal=$2, mfa_at=now() WHERE id_hash=$1
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = sessions.user_id AND u.must_change_password)`,
    [idHash, aal],
  );
  if (!r.affectedRows) throw PASSWORD_FIRST();
}
