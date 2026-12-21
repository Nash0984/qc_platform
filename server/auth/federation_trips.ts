// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Lists configured providers and manages federation callback destinations and expired challenges.
 * @module auth/federation_trips
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */

import { type FederationResources } from "./federation_context.js";

export function list(resources: FederationResources) {
  return [
    ...resources.cfg.auth.oidc.providers.map((p) => ({
      id: p.id,
      label: p.label,
      type: "oidc",
    })),
    ...resources.cfg.auth.saml.providers.map((p) => ({
      id: p.id,
      label: p.label,
      type: "saml",
    })),
  ];
}

export function redirectUri(
  resources: FederationResources,
  id: string,
  kind: "oidc" | "saml",
) {
  return `${resources.baseUrl}/api/auth/${kind}/${id}/${kind === "oidc" ? "callback" : "acs"}`;
}

/** Sign-in round-trip records live 10 minutes. Expired ones are deleted at most once a minute, when a new trip starts. */
export async function purgeExpired(resources: FederationResources) {
  if (Date.now() - resources.lastPurge < 60000) return;
  resources.lastPurge = Date.now();
  await resources.db.query("DELETE FROM challenges WHERE expires_at < now()");
}
