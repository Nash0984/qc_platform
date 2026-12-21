// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file One account model for everyone who comes from the agency's identity provider, whether by sign-in (OIDC or SAML) or by SCIM: how provider groups become roles, how an account is found or bound at sign-in, how it is switched off and on, and the notices the person gets.
 * @module auth/provisioning
 * @see DE-7.2; DE-7.3; DE-7.4; docs/PROVISIONING.md
 * @remarks
 * Data handled: email, names, the provider's subject and external id, group names, staff id and account status; notices to the person about their own account. Audit entries carry the user id, roles and reasons, not names or emails.
 * Access: called by sign-in (before any session exists) and by the SCIM routes (bearer token). It never grants a role a group does not map to, and refuses role combinations the agency excludes. Turning an account off or on closes its waiting role requests (role_grant_requests), which were sent against its earlier state.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { AuthError, type AuthService } from "./service.js";
import { comparePaths } from "../reference_data_storage/reference_manifest.js";

/** A sign-in provider as the account model sees it. */
export interface ProviderRef {
  id: string;
  kind: "oidc" | "saml";
  /** OIDC issuer, or the SAML identity provider's entity id. */
  issuer: string;
  jitProvision?: boolean;
  /**
   * How an account that already exists but is not yet linked to this provider meets its first sign-in (part of the trust agreement, NIST SP 800-63C-4 sec. 3.8.2).
   * "subject" (default): only an account already bound to the issuer and subject; for SCIM, the externalId is the subject and is bound when provisioned.
   * "verified_email": once, by an email the provider marks verified; the account is then bound and the person is told.
   */
  accountResolution?: "subject" | "verified_email";
}
/** What a provider says about a person at sign-in. */
export interface Asserted {
  sub: string;
  email?: string;
  emailVerified: boolean;
  name?: string;
  /** Group names, or undefined when the provider sent no group claim at all. */
  groups?: string[];
  staffRef?: string;
}
export interface RoleResult {
  roles: string[];
  withheld: { role: string; why: string }[];
}

