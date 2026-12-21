// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file SCIM 2.0 service provider (RFC 7643, RFC 7644) shaped to what Okta sends (Okta SCIM 2.0 reference): Users and Groups with search, paging, create, replace, patch, and the discovery documents. Every account and role change goes through the shared account model in auth/provisioning.
 * @module auth/scim
 * @see DE-7.4; docs/PROVISIONING.md
 * @remarks
 * Data handled: email (userName), given and family names, display name, the provider's external id, staff id, office and manager id, group names and memberships. The placeholder password Okta sends is never read or kept. Audit entries carry ids and field names, not values.
 * Access: the State's SCIM client only, by bearer token (checked in routes/scim). Scoped to this deployment's agency. The break-glass administrator and service accounts are never visible here.
 */
import { randomUUID } from "node:crypto";
import type { Db } from "../db/client.js";
import { one, q } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import { Policy } from "../policy/permissions.js";
import { AuthError, type AuthService } from "./service.js";
import type { Provisioning } from "./provisioning.js";

export const S_USER = "urn:ietf:params:scim:schemas:core:2.0:User";
export const S_GROUP = "urn:ietf:params:scim:schemas:core:2.0:Group";
export const S_ENT =
  "urn:ietf:params:scim:schemas:extension:enterprise:2.0:User";
export const S_LIST = "urn:ietf:params:scim:api:messages:2.0:ListResponse";
export const S_PATCH = "urn:ietf:params:scim:api:messages:2.0:PatchOp";
export const S_ERROR = "urn:ietf:params:scim:api:messages:2.0:Error";

/** A SCIM error (RFC 7644 sec. 3.12). */
export class ScimError extends Error {
  constructor(
    public status: number,
    message: string,
    public scimType?: string,
  ) {
    super(message);
  }
}
const bad = (m: string, t = "invalidValue") => new ScimError(400, m, t);
const notFound = (what: string) => new ScimError(404, `${what} not found`);

/** Paging (RFC 7644 sec. 3.4.2.4): startIndex is 1-based, below 1 means 1; count below 0 means 0; Okta asks for 100. */
export function paging(qs: Record<string, unknown>) {
  const si = Number.parseInt(
    typeof qs.startIndex === "string" || typeof qs.startIndex === "number"
      ? String(qs.startIndex)
      : "1",
    10,
  );
  const ct =
    qs.count === undefined
      ? 100
      : Number.parseInt(
          typeof qs.count === "string" || typeof qs.count === "number"
            ? String(qs.count)
            : "0",
          10,
        );
  return {
    startIndex: Number.isFinite(si) && si > 0 ? si : 1,
    count: Math.min(Number.isFinite(ct) && ct > 0 ? ct : 0, 200),
    countGiven: qs.count !== undefined,
  };
}

/** The filters Okta uses: one attribute, "eq", one quoted string (RFC 7644 sec. 3.4.2.2). Anything else is refused as invalidFilter. */
export function parseEqFilter(
  raw: unknown,
  allowed: string[],
): { attr: string; value: string } | null {
  if (raw === undefined || raw === "") return null;
  const m = /^\s*([A-Za-z][\w.:]*)\s+eq\s+"((?:[^"\\]|\\.)*)"\s*$/i.exec(
    typeof raw === "string" || typeof raw === "number" ? String(raw) : "",
  );
  if (!m)
    throw bad(
      'Only filters of the form attribute eq "value" are supported',
      "invalidFilter",
    );
  const attr = allowed.find((a) => a.toLowerCase() === m[1].toLowerCase());
  if (!attr)
    throw bad(`Filtering on ${m[1]} is not supported`, "invalidFilter");
  return { attr, value: m[2].replace(/\\(.)/g, "$1") };
}

const str = (v: unknown, max: number, field: string): string | null => {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v !== "string") throw bad(`${field} must be a string`);
  const t = v.trim();
  if (t.length > max) throw bad(`${field} is longer than ${max} characters`);
  return t || null;
};
const bool = (v: unknown, field: string): boolean => {
  if (v === true || v === "true" || v === "True") return true;
  if (v === false || v === "false" || v === "False") return false;
  throw bad(`${field} must be true or false`);
};
const EMAIL = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
/** A JSON object read from a request body. Any other value reads as an empty object, so a missing key gives undefined. */
const json = (v: unknown): Record<string, unknown> =>
  v !== null && typeof v === "object" ? (v as Record<string, unknown>) : {};

/** The writable user attributes this service keeps (data minimization: NIST SP 800-63C-4 sec. 4.6.5). */
interface UserFields {
  userName?: string | null;
  givenName?: string | null;
  familyName?: string | null;
  displayName?: string | null;
  externalId?: string | null;
  active?: boolean;
  employeeNumber?: string | null;
  department?: string | null;
  manager?: string | null;
}

