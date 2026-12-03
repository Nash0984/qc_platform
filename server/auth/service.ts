// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Accounts, passwords, sessions, second factors and API keys: create users (turned off at creation when asked, for the break-glass account), check roles, hold a privileged role an administrator gives by hand until the role of gate HG-14 approves or refuses it (role_grant_requests), keep a turned-off account with a privileged role off until such an approval, sign in with lockout, decide who must use a passkey or security key (everyone but roles in auth.mfa.appCodeRoles), run authenticator app (TOTP) checks for those roles, reset a person's second factors after a lost key (gate HG-13), and issue and read sessions and service keys, including the hourly provider check on sessions from the agency's sign-in (due time, refusal once due, keeping the session when the provider confirms the person).
 * @module auth/service
 * @see DE-6.4, DE-7.4, DE-8.1 and DE-8.2 (docs/TEST_MAP.md); HG-13; HG-14; docs/AUTH_DESIGN.md; NIST SP 800-53 Rev. 5 AC-5, AC-2(7); NIST SP 800-63B-4 sec. 2.2.2; OMB M-22-09
 * @remarks
 * When explicitly configured, solo software-owner role-grant decisions are a single-actor exception recorded in the request row and audit log; they are not independent approval.
 * Data handled: Email, display name, password, TOTP seed, session and API tokens, the reason given for a sign-in reset or a role request decision, and each role request's role set at sending (roles_at_request). Protection: password hashed with PBKDF2-HMAC-SHA-512 (earlier scrypt hashes are replaced at the next sign-in), TOTP seed sealed with AES-256-GCM, session tokens and API keys stored as SHA-256 hashes.
 * Access: none for sign-in; creating users and changing roles is enforced by the caller, and role combinations are refused when duties conflict. Every role must be for the account's kind (person or service), and a service key carries only service roles. The same role sent twice counts once. A privileged role (accountManagement.privilegedRoles) that an administrator adds by hand, at creation or as a role change, waits in role_grant_requests. Deciding one is gate HG-14: its required role (security manager), a fresh second factor (auth.mfa.stepUpMinutes), no user:admin, and someone other than the requester and the person (NIST 800-53 AC-5). Approval is refused when the account's roles differ from roles_at_request, read before and again under the account row lock; when the requester is no longer an active administrator; and for the break-glass account. A role change replaces the account's roles with the set sent; a request keeps that whole set, and approval replaces the roles with it, never leaving fewer than two people to receive security notices or no active holder of HG-14's role. While a role waits the account keeps the roles that apply now, never an empty list; a later role change that drops the role, or turning the account off or on, closes the request. A turned-off account with a privileged role is turned back on only by approving a request sent while it is off, in the same transaction as the decision; enableAccount checks this under the account row lock, and one with no privileged role turns on in one step. An account made with only privileged roles is created turned off until approval. One request waits per account. A hand role change that removes HG-14's role from its last active holder is refused, under a per-agency advisory lock; turning that account off is always allowed and its audit row says lastDecider. Only the break-glass service makes the breakGlass.email account. Approval re-reads the break-glass, identity provider, role kind and sender checks under the account row lock. A role change never leaves fewer than two people to receive security notices. Accounts from the agency's identity provider and the break-glass account keep their own rules. A sign-in reset needs user:reset_sign_in and gate HG-13 (security manager, fresh second factor), and never on one's own account.
 */
import {randomUUID} from 'node:crypto';
import type {Db, Queryable} from '../db/client.js';
import {one, q} from '../db/client.js';
import {type AgencyConfig, roleName, rolesFor, roleSql} from '../config.js';
import type {Audit} from '../audit/chain.js';
import {Policy, type Principal} from '../policy/permissions.js';
import {
  checkPasswordPolicy,
  hashPassword,
  needsRehash,
  open,
  seal,
  sha256,
  token,
  verifyPassword,
} from './crypto.js';
import {checkTotp, newTotp, qrDataUrl} from './totp.js';

/** What a person is told when they must set their own password before anything else. The gate (routes/gate.ts) sends the same words. */
export const PASSWORD_FIRST_MESSAGE =
  'Set your own password first. Then finish signing in.';
const PASSWORD_FIRST = () =>
  new AuthError('password_change_required', PASSWORD_FIRST_MESSAGE, 403);
/** Turns a turned-off account back on. Its inactivity clock starts again, so it is not switched off again at once. */
const TURN_ON_SQL =
  "UPDATE users SET status='active', failed_attempts=0, locked_until=NULL, last_active_at=now(), updated_at=now() WHERE id=$1 AND agency_id=$2 AND status='disabled' RETURNING id";
/** What the person is told when the role request id is not in this agency. */
const NO_GRANT =
  'No role request in this agency has that id. Refresh the list of role requests and try again.';
/** What the person is told when the account id is not in this agency. The admin routes say the same. */
export const NO_USER =
  'No account in this agency has that id. Refresh the account list and try again.';
/** What an administrator is told when a change would leave fewer than two people to receive security notices (NIST 800-53 AC-2(12)(b)). */
export const LAST_WATCHERS =
  'This would leave fewer than two people to receive security notices. Give another person the security manager or security auditor role first.';
/** Why a waiting role request closed without a decision at gate HG-14. Kept on the request and its audit row. */
const CLOSED_BY_ROLE_CHANGE =
  'Closed because a later role change removed this role.';
const CLOSED_BY_TURN_OFF = 'Closed because the account was turned off.';
const CLOSED_BY_TURN_ON = 'Closed because the account was turned back on.';
/** What the decider is told when the account's roles are not the ones the request was sent against (NIST 800-53 AC-2(7)). */
const ROLES_CHANGED =
  "This person's roles changed after the request was sent. Refuse this request, and ask an administrator to send a new one.";
/** What the decider is told when the administrator who sent the request can no longer send one. */
const SENDER_GONE =
  'The administrator who sent this request is no longer an active administrator. Refuse this request, and ask a current administrator to send a new one.';
/** Why a waiting role request closed when the account's roles changed in a way that keeps its role. Kept on the request and its audit row. */
const CLOSED_BY_ROLE_SET =
  "Closed because the person's roles changed after the request was sent.";
/** What an administrator is told when a request for the account already waits. */
const GRANT_WAITING =
  'A privileged role request for this person is already waiting. Wait for the decision, then send the change again.';
/** A role request id is a UUID (randomUUID in requestGrant). */
const GRANT_ID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** What the person is told when someone decided the request first. */
const GRANT_DECIDED =
  'This role request was already decided. Refresh the list of role requests to see where it stands.';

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
  stage: 'pending' | 'enroll' | 'full';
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

