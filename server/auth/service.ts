// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Coordinates focused account, role, credential and session operations at the authentication service boundary.
 * @module auth/service
 * @see docs/AUTH_DESIGN.md
 * @remarks Data handled: agency accounts and authentication state; secrets remain server-side.
 * Access: internal authentication operations; QC permissions, role gates and audit checks remain enforced.
 */
import type { Audit } from "../audit/chain.js";
import { type AgencyConfig } from "../config.js";
import type { Db, Queryable } from "../db/client.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { createAccount, createUser } from "./account_creation.js";
import {
  closeGrantsOnStatus,
  disableAccount,
  enableAccount,
  isLastDecider,
  leavesTooFewWatchers,
  lockDeciders,
  setRoles,
  watchersLeftWithout,
} from "./account_roles.js";
import {
  type AuthResources,
  type Ctx,
  type SessionInfo,
} from "./auth_context.js";
import {
  accountNotices,
  confirmTotpEnroll,
  hasMfa,
  keyOnly,
  markNoticeRead,
  mustMayAddMethod,
  noteMethodAdded,
  resetSignIn,
  startTotpEnroll,
  verifyTotp,
} from "./authenticators.js";
import {
  changePassword,
  localSignInRefusal,
  login,
} from "./password_sign_in.js";
import {
  createApiKey,
  principalFromApiKey,
  principalOf,
} from "./principals.js";
import {
  decideRoleGrant,
  deciderWords,
  mustDecideGrants,
  pendingRoleGrants,
} from "./role_grants.js";
import {
  confirmFromProvider,
  confirmStepUpFromProvider,
  endSession,
  getSession,
  logout,
  newSession,
  promote,
  revokeSessions,
  sessionStillValid,
} from "./sessions.js";
export {
  AuthError,
  LAST_WATCHERS,
  NO_USER,
  PASSWORD_FIRST_MESSAGE,
} from "./auth_context.js";
export type { Ctx, SessionInfo } from "./auth_context.js";

export class AuthService {
  readonly policy: Policy;
  private readonly resources: AuthResources;
  constructor(db: Db, cfg: AgencyConfig, audit: Audit, key: Buffer) {
    this.policy = new Policy(cfg);
    this.resources = {
      db,
      cfg,
      audit,
      key,
      policy: this.policy,
      roleDefs: new Map(Object.entries(cfg.roles)),
    };
  }
  createUser(a: Parameters<AuthService["createAccount"]>[0]) {
    return createUser(this.resources, a);
  }

  createAccount(input: {
    email: string;
    name: string;
    password?: string;
    roles: string[];
    kind?: "human" | "service";
    office?: string;
    staffRef?: string;
    mustChange?: boolean;
    actorId?: string;
    supervisorId?: string;
    viaIdp?: boolean;
    /** Where the account came from. "scim" and "sign_in" accounts belong to the agency's identity provider: no platform password, roles from provider groups. */
    provisionedBy?: "admin" | "sign_in" | "scim";
    givenName?: string;
    familyName?: string;
    /** True only where another two-person control already covers the grant: the break-glass account is turned on only after two other people approve (server/auth/break_glass.ts). */
    twoPersonControl?: boolean;
    /** Create the account turned off, in the same INSERT, so it is never active before its own approval flow turns it on (the break-glass account). */
    disabled?: boolean;
    /** Runs first inside the account's transaction, for a check that must hold when the row is written (scripts/create_admin.ts locks and counts here). Throwing rolls the account back. */
    guard?: (tx: Queryable) => Promise<void>;
    /** What the user.create audit row names as the way the account came, when it is not `provisionedBy` (scripts/create_admin.ts: "create_admin"). */
    auditVia?: string;
  }) {
    return createAccount(this.resources, input);
  }

  leavesTooFewWatchers(
    userId: string,
    newRoles?: string[],
    via: Queryable = this.resources.db,
  ): Promise<boolean> {
    return leavesTooFewWatchers(this.resources, userId, newRoles, via);
  }

  pendingRoleGrants(userId?: string) {
    return pendingRoleGrants(this.resources, userId);
  }

  deciderWords(gateId = "HG-14"): string {
    return deciderWords(this.resources, gateId);
  }

  isLastDecider(userId: string, via: Queryable = this.resources.db) {
    return isLastDecider(this.resources, userId, via);
  }

  lockDeciders(tx: Queryable) {
    return lockDeciders(this.resources, tx);
  }

  mustDecideGrants(p: Principal, request?: string, userId?: string) {
    return mustDecideGrants(this.resources, p, request, userId);
  }

  decideRoleGrant(
    p: Principal,
    id: string,
    decision: "approve" | "refuse",
    reason: string,
  ): Promise<{ status: "approved" | "refused"; roles: string[] }> {
    return decideRoleGrant(this.resources, p, id, decision, reason);
  }