/** Reads a full User body (POST or PUT). Read-only attributes (id, meta, groups) and the password are ignored (RFC 7644 sec. 3.3, 3.5.1). */
export function userFieldsFromBody(raw: unknown): UserFields {
  if (!raw || typeof raw !== "object")
    throw bad("Body must be a JSON object", "invalidSyntax");
  const b = json(raw);
  const ent = json(b[S_ENT]);
  const name = json(b.name);
  const work = json(
    Array.isArray(b.emails)
      ? (b.emails.find((e: unknown) => json(e).primary) ?? b.emails[0])
      : undefined,
  );
  const f: UserFields = {
    userName: str(b.userName, 254, "userName"),
    givenName: b.name ? str(name.givenName, 120, "name.givenName") : undefined,
    familyName: b.name
      ? str(name.familyName, 120, "name.familyName")
      : undefined,
    displayName: str(b.displayName, 120, "displayName"),
    externalId: str(b.externalId, 200, "externalId"),
    employeeNumber: b[S_ENT]
      ? str(ent.employeeNumber, 60, "employeeNumber")
      : undefined,
    department: b[S_ENT] ? str(ent.department, 60, "department") : undefined,
    manager: b[S_ENT]
      ? str(json(ent.manager).value ?? ent.manager, 60, "manager")
      : undefined,
  };
  if (b.active !== undefined) f.active = bool(b.active, "active");
  if (work.value !== undefined) {
    const e = str(work.value, 254, "emails.value");
    if (e && f.userName && e.toLowerCase() !== f.userName.toLowerCase())
      throw bad(
        "The primary email must match userName: the work email is the sign-in name here",
      );
  }
  return f;
}

/** Applies one PATCH operation to a user's fields (RFC 7644 sec. 3.5.2), in the forms Okta and other SCIM clients send. */
export function applyUserPatchOp(
  f: UserFields,
  op: { op?: string; path?: string; value?: unknown },
): void {
  const kind =
    typeof op.op === "string" || typeof op.op === "number"
      ? String(op.op).toLowerCase()
      : "";
  if (!["add", "replace", "remove"].includes(kind))
    throw bad(`Unknown operation ${op.op}`, "invalidSyntax");
  const set = (path: string, value: unknown) => {
    const p = path.replace(
      /^urn:ietf:params:scim:schemas:core:2\.0:User:/i,
      "",
    );
    const lp = p.toLowerCase();
    const ent = lp.startsWith(S_ENT.toLowerCase() + ":")
      ? lp.slice(S_ENT.length + 1)
      : null;
    const v = kind === "remove" ? null : value;
    if (lp === "active") {
      if (v === null) throw bad("active cannot be removed", "mutability");
      f.active = bool(v, "active");
    } else if (lp === "username") {
      if (v === null) throw bad("userName is required", "mutability");
      f.userName = str(v, 254, "userName");
    } else if (lp === "displayname") f.displayName = str(v, 120, "displayName");
    else if (lp === "externalid") f.externalId = str(v, 200, "externalId");
    else if (lp === "name.givenname")
      f.givenName = str(v, 120, "name.givenName");
    else if (lp === "name.familyname")
      f.familyName = str(v, 120, "name.familyName");
    else if (lp === "name") {
      f.givenName = str(json(v).givenName, 120, "name.givenName");
      f.familyName = str(json(v).familyName, 120, "name.familyName");
    } else if (
      lp === "emails" ||
      lp === 'emails[type eq "work"].value' ||
      lp === "emails[primary eq true].value"
    ) {
      if (v === null)
        throw bad("The work email cannot be removed", "mutability");
      const e = Array.isArray(v)
        ? json(v.find((x: unknown) => json(x).primary) ?? v[0]).value
        : typeof v === "object"
          ? json(v).value
          : v;
      f.userName = str(e, 254, "emails.value");
    } else if (lp === "groups")
      throw bad("Group membership is changed through /Groups", "mutability");
    else if (ent === "employeenumber")
      f.employeeNumber = str(v, 60, "employeeNumber");
    else if (ent === "department") f.department = str(v, 60, "department");
    else if (ent === "manager" || ent === "manager.value")
      f.manager = str(json(v).value ?? v, 60, "manager");
    else if (lp === S_ENT.toLowerCase() && v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) set(`${S_ENT}:${k}`, x);
    } else throw bad(`Changing ${path} is not supported`, "invalidPath");
  };
  if (op.path) set(op.path, op.value);
  else {
    if (kind === "remove") throw bad("remove needs a path", "noTarget");
    if (!op.value || typeof op.value !== "object")
      throw bad("The operation needs a value object", "invalidSyntax");
    for (const [k, v] of Object.entries(op.value)) {
      if (["id", "meta", "schemas", "password"].includes(k)) continue;
      set(k, v);
    }
  }
}

export class ScimService {
  private policy: Policy;
  constructor(
    private db: Db,
    private cfg: AgencyConfig,
    private audit: Audit,
    private auth: AuthService,
    private prov: Provisioning,
    private base: string,
  ) {
    this.policy = new Policy(cfg);
  }

  // ---------- visibility and shape ----------