export class AuthService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private key: Buffer,
  ) {
    this.policy = new Policy(cfg);
    this.roleDefs = new Map(Object.entries(cfg.roles));
  }
  /** Role definitions by id. A Map, so a role id from a request such as "constructor" never reads Object.prototype. */
  private readonly roleDefs: Map<string, AgencyConfig['roles'][string]>;

  // ---------- accounts ----------
  /** Creates an account and returns its id. createAccount also returns any privileged role request it made. */
  async createUser(a: Parameters<AuthService['createAccount']>[0]) {
    return (await this.createAccount(a)).id;
  }

  /** Creates an account. A privileged role an administrator gives by hand waits in a role request, which the result names (SEC-101(c)). */
  async createAccount(input: {
    email: string;
    name: string;
    password?: string;
    roles: string[];
    kind?: 'human' | 'service';
    office?: string;
    staffRef?: string;
    mustChange?: boolean;
    actorId?: string;
    supervisorId?: string;
    viaIdp?: boolean;
    /** Where the account came from. "scim" and "sign_in" accounts belong to the agency's identity provider: no platform password, roles from provider groups. */
    provisionedBy?: 'admin' | 'sign_in' | 'scim';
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
    // The same role sent twice is one role.
    const a = {...input, roles: [...new Set(input.roles)]};
    const kind = a.kind ?? 'human';
    const fromIdp = a.provisionedBy === 'scim' || a.provisionedBy === 'sign_in';
    if (a.supervisorId) await this.checkSupervisor(a.roles, a.supervisorId);
    const email = a.email.trim().toLowerCase();
    await this.refuseBreakGlassEmail(email, a);
    this.checkNewRoles(a.roles, kind, !!a.viaIdp);
    const hash = await this.newPasswordHash(
      a.password,
      email,
      kind,
      fromIdp,
      a.actorId,
      a.twoPersonControl,
    );
    const id = randomUUID();
    // SEC-101(c): an administrator's hand-made account gets no privileged role until the role of gate HG-14 approves it (NIST 800-53 AC-5).
    const held = this.heldAtCreate(a);
    const applied = a.roles.filter(r => !held.includes(r));
    // With only privileged roles asked for, the account has no role until approval, so it waits turned off and approval turns it on.
    const off = !!a.disabled || (held.length > 0 && applied.length === 0);
    const actorId = a.actorId ?? null;
    const via = a.auditVia ?? a.provisionedBy ?? 'admin';
    const row = this.accountRow(id, email, kind, hash, {...a, disabled: off});
    // The account, its roles, the request for any held role and their audit rows commit together.
    const [notify, request] = await this.db.transaction(async tx => {
      await a.guard?.(tx);
      await tx.query(
        'INSERT INTO users (id, agency_id, email, display_name, kind, password_hash, must_change_password, office, supervisor_id, staff_ref, provisioned_by, given_name, family_name, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',
        row,
      );
      for (const r of applied)
        await tx.query(
          'INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$3)',
          [id, r, actorId],
        );
      const told = [
        await this.audit.appendIn(tx, {
          actorId,
          action: 'user.create',
          resourceType: 'user',
          resourceId: id,
          outcome: 'success',
          detail: {
            roles: applied,
            kind,
            via,
            ...(held.length ? {waiting: held} : {}),
            ...(off ? {status: 'disabled'} : {}),
          },
        }),
      ];
      // The request keeps the full role set asked for, so approval gives exactly that set.
      const g = held.length
        ? await this.requestGrant(tx, id, a.roles, a.actorId!, applied)
        : undefined;
      if (g) told.push(g.notify);
      return [() => told.forEach(f => f()), g?.id] as const;
    });
    notify();
    return request ? {id, roleGrant: {id: request, roles: held}} : {id};
  }

  /**
   * The break-glass account (breakGlass.email) is made only by server/auth/break_glass.ts, which passes twoPersonControl, so no other path makes an account that signs in as it (CWE-863).
   * Refuses with 403 and a user.create deny audit row.
   */
  private async refuseBreakGlassEmail(
    email: string,
    a: {twoPersonControl?: boolean; actorId?: string; provisionedBy?: string},
  ) {
    const bg = this.cfg.breakGlass?.email.toLowerCase();
    if (!bg || email !== bg || a.twoPersonControl) return;
    // A person signing in, or the identity provider, gets no page name they cannot open.
    const fromIdp = a.provisionedBy === 'scim' || a.provisionedBy === 'sign_in';
    await this.audit.append({
      actorId: a.actorId ?? null,
      action: 'user.create',
      resourceType: 'user',
      outcome: 'deny',
      detail: {reason: 'break_glass_account'},
    });
    throw new AuthError(
      'break_glass_account',
      fromIdp
        ? 'This email address is kept for the agency emergency account, so no account can be made for it here. Ask your administrator to use another email address.'
        : 'This is the emergency account address. Set up the emergency account on the Emergency access page, or use another email address.',
      403,
    );
  }

  /** The privileged roles a new account waits for: only on an account an administrator makes by hand, outside the provider and any other two-person control. */
  private heldAtCreate(a: Parameters<AuthService['createAccount']>[0]) {
    const byHand =
      !!a.actorId &&
      (a.provisionedBy ?? 'admin') === 'admin' &&
      !a.viaIdp &&
      !a.twoPersonControl;
    return byHand ? this.newlyPrivileged(a.roles, []) : [];
  }

  /** The users row for a new account, in the column order of createAccount's INSERT. */
  private accountRow(
    id: string,
    email: string,
    kind: 'human' | 'service',
    hash: string | null,
    a: Parameters<AuthService['createAccount']>[0],
  ) {
    return [
      id,
      this.cfg.agencyId,
      email,
      a.name,
      kind,
      hash,
      !!a.mustChange,
      a.office ?? null,
      a.supervisorId ?? null,
      a.staffRef ?? null,
      a.provisionedBy ?? 'admin',
      a.givenName ?? null,
      a.familyName ?? null,
      a.disabled ? 'disabled' : 'active',
    ];
  }

  /** A supervisor may be named only for a QC reviewer, and must be an active QC supervisor in this agency. */
  private async checkSupervisor(roles: string[], supervisorId: string) {
    if (!roles.some(r => rolesFor(this.cfg, 'reviewer').includes(r)))
      throw new AuthError(
        'bad_supervisor',
        'Only a QC reviewer reports to a supervisor',
        400,
      );
    const sup = await one(
      this.db,
      `SELECT 1 AS x FROM users u JOIN user_roles ur ON ur.user_id=u.id AND ur.role_id IN (${roleSql(this.cfg, 'supervisor')}) WHERE u.id=$1 AND u.agency_id=$2 AND u.status='active'`,
      [supervisorId, this.cfg.agencyId],
    );
    if (!sup)
      throw new AuthError(
        'bad_supervisor',
        'Supervisor must be an active QC supervisor in this agency',
        400,
      );
  }

  /** A new account's roles must not conflict, must not be eligibility-system staff roles unless they come from the provider, and must match the account kind. */
  private checkNewRoles(
    roles: string[],
    kind: 'human' | 'service',
    viaIdp: boolean,
  ) {
    if (roles.includes('software_owner'))
      throw new AuthError(
        'owner_operator_only',
        'Software ownership is assigned by the trusted operator setup, never through signup or role provisioning.',
        403,
      );
    const conflict = this.policy.rolesAreCompatible(roles);
    if (conflict) throw new AuthError('role_conflict', conflict, 400);
    if (!viaIdp) this.refuseIeeRoles(roles);
    const wrong = roles.find(r => this.roleDefs.get(r)?.kind !== kind);
    if (wrong) throw this.roleKindError(wrong, kind);
  }

  /** What an administrator is told when a role is for the other kind of account, in the role's display name. */
  private roleKindError(role: string, kind: 'human' | 'service') {
    const name = roleName(this.cfg, role);
    return new AuthError(
      'role_kind',
      kind === 'service'
        ? `${name} is a role for people, and this is a service account. Choose a service role, then save again.`
        : `${name} is a role for service accounts, and this account is for a person. Choose a role for people, then save again.`,
      400,
    );
  }

  /** The stored password hash for a new account: none for service accounts and accounts from the agency's identity provider, otherwise a password that meets the policy. */
  private async newPasswordHash(
    password: string | undefined,
    email: string,
    kind: 'human' | 'service',
    fromIdp: boolean,
    actorId?: string,
    twoPersonControl?: boolean,
  ): Promise<string | null> {
    if (fromIdp && password)
      throw new AuthError(
        'password_not_allowed',
        "Accounts from the agency's identity provider have no password here. Leave the password out.",
        400,
      );
    if (kind !== 'human' || fromIdp) return null;
    const providerConfigured =
      this.cfg.auth.oidc.providers.length +
        this.cfg.auth.saml.providers.length >
      0;
    const breakGlass =
      email === this.cfg.breakGlass?.email.trim().toLowerCase() &&
      twoPersonControl === true;
    const localDemo =
      !providerConfigured &&
      this.cfg.auth.localSignIn === 'demo' &&
      this.cfg.environment !== 'production';
    // An administrator must not create staff accounts that cannot be bound to
    // the configured identity source. Local demo credentials stay test-only.
    if (actorId && !localDemo && !breakGlass) {
      throw new AuthError(
        providerConfigured
          ? 'federated_provisioning_required'
          : 'local_signin_disabled',
        providerConfigured
          ? "Staff accounts and roles come from the agency's identity provider. Use its group mapping or SCIM provisioning."
          : 'This deployment does not allow local staff accounts. Configure agency sign-in first.',
        400,
      );
    }
    if (!password)
      throw new AuthError('password_required', 'A password is required', 400);
    const issues = checkPasswordPolicy(
      password,
      email,
      this.cfg.auth.password.minLength,
      this.cfg.auth.password.denyCommon,
    );
    if (issues.length)
      throw new AuthError('weak_password', issues.join('; '), 400);
    return hashPassword(password, this.cfg.auth.password.pbkdf2Iterations);
  }

  // ---------- privileged role requests (SEC-101(c), NIST 800-53 AC-2 and AC-5) ----------

  /** The privileged roles (accountManagement.privilegedRoles) in `roles` that the account does not hold yet. */
  private newlyPrivileged(roles: string[], current: string[]): string[] {
    const priv = this.cfg.accountManagement.privilegedRoles;
    return roles.filter(r => priv.includes(r) && !current.includes(r));
  }

  /** The account's roles now, read through `via`. */
  private async rolesOf(userId: string, via: Queryable = this.db) {
    return (
      await q<{role_id: string}>(
        via,
        'SELECT role_id FROM user_roles WHERE user_id=$1',
        [userId],
      )
    ).map(r => r.role_id);
  }

  /** The account's roles as role_grant_requests.roles_at_request keeps them: a sorted JSON list, so two sets compare as text. */
  private static roleSet(roles: string[]): string {
    return JSON.stringify([...roles].sort());
  }

  /** Records a request: the full role set the account gets on approval (roles), the account's roles once this change is saved (roles_at_request), and its role_grant.request audit row in the caller's transaction. */
  private async requestGrant(
    tx: Queryable,
    userId: string,
    roles: string[],
    actorId: string,
    rolesAtRequest: string[],
  ) {
    const id = randomUUID();
    await tx.query(
      'INSERT INTO role_grant_requests (id, agency_id, user_id, roles, requested_by, roles_at_request) VALUES ($1,$2,$3,$4,$5,$6)',
      [
        id,
        this.cfg.agencyId,
        userId,
        JSON.stringify(roles),
        actorId,
        AuthService.roleSet(rolesAtRequest),
      ],
    );
    const notify = await this.audit.appendIn(tx, {
      actorId,
      action: 'role_grant.request',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'success',
      detail: {request: id, roles},
    });
    return {id, notify};
  }

  /**
   * Closes, in the caller's transaction, the account's waiting role requests that ask for a role outside `keep` (all of them when `keep` is not given): status refused, the actor as decider when the actor is a person here, the reason, and a role_grant.decide audit row each.
   * So a later role change or a turn-off is never undone by approving an older request.
   */
  private async closeGrants(
    tx: Queryable,
    userId: string,
    actorId: string,
    reason: string,
    keep?: string[],
  ): Promise<(() => void)[]> {
    const open = await q<{id: string; roles: string}>(
      tx,
      "SELECT id, roles FROM role_grant_requests WHERE agency_id=$1 AND user_id=$2 AND status='pending' ORDER BY id FOR UPDATE",
      [this.cfg.agencyId, userId],
    );
    const stale = open
      .map(g => ({id: g.id, roles: JSON.parse(g.roles) as string[]}))
      .filter(g => !keep || g.roles.some(r => !keep.includes(r)));
    if (!stale.length) return [];
    // A scheduled job acts as "system", which is no account, so the decider stays empty.
    const decider =
      (
        await one<{id: string}>(tx, 'SELECT id FROM users WHERE id=$1', [
          actorId,
        ])
      )?.id ?? null;
    const told: (() => void)[] = [];
    for (const g of stale) {
      await tx.query(
        "UPDATE role_grant_requests SET status='refused', decided_by=$3, decided_at=now(), reason=$4 WHERE id=$1 AND agency_id=$2 AND status='pending'",
        [g.id, this.cfg.agencyId, decider, reason],
      );
      told.push(
        await this.audit.appendIn(tx, {
          actorId,
          action: 'role_grant.decide',
          resourceType: 'user',
          resourceId: userId,
          outcome: 'success',
          detail: {request: g.id, decision: 'refuse', reason, roles: g.roles},
        }),
      );
    }
    return told;
  }

  /** Whether giving the account `newRoles` (or turning it off, when not given) would leave fewer than two people to receive security notices (NIST 800-53 AC-2(12)(b)). */
  async leavesTooFewWatchers(
    userId: string,
    newRoles?: string[],
    via: Queryable = this.db,
  ): Promise<boolean> {
    const am = this.cfg.accountManagement;
    const watchRoles = [...am.notifyRoles, ...am.fallbackRoles];
    const isWatcher = !!(await one(
      via,
      'SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id = ANY($2)',
      [userId, watchRoles],
    ));
    if (!isWatcher || newRoles?.some(r => watchRoles.includes(r))) return false;
    return (
      (await this.watchersLeftWithout(userId, undefined, via)) <
      (this.cfg.softwareOwnership.soloApproval ? 1 : 2)
    );
  }

  /** What to ask for before a decision that needs a fresh second factor: an app code too when this person may use one (auth.mfa.appCodeRoles). */
  private async confirmAsk(userId: string, then: string): Promise<string> {
    return (await this.keyOnly(userId))
      ? `Confirm it is you with your passkey or security key, then ${then}.`
      : `Confirm it is you with your passkey, security key or app code, then ${then}.`;
  }

  /** Privileged role requests in this agency that wait for a decision, oldest first, with the names of the person and the requester. */
  async pendingRoleGrants(userId?: string) {
    const rows = await q<{
      id: string;
      userId: string;
      userName: string;
      roles: string;
      requestedBy: string;
      requestedByName: string;
      requestedAt: Date | string;
    }>(
      this.db,
      `SELECT g.id, g.user_id AS "userId", u.display_name AS "userName", g.roles,
         g.requested_by AS "requestedBy", r.display_name AS "requestedByName", g.requested_at AS "requestedAt"
       FROM role_grant_requests g JOIN users u ON u.id=g.user_id JOIN users r ON r.id=g.requested_by
       WHERE g.agency_id=$1 AND g.status='pending' AND ($2::text IS NULL OR g.user_id=$2)
       ORDER BY g.requested_at, g.id`,
      [this.cfg.agencyId, userId ?? null],
    );
    return rows.map(r => ({
      ...r,
      roles: JSON.parse(r.roles) as string[],
      requestedAt: new Date(r.requestedAt).toISOString(),
    }));
  }

  /** The role that decides at a gate (HG-14 by default, role requests), from the settings, as words for the middle of a sentence with "a" or "an": "a security manager". */
  deciderWords(gateId = 'HG-14'): string {
    const n = roleName(this.cfg, this.policy.gate(gateId).requiredRole);
    // Lower-cases a capital that starts an ordinary word ("Security manager"); a name such as "QC director" stays.
    const mid = /^[A-Z][a-z]/.test(n) ? n[0].toLowerCase() + n.slice(1) : n;
    return `${/^[aeiou]/i.test(mid) ? 'an' : 'a'} ${mid}`;
  }

  /** Whether this account is the agency's break-glass account (breakGlass.email), which changes only through server/auth/break_glass.ts. */
  private async isBreakGlass(userId: string, via: Queryable = this.db) {
    const bg = this.cfg.breakGlass?.email.toLowerCase();
    return (
      !!bg &&
      !!(await one(
        via,
        'SELECT 1 AS x FROM users WHERE id=$1 AND agency_id=$2 AND email=$3',
        [userId, this.cfg.agencyId, bg],
      ))
    );
  }

  /** Why a hand turn-on of this account is refused, read through `via` (inside enableAccount's transaction too), or null when it is allowed. */
  private async handEnableRefusal(userId: string, via: Queryable = this.db) {
    const u = await one<{status: string; provisioned_by: string}>(
      via,
      'SELECT status, provisioned_by FROM users WHERE id=$1 AND agency_id=$2',
      [userId, this.cfg.agencyId],
    );
    const held = this.newlyPrivileged(await this.rolesOf(userId, via), []);
    if (u?.status !== 'disabled' || !held.length) return null;
    const names = held.map(r => roleName(this.cfg, r)).join(', ');
    return {
      held,
      error: new AuthError(
        'role_grant_required',
        u.provisioned_by === 'scim' || u.provisioned_by === 'sign_in'
          ? `This account has a privileged role (${names}) from the agency's sign-in system. Ask the identity team to turn it back on there.`
          : `This account has a privileged role (${names}), so ${this.deciderWords()} must approve turning it back on. Choose Change role or grade, keep the role, and send the request.`,
        403,
      ),
    };
  }

  private async denyHandEnable(
    userId: string,
    actorId: string,
    why: {held: string[]},
  ) {
    await this.audit.append({
      actorId,
      action: 'user.enable',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'deny',
      detail: {reason: 'privileged_role', roles: why.held},
    });
  }

  /**
   * Whether this account is the agency's last active holder of gate HG-14's role, so removing that role or turning the account off would leave nobody to decide privileged role requests.
   * Reads through `via`; the account itself counts as a holder whatever its status, so the check also works after the turn-off UPDATE inside the same transaction.
   */
  async isLastDecider(userId: string, via: Queryable = this.db) {
    const role = this.policy.gate('HG-14').requiredRole;
    const holds = await one(
      via,
      'SELECT 1 AS x FROM user_roles WHERE user_id=$1 AND role_id=$2',
      [userId, role],
    );
    if (!holds) return false;
    const others = await one<{n: number}>(
      via,
      `SELECT count(DISTINCT u.id)::int AS n FROM users u JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND u.id<>$2 AND u.status='active' AND u.kind='human' AND ur.role_id=$3`,
      [this.cfg.agencyId, userId, role],
    );
    return (others?.n ?? 0) === 0;
  }

  /** Takes the per-agency transaction lock that every check of who still holds gate HG-14's role runs under (role removal and every turn-off), after the account row lock. */
  async lockDeciders(tx: Queryable) {
    await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
      `last_decider:${this.cfg.agencyId}`,
    ]);
  }

  /** What an administrator is told when a role change would leave nobody to decide privileged role requests (gate HG-14). */
  private lastDeciderError() {
    return new AuthError(
      'last_decider',
      `This would leave the agency with no active ${this.deciderWords().replace(/^an? /, '')} to decide privileged role requests. Add a second one first: an administrator sends a role request for another person, and the current one approves it. Then remove the role.`,
      409,
    );
  }

  /** Writes the deny row for a role change refused because it would leave nobody to decide privileged role requests. */
  private async denyLastDecider(userId: string, actorId: string) {
    await this.audit.append({
      actorId,
      action: 'user.change',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'deny',
      detail: {
        why: 'nobody left to decide privileged role requests',
        gate: 'HG-14',
      },
    });
  }

  /**
   * Refuses, with a role_grant.decide deny row, a person who may not decide role requests: not HG-14's required role, a service, no second factor at sign-in, or a holder of user:admin, since whoever can send a request must not decide one (NIST 800-53 AC-5).
   * A stale second factor passes here; the caller asks for a fresh one after the checks that need no second factor. Returns the gate decision.
   */
  async mustDecideGrants(p: Principal, request?: string, userId?: string) {
    const deny = async (why: string, message: string): Promise<never> => {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'role_grant.decide',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'deny',
        detail: {request, reason: why},
      });
      throw new AuthError('forbidden', message, 403);
    };
    const who = this.deciderWords();
    const gate = this.policy.canDecide(p, 'HG-14');
    if (!gate.allow && !gate.needsStepUp)
      return deny(
        gate.reason,
        `Only ${who} decides role requests. Ask one to decide this request.`,
      );
    if (this.policy.has(p, 'user:admin') && !this.policy.soloOwner(p))
      return deny(
        'holds user:admin',
        `You can send role requests, so you cannot decide them. Ask ${who} who is not an administrator to decide this request.`,
      );
    return gate;
  }

  /**
   * The role of gate HG-14 (security manager) approves or refuses a privileged role request: a person with that role, a fresh second factor (auth.mfa.stepUpMinutes), no user:admin of their own, and neither the requester nor the person, except for an explicitly configured and audited solo software-owner exception.
   * Approval checks the account as it is now: the setRoles checks, the break-glass rule, roles unchanged since the request (roles_at_request, read before and again under the account row lock), and a requester who is still an active administrator.
   * Approve replaces the roles with the set the request holds (never leaving fewer than two security notice receivers or no holder of HG-14's role), through the same write as setRoles, turns a turned-off account back on, and ends the person's sessions. The decision, the role change, the turn-on and their audit rows commit together. Every refusal writes a role_grant.decide deny row.
   */
  async decideRoleGrant(
    p: Principal,
    id: string,
    decision: 'approve' | 'refuse',
    reason: string,
  ): Promise<{status: 'approved' | 'refused'; roles: string[]}> {
    const r = GRANT_ID.test(id)
      ? await one<{
          user_id: string;
          roles: string;
          roles_at_request: string;
          requested_by: string;
          status: string;
        }>(
          this.db,
          'SELECT user_id, roles, roles_at_request, requested_by, status FROM role_grant_requests WHERE id=$1 AND agency_id=$2',
          [id, this.cfg.agencyId],
        )
      : undefined;
    const deny = (why: string) =>
      this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'role_grant.decide',
        resourceType: 'user',
        resourceId: r?.user_id,
        outcome: 'deny',
        detail: {request: id, reason: why},
      });
    const refuse = async (why: string, err: AuthError): Promise<never> => {
      await deny(why);
      throw err;
    };
    const who = this.deciderWords();
    const gate = await this.mustDecideGrants(p, id, r?.user_id);
    if (!GRANT_ID.test(id))
      return refuse(
        'bad id',
        new AuthError(
          'invalid',
          'That is not a role request id. Refresh the list of role requests and try again.',
          400,
        ),
      );
    if (!r)
      return refuse('not_found', new AuthError('not_found', NO_GRANT, 404));
    if (r.requested_by === p.id && !this.policy.soloOwner(p))
      return refuse(
        'own request',
        new AuthError(
          'own_request',
          `You asked for this role, so another person must decide. Ask another person who is ${who} to approve or refuse it.`,
          403,
        ),
      );
    if (r.user_id === p.id && !this.policy.soloOwner(p))
      return refuse(
        'own account',
        new AuthError(
          'self',
          `This role is for your own account, so another person must decide. Ask another person who is ${who} to approve or refuse it.`,
          403,
        ),
      );
    if (gate.needsStepUp)
      return refuse(
        'step-up needed',
        new AuthError(
          'step_up_required',
          await this.confirmAsk(p.id, 'decide again'),
          401,
        ),
      );
    if (r.status !== 'pending')
      return refuse(
        'wrong_state',
        new AuthError('wrong_state', GRANT_DECIDED, 409),
      );
    const roles = JSON.parse(r.roles) as string[];
    const changed = new AuthError('wrong_state', ROLES_CHANGED, 409);
    const sameRoles = async (via: Queryable) =>
      AuthService.roleSet(await this.rolesOf(r.user_id, via)) ===
      r.roles_at_request;
    let notify: () => void;
    let given: string[] = roles;
    try {
      if (decision === 'approve') {
        await this.checkGrant(r.user_id, roles, p.id);
        if (!(await sameRoles(this.db))) throw changed;
        await this.mustStillSend(r.requested_by);
      }
      notify = await this.db.transaction(async tx => {
        // The account row is locked, so a role change or a turn-off and this approval take turns.
        await tx.query(
          'SELECT id FROM users WHERE id=$1 AND agency_id=$2 FOR UPDATE',
          [r.user_id, this.cfg.agencyId],
        );
        // The marker describes an actual self-request approval, not merely
        // that the owner's solo-approval mode is enabled. Independent owner
        // decisions and refusals must retain their ordinary classification.
        const soloOwnerApproval =
          decision === 'approve' &&
          this.policy.soloOwner(p) &&
          r.requested_by === p.id;
        const moved = await tx.query(
          "UPDATE role_grant_requests SET status=$3, decided_by=$4, decided_at=now(), reason=$5, solo_owner_approval=$6 WHERE id=$1 AND agency_id=$2 AND status='pending'",
          [
            id,
            this.cfg.agencyId,
            decision === 'approve' ? 'approved' : 'refused',
            p.id,
            reason,
            soloOwnerApproval,
          ],
        );
        if (moved.affectedRows !== 1)
          throw new AuthError('wrong_state', GRANT_DECIDED, 409);
        const told: (() => void)[] = [];
        if (decision === 'approve') {
          if (!(await sameRoles(tx))) throw changed;
          const off = await this.mustBeOn(r.user_id, tx, true);
          const current = await this.rolesOf(r.user_id, tx);
          // The request holds the full role set asked for, so approval replaces the roles with it, as Change role does.
          const next = roles;
          given = next.filter(x => !current.includes(x));
          const conflict = this.policy.rolesAreCompatible(next);
          if (conflict) throw new AuthError('role_conflict', conflict, 400);
          await this.mustKeepWatchersAndDecider(tx, r.user_id, current, next);
          // The account and the sender may have changed since the first checks; read them again under the lock.
          await this.recheckUnderLock(tx, r.user_id, next);
          await this.mustStillSend(r.requested_by, tx);
          told.push(await this.writeRoles(tx, r.user_id, next, p.id));
          if (off) told.push(await this.turnOnIn(tx, r.user_id, p, reason, id));
          await this.revokeSessions(r.user_id, tx); // role change forces re-authentication
        }
        told.push(
          await this.audit.appendIn(tx, {
            actorId: p.id,
            actorRoles: p.roles,
            action: 'role_grant.decide',
            resourceType: 'user',
            resourceId: r.user_id,
            outcome: 'success',
            detail: {
              request: id,
              decision,
              reason,
              roles,
              gate: 'HG-14',
              ...(soloOwnerApproval
                ? {
                    soloApprovalEnabled: true,
                    ownerException: 'SOFTWARE-OWNER-SOLO',
                  }
                : {}),
            },
          }),
        );
        await this.tellRequester(tx, r.requested_by, r.user_id, p.id, {
          decision,
          roles,
          reason,
        });
        return () => told.forEach(f => f());
      });
    } catch (e) {
      // The refusal row is written after the rollback, so it stays.
      if (e instanceof AuthError) await deny(e.code);
      throw e;
    }
    notify();
    return {
      status: decision === 'approve' ? 'approved' : 'refused',
      roles: decision === 'approve' ? given : roles,
    };
  }

  /**
   * An approval that replaces the roles may remove a role the agency needs kept: it never leaves fewer than two people to receive security notices,
   * and never takes gate HG-14's role from its last active holder. Read in the approval's transaction.
   */
  private async mustKeepWatchersAndDecider(
    tx: Queryable,
    userId: string,
    current: string[],
    next: string[],
  ) {
    if (await this.leavesTooFewWatchers(userId, next, tx))
      throw new AuthError('last_watchers', LAST_WATCHERS, 409);
    const decider = this.policy.gate('HG-14').requiredRole;
    if (current.includes(decider) && !next.includes(decider)) {
      await this.lockDeciders(tx);
      if (await this.isLastDecider(userId, tx)) throw this.lastDeciderError();
    }
  }

  /** Tells the administrator who sent a role request how it was decided, in the decision's transaction. They see it on their next page load (account_notices kind role_request_decided). */
  private async tellRequester(
    tx: Queryable,
    requester: string,
    userId: string,
    deciderId: string,
    d: {decision: 'approve' | 'refuse'; roles: string[]; reason: string},
  ) {
    const name = async (id: string) =>
      (
        await one<{display_name: string}>(
          tx,
          'SELECT display_name FROM users WHERE id=$1',
          [id],
        )
      )?.display_name ?? 'the person';
    const who = await name(deciderId);
    const person = await name(userId);
    const roles = d.roles.map(r => roleName(this.cfg, r)).join(', ');
    const message =
      d.decision === 'approve'
        ? `${who} approved your role request for ${person}. Their roles are now: ${roles}. Reason: ${d.reason}`
        : `${who} refused your role request for ${person} (${roles}). Their roles did not change. Reason: ${d.reason}`;
    await tx.query(
      "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,'role_request_decided',$4)",
      [randomUUID(), this.cfg.agencyId, requester, message],
    );
  }

  /** What the decider is told about a request for the break-glass account, which changes only through its own two-approver flow (CWE-863). */
  private breakGlassGrantError() {
    return new AuthError(
      'break_glass_account',
      'This is the emergency account. Refuse this request; the emergency account changes only on the Emergency access page.',
      403,
    );
  }

  /** The administrator who sent a request must still be an active administrator when it is approved. Reads through `via`, inside the approval's transaction too. */
  private async mustStillSend(requestedBy: string, via: Queryable = this.db) {
    const by = await one<{status: string; kind: 'human' | 'service'}>(
      via,
      'SELECT status, kind FROM users WHERE id=$1 AND agency_id=$2',
      [requestedBy, this.cfg.agencyId],
    );
    const roles = await this.rolesOf(requestedBy, via);
    if (
      by?.status !== 'active' ||
      !this.policy.has(
        {
          id: requestedBy,
          kind: by.kind,
          roles,
          office: null,
          aal: 1,
          mfaAt: null,
        },
        'user:admin',
      )
    )
      throw new AuthError('wrong_state', SENDER_GONE, 409);
  }

  /**
   * The approval's checks on the account that can change between the first read and the write, read again under the account row lock: the break-glass rule, roles from the identity provider, and roles for the account's kind. Writes no audit row; the caller writes the deny row after the rollback.
   */
  private async recheckUnderLock(
    tx: Queryable,
    userId: string,
    next: string[],
  ) {
    if (await this.isBreakGlass(userId, tx)) throw this.breakGlassGrantError();
    const target = await this.accountOf(userId, tx);
    if (!target) throw new AuthError('not_found', NO_USER, 404);
    this.refuseHandRoles(next, target.provisioned_by);
    const wrong = next.find(r => this.roleDefs.get(r)?.kind !== target.kind);
    if (wrong) throw this.roleKindError(wrong, target.kind);
  }

  /** Turns an approved request's account back on inside the approval's transaction, with its user.enable audit row (gate HG-14). Returns the audit notifier. */
  private async turnOnIn(
    tx: Queryable,
    userId: string,
    p: Principal,
    reason: string,
    request: string,
  ) {
    await tx.query(TURN_ON_SQL, [userId, this.cfg.agencyId]);
    return this.audit.appendIn(tx, {
      actorId: p.id,
      actorRoles: p.roles,
      action: 'user.enable',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'success',
      detail: {reason, gate: 'HG-14', request},
    });
  }

  /**
   * Refuses a decision for an account that is not active: turn it back on first. With `allowOff`, a turned-off account passes and the answer is true, because an approval turns it back on.
   * Reads through `via`, inside the decision's transaction.
   */
  private async mustBeOn(
    userId: string,
    via: Queryable = this.db,
    allowOff = false,
  ): Promise<boolean> {
    const u = await one<{status: string}>(
      via,
      'SELECT status FROM users WHERE id=$1 AND agency_id=$2',
      [userId, this.cfg.agencyId],
    );
    if (!u) throw new AuthError('not_found', NO_USER, 404);
    if (allowOff && u.status === 'disabled') return true;
    if (u.status !== 'active')
      throw new AuthError(
        'account_off',
        'This account is not active. Turn it back on, then decide again.',
        409,
      );
    return false;
  }

  /** The account's kind and where its roles come from, in this agency only; undefined when no such account. One query for every role check. */
  private accountOf(userId: string, q: Queryable = this.db) {
    return one<{
      kind: 'human' | 'service';
      provisioned_by: 'admin' | 'sign_in' | 'scim' | 'seed';
    }>(
      q,
      'SELECT kind, provisioned_by FROM users WHERE id=$1 AND agency_id=$2',
      [userId, this.cfg.agencyId],
    );
  }

  /** The checks setRoles makes, for the account's roles plus the requested ones, and the break-glass rule, with a deny audit row where setRoles writes one. */
  private async checkGrant(userId: string, roles: string[], actorId: string) {
    const target = await this.accountOf(userId);
    if (!target) throw new AuthError('not_found', NO_USER, 404);
    // The break-glass account is turned on and given roles only through its own two-approver flow (CWE-863).
    if (await this.isBreakGlass(userId)) throw this.breakGlassGrantError();
    await this.mustBeOn(userId, this.db, true);
    // The request holds the full role set the account gets on approval.
    const next = roles;
    this.refuseHandRoles(next, target.provisioned_by);
    await this.refuseRoleChange(userId, next, actorId, false);
    await this.refuseRoleKind(userId, next, actorId, target.kind);
  }

  async principalOf(
    userId: string,
    aal = 1,
    mfaAt: Date | null = null,
  ): Promise<Principal> {
    const u = await one<{
      id: string;
      kind: 'human' | 'service';
      office: string | null;
      staff_ref: string | null;
      grade: string | null;
      supervisor_id: string | null;
    }>(
      this.db,
      'SELECT id, kind, office, staff_ref, grade, supervisor_id FROM users WHERE id=$1',
      [userId],
    );
    const roles = (
      await q<{role_id: string}>(
        this.db,
        'SELECT role_id FROM user_roles WHERE user_id=$1',
        [userId],
      )
    ).map(r => r.role_id);
    return {
      id: u!.id,
      kind: u!.kind,
      roles,
      office: u!.office,
      staffRef: u!.staff_ref ?? null,
      grade: u!.grade ?? null,
      supervisorId: u!.supervisor_id ?? null,
      aal,
      mfaAt,
    };
  }

  /** IEE staff roles belong to the eligibility system's own sign-in. Nobody here may grant them by hand. */
  private refuseIeeRoles(roles: string[]) {
    const ieeRoles = roles.filter(r => this.roleDefs.get(r)?.staffScoped);
    if (ieeRoles.length)
      throw new AuthError(
        'iee_role_from_idp',
        `These roles come from the eligibility system sign-in: ${ieeRoles.map(r => roleName(this.cfg, r)).join(', ')}. Ask the eligibility system team to put the person in the matching group.`,
        400,
      );
  }
  /**
   * Replaces an account's roles with the set sent, as Change role means. A privileged role an administrator adds waits in role_grant_requests, which keeps the whole set; the rest of the change applies now, and approval replaces the roles with the set.
   * On a turned-off account, sending a set that keeps a privileged role also makes a request, with no role added, whose approval turns the account back on (gate HG-14).
   */
  async setRoles(
    userId: string,
    asked: string[],
    actorId: string,
    viaIdp = false,
  ) {
    // The same role sent twice is one role.
    const roles = [...new Set(asked)];
    if (roles.includes('software_owner'))
      throw new AuthError(
        'owner_operator_only',
        'Software ownership cannot be granted or removed through account role changes. Use trusted operator setup.',
        403,
      );
    const target = await this.accountOf(userId);
    if (!viaIdp) this.refuseHandRoles(roles, target?.provisioned_by);
    await this.refuseRoleChange(userId, roles, actorId, viaIdp);
    if (!target) throw new AuthError('not_found', NO_USER, 404);
    await this.refuseRoleKind(userId, roles, actorId, target.kind);
    // SEC-101(c): a privileged role added by hand waits for the role of gate HG-14; the rest of the change applies now (NIST 800-53 AC-5).
    // The change, closing older requests, any new request and their audit entries commit together, so the account watch never misses a role change (NIST 800-53 AC-2(h)).
    let done: readonly [() => void, boolean, string | undefined, string[]];
    try {
      done = await this.db.transaction(async tx => {
        // The account row is locked, so two role changes at once take turns and both read the roles the other wrote.
        const locked = await one<{status: string}>(
          tx,
          'SELECT status FROM users WHERE id=$1 FOR UPDATE',
          [userId],
        );
        const before = await this.rolesOf(userId, tx);
        // Decide this only after locking the user: a concurrent trusted claim must not be erased by an earlier group-sync read.
        if (before.includes('software_owner')) {
          if (!viaIdp)
            throw new AuthError(
              'owner_operator_only',
              'Software ownership cannot be removed through account role changes. Use trusted operator setup.',
              403,
            );
          roles.push('software_owner');
        }
        const held = viaIdp ? [] : this.newlyPrivileged(roles, before);
        // A turned-off account keeps its privileged roles off until a second person approves turning it back on.
        const turnOn =
          !viaIdp &&
          locked?.status === 'disabled' &&
          this.newlyPrivileged(roles, []).length > 0;
        const asks = held.length
          ? held
          : turnOn
            ? this.newlyPrivileged(roles, [])
            : [];
        const rest = roles.filter(r => !held.includes(r));
        // With only privileged roles asked for, the account keeps its roles while they wait, never an empty list; approval then replaces them with the set asked for.
        const applied = rest.length || !held.length ? rest : before;
        // A request that only turns the account back on changes no role now.
        const changes =
          (!held.length && !turnOn) ||
          applied.length !== before.length ||
          applied.some(r => !before.includes(r));
        if (changes && (await this.leavesTooFewWatchers(userId, applied, tx)))
          throw new AuthError('last_watchers', LAST_WATCHERS, 409);
        // A hand change never takes the role of gate HG-14 from its last active holder, or nobody could approve a privileged role again.
        const decider = this.policy.gate('HG-14').requiredRole;
        if (
          !viaIdp &&
          changes &&
          before.includes(decider) &&
          !applied.includes(decider)
        ) {
          // Two removals at once take turns on a per-agency lock, so they cannot each see the other as the holder left.
          await this.lockDeciders(tx);
          if (await this.isLastDecider(userId, tx))
            throw this.lastDeciderError();
        }
        const told = viaIdp
          ? []
          : await this.closeGrants(
              tx,
              userId,
              actorId,
              CLOSED_BY_ROLE_CHANGE,
              roles,
            );
        // A request that still waits was sent against the roles before this change, so it closes too.
        if (!viaIdp && changes)
          told.push(
            ...(await this.closeGrants(
              tx,
              userId,
              actorId,
              CLOSED_BY_ROLE_SET,
            )),
          );
        // One request waits per account (index role_grant_requests_one_waiting).
        if (
          asks.length &&
          (await one(
            tx,
            "SELECT 1 AS x FROM role_grant_requests WHERE agency_id=$1 AND user_id=$2 AND status='pending'",
            [this.cfg.agencyId, userId],
          ))
        )
          throw new AuthError('exists', GRANT_WAITING, 409);
        if (changes)
          told.push(await this.writeRoles(tx, userId, applied, actorId));
        // The request keeps the whole set asked for, so approval gives the person exactly the roles the administrator chose.
        const g = asks.length
          ? await this.requestGrant(
              tx,
              userId,
              roles,
              actorId,
              changes ? applied : before,
            )
          : undefined;
        if (g) told.push(g.notify);
        if (changes) await this.revokeSessions(userId, tx); // role change forces re-authentication
        return [() => told.forEach(f => f()), changes, g?.id, asks] as const;
      });
    } catch (e) {
      if (e instanceof AuthError && e.code === 'last_watchers')
        await this.audit.append({
          actorId,
          action: 'user.change',
          resourceType: 'user',
          resourceId: userId,
          outcome: 'deny',
          detail: {why: 'too few left to receive security notices'},
        });
      if (e instanceof AuthError && e.code === 'last_decider')
        await this.denyLastDecider(userId, actorId);
      // Two requests for one account sent at the same moment: the unique index lets one through.
      if ((e as {code?: string}).code === '23505')
        throw new AuthError('exists', GRANT_WAITING, 409);
      throw e;
    }
    const [notify, , request, held] = done;
    notify();
    return request ? {roleGrant: {id: request, roles: held}} : {};
  }

  /** Roles an administrator may not set by hand: IEE staff roles, and any role on an account whose roles come from the agency's sign-in. */
  private refuseHandRoles(
    roles: string[],
    provisionedBy: 'admin' | 'sign_in' | 'scim' | 'seed' | undefined,
  ) {
    this.refuseIeeRoles(roles);
    if (provisionedBy === 'scim' || provisionedBy === 'sign_in')
      throw new AuthError(
        'role_from_idp',
        "This person's roles come from their groups in the agency's sign-in system. Ask the identity team to change the groups.",
        400,
      );
  }

  /** Refuses, with a deny audit row, roles whose duties conflict and a hand-made change to one's own roles. */
  private async refuseRoleChange(
    userId: string,
    roles: string[],
    actorId: string,
    viaIdp: boolean,
  ) {
    const deny = (reason: string) =>
      this.audit.append({
        actorId,
        action: 'user.roles',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'deny',
        detail: {reason},
      });
    const conflict = this.policy.rolesAreCompatible(roles);
    if (conflict) {
      await deny(conflict);
      throw new AuthError('role_conflict', conflict, 400);
    }
    // Nobody changes their own roles by hand, the same rule as setGrade (server/domain/staff.ts).
    if (!viaIdp && userId === actorId) {
      await deny('self_grant');
      throw new AuthError(
        'self_role_change',
        'Another administrator must change your roles. Ask one to make the change.',
        403,
      );
    }
  }

  /** Each role must be for the account's kind, as createUser checks, so a service key never carries a person's case access (CWE-266). */
  private async refuseRoleKind(
    userId: string,
    roles: string[],
    actorId: string,
    kind: 'human' | 'service',
  ) {
    const wrong = roles.find(r => this.roleDefs.get(r)?.kind !== kind);
    if (!wrong) return;
    await this.audit.append({
      actorId,
      action: 'user.roles',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'deny',
      detail: {reason: 'role_kind', role: wrong, kind},
    });
    throw this.roleKindError(wrong, kind);
  }

  /** Replaces the account's roles and writes the audit entry in the same transaction. Returns the audit notifier. */
  private async writeRoles(
    tx: Queryable,
    userId: string,
    roles: string[],
    actorId: string,
  ) {
    const before = (
      await q<{role_id: string}>(
        tx,
        'SELECT role_id FROM user_roles WHERE user_id=$1',
        [userId],
      )
    ).map(r => r.role_id);
    await tx.query('DELETE FROM user_roles WHERE user_id=$1', [userId]);
    for (const r of roles)
      await tx.query(
        'INSERT INTO user_roles (user_id, role_id, granted_by) VALUES ($1,$2,$3)',
        [userId, r, actorId],
      );
    return this.audit.appendIn(tx, {
      actorId,
      action: 'user.roles',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'success',
      // Added and removed roles let the security role see a change in need-to-know (NIST 800-53 AC-2(h)(3)).
      detail: {
        roles,
        added: roles.filter(r => !before.includes(r)),
        removed: before.filter(r => !roles.includes(r)),
      },
    });
  }

  /** Unread notices about the person's own account, newest first (NIST SP 800-63C-4 sec. 3.8). */
  async accountNotices(userId: string) {
    return q<{
      id: string;
      kind:
        | 'identity_linked'
        | 'identity_removed'
        | 'account_disabled'
        | 'account_enabled'
        | 'inactivity_warning'
        | 'sign_in_reset'
        | 'role_request_decided'
        | 'sign_in_method_added';
      message: string;
      createdAt: Date;
    }>(
      this.db,
      'SELECT id, kind, message, created_at AS "createdAt" FROM account_notices WHERE agency_id=$1 AND user_id=$2 AND read_at IS NULL ORDER BY created_at DESC LIMIT 20',
      [this.cfg.agencyId, userId],
    );
  }
  /** Marks one of the person's own notices as read. Nobody can mark another person's. */
  async markNoticeRead(userId: string, id: string) {
    await this.db.query(
      'UPDATE account_notices SET read_at=now() WHERE id=$1 AND user_id=$2 AND agency_id=$3 AND read_at IS NULL',
      [id, userId, this.cfg.agencyId],
    );
  }

  /** Why a platform-held password may not be used for this email, or null when it may. Decided from configuration alone, so the answer says nothing about which accounts exist. */
  localSignInRefusal(email: string): string | null {
    const mode = this.cfg.auth.localSignIn;
    if (mode === 'demo') return null;
    const bg = this.cfg.breakGlass?.email.toLowerCase();
    if (mode === 'break_glass_only' && bg && email === bg) return null;
    return mode === 'off'
      ? 'Sign in with your agency account. Password sign-in is turned off.'
      : 'Sign in with your agency account. Password sign-in here is only for the break-glass administrator.';
  }

  /** Counts one failed attempt in a single statement, so parallel guesses cannot read the same count. Returns the lock end when this attempt reached the limit. */
  private async recordFailedAttempt(userId: string): Promise<Date | null> {
    const {maxFailures, lockMinutes} = this.cfg.auth.lockout;
    const until = new Date(Date.now() + lockMinutes * 60_000);
    const row = await one<{locked_until: string | null; reached: boolean}>(
      this.db,
      `UPDATE users SET
         failed_attempts = CASE WHEN failed_attempts+1 >= $2 THEN 0 ELSE failed_attempts+1 END,
         locked_until = CASE WHEN failed_attempts+1 >= $2 THEN $3 ELSE locked_until END
       WHERE id=$1
       RETURNING locked_until, (failed_attempts = 0) AS reached`,
      [userId, maxFailures, until],
    );
    return row?.reached && row.locked_until ? new Date(row.locked_until) : null;
  }

  /** Records a refused attempt on a locked account and throws. */
  private async denyLocked(userId: string, action: string): Promise<never> {
    await this.audit.append({
      actorId: userId,
      action,
      outcome: 'deny',
      detail: {why: 'locked'},
    });
    throw new AuthError(
      'locked',
      'Account is temporarily locked. Try again later.',
      423,
    );
  }

  /** Records a replayed authenticator code and throws. */
  private async denyReplay(
    userId: string,
    purpose: 'login' | 'stepup',
  ): Promise<never> {
    await this.audit.append({
      actorId: userId,
      action: `auth.mfa.${purpose}`,
      outcome: 'failure',
      detail: {why: 'replay'},
    });
    throw new AuthError(
      'code_reused',
      'That code was already used. Wait for the next one.',
      401,
    );
  }

  /** Refuses a second-factor check while the account is locked, so a session opened before the lock cannot keep guessing. */
  private async refuseIfLocked(userId: string, action: string): Promise<void> {
    const row = await one<{locked_until: string | null}>(
      this.db,
      'SELECT locked_until FROM users WHERE id=$1',
      [userId],
    );
    if (row?.locked_until && new Date(row.locked_until).getTime() > Date.now())
      await this.denyLocked(userId, action);
  }

  /** Clears the failed-attempt count after a right second factor, in one statement that does nothing while a lock is active. Returns false when a lock began after the early check. */
  private async clearFailedAttempts(userId: string): Promise<boolean> {
    const row = await one<{id: string}>(
      this.db,
      `UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1
         AND (locked_until IS NULL OR locked_until <= $2) RETURNING id`,
      [userId, new Date(Date.now())],
    );
    return !!row;
  }

  // ---------- login ----------
  async login(emailRaw: string, password: string, ctx: Ctx) {
    const email = emailRaw.trim().toLowerCase();
    const why = this.localSignInRefusal(email);
    if (why && !this.cfg.softwareOwnership.localSignIn) {
      await this.audit.append({
        action: 'auth.login',
        outcome: 'deny',
        detail: {email, why: `localSignIn ${this.cfg.auth.localSignIn}`},
      });
      throw new AuthError('local_signin_off', why, 403);
    }
    const u = await one<{
      id: string;
      agency_id: string;
      email: string;
      display_name: string;
      kind: 'human' | 'service';
      password_hash: string | null;
      status: 'active' | 'disabled' | 'pending';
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
      provisioned_by: 'admin' | 'sign_in' | 'scim' | 'seed';
      scim_external_id: string | null;
      last_active_at: Date | null;
      updated_at: Date;
      created_at: Date;
    }>(this.db, 'SELECT * FROM users WHERE agency_id=$1 AND email=$2', [
      this.cfg.agencyId,
      email,
    ]);
    const lockedUntil = u?.locked_until ? new Date(u.locked_until) : null;
    const ok = await verifyPassword(
      password,
      u?.kind === 'human' ? u.password_hash : null,
      this.cfg.auth.password.pbkdf2Iterations,
    );
    const generic = new AuthError(
      'invalid_credentials',
      'Email or password is incorrect',
      401,
    );
    if (why && (!u || !(await this.rolesOf(u.id)).includes('software_owner'))) {
      await this.audit.append({
        action: 'auth.login',
        outcome: 'deny',
        detail: {why: 'local sign-in reserved for software owner'},
      });
      throw generic;
    }
    if (!u || u.status !== 'active') {
      await this.audit.append({
        action: 'auth.login',
        outcome: 'failure',
        detail: {email, why: 'unknown or inactive'},
      });
      throw generic;
    }
    if (lockedUntil && lockedUntil.getTime() > Date.now()) {
      await this.audit.append({
        actorId: u.id,
        action: 'auth.login',
        outcome: 'deny',
        detail: {why: 'locked'},
      });
      throw new AuthError(
        'locked',
        'Account is temporarily locked. Try again later.',
        423,
      );
    }
    if (!ok) {
      const lock = await this.recordFailedAttempt(u.id);
      await this.audit.append({
        actorId: u.id,
        action: 'auth.login',
        outcome: 'failure',
        detail: {why: 'bad password', locked: !!lock},
      });
      throw generic;
    }
    // A person with an authenticator app keeps the count until the app code is right, so password sign-in cannot reset the guesses against the code.
    await this.db.query(
      `UPDATE users SET failed_attempts=0, locked_until=NULL WHERE id=$1
         AND NOT EXISTS (SELECT 1 FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL)`,
      [u.id],
    );
    // Replace an earlier scheme (scrypt) or a lower iteration count while the password is in hand.
    const iterations = this.cfg.auth.password.pbkdf2Iterations;
    if (needsRehash(u.password_hash!, iterations)) {
      await this.db.query('UPDATE users SET password_hash=$2 WHERE id=$1', [
        u.id,
        await hashPassword(password, iterations),
      ]);
      await this.audit.append({
        actorId: u.id,
        action: 'auth.password.rehash',
        outcome: 'success',
        detail: {scheme: 'pbkdf2-sha512', iterations},
      });
    }
    const hasMfa = await this.hasMfa(u.id);
    const stage: 'pending' | 'enroll' = hasMfa ? 'pending' : 'enroll';
    const s = await this.newSession(u.id, stage, ctx);
    await this.audit.append({
      actorId: u.id,
      action: 'auth.password',
      outcome: 'success',
      detail: {next: stage},
    });
    return {
      ...s,
      stage,
      keyOnly: await this.keyOnly(u.id),
      mustChangePassword: !!u.must_change_password,
    };
  }

  /**
   * The person sets their own password. Needed before anything else after signing in with a password an administrator set (must_change_password),
   * and open to any fully signed-in person with a platform password. The current password is checked and counts toward the lockout; the new one
   * meets auth.password, differs from the current one, and is hashed with hashPassword. The flag clears, the person's other sessions end, and
   * auth.password.change is audited (NIST SP 800-63B-4 sec. 3.1.1.2).
   */
  async changePassword(
    s: SessionInfo,
    current: string,
    next: string,
  ): Promise<{stage: SessionInfo['stage']}> {
    const u = await one<{
      email: string;
      kind: 'human' | 'service';
      password_hash: string | null;
      must_change_password: boolean;
    }>(
      this.db,
      'SELECT email, kind, password_hash, must_change_password FROM users WHERE id=$1 AND agency_id=$2',
      [s.userId, this.cfg.agencyId],
    );
    if (u?.kind !== 'human' || !u.password_hash)
      throw new AuthError(
        'no_password',
        "Your account has no password here. You sign in through your agency's sign-in.",
        400,
      );
    if (!u.must_change_password && s.stage !== 'full')
      throw new AuthError(
        'mfa_required',
        'Finish your second sign-in step first',
        403,
      );
    // A locked account stops guessing here as at sign-in; a voluntary change from a full session needs a recent second step, so a stolen session cannot set a new password (NIST SP 800-63B-4 sec. 4.1).
    await this.refuseIfLocked(s.userId, 'auth.password.change');
    if (!u.must_change_password) this.mustMayAddMethod(s);
    const iterations = this.cfg.auth.password.pbkdf2Iterations;
    if (!(await verifyPassword(current, u.password_hash, iterations))) {
      const lock = await this.recordFailedAttempt(s.userId);
      await this.audit.append({
        actorId: s.userId,
        action: 'auth.password.change',
        outcome: 'failure',
        detail: {why: 'current password wrong', locked: !!lock},
      });
      throw new AuthError(
        'bad_password',
        'Your current password is not right. Enter the password you signed in with.',
        401,
      );
    }
    const issues = checkPasswordPolicy(
      next,
      u.email,
      this.cfg.auth.password.minLength,
      this.cfg.auth.password.denyCommon,
    );
    if (next === current)
      issues.push('Choose a password that is different from your current one');
    if (issues.length) {
      await this.audit.append({
        actorId: s.userId,
        action: 'auth.password.change',
        outcome: 'deny',
        detail: {why: 'weak password', rules: issues.length},
      });
      throw new AuthError('weak_password', `${issues.join('. ')}.`, 400);
    }
    const hash = await hashPassword(next, iterations);
    const notify = await this.db.transaction(async tx => {
      await tx.query(
        'UPDATE users SET password_hash=$2, must_change_password=false, failed_attempts=0, locked_until=NULL, updated_at=now() WHERE id=$1',
        [s.userId, hash],
      );
      // Other sessions end; this one goes on to its second sign-in step (NIST SP 800-63B-4 sec. 4.2).
      await tx.query(
        'UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND id_hash<>$2 AND revoked_at IS NULL',
        [s.userId, s.idHash],
      );
      return this.audit.appendIn(tx, {
        actorId: s.userId,
        action: 'auth.password.change',
        outcome: 'success',
        detail: {firstSignIn: u.must_change_password, scheme: 'pbkdf2-sha512'},
      });
    });
    notify();
    return {stage: s.stage};
  }

  /**
   * True when this person's second factor must be phishing resistant: a passkey or security key (NIST SP 800-63B-4 sec. 2.2.2; OMB M-22-09).
   * That is everyone, unless every role the person holds is in auth.mfa.appCodeRoles. A person with no role, or with one role not listed, needs a key. The break-glass administrator always does.
   */
  async keyOnly(userId: string): Promise<boolean> {
    const u = await one<{email: string}>(
      this.db,
      'SELECT email FROM users WHERE id=$1',
      [userId],
    );
    const bg = this.cfg.breakGlass?.email.toLowerCase();
    if (bg && u?.email?.toLowerCase() === bg) return true;
    const allowed = this.cfg.auth.mfa.appCodeRoles;
    if (!allowed.length) return true;
    const roles = (
      await q<{role_id: string}>(
        this.db,
        'SELECT role_id FROM user_roles WHERE user_id=$1',
        [userId],
      )
    ).map(r => r.role_id);
    return (
      roles.includes('software_owner') ||
      !(roles.length && roles.every(r => allowed.includes(r)))
    );
  }
  private async refuseIfKeyOnly(userId: string, what: string) {
    if (!(await this.keyOnly(userId))) return;
    await this.audit.append({
      actorId: userId,
      action: 'auth.mfa',
      outcome: 'deny',
      detail: {why: `${what} not allowed; passkey or security key required`},
    });
    throw new AuthError(
      'phishing_resistant_required',
      'This account must use a passkey or security key. If you lost yours, ask your security manager to reset your sign-in.',
      403,
    );
  }

  /** Whether the person already has a second factor they are allowed to use. For key-only accounts only a passkey or security key counts. */
  async hasMfa(userId: string) {
    if (await this.keyOnly(userId))
      return !!(await one<{x: number}>(
        this.db,
        'SELECT 1 AS x FROM webauthn_credentials WHERE user_id=$1 LIMIT 1',
        [userId],
      ));
    const t = await one<{x: number}>(
      this.db,
      'SELECT 1 AS x FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL',
      [userId],
    );
    const w = await one<{x: number}>(
      this.db,
      'SELECT 1 AS x FROM webauthn_credentials WHERE user_id=$1 LIMIT 1',
      [userId],
    );
    return !!(t || w);
  }

  async newSession(
    userId: string,
    stage: 'pending' | 'enroll' | 'full',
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
      Date.now() + this.cfg.auth.session.absoluteHours * 3600_000,
    );
    await this.db.query(
      'INSERT INTO sessions (id_hash, user_id, absolute_expires, stage, aal, csrf, ip, ua, mfa_at, idp_provider, idp_checked_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
      [
        sha256(tok),
        userId,
        abs,
        stage,
        aal,
        csrf,
        ctx.ip ?? null,
        (ctx.ua ?? '').slice(0, 200),
        stage === 'full' && secondFactorDone
          ? (factorVerifiedAt ?? new Date())
          : null,
        idpProvider ?? null,
        idpProvider ? new Date() : null,
      ],
    );
    return {token: tok, csrf};
  }

  /**
   * The provider has just confirmed the person behind a session that was already fully signed in (DE-7.4).
   * The session keeps its second factor, assurance level, 8-hour end time and CSRF token. Its session token is replaced,
   * as OWASP's Session Management Cheat Sheet asks after any re-authentication, and the old token stops working. The CSRF token stays,
   * so other open tabs, which share the new cookie, keep working without a reload.
   * Returns null when the session is gone, ended, past its end time, from another provider, for another person or not fully signed in.
   */
  async confirmFromProvider(
    oldHash: string,
    userId: string,
    providerId: string,
  ): Promise<{token: string; csrf: string} | null> {
    const tok = token(32);
    const r = await one<{csrf: string}>(
      this.db,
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
        this.cfg.auth.session.idleMinutes,
      ],
    );
    return r ? {token: tok, csrf: r.csrf} : null;
  }

  /** Rotates a same-provider session after the provider proves a fresh, trusted second-factor event. */
  async confirmStepUpFromProvider(
    oldHash: string,
    userId: string,
    providerId: string,
    authenticatedAt: Date,
  ): Promise<{token: string; csrf: string} | null> {
    const tok = token(32);
    const r = await one<{csrf: string}>(
      this.db,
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
        this.cfg.auth.session.idleMinutes,
      ],
    );
    return r ? {token: tok, csrf: r.csrf} : null;
  }

  /**
   * Switches an account off (NIST 800-53 AC-2(3)): every session ends, the provider link stays so the account can be switched back on,
   * and the audit entry says who and why. The security role hears of it from the account watch (AC-2(h)).
   */
  async disableAccount(
    userId: string,
    by: {actorId: string; reason: string},
  ): Promise<boolean> {
    // Turning an account off is never refused (NIST 800-53 AC-2(3), AC-2(h)), even for the last active holder of gate HG-14's role.
    // The audit row then says lastDecider, and the account watch tells the security role; npm run admin:create -- --security-manager makes a new one.
    let last = false;
    const done = await this.changeStatus(
      userId,
      by,
      'user.disable',
      "UPDATE users SET status='disabled', updated_at=now() WHERE id=$1 AND agency_id=$2 AND status<>'disabled' RETURNING id",
      // A service account's keys stop working with it, and its waiting role requests close (SEC-101(c)).
      async tx => {
        await tx.query(
          'UPDATE api_keys SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
          [userId],
        );
        return this.closeGrants(tx, userId, by.actorId, CLOSED_BY_TURN_OFF);
      },
      // After the row lock, the per-agency lock: two turn-offs at once both see the holder count and both write the marker.
      async tx => {
        await this.lockDeciders(tx);
        last = await this.isLastDecider(userId, tx);
      },
      () => (last ? {lastDecider: true} : {}),
    );
    if (done) await this.revokeSessions(userId);
    return done;
  }

  /** Switches an account back on. Its inactivity clock starts again, so it is not switched off again at once. */
  async enableAccount(
    userId: string,
    by: {actorId: string; reason: string},
  ): Promise<boolean> {
    // A turned-off account with a privileged role comes back on only through a role request that gate HG-14 approves (NIST 800-53 AC-5, AC-2(7)).
    // Checked under the account row lock, so a role given in between is seen.
    let refused: {held: string[]; error: AuthError} | null = null;
    try {
      // A waiting request was sent while the account was off, so it closes (SEC-101(c)).
      return await this.changeStatus(
        userId,
        by,
        'user.enable',
        TURN_ON_SQL,
        tx => this.closeGrants(tx, userId, by.actorId, CLOSED_BY_TURN_ON),
        async tx => {
          refused = await this.handEnableRefusal(userId, tx);
          if (refused) throw refused.error;
        },
      );
    } catch (e) {
      // The deny row is written after the rollback, so it stays.
      const why = refused as {held: string[]; error: AuthError} | null;
      if (why && e === why.error)
        await this.denyHandEnable(userId, by.actorId, why);
      throw e;
    }
  }

  /** Closes the account's waiting role requests when its agency's identity provider turns it off or on (server/auth/provisioning.ts), in the caller's transaction. */
  async closeGrantsOnStatus(
    tx: Queryable,
    userId: string,
    actorId: string,
    active: boolean,
  ): Promise<() => void> {
    const told = await this.closeGrants(
      tx,
      userId,
      actorId,
      active ? CLOSED_BY_TURN_ON : CLOSED_BY_TURN_OFF,
    );
    return () => told.forEach(f => f());
  }

  /** Runs one account status change and its audit entry in one transaction (NIST 800-53 AC-2(h)). Returns false when the account was already in that state. */
  private async changeStatus(
    userId: string,
    by: {actorId: string; reason: string},
    action: 'user.disable' | 'user.enable',
    sql: string,
    alsoIn?: (tx: Queryable) => Promise<(() => void)[]>,
    first?: (tx: Queryable) => Promise<void>,
    more?: () => Record<string, unknown>,
  ): Promise<boolean> {
    const notify = await this.db.transaction(async tx => {
      // `first` runs under the account row lock, before the change.
      if (first) {
        await tx.query(
          'SELECT id FROM users WHERE id=$1 AND agency_id=$2 FOR UPDATE',
          [userId, this.cfg.agencyId],
        );
        await first(tx);
      }
      const hit = await one<{id: string}>(tx, sql, [userId, this.cfg.agencyId]);
      if (!hit) return null;
      const also = (await alsoIn?.(tx)) ?? [];
      const own = await this.audit.appendIn(tx, {
        actorId: by.actorId,
        action,
        resourceType: 'user',
        resourceId: userId,
        outcome: 'success',
        detail: {reason: by.reason, ...more?.()},
      });
      return () => [own, ...also].forEach(f => f());
    });
    if (!notify) return false;
    notify();
    return true;
  }

  /**
   * Who would still receive security notices if this person lost their account or their notice roles: at least two people must remain,
   * so a notice about either of them still reaches someone (NIST 800-53 AC-2(12)(b), AC-2(h)). Returns the count left.
   */
  async watchersLeftWithout(
    userId: string,
    keepRoles?: string[],
    via: Queryable = this.db,
  ): Promise<number> {
    const am = this.cfg.accountManagement;
    const roles = [...am.notifyRoles, ...am.fallbackRoles];
    const rows = await q<{id: string}>(
      via,
      `SELECT DISTINCT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id
        WHERE u.agency_id=$1 AND u.status='active' AND u.kind='human' AND ur.role_id = ANY($2)`,
      [this.cfg.agencyId, roles],
    );
    const left = rows.filter(r => r.id !== userId).length;
    return keepRoles && keepRoles.some(r => roles.includes(r))
      ? left + 1
      : left;
  }

  /** Ends one session by its stored hash (used when a provider round trip for it fails or returns another person). */
  async endSession(idHash: string): Promise<string | undefined> {
    const r = await one<{user_id: string}>(
      this.db,
      'UPDATE sessions SET revoked_at=now() WHERE id_hash=$1 AND revoked_at IS NULL RETURNING user_id',
      [idHash],
    );
    return r?.user_id;
  }

  async getSession(tok: string | undefined): Promise<
    | (SessionInfo & {
        principal: Principal;
        user: {
          id: string;
          email: string;
          display_name: string;
          office: string | null;
          status: 'active' | 'disabled' | 'pending';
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
      stage: 'pending' | 'enroll' | 'full';
      aal: number;
      mfa_at: Date | null;
      csrf: string;
      ip: string | null;
      ua: string | null;
      revoked_at: Date | null;
      idp_provider: string | null;
      idp_checked_at: Date | null;
    }>(
      this.db,
      'SELECT * FROM sessions WHERE id_hash=$1 AND revoked_at IS NULL',
      [sha256(tok)],
    );
    if (!s) return null;
    const now = Date.now();
    const idle = this.cfg.auth.session.idleMinutes * 60_000;
    const recheckDueAt = s.idp_checked_at
      ? new Date(
          new Date(s.idp_checked_at).getTime() +
            this.cfg.auth.session.idpRecheckMinutes * 60_000,
        )
      : null;
    const recheckDue = !!recheckDueAt && recheckDueAt.getTime() <= now;
    if (
      new Date(s.absolute_expires).getTime() < now ||
      new Date(s.last_seen).getTime() + idle < now
    ) {
      await this.db.query(
        'UPDATE sessions SET revoked_at=now() WHERE id_hash=$1',
        [s.id_hash],
      );
      return null;
    }
    // A provider removed from the agency's configuration can never confirm the person again, so its sessions end.
    if (recheckDue && !this.providerConfigured(s.idp_provider)) {
      await this.endSession(s.id_hash);
      await this.audit.append({
        actorId: s.user_id,
        action: 'auth.recheck',
        outcome: 'failure',
        detail: {provider: s.idp_provider, reason: 'provider_removed'},
      });
      return null;
    }
    // A session waiting for its provider is not in use, so a refused request does not reset the idle clock.
    if (!recheckDue) {
      await this.db.query(
        'UPDATE sessions SET last_seen=now() WHERE id_hash=$1',
        [s.id_hash],
      );
      // Signed-in use keeps the account active (AC-2(3)(d)). Kept to the hour, so most requests write nothing.
      if (s.stage === 'full') {
        const r = await this.db.query(
          "UPDATE users SET last_active_at=now() WHERE id=$1 AND (last_active_at IS NULL OR last_active_at < now() - interval '1 hour')",
          [s.user_id],
        );
        // Signing in answers an inactivity warning, so it is not shown afterwards.
        if (r.affectedRows)
          await this.db.query(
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
      status: 'active' | 'disabled' | 'pending';
      must_change_password: boolean;
    }>(
      this.db,
      'SELECT id, email, display_name, office, status, must_change_password FROM users WHERE id=$1 AND agency_id=$2',
      [s.user_id, this.cfg.agencyId],
    );
    if (!user || user.status !== 'active') return null;
    const mfaAt = s.mfa_at ? new Date(s.mfa_at) : null;
    const principal = await this.principalOf(
      s.user_id,
      s.stage === 'full' ? s.aal : 1,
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
  async sessionStillValid(idHash: string): Promise<boolean> {
    const s = await one<{idp_checked_at: Date | null}>(
      this.db,
      `SELECT s.idp_checked_at FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id_hash=$1 AND s.revoked_at IS NULL AND s.stage='full' AND s.absolute_expires > now()
          AND s.last_seen > now() - make_interval(mins => $2) AND u.status='active'
          AND u.agency_id=$3`,
      [idHash, this.cfg.auth.session.idleMinutes, this.cfg.agencyId],
    );
    if (!s) return false;
    return (
      !s.idp_checked_at ||
      new Date(s.idp_checked_at).getTime() +
        this.cfg.auth.session.idpRecheckMinutes * 60_000 >
        Date.now()
    );
  }

  private providerConfigured(id: string | null): boolean {
    return (
      this.cfg.auth.oidc.providers.some(p => p.id === id) ||
      this.cfg.auth.saml.providers.some(p => p.id === id)
    );
  }

  /** Ends every open session of the account; pass the caller's transaction to end them in the same commit as the change that needs it. */
  async revokeSessions(userId: string, via: Queryable = this.db) {
    await via.query(
      'UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
      [userId],
    );
  }
  async logout(idHash: string, userId: string) {
    await this.db.query(
      'UPDATE sessions SET revoked_at=now() WHERE id_hash=$1',
      [idHash],
    );
    await this.audit.append({
      actorId: userId,
      action: 'auth.logout',
      outcome: 'success',
    });
  }

  // ---------- TOTP ----------
  /**
   * Adding a sign-in method: never from a session still waiting for its second sign-in step, and from a fully signed-in session only with a
   * second sign-in step within auth.mfa.stepUpMinutes, so a stolen session cannot add its own method (SEC-107; NIST SP 800-63B-4 sec. 4.1).
   */
  mustMayAddMethod(s: SessionInfo) {
    if (s.stage === 'pending')
      throw new AuthError(
        'mfa_required',
        'Confirm your current second sign-in step first',
        403,
      );
    if (
      s.stage === 'full' &&
      (!s.mfaAt ||
        Date.now() - s.mfaAt.getTime() >
          this.cfg.auth.mfa.stepUpMinutes * 60_000)
    )
      throw new AuthError(
        'step_up_required',
        'Confirm it is you with your current sign-in step, then add the new one.',
        401,
      );
  }

  /** Tells the person that a sign-in method was added to their account from a signed-in session (NIST SP 800-63B-4 sec. 4.6), in the account_notices list. */
  async noteMethodAdded(s: SessionInfo, method: 'webauthn' | 'totp') {
    if (s.stage !== 'full') return;
    await this.db.query(
      "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,'sign_in_method_added',$4)",
      [
        randomUUID(),
        this.cfg.agencyId,
        s.userId,
        `A new sign-in method (${method === 'totp' ? 'an authenticator app' : 'a passkey or security key'}) was added to your account. If you did not add it, tell your security manager now.`,
      ],
    );
  }

  async startTotpEnroll(s: SessionInfo, email: string) {
    await this.refuseIfKeyOnly(s.userId, 'authenticator app');
    this.mustMayAddMethod(s);
    const {secretBase32, uri} = newTotp(this.cfg.brand.product, email);
    await this.db.query(
      'INSERT INTO totp_secrets (user_id, secret_enc, confirmed_at, last_counter) VALUES ($1,$2,NULL,NULL) ON CONFLICT (user_id) DO UPDATE SET secret_enc=$2, confirmed_at=NULL, last_counter=NULL WHERE totp_secrets.confirmed_at IS NULL',
      [s.userId, seal(this.key, secretBase32)],
    );
    const row = await one<{confirmed_at: Date | null}>(
      this.db,
      'SELECT confirmed_at FROM totp_secrets WHERE user_id=$1',
      [s.userId],
    );
    if (row!.confirmed_at)
      throw new AuthError(
        'already_enrolled',
        'An authenticator is already registered',
        409,
      );
    return {secret: secretBase32, uri, qr: await qrDataUrl(uri)};
  }

  async confirmTotpEnroll(s: SessionInfo, code: string, _ctx: Ctx) {
    await this.refuseIfKeyOnly(s.userId, 'authenticator app');
    this.mustMayAddMethod(s);
    const row = await one<{
      user_id: string;
      secret_enc: string;
      confirmed_at: Date | null;
      last_counter: number | null;
    }>(this.db, 'SELECT * FROM totp_secrets WHERE user_id=$1', [s.userId]);
    if (!row || row.confirmed_at)
      throw new AuthError('no_enrollment', 'No enrollment in progress', 400);
    const counter = checkTotp(open(this.key, row.secret_enc), code);
    if (counter === null) {
      await this.audit.append({
        actorId: s.userId,
        action: 'auth.mfa.enroll',
        outcome: 'failure',
      });
      throw new AuthError('bad_code', 'That code is not valid', 401);
    }
    await this.db.query(
      'UPDATE totp_secrets SET confirmed_at=now(), last_counter=$2 WHERE user_id=$1',
      [s.userId, counter],
    );
    await this.promote(s.idHash, 2);
    await this.audit.append({
      actorId: s.userId,
      action: 'auth.mfa.enroll',
      outcome: 'success',
      detail: {method: 'totp', allowedBecause: this.cfg.auth.mfa.appCodeReason},
    });
    await this.noteMethodAdded(s, 'totp');
    return {ok: true as const};
  }

  async verifyTotp(s: SessionInfo, code: string, purpose: 'login' | 'stepup') {
    await this.refuseIfKeyOnly(s.userId, 'authenticator app code');
    await this.refuseIfLocked(s.userId, `auth.mfa.${purpose}`);
    const row = await one<{
      user_id: string;
      secret_enc: string;
      confirmed_at: Date | null;
      last_counter: number | null;
    }>(
      this.db,
      'SELECT * FROM totp_secrets WHERE user_id=$1 AND confirmed_at IS NOT NULL',
      [s.userId],
    );
    const fail = async () => {
      const lock = await this.recordFailedAttempt(s.userId);
      await this.audit.append({
        actorId: s.userId,
        action: `auth.mfa.${purpose}`,
        outcome: 'failure',
        detail: {locked: !!lock},
      });
      throw new AuthError('bad_code', 'That code is not valid', 401);
    };
    if (!row) return fail();
    const counter = checkTotp(open(this.key, row.secret_enc), code);
    if (counter === null) return fail();
    if (row.last_counter !== null && counter <= Number(row.last_counter))
      return this.denyReplay(s.userId, purpose);
    // One statement claims the code, so two requests with the same right code cannot both pass the replay check above.
    const claimed = await one<{user_id: string}>(
      this.db,
      `UPDATE totp_secrets SET last_counter=$2 WHERE user_id=$1
         AND (last_counter IS NULL OR last_counter < $2) RETURNING user_id`,
      [s.userId, counter],
    );
    if (!claimed) return this.denyReplay(s.userId, purpose);
    if (!(await this.clearFailedAttempts(s.userId)))
      return this.denyLocked(s.userId, `auth.mfa.${purpose}`);
    await this.promote(s.idHash, 2);
    await this.audit.append({
      actorId: s.userId,
      action: `auth.mfa.${purpose}`,
      outcome: 'success',
      detail: {method: 'totp', allowedBecause: this.cfg.auth.mfa.appCodeReason},
    });
  }

  /** Makes the session fully signed in. Refused while the person must still set their own password, so a password an administrator set never reaches case data. */
  async promote(idHash: string, aal: number) {
    const r = await this.db.query(
      `UPDATE sessions SET stage='full', aal=$2, mfa_at=now() WHERE id_hash=$1
         AND NOT EXISTS (SELECT 1 FROM users u WHERE u.id = sessions.user_id AND u.must_change_password)`,
      [idHash, aal],
    );
    if (!r.affectedRows) throw PASSWORD_FIRST();
  }

  /**
   * Resets another person's second factors after a lost passkey or security key: their passkeys, security keys and authenticator app are removed and every session they hold ends.
   * The person then signs in with their password or agency sign-in and must register a new passkey before any case data (the existing enroll stage).
   * Needs user:reset_sign_in and gate HG-13 (security manager, fresh second factor, written reason); never on one's own account. The change and its audit entry commit together (auth.mfa.reset).
   */
  async resetSignIn(
    p: Principal,
    userId: string,
    reason: string,
  ): Promise<{passkeys: number; appCode: boolean; sessions: number}> {
    const refuse = async (why: string, err: AuthError): Promise<never> => {
      await this.audit.append({
        actorId: p.id,
        actorRoles: p.roles,
        action: 'auth.mfa.reset',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'deny',
        detail: {why},
      });
      throw err;
    };
    if (!this.policy.has(p, 'user:reset_sign_in'))
      return refuse(
        'requires user:reset_sign_in',
        new AuthError(
          'forbidden',
          `Only ${this.deciderWords('HG-13')} can reset a sign-in. Ask one to do it.`,
          403,
        ),
      );
    const gate = this.policy.canDecide(p, 'HG-13');
    if (!gate.allow)
      return refuse(
        gate.reason,
        gate.needsStepUp
          ? new AuthError(
              'step_up_required',
              await this.confirmAsk(p.id, 'reset the sign-in again'),
              401,
            )
          : new AuthError(
              'forbidden',
              `Only ${this.deciderWords('HG-13')} who signed in with a second factor can reset a sign-in. Sign in again with your passkey or security key, or ask another person to do it.`,
              403,
            ),
      );
    if (userId === p.id && !this.policy.soloOwner(p))
      return refuse(
        'own account',
        new AuthError(
          'self',
          `You cannot reset your own sign-in. Ask another person who is ${this.deciderWords('HG-13')} to do it.`,
          403,
        ),
      );
    const target = await one<{kind: 'human' | 'service'}>(
      this.db,
      'SELECT kind FROM users WHERE id=$1 AND agency_id=$2',
      [userId, this.cfg.agencyId],
    );
    if (!target || target.kind !== 'human')
      throw new AuthError('not_found', 'No staff account has that id.', 404);
    const {done, notify} = await this.db.transaction(async tx => {
      const keys = await tx.query(
        'DELETE FROM webauthn_credentials WHERE user_id=$1',
        [userId],
      );
      const app = await tx.query('DELETE FROM totp_secrets WHERE user_id=$1', [
        userId,
      ]);
      const ended = await tx.query(
        'UPDATE sessions SET revoked_at=now() WHERE user_id=$1 AND revoked_at IS NULL',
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
          this.cfg.agencyId,
          userId,
          'Your security manager reset your sign-in. Your old passkeys, security keys and authenticator app no longer work. If you did not ask for this, tell your security manager now.',
        ],
      );
      const notify = await this.audit.appendIn(tx, {
        actorId: p.id,
        actorRoles: p.roles,
        action: 'auth.mfa.reset',
        resourceType: 'user',
        resourceId: userId,
        outcome: 'success',
        detail: {reason, gate: 'HG-13', ...done},
      });
      return {done, notify};
    });
    notify();
    return done;
  }

  // ---------- service principals ----------
  async createApiKey(userId: string, label: string, actorId: string) {
    const raw = 'qcp_' + token(32);
    await this.db.query(
      'INSERT INTO api_keys (id, user_id, key_hash, label) VALUES ($1,$2,$3,$4)',
      [randomUUID(), userId, sha256(raw), label],
    );
    await this.audit.append({
      actorId,
      action: 'apikey.create',
      resourceType: 'user',
      resourceId: userId,
      outcome: 'success',
      detail: {label},
    });
    return raw;
  }
  async principalFromApiKey(raw: string): Promise<Principal | null> {
    const k = await one<{user_id: string}>(
      this.db,
      'SELECT user_id FROM api_keys WHERE key_hash=$1 AND revoked_at IS NULL',
      [sha256(raw)],
    );
    if (!k) return null;
    const u = await one<{
      status: 'active' | 'disabled' | 'pending';
      kind: 'human' | 'service';
    }>(this.db, 'SELECT status, kind FROM users WHERE id=$1', [k.user_id]);
    if (!u || u.status !== 'active' || u.kind !== 'service') return null;
    // Last use, to the hour, so keys unused for 90 days can be revoked (AC-2(3)(d) for non-user accounts).
    await this.db.query(
      "UPDATE api_keys SET last_used_at=now() WHERE key_hash=$1 AND (last_used_at IS NULL OR last_used_at < now() - interval '1 hour')",
      [sha256(raw)],
    );
    // A service key carries service roles only, even if a person's role was ever stored on the account (CWE-266).
    const pr = await this.principalOf(k.user_id, 1, null);
    return {
      ...pr,
      roles: pr.roles.filter(r => this.roleDefs.get(r)?.kind === 'service'),
    };
  }
}
