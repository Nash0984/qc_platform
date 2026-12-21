// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Local break-glass administrator: the account is created turned off in one INSERT, two other people approve a time-limited enablement, and every use is logged.
 * @module auth/break_glass
 * @see DE-7.7 (docs/TEST_MAP.md)
 * @remarks
 * Data handled: The break-glass account's email, requester and approver ids, and the reason text; the password is hashed by `AuthService` and never returned. Audit entries are hash-chained, and each change to a request or the account commits in the same transaction as its entry. The stop's audit entry names the request it ended, or the account when none was open. Each change locks the request row (SELECT ... FOR UPDATE) and its UPDATE names the status it read, so two changes at once take turns and neither undoes the other.
 * Access: user:admin to provision, breakglass:request to request, breakglass:approve to approve, with a reason of 10 to 500 characters and a second sign-in step within auth.mfa.stepUpMinutes; closing a request needs approve or request; user:admin may also turn the account off at once from the account list (stop), which ends every open request; listing and the set-up state also allow audit:read. Humans only. The account is turned on only by the second approval here; the admin routes refuse to turn it on, change its roles or reset its sign-in.
 */
import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { Db, Queryable } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy, type Principal } from "../policy/permissions.js";
import { DomainError } from "../domain/errors.js";

const ASK_APPROVE_REASON =
  "Enter why you are approving this emergency access, in 10 to 500 characters.";
const APPROVE_REASON = z
  .string({ error: ASK_APPROVE_REASON })
  .trim()
  .min(10, ASK_APPROVE_REASON)
  .max(500, ASK_APPROVE_REASON);
import { AuthError, type AuthService } from "./service.js";

/** Who may close a request: anyone who may approve or request one. */
const CLOSERS = ["breakglass:approve", "breakglass:request"];
/** Who may see the request list and the set-up state: closers and the auditor. */
const READERS = [...CLOSERS, "audit:read"];

/** A request's status. */
type Status = "pending" | "enabled" | "expired" | "closed" | "cancelled";
/** What a change hands to commit for its audit row: the resource id, the detail, and an action when it differs from commit's. */
interface Logged {
  id?: string;
  action?: string;
  detail?: Record<string, unknown>;
}
const NO_REQUEST =
  "No emergency access request in this agency has that id. Refresh the request list and try again.";
const NOT_WAITING =
  "This request is no longer waiting for approval: someone approved, closed or ended it first. Refresh the request list to see where it stands.";
const ENDED =
  "This request has already ended. Refresh the request list to see where it stands.";
const CHANGED =
  "Someone changed this request while you were working on it. Refresh the request list to see where it stands, then try again.";
const NO_ACCOUNT =
  "Set up the emergency account first, on the Emergency access page.";

