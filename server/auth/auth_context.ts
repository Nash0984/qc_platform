// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Defines authentication resources, session contracts and shared refusal messages.
 * @module auth/auth_context
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import type { Audit } from "../audit/chain.js";
import { type AgencyConfig } from "../config.js";
import type { Db } from "../db/client.js";
import { Policy } from "../policy/permissions.js";

export const PASSWORD_FIRST_MESSAGE =
  "Set your own password first. Then finish signing in.";

export const PASSWORD_FIRST = () =>
  new AuthError("password_change_required", PASSWORD_FIRST_MESSAGE, 403);

export const TURN_ON_SQL =
  "UPDATE users SET status='active', failed_attempts=0, locked_until=NULL, last_active_at=now(), updated_at=now() WHERE id=$1 AND agency_id=$2 AND status='disabled' RETURNING id";

export const NO_GRANT =
  "No role request in this agency has that id. Refresh the list of role requests and try again.";

export const NO_USER =
  "No account in this agency has that id. Refresh the account list and try again.";

export const LAST_WATCHERS =
  "This would leave fewer than two people to receive security notices. Give another person the security manager or security auditor role first.";

export const CLOSED_BY_ROLE_CHANGE =
  "Closed because a later role change removed this role.";

export const CLOSED_BY_TURN_OFF = "Closed because the account was turned off.";

export const CLOSED_BY_TURN_ON =
  "Closed because the account was turned back on.";

export const ROLES_CHANGED =
  "This person's roles changed after the request was sent. Refuse this request, and ask an administrator to send a new one.";

export const SENDER_GONE =
  "The administrator who sent this request is no longer an active administrator. Refuse this request, and ask a current administrator to send a new one.";

export const CLOSED_BY_ROLE_SET =
  "Closed because the person's roles changed after the request was sent.";

export const GRANT_WAITING =
  "A privileged role request for this person is already waiting. Wait for the decision, then send the change again.";

export const GRANT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const GRANT_DECIDED =
  "This role request was already decided. Refresh the list of role requests to see where it stands.";

export class AuthError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 401,
  ) {
    super(message);
  }
}

export interface SessionInfo {
  idHash: string;
  userId: string;
  stage: "pending" | "enroll" | "full";
  aal: number;
  mfaAt: Date | null;
  csrf: string;
  /** The agency's identity provider this session came from, when it came from one. */
  idpProvider: string | null;
  /** When the provider must next confirm the person. Null for sessions not from a provider. */
  recheckDueAt: Date | null;
  /** True once recheckDueAt has passed: every request except sign-out and the provider round trip is refused until the provider confirms the person again. */
  recheckDue: boolean;
}

export interface Ctx {
  ip?: string;
  ua?: string;
}

export interface AuthResources {
  readonly db: Db;
  readonly cfg: AgencyConfig;
  readonly audit: Audit;
  readonly key: Buffer;
  readonly policy: Policy;
  readonly roleDefs: Map<string, AgencyConfig["roles"][string]>;
}