  /** Agency-managed humans only: neither recovery owner nor break-glass identity can be taken over by userName matching. */
  private visible(alias = "u"): { sql: string; params: string[] } {
    const bg = this.cfg.breakGlass?.email.toLowerCase() ?? "";
    return {
      sql: `${alias}.agency_id=$1 AND ${alias}.kind='human' AND lower(${alias}.email)<>$2 AND NOT EXISTS (SELECT 1 FROM user_roles own WHERE own.user_id=${alias}.id AND own.role_id='software_owner')`,
      params: [this.cfg.agencyId, bg],
    };
  }
  private async userRow(id: string) {
    const v = this.visible();
    const u = await one<{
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
    }>(this.db, `SELECT * FROM users u WHERE ${v.sql} AND u.id=$3`, [
      ...v.params,
      id,
    ]);
    if (!u) throw notFound("User");
    return u;
  }
  private async groupsOf(
    userIds: string[],
  ): Promise<Map<string, { value: string; display: string }[]>> {
    const out = new Map<string, { value: string; display: string }[]>();
    if (!userIds.length) return out;
    const rows = await q<{ user_id: string; id: string; display_name: string }>(
      this.db,
      "SELECT m.user_id, g.id, g.display_name FROM scim_group_members m JOIN scim_groups g ON g.id=m.group_id WHERE g.agency_id=$1 AND m.user_id = ANY($2) ORDER BY g.display_name",
      [this.cfg.agencyId, userIds],
    );
    for (const r of rows)
      out.set(r.user_id, [
        ...(out.get(r.user_id) ?? []),
        { value: r.id, display: r.display_name },
      ]);
    return out;
  }
  private userJson(
    u: {
      id: string;
      email: string;
      display_name: string;
      status: string;
      office: string | null;
      staff_ref: string | null;
      staff_manager_ref: string | null;
      given_name: string | null;
      family_name: string | null;
      scim_external_id: string | null;
      created_at: Date;
      updated_at: Date | null;
    },
    groups: { value: string; display: string }[],
  ) {
    const loc = `${this.base}/Users/${u.id}`;
    const ent: Record<string, unknown> = {};
    if (u.staff_ref) ent.employeeNumber = u.staff_ref;
    if (u.office) ent.department = u.office;
    if (u.staff_manager_ref) ent.manager = { value: u.staff_manager_ref };
    return {
      schemas: Object.keys(ent).length ? [S_USER, S_ENT] : [S_USER],
      id: u.id,
      ...(u.scim_external_id ? { externalId: u.scim_external_id } : {}),
      userName: u.email,
      name: { givenName: u.given_name ?? "", familyName: u.family_name ?? "" },
      displayName: u.display_name,
      emails: [{ value: u.email, type: "work", primary: true }],
      active: u.status === "active",
      groups: groups.map((g) => ({
        ...g,
        $ref: `${this.base}/Groups/${g.value}`,
      })),
      ...(Object.keys(ent).length ? { [S_ENT]: ent } : {}),
      meta: {
        resourceType: "User",
        created: new Date(u.created_at).toISOString(),
        lastModified: new Date(u.updated_at ?? u.created_at).toISOString(),
        location: loc,
      },
    };
  }
  async getUser(id: string) {
    const u = await this.userRow(id);
    return this.userJson(u, (await this.groupsOf([u.id])).get(u.id) ?? []);
  }

  // ---------- users ----------

  async listUsers(qs: Record<string, unknown>) {
    const f = parseEqFilter(qs.filter, [
      "userName",
      "externalId",
      "id",
      "emails.value",
    ]);
    const pg = paging(qs);
    const v = this.visible();
    const col = f
      ? (
          {
            userName: "lower(u.email)=lower($3)",
            "emails.value": "lower(u.email)=lower($3)",
            externalId: "u.scim_external_id=$3",
            id: "u.id=$3",
          } as Record<string, string>
        )[f.attr]
      : null;
    const where = `${v.sql}${col ? ` AND ${col}` : ""}`;
    const params = [...v.params, ...(f ? [f.value] : [])];
    const total = Number(
      (await one<{ n: number }>(
        this.db,
        `SELECT COUNT(*)::int AS n FROM users u WHERE ${where}`,
        params,
      ))!.n,
    );
    const rows =
      pg.count === 0 && pg.countGiven
        ? []
        : await q<{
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
            `SELECT * FROM users u WHERE ${where} ORDER BY u.created_at, u.id LIMIT ${pg.count || 100} OFFSET ${pg.startIndex - 1}`,
            params,
          );
    const gs = await this.groupsOf(rows.map((r) => r.id));
    return {
      schemas: [S_LIST],
      totalResults: total,
      startIndex: pg.startIndex,
      itemsPerPage: rows.length,
      Resources: rows.map((r) => this.userJson(r, gs.get(r.id) ?? [])),
    };
  }