  principalOf(
    userId: string,
    aal = 1,
    mfaAt: Date | null = null,
  ): Promise<Principal> {
    return principalOf(this.resources, userId, aal, mfaAt);
  }

  setRoles(userId: string, asked: string[], actorId: string, viaIdp = false) {
    return setRoles(this.resources, userId, asked, actorId, viaIdp);
  }

  accountNotices(userId: string) {
    return accountNotices(this.resources, userId);
  }

  markNoticeRead(userId: string, id: string) {
    return markNoticeRead(this.resources, userId, id);
  }

  localSignInRefusal(email: string): string | null {
    return localSignInRefusal(this.resources, email);
  }

  login(emailRaw: string, password: string, ctx: Ctx) {
    return login(this.resources, emailRaw, password, ctx);
  }

  changePassword(
    s: SessionInfo,
    current: string,
    next: string,
  ): Promise<{ stage: SessionInfo["stage"] }> {
    return changePassword(this.resources, s, current, next);
  }

  keyOnly(userId: string): Promise<boolean> {
    return keyOnly(this.resources, userId);
  }

  hasMfa(userId: string) {
    return hasMfa(this.resources, userId);
  }

  newSession(
    userId: string,
    stage: "pending" | "enroll" | "full",
    ctx: Ctx,
    aal = 1,
    idpProvider?: string,
    secondFactorDone = true,
    factorVerifiedAt?: Date,
  ) {
    return newSession(
      this.resources,
      userId,
      stage,
      ctx,
      aal,
      idpProvider,
      secondFactorDone,
      factorVerifiedAt,
    );
  }

  confirmFromProvider(
    oldHash: string,
    userId: string,
    providerId: string,
  ): Promise<{ token: string; csrf: string } | null> {
    return confirmFromProvider(this.resources, oldHash, userId, providerId);
  }

  confirmStepUpFromProvider(
    oldHash: string,
    userId: string,
    providerId: string,
    authenticatedAt: Date,
  ): Promise<{ token: string; csrf: string } | null> {
    return confirmStepUpFromProvider(
      this.resources,
      oldHash,
      userId,
      providerId,
      authenticatedAt,
    );
  }

  disableAccount(
    userId: string,
    by: { actorId: string; reason: string },
  ): Promise<boolean> {
    return disableAccount(this.resources, userId, by);
  }

  enableAccount(
    userId: string,
    by: { actorId: string; reason: string },
  ): Promise<boolean> {
    return enableAccount(this.resources, userId, by);
  }

  closeGrantsOnStatus(
    tx: Queryable,
    userId: string,
    actorId: string,
    active: boolean,
  ): Promise<() => void> {
    return closeGrantsOnStatus(this.resources, tx, userId, actorId, active);
  }

  watchersLeftWithout(
    userId: string,
    keepRoles?: string[],
    via: Queryable = this.resources.db,
  ): Promise<number> {
    return watchersLeftWithout(this.resources, userId, keepRoles, via);
  }

  endSession(idHash: string): Promise<string | undefined> {
    return endSession(this.resources, idHash);
  }

  getSession(
    tok: string | undefined,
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
    return getSession(this.resources, tok, seen);
  }

  sessionStillValid(idHash: string): Promise<boolean> {
    return sessionStillValid(this.resources, idHash);
  }

  revokeSessions(userId: string, via: Queryable = this.resources.db) {
    return revokeSessions(this.resources, userId, via);
  }

  logout(idHash: string, userId: string) {
    return logout(this.resources, idHash, userId);
  }

  mustMayAddMethod(s: SessionInfo) {
    return mustMayAddMethod(this.resources, s);
  }

  noteMethodAdded(s: SessionInfo, method: "webauthn" | "totp") {
    return noteMethodAdded(this.resources, s, method);
  }

  startTotpEnroll(s: SessionInfo, email: string) {
    return startTotpEnroll(this.resources, s, email);
  }

  confirmTotpEnroll(s: SessionInfo, code: string, _ctx: Ctx) {
    return confirmTotpEnroll(this.resources, s, code, _ctx);
  }

  verifyTotp(s: SessionInfo, code: string, purpose: "login" | "stepup") {
    return verifyTotp(this.resources, s, code, purpose);
  }

  promote(idHash: string, aal: number) {
    return promote(this.resources, idHash, aal);
  }

  resetSignIn(
    p: Principal,
    userId: string,
    reason: string,
  ): Promise<{ passkeys: number; appCode: boolean; sessions: number }> {
    return resetSignIn(this.resources, p, userId, reason);
  }

  createApiKey(userId: string, label: string, actorId: string) {
    return createApiKey(this.resources, userId, label, actorId);
  }

  principalFromApiKey(raw: string): Promise<Principal | null> {
    return principalFromApiKey(this.resources, raw);
  }
}