export class Provisioning {
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
  ) {}

  /** True when this provider's people come from SCIM: accounts are pre-provisioned and roles come from SCIM groups. */
  scimManages(providerId: string): boolean {
    return this.cfg.auth.scim?.provider === providerId;
  }

  /** The provider the SCIM feed belongs to, or null when the agency has none. */
  scimProvider(): ProviderRef | null {
    const id = this.cfg.auth.scim?.provider;
    if (!id) return null;
    const o = this.cfg.auth.oidc.providers.find((p) => p.id === id);
    if (o)
      return {
        id,
        kind: "oidc",
        issuer: String(o.issuer),
        jitProvision: !!o.jitProvision,
        accountResolution: o.accountResolution ?? "subject",
      };
    const s = this.cfg.auth.saml.providers.find((p) => p.id === id);
    if (s)
      return {
        id,
        kind: "saml",
        issuer: samlIssuerOf(s),
        jitProvision: !!s.jitProvision,
        accountResolution: s.accountResolution ?? "subject",
      };
    return null;
  }

  /**
   * The one place where provider groups become roles (NIST 800-53 AC-2(c), (d)). Used by sign-in and SCIM alike.
   * A group gives the roles auth.idpRoleMapping lists for it. Only human roles can come from a provider. A staff-scoped
   * role (eligibility staff) needs the person's staff id, so it is withheld until the id arrives.
   */
  rolesFor(groups: string[], staffRef: string | null | undefined): RoleResult {
    const want = new Set<string>();
    for (const g of groups)
      for (const r of this.cfg.auth.idpRoleMapping.map[g] ?? []) want.add(r);
    const roles: string[] = [];
    const withheld: RoleResult["withheld"] = [];
    for (const r of [...want].sort(comparePaths)) {
      const def = this.cfg.roles[r];
      if (r === "software_owner")
        withheld.push({
          role: r,
          why: "reserved for an explicit trusted-operator ownership claim",
        });
      else if (!def)
        withheld.push({ role: r, why: "not a role in this agency" });
      else if (def.kind !== "human")
        withheld.push({ role: r, why: "not a staff role" });
      else if (def.staffScoped && !staffRef)
        withheld.push({ role: r, why: "needs the person's staff id" });
      else roles.push(r);
    }
    return { roles, withheld };
  }

  /** Sets a person's roles from their provider groups. Refuses (and logs) a combination the agency excludes; logs any role withheld. */
  async applyGroups(
    userId: string,
    groups: string[],
    via: "scim" | "sign_in",
  ): Promise<string[]> {
    const u = await one<{ staff_ref: string | null }>(
      this.db,
      "SELECT staff_ref FROM users WHERE id=$1 AND agency_id=$2",
      [userId, this.cfg.agencyId],
    );
    if (!u) throw new AuthError("not_found", "User not found", 404);
    const { roles, withheld } = this.rolesFor(groups, u.staff_ref);
    for (const w of withheld)
      await this.audit.append({
        actorId: via,
        actorRoles: ["service"],
        action: "user.roles.withheld",
        resourceType: "user",
        resourceId: userId,
        outcome: "deny",
        detail: w,
      });
    const cur = (
      await q<{ role_id: string }>(
        this.db,
        "SELECT role_id FROM user_roles WHERE user_id=$1",
        [userId],
      )
    )
      .map((r) => r.role_id)
      .sort(comparePaths);
    // Provider groups cannot grant ownership, but an already claimed owner keeps it.
    const effective = cur.includes("software_owner")
      ? [...roles, "software_owner"].sort(comparePaths)
      : roles;
    if (cur.join(",") !== effective.join(","))
      await this.auth.setRoles(userId, roles, via, true);
    return effective;
  }

  /** Recomputes roles from the person's SCIM group memberships. */
  async applyScimGroups(userId: string): Promise<string[]> {
    const names = (
      await q<{ display_name: string }>(
        this.db,
        "SELECT g.display_name FROM scim_group_members m JOIN scim_groups g ON g.id=m.group_id WHERE m.user_id=$1 AND g.agency_id=$2",
        [userId, this.cfg.agencyId],
      )
    ).map((r) => r.display_name);
    return this.applyGroups(userId, names, "scim");
  }

  /**
   * Switches an account off or on (NIST 800-53 AC-2(f); SP 800-63C-4 sec. 4.6.5). Off: the account is disabled, every session ends,
   * and the link to the provider identity is removed. On: with "subject" resolution the link comes back from the stored external id;
   * with "verified_email" the next sign-in links it again and the person is told.
   */
  async setActive(
    userId: string,
    active: boolean,
    via: "scim" | "admin",
  ): Promise<void> {
    const u = await one<{
      status: "active" | "disabled" | "pending";
      scim_external_id: string | null;
      idp_subject: string | null;
    }>(
      this.db,
      "SELECT status, scim_external_id, idp_subject FROM users WHERE id=$1 AND agency_id=$2",
      [userId, this.cfg.agencyId],
    );
    if (!u) throw new AuthError("not_found", "User not found", 404);
    const to = active ? "active" : "disabled";
    if (u.status === to) return;
    const p = active ? this.scimProvider() : undefined;
    const rebind =
      active && p && p.accountResolution === "subject" && u.scim_external_id;
    // The change and its audit entry commit together, so the account watch never misses it (NIST 800-53 AC-2(h)).
    const notify = await this.db.transaction(async (tx) => {
      // The account row lock, then the per-agency lock that every check of the last HG-14 holder runs under, as AuthService.setRoles takes them.
      await tx.query("SELECT id FROM users WHERE id=$1 FOR UPDATE", [userId]);
      if (!active) await this.auth.lockDeciders(tx);
      if (!active)
        await tx.query(
          "UPDATE users SET status='disabled', idp_issuer=NULL, idp_subject=NULL, updated_at=now() WHERE id=$1",
          [userId],
        );
      // Switched back on: the inactivity clock starts again, so the account is not switched off again at once (AC-2(3)(d)).
      else
        await tx.query(
          "UPDATE users SET status='active', failed_attempts=0, locked_until=NULL, last_active_at=now(), updated_at=now() WHERE id=$1",
          [userId],
        );
      // The last active holder of gate HG-14's role is turned off like anyone else; the row says so, and the account watch tells the security role.
      const last = !active && (await this.auth.isLastDecider(userId, tx));
      const logged = await this.audit.appendIn(tx, {
        actorId: via,
        actorRoles: ["service"],
        action: active ? "user.enable" : "user.disable",
        resourceType: "user",
        resourceId: userId,
        outcome: "success",
        detail: { via, ...(last ? { lastDecider: true } : {}) },
      });
      // A waiting role request was sent while the account was in its earlier state, so it closes.
      const closed = await this.auth.closeGrantsOnStatus(
        tx,
        userId,
        via,
        active,
      );
      return () => {
        logged();
        closed();
      };
    });
    notify();
    if (!active) {
      await this.auth.revokeSessions(userId);
      // The account is disabled, not terminated, so the person is told the sign-in link was removed (NIST SP 800-63C-4 sec. 3.8).
      if (u.idp_subject)
        await this.notify(
          userId,
          "identity_removed",
          "Your account here was turned off and its link to your agency sign-in was removed. If this is wrong, contact your supervisor.",
        );
    } else if (rebind) await this.bind(userId, p.issuer, u.scim_external_id!);
  }

  /** Links a provider identity (issuer plus subject) to an account. One identity belongs to one account. */
  async bind(userId: string, issuer: string, subject: string): Promise<void> {
    const other = await one<{ id: string }>(
      this.db,
      "SELECT id FROM users WHERE agency_id=$1 AND idp_issuer=$2 AND idp_subject=$3 AND id<>$4",
      [this.cfg.agencyId, issuer, subject, userId],
    );
    if (other)
      throw new AuthError(
        "identity_in_use",
        "That sign-in identity already belongs to another account",
        409,
      );
    await this.db.query(
      "UPDATE users SET idp_issuer=$2, idp_subject=$3, updated_at=now() WHERE id=$1",
      [userId, issuer, subject],
    );
  }

  /** Leaves a notice for the person about their own account, shown at their next sign-in (SP 800-63C-4 sec. 3.8). */
  async notify(
    userId: string,
    kind:
      | "identity_linked"
      | "identity_removed"
      | "account_disabled"
      | "account_enabled",
    message: string,
  ): Promise<void> {
    await this.db.query(
      "INSERT INTO account_notices (id, agency_id, user_id, kind, message) VALUES ($1,$2,$3,$4,$5)",
      [randomUUID(), this.cfg.agencyId, userId, kind, message],
    );
  }

  /**
   * Finds or makes the account for a provider sign-in, before any session exists (SP 800-63C-4 sec. 3.9 and 4.6.3).
   * 1. The account already bound to this issuer and subject (OpenID Connect Core sec. 5.7).
   * 2. Provider with accountResolution "verified_email": an account not yet linked to any provider, matched once by a verified email, then bound, and the person is told. Never the break-glass administrator.
   * 3. Provider not served by SCIM: create the account at first sign-in when the provider allows it and the groups give at least one role.
   * Then: SCIM accounts keep SCIM roles; other accounts take roles from the group claim when the provider sends one. No role, no entry.
   */
  async resolveAtSignIn(p: ProviderRef, a: Asserted) {
    const scim = this.scimManages(p.id);
    let u = await one<{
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
    }>(
      this.db,
      "SELECT * FROM users WHERE agency_id=$1 AND idp_issuer=$2 AND idp_subject=$3",
      [this.cfg.agencyId, p.issuer, a.sub],
    );
    if (
      !u &&
      p.accountResolution === "verified_email" &&
      a.email &&
      a.emailVerified
    ) {
      const bg = this.cfg.breakGlass?.email.toLowerCase() ?? "";
      const cand = await one<{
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
      }>(
        this.db,
        "SELECT * FROM users WHERE agency_id=$1 AND lower(email)=lower($2) AND lower(email)<>$3 AND kind='human' AND idp_subject IS NULL AND status='active' AND NOT EXISTS (SELECT 1 FROM user_roles ur WHERE ur.user_id=users.id AND ur.role_id='software_owner')",
        [this.cfg.agencyId, a.email, bg],
      );
      if (cand) {
        await this.bind(cand.id, p.issuer, a.sub);
        await this.notify(
          cand.id,
          "identity_linked",
          "Your account here is now linked to your agency sign-in. If you did not just sign in, tell your supervisor and the help desk.",
        );
        await this.audit.append({
          actorId: cand.id,
          action: "user.identity_link",
          resourceType: "user",
          resourceId: cand.id,
          outcome: "success",
          detail: { provider: p.id, by: "verified_email" },
        });
        u = { ...cand, idp_issuer: p.issuer, idp_subject: a.sub };
      }
    }
    if (!u && !scim && p.jitProvision && a.email && a.groups) {
      const { roles } = this.rolesFor(a.groups, a.staffRef);
      if (roles.length) {
        const taken = await one<{ x: number }>(
          this.db,
          "SELECT 1 AS x FROM users WHERE agency_id=$1 AND lower(email)=lower($2)",
          [this.cfg.agencyId, a.email],
        );
        if (taken) {
          await this.audit.append({
            action: "auth.federated",
            outcome: "deny",
            detail: {
              provider: p.id,
              why: "email already belongs to another account",
            },
          });
          throw new AuthError(
            "no_account",
            "Your account is not set up for this system. Contact your administrator.",
            403,
          );
        }
        const name = (a.name ?? a.email).slice(0, 120);
        const id = await this.auth.createUser({
          email: a.email,
          name,
          roles: [],
          kind: "human",
          staffRef: a.staffRef,
          viaIdp: true,
          provisionedBy: "sign_in",
        });
        await this.bind(id, p.issuer, a.sub);
        u = await one<{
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
        }>(this.db, "SELECT * FROM users WHERE id=$1", [id]);
      }
    }
    if (!u) {
      await this.audit.append({
        action: "auth.federated",
        outcome: "deny",
        detail: {
          provider: p.id,
          why: scim
            ? "no account provisioned for this identity"
            : "no account and no provisioning rule",
        },
      });
      throw new AuthError(
        "no_account",
        "Your account is not set up for this system. Contact your administrator.",
        403,
      );
    }
    if (u.status !== "active") {
      await this.audit.append({
        actorId: u.id,
        action: "auth.federated",
        outcome: "deny",
        detail: { provider: p.id, why: "disabled" },
      });
      throw new AuthError("disabled", "Account is disabled", 403);
    }
    if (!scim && a.staffRef && a.staffRef !== u.staff_ref)
      await this.db.query(
        "UPDATE users SET staff_ref=$2, updated_at=now() WHERE id=$1",
        [u.id, a.staffRef],
      );
    if (!scim && a.groups) await this.applyGroups(u.id, a.groups, "sign_in");
    const n = (
      await q<{ "1": number }>(
        this.db,
        "SELECT 1 FROM user_roles WHERE user_id=$1",
        [u.id],
      )
    ).length;
    if (!n) {
      await this.audit.append({
        actorId: u.id,
        action: "auth.federated",
        outcome: "deny",
        detail: { provider: p.id, why: "no mapped group" },
      });
      throw new AuthError(
        "no_role",
        "Your sign-in groups do not give you a role in this system. Contact your administrator.",
        403,
      );
    }
    return u;
  }
}

/** The SAML identity provider's entity id when configured; otherwise a stable name for the provider. */
export function samlIssuerOf(p: { id: string; idpEntityId?: string }): string {
  return p.idpEntityId ?? `saml:${p.id}`;
}