  /** POST /Users (RFC 7644 sec. 3.3; Okta "Create the user"). The account starts with no role; roles arrive with group membership. */
  async createUser(body: unknown) {
    const schemas = json(body).schemas;
    if (!Array.isArray(schemas) || !schemas.includes(S_USER))
      throw bad("schemas must include the core User schema", "invalidSyntax");
    const f = userFieldsFromBody(body);
    if (!f.userName) throw bad("userName is required");
    if (!EMAIL.test(f.userName))
      throw bad("userName must be the person's work email address");
    const email = f.userName.toLowerCase();
    if (
      await one(
        this.db,
        "SELECT 1 AS x FROM users WHERE agency_id=$1 AND lower(email)=$2",
        [this.cfg.agencyId, email],
      )
    )
      throw new ScimError(
        409,
        "A user with this userName already exists",
        "uniqueness",
      );
    if (
      f.externalId &&
      (await one(
        this.db,
        "SELECT 1 AS x FROM users WHERE agency_id=$1 AND scim_external_id=$2",
        [this.cfg.agencyId, f.externalId],
      ))
    )
      throw new ScimError(
        409,
        "A user with this externalId already exists",
        "uniqueness",
      );
    const name = (
      f.displayName ??
      ([f.givenName, f.familyName].filter(Boolean).join(" ") || email)
    ).slice(0, 120);
    const id = await this.auth.createUser({
      email,
      name,
      roles: [],
      kind: "human",
      staffRef: f.employeeNumber ?? undefined,
      office: f.department ?? undefined,
      viaIdp: true,
      provisionedBy: "scim",
      givenName: f.givenName ?? undefined,
      familyName: f.familyName ?? undefined,
      actorId: "scim",
    });
    await this.db.query(
      "UPDATE users SET scim_external_id=$2, staff_manager_ref=$3, updated_at=now() WHERE id=$1",
      [id, f.externalId ?? null, f.manager ?? null],
    );
    await this.bindIfSubject(id, f.externalId ?? null);
    if (f.active === false) await this.prov.setActive(id, false, "scim");
    await this.audit.append({
      actorId: "scim",
      actorRoles: ["service"],
      action: "user.provision",
      resourceType: "user",
      resourceId: id,
      outcome: "success",
      detail: { via: "scim" },
    });
    return this.getUser(id);
  }

  /** PUT /Users/{id}: replace (RFC 7644 sec. 3.5.1). Okta custom apps send every update this way, deactivation included. Attributes left out are not asserted and stay as they are. */
  async replaceUser(id: string, body: unknown) {
    await this.userRow(id);
    const f = userFieldsFromBody(body);
    if (!f.userName) throw bad("userName is required");
    return this.applyUser(id, f);
  }

  /** PATCH /Users/{id} (RFC 7644 sec. 3.5.2; Okta activate and deactivate). */
  async patchUser(id: string, body: unknown) {
    await this.userRow(id);
    const { schemas, Operations } = json(body);
    if (!Array.isArray(schemas) || !schemas.includes(S_PATCH))
      throw bad("schemas must be the PatchOp message", "invalidSyntax");
    if (!Array.isArray(Operations) || !Operations.length)
      throw bad("Operations must be a list", "invalidSyntax");
    const f: UserFields = {};
    for (const op of Operations as Parameters<typeof applyUserPatchOp>[1][])
      applyUserPatchOp(f, op);
    return this.applyUser(id, f);
  }

  private async applyUser(id: string, f: UserFields) {
    const u = await this.userRow(id);
    const changed: string[] = [];
    const sets: string[] = [];
    const vals: unknown[] = [id];
    const put = (col: string, v: unknown, name: string) => {
      vals.push(v);
      sets.push(`${col}=$${vals.length}`);
      changed.push(name);
    };
    if (
      f.userName !== undefined &&
      f.userName !== null &&
      f.userName.toLowerCase() !== u.email
    ) {
      const email = f.userName.toLowerCase();
      if (!EMAIL.test(email))
        throw bad("userName must be the person's work email address");
      if (
        await one(
          this.db,
          "SELECT 1 AS x FROM users WHERE agency_id=$1 AND lower(email)=$2 AND id<>$3",
          [this.cfg.agencyId, email, id],
        )
      )
        throw new ScimError(
          409,
          "A user with this userName already exists",
          "uniqueness",
        );
      put("email", email, "userName");
    }
    if (f.givenName !== undefined && f.givenName !== u.given_name)
      put("given_name", f.givenName, "name.givenName");
    if (f.familyName !== undefined && f.familyName !== u.family_name)
      put("family_name", f.familyName, "name.familyName");
    if (
      f.displayName !== undefined &&
      f.displayName &&
      f.displayName !== u.display_name
    )
      put("display_name", f.displayName.slice(0, 120), "displayName");
    if (f.department !== undefined && f.department !== u.office)
      put("office", f.department, "department");
    if (f.manager !== undefined && f.manager !== u.staff_manager_ref)
      put("staff_manager_ref", f.manager, "manager");
    const staffChanged =
      f.employeeNumber !== undefined && f.employeeNumber !== u.staff_ref;
    if (staffChanged) put("staff_ref", f.employeeNumber, "employeeNumber");
    const extChanged =
      f.externalId !== undefined && f.externalId !== u.scim_external_id;
    if (extChanged) {
      if (
        f.externalId &&
        (await one(
          this.db,
          "SELECT 1 AS x FROM users WHERE agency_id=$1 AND scim_external_id=$2 AND id<>$3",
          [this.cfg.agencyId, f.externalId, id],
        ))
      )
        throw new ScimError(
          409,
          "A user with this externalId already exists",
          "uniqueness",
        );
      put("scim_external_id", f.externalId, "externalId");
    }
    // The first SCIM write takes the account over: from now on the provider's groups decide its roles (NIST SP 800-63C-4 sec. 4.6.3, pre-provisioning "created or linked").
    if (u.provisioned_by !== "scim")
      put("provisioned_by", "scim", "provisionedBy");
    if (sets.length)
      await this.db.query(
        `UPDATE users SET ${sets.join(", ")}, updated_at=now() WHERE id=$1`,
        vals,
      );
    if (extChanged && u.status === "active") {
      if (u.idp_subject)
        await this.prov.notify(
          id,
          "identity_removed",
          "The State sign-in linked to your account here was changed by your identity team.",
        );
      await this.db.query(
        "UPDATE users SET idp_issuer=NULL, idp_subject=NULL WHERE id=$1",
        [id],
      );
      await this.bindIfSubject(id, f.externalId ?? null);
    }
    if (f.active !== undefined) await this.prov.setActive(id, f.active, "scim");
    if (staffChanged || u.provisioned_by !== "scim")
      await this.prov.applyScimGroups(id);
    if (changed.length)
      await this.audit.append({
        actorId: "scim",
        actorRoles: ["service"],
        action: "user.update",
        resourceType: "user",
        resourceId: id,
        outcome: "success",
        detail: { fields: changed },
      });
    return this.getUser(id);
  }

