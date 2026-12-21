// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Coordinates provider-neutral sign-in through focused OIDC, SAML and QC-session operations.
 * @module auth/federation
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: signed provider assertions, browser-bound challenges and QC sessions; provider credentials stay server-side.
 * Access: internal federation operations; assertion validation and QC account authorization are preserved.
 */
import type { Audit } from "../audit/chain.js";
import type { AgencyConfig } from "../config.js";
import type { Db } from "../db/client.js";
import {
  type FederationResources,
  type RoundTrip,
} from "./federation_context.js";
import { list } from "./federation_trips.js";
import {
  oidcBackchannelLogout,
  oidcCallback,
  oidcStart,
} from "./oidc_sign_in.js";
import { Provisioning } from "./provisioning.js";
import { samlAcs, samlStart } from "./saml_sign_in.js";
import type { AuthService } from "./service.js";
export { safeReturnTo } from "./federation_context.js";
export type {
  OidcProvider,
  RoundTrip,
  SamlProvider,
} from "./federation_context.js";

export class Federation {
  private readonly resources: FederationResources;
  constructor(
    db: Db,
    cfg: AgencyConfig,
    audit: Audit,
    auth: AuthService,
    baseUrl: string,
    prov: Provisioning = new Provisioning(db, cfg, audit, auth),
  ) {
    this.resources = {
      db,
      cfg,
      audit,
      auth,
      baseUrl,
      prov,
      oidcCache: new Map(),
      jwks: new Map(),
      lastPurge: 0,
    };
  }
  list() {
    return list(this.resources);
  }

  oidcStart(id: string, trip: RoundTrip = {}) {
    return oidcStart(this.resources, id, trip);
  }

  oidcCallback(
    id: string,
    currentUrl: URL,
    ctx: { ip?: string; ua?: string },
    browser?: string,
  ) {
    return oidcCallback(this.resources, id, currentUrl, ctx, browser);
  }

  oidcBackchannelLogout(
    id: string,
    logoutToken: string,
  ): Promise<{ ended: number }> {
    return oidcBackchannelLogout(this.resources, id, logoutToken);
  }

  samlStart(id: string, trip: RoundTrip = {}) {
    return samlStart(this.resources, id, trip);
  }

  samlAcs(
    id: string,
    body: { SAMLResponse: string },
    ctx: { ip?: string; ua?: string },
    browser?: string,
  ) {
    return samlAcs(this.resources, id, body, ctx, browser);
  }
}
