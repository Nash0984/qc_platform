// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Binds verified provider identities to QC accounts and enforces assurance and session freshness.
 * @module auth/federated_session
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */
import { one } from "../db/client.js";
import {
  claimAt,
  OidcProvider,
  PHISHING_RESISTANT_ACR,
  RoundTrip,
  safeReturnTo,
  SamlProvider,
  type FederationResources,
} from "./federation_context.js";
import {
  samlIssuerOf,
  type Asserted,
  type ProviderRef,
} from "./provisioning.js";
import { AuthError } from "./service.js";

/** The person's id in the eligibility system, from the claim or attribute the State names. */
export function staffRefOf(
  resources: FederationResources,
  src: Record<string, unknown>,
): string | undefined {
  const name = resources.cfg.auth.idpStaffRefClaim;
  const v = name ? claimAt(src, name) : undefined;
  return typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : undefined;
}

/** Ends the session whose hourly check failed and records why (DE-7.4; NIST 800-53 AC-2(4)). */
export async function recheckFailed(
  resources: FederationResources,
  sessionHash: string,
  provider: string,
  reason: string,
) {
  const ended = await resources.auth.endSession(sessionHash);
  await resources.audit.append({
    actorId: ended,
    action: "auth.recheck",
    outcome: "failure",
    detail: { provider, reason },
  });
}

export async function finish(
  resources: FederationResources,
  p: (OidcProvider | SamlProvider) & {
    kind: "oidc" | "saml";
  },
  id: Asserted & {
    mfa: boolean;
    acr?: string;
    authTime?: Date;
  },
  ctx: {
    ip?: string;
    ua?: string;
  },
  trip: RoundTrip = {},
): Promise<{
  token: string;
  csrf: string;
  stage: string;
  returnTo?: string;
}> {
  const ref: ProviderRef = {
    id: p.id,
    kind: p.kind,
    issuer: p.kind === "oidc" ? (p as OidcProvider).issuer : samlIssuerOf(p),
    jitProvision: !!p.jitProvision,
    accountResolution: p.accountResolution ?? "subject",
  };
  const returnTo = safeReturnTo(trip.returnTo);
  if (trip.stepUp) {
    const bound = await one<{
      id: string;
    }>(
      resources.db,
      `SELECT u.id FROM users u JOIN sessions s ON s.user_id=u.id
         WHERE s.id_hash=$1 AND s.idp_provider=$2 AND s.stage='full'
           AND s.revoked_at IS NULL AND s.absolute_expires>now()
           AND u.agency_id=$3 AND u.idp_issuer=$4 AND u.idp_subject=$5`,
      [trip.sessionHash, p.id, resources.cfg.agencyId, ref.issuer, id.sub],
    );
    if (!bound)
      throw new AuthError(
        "step_up_identity_changed",
        "Confirm this action using the same agency account you signed in with.",
        401,
      );
  }
  let u;
  try {
    u = await resources.prov.resolveAtSignIn(ref, id);
  } catch (e) {
    // The hourly check failed (switched off, no role left, identity removed): the session that asked for it ends now.
    if (trip.sessionHash && !trip.stepUp)
      await recheckFailed(
        resources,
        trip.sessionHash,
        p.id,
        (e as AuthError).code ?? "refused",
      );
    throw e;
  }
  if (trip.stepUp) {
    const providerFactor = await providerSecondFactor(resources, p, id, u.id);
    const authTime = id.authTime;
    const maxAge = resources.cfg.auth.mfa.stepUpMinutes * 60000;
    if (
      !trip.sessionHash ||
      !providerFactor ||
      !authTime ||
      authTime.getTime() > Date.now() + 60000 ||
      Date.now() - authTime.getTime() > maxAge
    )
      throw new AuthError(
        "step_up_assurance_required",
        "The agency sign-in did not confirm the required recent sign-in step.",
        403,
      );
    const confirmed = await resources.auth.confirmStepUpFromProvider(
      trip.sessionHash,
      u.id,
      p.id,
      authTime,
    );
    if (!confirmed)
      throw new AuthError(
        "step_up_session_changed",
        "Your sign-in changed before it could confirm this action. Try again.",
        401,
      );
    await resources.audit.append({
      actorId: u.id,
      action: "auth.mfa.stepup",
      outcome: "success",
      detail: { provider: p.id, assurance: providerFactor, acr: id.acr },
    });
    return { ...confirmed, stage: "full", returnTo };
  }
  if (trip.sessionHash) {
    const kept = await resources.auth.confirmFromProvider(
      trip.sessionHash,
      u.id,
      p.id,
    );
    if (kept) {
      await resources.audit.append({
        actorId: u.id,
        action: "auth.recheck",
        outcome: "success",
        detail: { provider: p.id },
      });
      return { ...kept, stage: "full", returnTo };
    }
    // Another person signed in at the provider, or the session ended meanwhile: the old session ends and this becomes a normal sign-in.
    const ended = await resources.auth.endSession(trip.sessionHash);
    if (ended)
      await resources.audit.append({
        actorId: ended,
        action: "auth.recheck",
        outcome: "failure",
        detail: {
          provider: p.id,
          reason: ended === u.id ? "session_not_kept" : "other_person",
        },
      });
  }
  const viaProvider = await providerSecondFactor(resources, p, id, u.id);
  const skipLocal = viaProvider !== null;
  const has = await resources.auth.hasMfa(u.id);
  const stage = skipLocal ? "full" : has ? "pending" : "enroll";
  const s = await resources.auth.newSession(
    u.id,
    stage,
    ctx,
    skipLocal ? 2 : 1,
    p.id,
    true,
    skipLocal ? id.authTime : undefined,
  );
  await resources.audit.append({
    actorId: u.id,
    action: "auth.federated",
    outcome: "success",
    detail: {
      provider: p.id,
      next: stage,
      ...(viaProvider ? { secondFactor: viaProvider, acr: id.acr } : {}),
    },
  });
  return { ...s, stage, returnTo };
}

/**
 * Whether the provider's own sign-in stands in for the local second factor, and why. Only an OIDC provider with trustIdpMfa counts.
 * "acr" when the ID token says acr "phr" or "phrh" (phishing resistant, NIST SP 800-63B-4 sec. 2.2.2). "amr" when it says only amr "mfa", which counts
 * only for a person who may use app codes (every role in auth.mfa.appCodeRoles). SAML never counts: the person also uses a local passkey or key.
 */
async function providerSecondFactor(
  resources: FederationResources,
  p: (OidcProvider | SamlProvider) & {
    kind: "oidc" | "saml";
  },
  id: {
    mfa: boolean;
    acr?: string;
    authTime?: Date;
  },
  userId: string,
): Promise<"acr" | "amr" | null> {
  if (p.kind !== "oidc" || !p.trustIdpMfa) return null;
  if (
    !id.authTime ||
    id.authTime.getTime() > Date.now() + 60000 ||
    Date.now() - id.authTime.getTime() >
      resources.cfg.auth.mfa.stepUpMinutes * 60000
  )
    return null;
  if (id.acr && PHISHING_RESISTANT_ACR.includes(id.acr)) return "acr";
  if (id.mfa && !(await resources.auth.keyOnly(userId))) return "amr";
  return null;
}