  /** With "subject" resolution the external id is the provider's subject, so the account is bound when provisioned (NIST SP 800-63C-4 sec. 4.6.3). */
  private async bindIfSubject(id: string, externalId: string | null) {
    const p = this.prov.scimProvider();
    if (p?.accountResolution !== "subject" || !externalId) return;
    try {
      await this.prov.bind(id, p.issuer, externalId);
    } catch (e) {
      if (e instanceof AuthError && e.code === "identity_in_use")
        throw new ScimError(
          409,
          "Another account already has this externalId as its sign-in identity",
          "uniqueness",
        );
      throw e;
    }
  }

  // ---------- groups ----------

  private async groupRow(id: string) {
    const g = await one<{
      id: string;
      agency_id: string;
      display_name: string;
      external_id: string | null;
      created_at: Date;
      updated_at: Date;
    }>(this.db, "SELECT * FROM scim_groups WHERE id=$1 AND agency_id=$2", [
      id,
      this.cfg.agencyId,
    ]);
    if (!g) throw notFound("Group");
    return g;
  }
  private async membersOf(groupIds: string[]) {
    const out = new Map<string, { value: string; display: string }[]>();
    if (!groupIds.length) return out;
    const rows = await q<{ group_id: string; id: string; email: string }>(
      this.db,
      "SELECT m.group_id, u.id, u.email FROM scim_group_members m JOIN users u ON u.id=m.user_id WHERE m.group_id = ANY($1) AND u.agency_id=$2 ORDER BY u.email",
      [groupIds, this.cfg.agencyId],
    );
    for (const r of rows)
      out.set(r.group_id, [
        ...(out.get(r.group_id) ?? []),
        { value: r.id, display: r.email },
      ]);
    return out;
  }
  private groupJson(
    g: {
      id: string;
      external_id: string | null;
      display_name: string;
      created_at: Date;
      updated_at: Date;
    },
    members: { value: string; display: string }[] | null,
  ) {
    return {
      schemas: [S_GROUP],
      id: g.id,
      ...(g.external_id ? { externalId: g.external_id } : {}),
      displayName: g.display_name,
      ...(members
        ? {
            members: members.map((m) => ({
              ...m,
              $ref: `${this.base}/Users/${m.value}`,
            })),
          }
        : {}),
      meta: {
        resourceType: "Group",
        created: new Date(g.created_at).toISOString(),
        lastModified: new Date(g.updated_at).toISOString(),
        location: `${this.base}/Groups/${g.id}`,
      },
    };
  }
  async getGroup(id: string, qs: Record<string, unknown> = {}) {
    const g = await this.groupRow(id);
    const skip = (
      typeof qs.excludedAttributes === "string" ? qs.excludedAttributes : ""
    )
      .toLowerCase()
      .split(",")
      .map((s) => s.trim())
      .includes("members");
    return this.groupJson(
      g,
      skip ? null : ((await this.membersOf([g.id])).get(g.id) ?? []),
    );
  }
  async listGroups(qs: Record<string, unknown>) {
    const f = parseEqFilter(qs.filter, ["displayName", "externalId", "id"]);
    const pg = paging(qs);
    const col = f
      ? (
          {
            displayName: "lower(display_name)=lower($2)",
            externalId: "external_id=$2",
            id: "id=$2",
          } as Record<string, string>
        )[f.attr]
      : null;
    const where = `agency_id=$1${col ? ` AND ${col}` : ""}`;
    const params = [this.cfg.agencyId, ...(f ? [f.value] : [])];
    const total = Number(
      (await one<{ n: number }>(
        this.db,
        `SELECT COUNT(*)::int AS n FROM scim_groups WHERE ${where}`,
        params,
      ))!.n,
    );
    const rows =
      pg.count === 0 && pg.countGiven
        ? []
        : await q<{
            id: string;
            agency_id: string;
            display_name: string;
            external_id: string | null;
            created_at: Date;
            updated_at: Date;
          }>(
            this.db,
            `SELECT * FROM scim_groups WHERE ${where} ORDER BY created_at, id LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
            [...params, pg.count || 100, pg.startIndex - 1],
          );
    const skip = (
      typeof qs.excludedAttributes === "string" ? qs.excludedAttributes : ""
    )
      .toLowerCase()
      .includes("members");
    const ms = skip ? new Map() : await this.membersOf(rows.map((r) => r.id));
    return {
      schemas: [S_LIST],
      totalResults: total,
      startIndex: pg.startIndex,
      itemsPerPage: rows.length,
      Resources: rows.map((r) =>
        this.groupJson(
          r,
          skip
            ? null
            : ((ms.get(r.id) as
                { value: string; display: string }[] | undefined) ?? []),
        ),
      ),
    };
  }

  /** Member ids from a SCIM members value. Each must be a person this client can see. */
  private async memberIds(v: unknown): Promise<string[]> {
    const list = (Array.isArray(v) ? v : v ? [v] : []).map((m: unknown) => {
      const val = json(m).value;
      return typeof val === "string" || typeof val === "number"
        ? String(val)
        : "";
    });
    const ids = [...new Set(list.filter(Boolean))];
    const vis = this.visible();
    for (const id of ids)
      if (
        !(await one(
          this.db,
          `SELECT 1 AS x FROM users u WHERE ${vis.sql} AND u.id=$3`,
          [...vis.params, id],
        ))
      )
        throw bad(`Member ${id} is not a user here`);
    return ids;
  }

  /**
   * Changes a group's name and members, then each affected person's roles. Every affected person's new role set is checked first
   * (separation of duties, NIST 800-53 AC-5), so a refused change leaves nothing half done.
   */
  private async commitGroup(
    groupId: string,
    next: {
      displayName: string;
      externalId?: string | null;
      members: string[];
    },
    isNew: boolean,
  ) {
    const name = next.displayName.trim();
    if (!name || name.length > 200)
      throw bad("displayName is required (200 characters or fewer)");
    const clash = await one<{ id: string }>(
      this.db,
      "SELECT id FROM scim_groups WHERE agency_id=$1 AND lower(display_name)=lower($2) AND id<>$3",
      [this.cfg.agencyId, name, groupId],
    );
    if (clash)
      throw new ScimError(
        409,
        "A group with this displayName already exists",
        "uniqueness",
      );
    const before = isNew
      ? []
      : (
          await q<{ user_id: string }>(
            this.db,
            "SELECT user_id FROM scim_group_members WHERE group_id=$1",
            [groupId],
          )
        ).map((r) => r.user_id);
    const affected = [...new Set([...before, ...next.members])];
    for (const uid of affected) {
      const others = (
        await q<{ display_name: string }>(
          this.db,
          "SELECT g.display_name FROM scim_group_members m JOIN scim_groups g ON g.id=m.group_id WHERE m.user_id=$1 AND g.id<>$2 AND g.agency_id=$3",
          [uid, groupId, this.cfg.agencyId],
        )
      ).map((r) => r.display_name);
      const groups = next.members.includes(uid) ? [...others, name] : others;
      const staff = (
        await one<{ staff_ref: string | null }>(
          this.db,
          "SELECT staff_ref FROM users WHERE id=$1",
          [uid],
        )
      )?.staff_ref;
      const conflict = this.policy.rolesAreCompatible(
        this.prov.rolesFor(groups, staff).roles,
      );
      if (conflict) {
        await this.audit.append({
          actorId: "scim",
          actorRoles: ["service"],
          action: "group.update",
          resourceType: "group",
          resourceId: groupId,
          outcome: "deny",
          detail: { user: uid, reason: conflict },
        });
        throw bad(`Refused: ${conflict}`);
      }
    }
    if (isNew)
      await this.db.query(
        "INSERT INTO scim_groups (id, agency_id, display_name, external_id) VALUES ($1,$2,$3,$4)",
        [groupId, this.cfg.agencyId, name, next.externalId ?? null],
      );
    else
      await this.db.query(
        "UPDATE scim_groups SET display_name=$2, external_id=COALESCE($3, external_id), updated_at=now() WHERE id=$1",
        [groupId, name, next.externalId ?? null],
      );
    await this.db.query("DELETE FROM scim_group_members WHERE group_id=$1", [
      groupId,
    ]);
    for (const uid of next.members)
      await this.db.query(
        "INSERT INTO scim_group_members (group_id, user_id) VALUES ($1,$2)",
        [groupId, uid],
      );
    for (const uid of affected) await this.takeOver(uid);
    await this.audit.append({
      actorId: "scim",
      actorRoles: ["service"],
      action: isNew ? "group.create" : "group.update",
      resourceType: "group",
      resourceId: groupId,
      outcome: "success",
      detail: {
        members: next.members.length,
        added: next.members.filter((m) => !before.includes(m)).length,
        removed: before.filter((m) => !next.members.includes(m)).length,
      },
    });
  }
  /** Group membership is a SCIM write too, so it also hands the account's roles to the provider. */
  private async takeOver(uid: string) {
    await this.db.query(
      "UPDATE users SET provisioned_by='scim', updated_at=now() WHERE id=$1 AND provisioned_by<>'scim'",
      [uid],
    );
    await this.prov.applyScimGroups(uid);
  }

  async createGroup(raw: unknown) {
    const body = json(raw);
    if (!Array.isArray(body.schemas) || !body.schemas.includes(S_GROUP))
      throw bad("schemas must include the core Group schema", "invalidSyntax");
    const id = randomUUID();
    await this.commitGroup(
      id,
      {
        displayName:
          typeof body.displayName === "string" ||
          typeof body.displayName === "number"
            ? String(body.displayName)
            : "",
        externalId: str(body.externalId, 200, "externalId"),
        members: await this.memberIds(body.members),
      },
      true,
    );
    return this.getGroup(id);
  }
  async replaceGroup(id: string, raw: unknown) {
    await this.groupRow(id);
    const body = json(raw);
    await this.commitGroup(
      id,
      {
        displayName:
          typeof body.displayName === "string" ||
          typeof body.displayName === "number"
            ? String(body.displayName)
            : "",
        externalId: str(body.externalId, 200, "externalId"),
        members: await this.memberIds(body.members),
      },
      false,
    );
    return this.getGroup(id);
  }
  /** PATCH /Groups/{id}: rename, add members, remove members[value eq "id"], remove all members, replace members (Okta SCIM 2.0 reference). */
  async patchGroup(id: string, raw: unknown) {
    const g = await this.groupRow(id);
    const { schemas, Operations } = json(raw);
    if (!Array.isArray(schemas) || !schemas.includes(S_PATCH))
      throw bad("schemas must be the PatchOp message", "invalidSyntax");
    if (!Array.isArray(Operations) || !Operations.length)
      throw bad("Operations must be a list", "invalidSyntax");
    let name = g.display_name;
    let ext: string | null | undefined;
    let members = (
      await q<{ user_id: string }>(
        this.db,
        "SELECT user_id FROM scim_group_members WHERE group_id=$1",
        [id],
      )
    ).map((r) => r.user_id);
    for (const item of Operations as unknown[]) {
      const op = json(item);
      const kind =
        typeof op.op === "string" || typeof op.op === "number"
          ? String(op.op)
          : "";
      const lowerKind = kind.toLowerCase();
      const path =
        typeof op.path === "string" || typeof op.path === "number"
          ? String(op.path)
          : "";
      const lp = path.toLowerCase();
      const one1 = /^members\[value eq "([^"]+)"\]$/i.exec(path);
      if (lowerKind === "replace" && !path) {
        const value = op.value ?? {};
        if (typeof value !== "object")
          throw bad("The operation needs a value object", "invalidSyntax");
        const v = json(value);
        if (v.displayName !== undefined)
          name =
            typeof v.displayName === "string" ||
            typeof v.displayName === "number"
              ? String(v.displayName)
              : "";
        if (v.externalId !== undefined)
          ext = str(v.externalId, 200, "externalId");
        if (v.members !== undefined) members = await this.memberIds(v.members);
      } else if (
        (lowerKind === "replace" || lowerKind === "add") &&
        lp === "displayname"
      )
        name =
          typeof op.value === "string" || typeof op.value === "number"
            ? String(op.value)
            : "";
      else if (
        (lowerKind === "replace" || lowerKind === "add") &&
        lp === "externalid"
      )
        ext = str(op.value, 200, "externalId");
      else if (lowerKind === "add" && lp === "members")
        members = [
          ...new Set([...members, ...(await this.memberIds(op.value))]),
        ];
      else if (lowerKind === "replace" && lp === "members")
        members = await this.memberIds(op.value);
      else if (lowerKind === "remove" && one1)
        members = members.filter((m) => m !== one1[1]);
      else if (lowerKind === "remove" && lp === "members") {
        if (op.value === undefined) members = [];
        else {
          const drop = (Array.isArray(op.value) ? op.value : [op.value]).map(
            (m: unknown) => {
              const val = json(m).value;
              return typeof val === "string" || typeof val === "number"
                ? String(val)
                : "";
            },
          );
          members = members.filter((m) => !drop.includes(m));
        }
      } else if (lowerKind === "add" && !path && json(op.value).members)
        members = [
          ...new Set([
            ...members,
            ...(await this.memberIds(json(op.value).members)),
          ]),
        ];
      else
        throw bad(
          `Unsupported operation ${typeof op.op === "string" || typeof op.op === "number" ? String(op.op) : ""} ${path}`.trim(),
          "invalidPath",
        );
    }
    await this.commitGroup(
      id,
      { displayName: name, externalId: ext, members },
      false,
    );
    return this.getGroup(id);
  }
  /** DELETE /Groups/{id} (Okta "Unlink pushed group", delete in the app): the group goes and its members' roles are recomputed. */
  async deleteGroup(id: string) {
    await this.groupRow(id);
    const members = (
      await q<{ user_id: string }>(
        this.db,
        "SELECT user_id FROM scim_group_members WHERE group_id=$1",
        [id],
      )
    ).map((r) => r.user_id);
    await this.db.query("DELETE FROM scim_groups WHERE id=$1", [id]);
    for (const uid of members) await this.prov.applyScimGroups(uid);
    await this.audit.append({
      actorId: "scim",
      actorRoles: ["service"],
      action: "group.delete",
      resourceType: "group",
      resourceId: id,
      outcome: "success",
      detail: { members: members.length },
    });
  }

  // ---------- discovery (RFC 7644 sec. 4; RFC 7643 sec. 5 to 7) ----------

  serviceProviderConfig() {
    return {
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:ServiceProviderConfig"],
      documentationUri: `${this.base.replace(/\/scim\/v2$/, "")}/docs/PROVISIONING.md`,
      patch: { supported: true },
      bulk: { supported: false, maxOperations: 0, maxPayloadSize: 0 },
      filter: { supported: true, maxResults: 200 },
      changePassword: { supported: false },
      sort: { supported: false },
      etag: { supported: false },
      authenticationSchemes: [
        {
          type: "oauthbearertoken",
          name: "Bearer token",
          description:
            "A long random token set by the State, sent in the Authorization header.",
          primary: true,
        },
      ],
      meta: {
        resourceType: "ServiceProviderConfig",
        location: `${this.base}/ServiceProviderConfig`,
      },
    };
  }
  resourceTypes() {
    const rt = (
      id: string,
      endpoint: string,
      schema: string,
      ext?: string,
    ) => ({
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:ResourceType"],
      id,
      name: id,
      endpoint,
      schema,
      ...(ext ? { schemaExtensions: [{ schema: ext, required: false }] } : {}),
      meta: {
        resourceType: "ResourceType",
        location: `${this.base}/ResourceTypes/${id}`,
      },
    });
    const all = [
      rt("User", "/Users", S_USER, S_ENT),
      rt("Group", "/Groups", S_GROUP),
    ];
    return {
      schemas: [S_LIST],
      totalResults: all.length,
      startIndex: 1,
      itemsPerPage: all.length,
      Resources: all,
    };
  }
  schemas() {
    const a = (name: string, o: Record<string, unknown> = {}) => ({
      name,
      type: "string",
      multiValued: false,
      required: false,
      caseExact: false,
      mutability: "readWrite",
      returned: "default",
      uniqueness: "none",
      ...o,
    });
    const sub = (
      name: string,
      subAttributes: unknown[],
      o: Record<string, unknown> = {},
    ) => a(name, { type: "complex", subAttributes, ...o });
    const doc = (id: string, name: string, attributes: unknown[]) => ({
      schemas: ["urn:ietf:params:scim:schemas:core:2.0:Schema"],
      id,
      name,
      attributes,
      meta: { resourceType: "Schema", location: `${this.base}/Schemas/${id}` },
    });
    const all = [
      doc(S_USER, "User", [
        a("userName", {
          required: true,
          uniqueness: "server",
          description: "The person's work email address",
        }),
        sub("name", [a("givenName"), a("familyName")]),
        a("displayName"),
        sub(
          "emails",
          [a("value"), a("type"), a("primary", { type: "boolean" })],
          { multiValued: true },
        ),
        a("active", { type: "boolean" }),
        sub(
          "groups",
          [
            a("value", { mutability: "readOnly" }),
            a("display", { mutability: "readOnly" }),
          ],
          { multiValued: true, mutability: "readOnly" },
        ),
      ]),
      doc(S_GROUP, "Group", [
        a("displayName", { required: true, uniqueness: "server" }),
        sub(
          "members",
          [
            a("value", { mutability: "immutable" }),
            a("display", { mutability: "readOnly" }),
          ],
          { multiValued: true },
        ),
      ]),
      doc(S_ENT, "EnterpriseUser", [
        a("employeeNumber", {
          description: "The person's staff id in the eligibility system",
        }),
        a("department", { description: "Office" }),
        sub("manager", [a("value", { description: "The manager's staff id" })]),
      ]),
    ];
    return {
      schemas: [S_LIST],
      totalResults: all.length,
      startIndex: 1,
      itemsPerPage: all.length,
      Resources: all,
    };
  }
}