/** Local break-glass administrator: exists but is disabled; two other people approve a time-limited enablement; every sign-in is logged. */
export class BreakGlassService {
  readonly policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
  ) {
    this.policy = new Policy(cfg);
  }

  private settings() {
    if (!this.cfg.breakGlass)
      throw new DomainError(
        "BREAKGLASS_NOT_CONFIGURED",
        "Set up emergency access first: an agency administrator adds the break-glass email and the longest time it may stay on to this agency's settings.",
        503,
      );
    return this.cfg.breakGlass;
  }
  private async deny(
    p: Principal,
    action: string,
    why: string,
  ): Promise<never> {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action,
      resourceType: "break_glass",
      resourceId: undefined,
      outcome: "deny",
      detail: { reason: why },
    });
    throw new DomainError("forbidden", why, 403);
  }
  /** A refused approval with the request it was for, written before the error. */
  private async denyOn(p: Principal, id: string, why: string) {
    await this.audit.append({
      actorId: p.id,
      actorRoles: p.roles,
      action: "breakglass.approve",
      resourceType: "break_glass",
      resourceId: id,
      outcome: "deny",
      detail: { reason: why },
    });
  }
  private log(
    p: Principal | null,
    action: string,
    id: string | undefined,
    detail: Record<string, unknown> = {},
  ) {
    return this.audit.append({
      actorId: p?.id ?? null,
      actorRoles: p?.roles,
      action,
      resourceType: "break_glass",
      resourceId: id,
      outcome: "success",
      detail,
    });
  }
  /**
   * Runs a change and its success audit row in one transaction, so the account, its requests and the log never disagree (NIST 800-53 AC-2(h), the same rule as AuthService.changeStatus).
   * The change may name a different audit action than the one given. Tells the audit listeners after the commit and returns what the change returned.
   */
  private async commit(
    p: Principal | null,
    action: string,
    change: (tx: Queryable) => Promise<Logged>,
  ): Promise<Logged> {
    const [row, notify] = await this.db.transaction(async (tx) => {
      const r = await change(tx);
      const told = await this.audit.appendIn(tx, {
        actorId: p?.id ?? null,
        actorRoles: p?.roles,
        action: r.action ?? action,
        resourceType: "break_glass",
        resourceId: r.id,
        outcome: "success",
        detail: r.detail ?? {},
      });
      return [r, told] as const;
    });
    notify();
    return row;
  }
  /** A person (never a service key) who holds at least one of these permissions. */
  private may(p: Principal, perms: readonly string[]) {
    return p.kind === "human" && this.policy.hasAny(p, perms);
  }
  private async account(via: Queryable = this.db) {
    return one<{ id: string; status: "active" | "disabled" | "pending" }>(
      via,
      "SELECT id, status FROM users WHERE agency_id=$1 AND email=$2",
      [this.cfg.agencyId, this.settings().email.toLowerCase()],
    );
  }

  /** Whether this user is the agency's break-glass account (configured as breakGlass.email). Its status and roles change only through this service. */
  async isAccount(userId: string): Promise<boolean> {
    if (!this.cfg.breakGlass) return false;
    return (await this.account())?.id === userId;
  }

  /** Create the account, disabled. Needs a strong password that is then kept sealed by the state (it is never shown again). */
  async provision(p: Principal, password: string): Promise<{ id: string }> {
    const s = this.settings();
    if (p.kind !== "human" || !this.policy.has(p, "user:admin"))
      return this.deny(
        p,
        "breakglass.provision",
        "no permission to create accounts",
      );
    if (await this.account())
      throw new DomainError(
        "exists",
        "The break-glass account is already set up. Use the request list to ask for emergency access.",
        409,
      );
    const id = await this.auth.createUser({
      email: s.email,
      name: "Break-glass administrator",
      password,
      roles: ["system_admin"],
      actorId: p.id,
      // Two other people approve each time the account is turned on, so the role needs no separate role request.
      twoPersonControl: true,
      // Created turned off in the same INSERT: it is never an active privileged account before two other people approve a use.
      disabled: true,
    });
    await this.log(p, "breakglass.provision", id);
    return { id };
  }
  async request(p: Principal, reason: string): Promise<{ id: string }> {
    this.settings();
    if (p.kind !== "human" || !this.policy.has(p, "breakglass:request"))
      return this.deny(
        p,
        "breakglass.request",
        "no permission to request break-glass access",
      );
    const why = z.string().trim().min(10).max(1000).parse(reason);
    if (!(await this.account()))
      throw new DomainError("no_account", NO_ACCOUNT, 409);
    if (
      await one(
        this.db,
        "SELECT 1 FROM break_glass_requests WHERE agency_id=$1 AND status IN ('pending','enabled')",
        [this.cfg.agencyId],
      )
    )
      throw new DomainError(
        "already_open",
        "A break-glass request is already open",
        409,
      );
    const id = randomUUID();
    try {
      await this.commit(p, "breakglass.request", async (tx) => {
        await tx.query(
          "INSERT INTO break_glass_requests (id,agency_id,requested_by,reason) VALUES ($1,$2,$3,$4)",
          [id, this.cfg.agencyId, p.id, why],
        );
        return { id, detail: { reason: why } };
      });
    } catch (e) {
      // Two requests sent at the same moment: the unique index lets one through.
      if ((e as { code?: string }).code === "23505")
        throw new DomainError(
          "already_open",
          "A break-glass request is already open",
          409,
        );
      throw e;
    }
    return { id };
  }
  /**
   * Two different people other than the requester. The second approval enables the account until the time limit.
   * The request row is locked (FOR UPDATE) and read inside the transaction that changes it, so two approvals at once both count and a close that commits first is never undone.
   */
  async approve(
    p: Principal,
    id: string,
    reason: unknown,
  ): Promise<{ enabled: boolean; expiresAt?: string }> {
    const s = this.settings();
    if (p.kind !== "human" || !this.policy.has(p, "breakglass:approve"))
      return this.deny(
        p,
        "breakglass.approve",
        "no permission to approve break-glass access",
      );
    if ((await this.requesterOf(id)) === p.id && !this.policy.soloOwner(p))
      return this.deny(
        p,
        "breakglass.approve",
        "the requester cannot approve their own request",
      );
    // A written reason and a fresh second sign-in step, as for a privileged role (gate HG-14), since approval can turn on an administrator account (NIST 800-53 AC-5, AU-3).
    const why = APPROVE_REASON.safeParse(reason);
    if (!why.success) {
      await this.denyOn(p, id, "no reason");
      throw new DomainError("invalid", ASK_APPROVE_REASON, 400);
    }
    if (!this.policy.hasFreshStepUp(p)) {
      await this.denyOn(p, id, "step-up needed");
      throw new AuthError(
        "step_up_required",
        "Confirm it is you with your passkey or security key, then approve again.",
        401,
      );
    }
    const expiresAt = new Date(
      Date.now() + s.maxHours * 3_600_000,
    ).toISOString();
    const done = await this.commit(p, "breakglass.approve", async (tx) => {
      const apps = await this.approvalsWith(tx, p, id, why.data);
      if (apps.length >= 2 || this.policy.soloOwner(p)) {
        const r = await this.enable(tx, id, apps, expiresAt);
        return {
          ...r,
          detail: {
            ...r.detail,
            reason: why.data,
            soloOwnerApproval: this.policy.soloOwner(p),
          },
        };
      }
      await this.move(tx, id, "pending", "pending", ", approvals=$5", [
        JSON.stringify(apps),
      ]);
      return { id, detail: { approvals: apps.length, reason: why.data } };
    });
    return done.action ? { enabled: true, expiresAt } : { enabled: false };
  }
  /** Who asked for the request. It never changes after the request is made, so it is read before the lock. */
  private async requesterOf(id: string): Promise<string> {
    const r = await one<{ requested_by: string }>(
      this.db,
      "SELECT requested_by FROM break_glass_requests WHERE id=$1 AND agency_id=$2",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", NO_REQUEST, 404);
    return r.requested_by;
  }
  /** Locks the request row until the transaction ends and returns its status and approvals. */
  private async lock(tx: Queryable, id: string) {
    const r = await one<{ approvals: string; status: Status }>(
      tx,
      "SELECT approvals, status FROM break_glass_requests WHERE id=$1 AND agency_id=$2 FOR UPDATE",
      [id, this.cfg.agencyId],
    );
    if (!r) throw new DomainError("not_found", NO_REQUEST, 404);
    return r;
  }
  /** The locked request's approvals with this person's added. Refuses a request that is no longer waiting, or that the person already approved. */
  private async approvalsWith(
    tx: Queryable,
    p: Principal,
    id: string,
    reason: string,
  ) {
    const r = await this.lock(tx, id);
    if (r.status !== "pending")
      throw new DomainError("wrong_state", NOT_WAITING, 409);
    const apps: { by: string; at: string }[] = JSON.parse(r.approvals);
    if (apps.some((a) => a.by === p.id))
      throw new DomainError(
        "already_approved",
        "You have already approved this request. One more approver, other than the person who asked, needs to approve it.",
        409,
      );
    return [...apps, { by: p.id, at: new Date().toISOString(), reason }];
  }
  /**
   * Moves the request from one status to the next. The WHERE names the status the caller read, so a change that committed first makes this refuse with 409 and roll back.
   * `set` adds columns to the SET, with their values as $5 onward.
   */
  private async move(
    tx: Queryable,
    id: string,
    from: Status,
    to: Status,
    set = "",
    values: unknown[] = [],
  ) {
    const r = await tx.query(
      `UPDATE break_glass_requests SET status=$4${set} WHERE id=$1 AND agency_id=$2 AND status=$3`,
      [id, this.cfg.agencyId, from, to, ...values],
    );
    if (r.affectedRows !== 1)
      throw new DomainError("wrong_state", CHANGED, 409);
  }
  /** The second approval, inside the approval's transaction: the request is enabled and the account turned on. */
  private async enable(
    tx: Queryable,
    id: string,
    apps: { by: string }[],
    expiresAt: string,
  ) {
    const a = await this.account(tx);
    if (!a) throw new DomainError("no_account", NO_ACCOUNT, 409);
    await this.move(
      tx,
      id,
      "pending",
      "enabled",
      ", approvals=$5, enabled_at=now(), expires_at=$6",
      [JSON.stringify(apps), expiresAt],
    );
    await tx.query(
      "UPDATE users SET status='active', failed_attempts=0, locked_until=NULL WHERE id=$1",
      [a.id],
    );
    return {
      action: "breakglass.enable",
      id,
      detail: { expiresAt, approvers: apps.map((x) => x.by) },
    };
  }
  /** Turn the account off again, now. Anyone who may approve or request can do it. The request row is locked and read inside the change. */
  async close(p: Principal, id: string): Promise<void> {
    this.settings();
    if (!this.may(p, CLOSERS))
      return this.deny(p, "breakglass.close", "no permission");
    await this.commit(p, "breakglass.close", async (tx) => {
      const r = await this.lock(tx, id);
      if (r.status !== "pending" && r.status !== "enabled")
        throw new DomainError("wrong_state", ENDED, 409);
      await this.end(tx, id, r.status);
      await this.disableAccount(tx);
      return { id };
    });
  }
  /**
   * Emergency stop from the account list: an administrator (user:admin) turns the account off now, every open request ends, and one audit row names who and why.
   * Turning access off stays one step for any administrator, with no approvers, so it is never slower than switching it on (NIST 800-53 AC-2(3) and AC-14). Switching it on stays with approve().
   */
  async stop(p: Principal, reason: string): Promise<void> {
    this.settings();
    if (p.kind !== "human" || !this.policy.has(p, "user:admin"))
      return this.deny(p, "breakglass.close", "no permission");
    await this.commit(p, "breakglass.close", async (tx) => {
      const open = await q<{ id: string; status: Status }>(
        tx,
        "SELECT id, status FROM break_glass_requests WHERE agency_id=$1 AND status IN ('pending','enabled') ORDER BY id FOR UPDATE",
        [this.cfg.agencyId],
      );
      for (const r of open) await this.end(tx, r.id, r.status);
      const account = await this.disableAccount(tx);
      // The row names the request it ended, or the account when none was open.
      return {
        id: open[0]?.id ?? account,
        detail: {
          reason,
          from: "account list",
          requests: open.map((r) => r.id),
        },
      };
    });
  }
  /** Ends an open request: one still waiting for approval is cancelled, one in use is closed. */
  private end(tx: Queryable, id: string, status: Status) {
    return this.move(
      tx,
      id,
      status,
      status === "pending" ? "cancelled" : "closed",
    );
  }
  /** Turns the account off and ends its sessions, inside the caller's transaction. Returns the account's user id. */
  private async disableAccount(tx: Queryable): Promise<string | undefined> {
    const a = await this.account(tx);
    if (!a) return undefined;
    await tx.query("UPDATE users SET status='disabled' WHERE id=$1", [a.id]);
    await this.auth.revokeSessions(a.id, tx);
    return a.id;
  }
  /** Run on a schedule and before each sign-in: an enablement past its time limit is switched off. */
  async sweep(): Promise<void> {
    if (!this.cfg.breakGlass) return;
    const due = await q<{ id: string }>(
      this.db,
      "SELECT id FROM break_glass_requests WHERE agency_id=$1 AND status='enabled' AND expires_at < now()",
      [this.cfg.agencyId],
    );
    for (const r of due) await this.expire(r.id);
  }
  /** Expires one request still in use. One that was closed after the sweep read it is left as it is. */
  private async expire(id: string) {
    try {
      await this.commit(null, "breakglass.expire", async (tx) => {
        await this.move(tx, id, "enabled", "expired");
        await this.disableAccount(tx);
        return { id };
      });
    } catch (e) {
      if (!(e instanceof DomainError && e.code === "wrong_state")) throw e;
    }
  }
  /** Every sign-in by the account is recorded as a use of break-glass access. */
  async recordUse(email: string, ip: string): Promise<void> {
    if (
      this.cfg.breakGlass &&
      email.trim().toLowerCase() === this.cfg.breakGlass.email.toLowerCase()
    )
      await this.log(null, "breakglass.use", undefined, { ip });
  }
  /** Whether the agency has set up emergency access and created the account, and how long it may stay on. Same readers as the request list. */
  async state(p: Principal) {
    if (!this.may(p, READERS))
      return this.deny(p, "breakglass.list", "no permission");
    if (!this.cfg.breakGlass)
      return { configured: false, accountExists: false, maxHours: null };
    return {
      configured: true,
      accountExists: !!(await this.account()),
      maxHours: this.cfg.breakGlass.maxHours,
    };
  }
  async list(p: Principal) {
    if (!this.may(p, READERS))
      return this.deny(p, "breakglass.list", "no permission");
    return q(
      this.db,
      'SELECT id, requested_by AS "requestedBy", reason, status, jsonb_array_length(approvals::jsonb) AS approvals, enabled_at AS "enabledAt", expires_at AS "expiresAt", created_at AS "createdAt" FROM break_glass_requests WHERE agency_id=$1 ORDER BY created_at DESC LIMIT 100',
      [this.cfg.agencyId],
    );
  }
}
