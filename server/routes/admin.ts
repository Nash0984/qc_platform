// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Administration routes: accounts, roles, the list and decision of privileged role requests, service keys, the sign-in reset after a lost passkey or security key, the configuration view, and the audit log and its check.
 * @module routes/admin
 * @remarks
 * Data handled: Account details (names, emails, roles, reviewer grades), role requests with the decider's reason, and the audit log, shown with the name of the person behind each entry and what it is about (a person's name, or a case's review number). No other case data.
 * Access: user:admin for accounts, roles and the list of the latest role changes (taken from the audit log; the rest of the log stays closed to administrators). A privileged role an administrator gives here waits for the role of gate HG-14 (security manager), who does not hold user:admin, is neither the requester nor the person, and confirmed a second factor recently; an explicitly authorized solo software owner can use the single-actor exception, recorded in the request row and audit log. The decision needs a reason of 3 to 500 characters, checked in AuthService.decideRoleGrant. The list of waiting requests needs user:admin, HG-14's role or the software-owner role; owner decisions still pass through the configured solo-approval and database checks. A turned-off account with a privileged role is not turned back on here; the administrator sends a role request for it (the roles route), and approval turns it on. The break-glass account is turned on, given roles and has its sign-in reset only through the break-glass routes, so those routes here refuse it; turning it off here goes through BreakGlassService.stop, which ends its open request. Turning any account off or back on needs a reason of 3 to 500 characters, kept on the audit row. user:reset_sign_in with gate HG-13 for the sign-in reset (checked in AuthService.resetSignIn), config:read for the configuration view, audit:read for the log and audit:verify for the check.
 */
import type { FastifyRequest } from "fastify";
import type { Hub } from "./hub.js";
import { z } from "zod";
import { one, q } from "../db/client.js";
import { AuthError, LAST_WATCHERS, NO_USER } from "../auth/service.js";
import { DomainError } from "../domain/cases.js";
import type { Principal } from "../policy/permissions.js";

/** What a person without user:admin is told when they try to change an account. */
const NOT_ADMIN =
  "An agency administrator makes account changes. Ask one to make this change.";

const idOf = (req: FastifyRequest) => (req.params as { id: string }).id;

/** The signed-in person, who must hold this permission; otherwise 403 that says whom to ask. A refusal is logged when `deny` names the action. */
async function mustHold(
  h: Hub,
  req: FastifyRequest,
  perm: string,
  ask: string,
  deny?: string,
): Promise<Principal> {
  const p = await h.principalOf(req);
  if (h.auth.policy.has(p, perm)) return p;
  if (deny)
    await h.audit.append({ actorId: p.id, action: deny, outcome: "deny" });
  throw new AuthError("forbidden", ask, 403);
}

/** The signed-in person, who must hold user:admin. A refusal is logged when `deny` names the action. */
const mustBeAdmin = (h: Hub, req: FastifyRequest, deny?: string) =>
  mustHold(h, req, "user:admin", NOT_ADMIN, deny);

/** The account must belong to this agency (users.agency_id), or the route answers 404. */
async function mustBeAgencyUser(h: Hub, id: string): Promise<void> {
  if (
    !(await one(
      h.d.db,
      "SELECT 1 AS x FROM users WHERE id=$1 AND agency_id=$2",
      [id, h.d.cfg.agencyId],
    ))
  )
    throw new DomainError("not_found", NO_USER, 404);
}

/** The break-glass account changes only through BreakGlassService, where two other people approve each use (CWE-863). Refuses and logs any other change. */
async function refuseBreakGlass(
  h: Hub,
  actorId: string,
  userId: string,
  action: string,
): Promise<void> {
  if (!(await h.bg.isAccount(userId))) return;
  await h.audit.append({
    actorId,
    action,
    resourceType: "user",
    resourceId: userId,
    outcome: "deny",
    detail: { reason: "break_glass_account" },
  });
  throw new DomainError(
    "break_glass_account",
    "This is the emergency account. Change it on the Emergency access page, where two other people approve each use.",
    403,
  );
}

/** At least two people must keep receiving security notices (NIST 800-53 AC-2(12)(b)), so a notice about either still reaches someone. */
async function keepWatchers(
  h: Hub,
  actorId: string,
  userId: string,
): Promise<void> {
  if (!(await h.auth.leavesTooFewWatchers(userId))) return;
  await h.audit.append({
    actorId,
    action: "user.change",
    resourceType: "user",
    resourceId: userId,
    outcome: "deny",
    detail: { why: "too few left to receive security notices" },
  });
  throw new DomainError("last_watchers", LAST_WATCHERS, 409);
}

async function listUsers(h: Hub, req: FastifyRequest) {
  await mustBeAdmin(h, req);
  const rows = await q<{
    id: string;
    email: string;
    display_name: string;
    kind: "human" | "service";
    status: "active" | "disabled" | "pending";
    office: string | null;
    locked_until: Date | null;
    grade: string | null;
    idp_issuer: string | null;
    idp_subject: string | null;
    roles: string | null;
    totp: boolean;
    keys: number | null;
  }>(
    h.d.db,
    `SELECT u.id, u.email, u.display_name, u.kind, u.status, u.office, u.locked_until, u.grade, u.idp_issuer, u.idp_subject,
      (SELECT string_agg(role_id, ',') FROM user_roles WHERE user_id=u.id) AS roles,
      EXISTS(SELECT 1 FROM totp_secrets t WHERE t.user_id=u.id AND t.confirmed_at IS NOT NULL) AS totp,
      (SELECT COUNT(*) FROM webauthn_credentials w WHERE w.user_id=u.id) AS keys FROM users u WHERE u.agency_id=$1 ORDER BY u.display_name`,
    [h.d.cfg.agencyId],
  );
  return rows.map(({ idp_issuer, idp_subject, ...r }) => ({
    ...r,
    roles: (r.roles ?? "").split(",").filter(Boolean),
    keys: Number(r.keys),
    agencyMfa:
      r.kind === "human" && idp_subject
        ? (h.d.cfg.auth.oidc.providers.find(
            (provider) =>
              provider.issuer === idp_issuer && provider.trustIdpMfa,
          )?.label ?? null)
        : null,
  }));
}

/** The privileged roles an administrator gave that wait for the role of gate HG-14, and their request (SEC-101(c)). */
const HeldGrant = z
  .object({
    id: z.string().describe("The role request."),
    roles: z.array(z.string()).describe("The privileged roles that wait."),
  })
  .describe(
    "Present when a privileged role waits for the role of gate HG-14, or when a turned-off account waits to be turned back on.",
  );
// Reply schemas only: the body is checked after sign-in, so a caller who is not signed in or not an administrator hears that first.
const createUserSchema = {
  operationId: "admin.createUser",
  summary:
    "Create an account; a privileged role in it waits for the role of gate HG-14",
  response: {
    200: z.object({ id: z.string(), roleGrant: HeldGrant.optional() }),
  },
};
const setRolesSchema = {
  operationId: "admin.setRoles",
  summary:
    "Replace an account's roles; a privileged role added here, or kept on a turned-off account, waits for the role of gate HG-14",
  response: {
    200: z.object({ ok: z.literal(true), roleGrant: HeldGrant.optional() }),
  },
};

async function createUser(h: Hub, req: FastifyRequest) {
  const p = await mustBeAdmin(h, req, "user.create");
  const b = z
    .object({
      email: z.string().email(),
      name: z.string().min(1),
      password: z.string().optional(),
      roles: z.array(z.string()).min(1),
      office: z.string().optional(),
    })
    .parse(req.body);
  // A privileged role waits for the role of gate HG-14 (SEC-101(c)); the reply names the request so the page can say so.
  return h.auth.createAccount({ ...b, mustChange: true, actorId: p.id });
}

async function setRoles(h: Hub, req: FastifyRequest) {
  const p = await mustBeAdmin(h, req);
  const id = idOf(req);
  const b = z.object({ roles: z.array(z.string()).min(1) }).parse(req.body);
  await refuseBreakGlass(h, p.id, id, "user.roles");
  // setRoles keeps two people receiving security notices, counting only the roles that apply now.
  return { ok: true as const, ...(await h.auth.setRoles(id, b.roles, p.id)) };
}

// ---------- privileged role requests: gate HG-14 or the configured owner exception decides (SEC-101(c), NIST 800-53 AC-5) ----------
const RoleGrant = z.object({
  id: z.string(),
  userId: z.string().describe("The account the roles are for."),
  userName: z.string(),
  roles: z
    .array(z.string())
    .describe(
      "The full role set the person gets on approval, which replaces their roles now.",
    ),
  requestedBy: z.string().describe("The administrator who asked."),
  requestedByName: z.string(),
  requestedAt: z.string().describe("When the request was made (ISO 8601)."),
});
const listGrantsSchema = {
  operationId: "admin.listRoleGrants",
  summary:
    "List the privileged role requests that wait for the role of gate HG-14",
  response: { 200: z.array(RoleGrant) },
};
// A loose id, so a caller who is not signed in hears "sign in required" first; AuthService.decideRoleGrant checks the id after sign-in, with a deny row.
const GrantParams = z.object({
  id: z.string().describe("The role request to decide."),
});
const ASK_GRANT_REASON =
  "Enter why you are approving or refusing this role request, in 3 to 500 characters.";
const GrantDecision = z.object({
  decision: z.enum(["approve", "refuse"], {
    error: "Choose approve or refuse, then send again.",
  }),
  reason: z
    .string({ error: ASK_GRANT_REASON })
    .trim()
    .min(3, ASK_GRANT_REASON)
    .max(500, ASK_GRANT_REASON),
});
const decideGrantSchema = {
  operationId: "admin.decideRoleGrant",
  summary:
    "Approve or refuse a privileged role request at gate HG-14 or, when configured, as an explicitly audited solo software owner; approval turns a turned-off account back on",
  params: GrantParams,
  // Every field is optional here so a caller who is not signed in gets "sign in required"; both are required and checked after sign-in.
  body: z
    .object({
      decision: z
        .enum(["approve", "refuse"])
        .optional()
        .describe(
          "approve replaces the roles with the set asked for; refuse leaves the account as it is.",
        ),
      // No length limit here: the handler checks 3 to 500 characters after sign-in and says what to enter.
      reason: z
        .string()
        .optional()
        .describe("Why. Required, 3 to 500 characters."),
    })
    .optional(),
  response: {
    200: z.object({
      ok: z.literal(true),
      status: z.enum(["approved", "refused"]),
      roles: z.array(z.string()),
    }),
  },
};

/** Administrators, the role that decides at gate HG-14, and the software owner can read the waiting list. */
async function listRoleGrants(h: Hub, req: FastifyRequest) {
  const p = await h.principalOf(req);
  const decider = h.auth.policy.gate("HG-14").requiredRole;
  if (
    !h.auth.policy.has(p, "user:admin") &&
    !p.roles.includes(decider) &&
    !h.auth.policy.isSoftwareOwner(p)
  )
    throw new AuthError(
      "forbidden",
      "This queue is only available to administrators, the configured role approver, and the software owner.",
      403,
    );
  return h.auth.pendingRoleGrants();
}

/** The decider's rights (gate HG-14) are checked in AuthService.decideRoleGrant, which logs every refusal. */
async function decideRoleGrant(h: Hub, req: FastifyRequest) {
  const p = await h.principalOf(req);
  const r = GrantDecision.safeParse(req.body ?? {});
  // Someone who may not decide hears that first, before what to fix in the body.
  if (!r.success) await h.auth.mustDecideGrants(p, idOf(req));
  if (!r.success)
    throw new DomainError(
      "invalid",
      r.error.issues[0]?.message ?? ASK_GRANT_REASON,
      400,
    );
  const id = GrantParams.parse(req.params).id;
  const done = await h.auth.decideRoleGrant(
    p,
    id,
    r.data.decision,
    r.data.reason,
  );
  return { ok: true as const, ...done };
}

/** Why an account is turned off or back on: required, 3 to 500 characters, because the audit row keeps it as the reason (NIST 800-53 AC-2). The errors say what to enter. */
function statusReason(doing: "turning off" | "turning on") {
  const ask = `Enter why you are ${doing} this account, in 3 to 500 characters.`;
  return z.object({
    reason: z.string({ error: ask }).trim().min(3, ask).max(500, ask),
  });
}

async function disableUser(h: Hub, req: FastifyRequest) {
  const p = await mustBeAdmin(h, req);
  const id = idOf(req);
  if (id === p.id)
    throw new DomainError(
      "self",
      "Ask another administrator to turn off your account.",
      400,
    );
  const b = statusReason("turning off").parse(req.body ?? {});
  await mustBeAgencyUser(h, id);
  // Emergency stop: the break-glass account is turned off through its own service, which also ends the open request (NIST 800-53 AC-2(3), AC-14).
  if (await h.bg.isAccount(id)) {
    await h.bg.stop(p, b.reason);
    return { ok: true };
  }
  await keepWatchers(h, p.id, id);
  await h.auth.disableAccount(id, { actorId: p.id, reason: b.reason });
  return { ok: true };
}

/** Turning an account back on: an administrator's decision, with a reason, never on their own account (NIST 800-53 AC-2). */
async function enableUser(h: Hub, req: FastifyRequest) {
  const p = await mustBeAdmin(h, req, "user.enable");
  const id = idOf(req);
  if (id === p.id)
    throw new DomainError(
      "self",
      "Ask another administrator to turn your account back on.",
      400,
    );
  const b = statusReason("turning on").parse(req.body ?? {});
  await mustBeAgencyUser(h, id);
  await refuseBreakGlass(h, p.id, id, "user.enable");
  // enableAccount refuses a turned-off account with a privileged role: it comes back on only through a role request that gate HG-14 approves (NIST 800-53 AC-5, AC-2(7)).
  await h.auth.enableAccount(id, { actorId: p.id, reason: b.reason });
  return { ok: true };
}

async function createApiKey(h: Hub, req: FastifyRequest) {
  const p = await mustBeAdmin(h, req);
  const id = idOf(req);
  const u = await one<{ kind: "human" | "service" }>(
    h.d.db,
    "SELECT kind FROM users WHERE id=$1 AND agency_id=$2",
    [id, h.d.cfg.agencyId],
  );
  if (u?.kind !== "service")
    throw new DomainError(
      "not_service",
      "Choose a service account. API keys are for service accounts only.",
      400,
    );
  return { key: await h.auth.createApiKey(id, "adapter key", p.id) };
}

// NIST SP 800-63B-4 sec. 4.2: a security manager resets a lost key; the person registers a new one at their next sign-in.
const ResetParams = z.object({
  id: z.string().max(80).describe("The account whose sign-in is reset."),
});
const ResetReason = z.object({
  reason: z
    .string({ error: "Say why you are resetting this sign-in." })
    .trim()
    .min(3, "Say why you are resetting this sign-in.")
    .max(
      500,
      "Say why you are resetting this sign-in, in 500 characters or fewer.",
    ),
});
const resetSchema = {
  operationId: "admin.resetSignIn",
  summary:
    "Reset another person's passkeys, security keys and authenticator app after a lost key, and end their sessions",
  params: ResetParams,
  // Every field is optional here so a caller who is not signed in gets "sign in required"; the reason is required and checked after sign-in.
  body: z
    .object({
      reason: z
        .string()
        .optional()
        .describe("Why the sign-in is reset. Required, 3 to 500 characters."),
    })
    .optional(),
  response: {
    200: z.object({
      ok: z.literal(true),
      passkeys: z
        .number()
        .int()
        .describe("Passkeys and security keys removed."),
      appCode: z
        .boolean()
        .describe("Whether an authenticator app was removed."),
      sessions: z.number().int().describe("Sessions ended."),
    }),
  },
};

async function resetSignIn(h: Hub, req: FastifyRequest) {
  const p = await h.principalOf(req);
  const r = ResetReason.safeParse(req.body ?? {});
  if (!r.success)
    throw new DomainError(
      "invalid",
      r.error.issues[0]?.message ?? "Say why you are resetting this sign-in.",
      400,
    );
  const id = ResetParams.parse(req.params).id;
  // The break-glass account's sign-in changes only through BreakGlassService. Someone without the right is refused by resetSignIn as before.
  if (h.auth.policy.has(p, "user:reset_sign_in"))
    await refuseBreakGlass(h, p.id, id, "auth.mfa.reset");
  const done = await h.auth.resetSignIn(p, id, r.data.reason);
  return { ok: true as const, ...done };
}

/** The agency's settings without provider secrets: each sign-in provider shows only its id and label. */
const ROLE_CHANGES_SHOWN = 20;
const RoleChange = z.object({
  at: z.string().describe("When the roles changed."),
  account: z.string().describe("Whose roles changed."),
  by: z.string().describe("Who changed them."),
  added: z.array(z.string()).describe("Roles added."),
  removed: z.array(z.string()).describe("Roles removed."),
});
const listRoleChangesSchema = {
  operationId: "admin.listRoleChanges",
  summary: "List the latest role changes, with who made each one",
  response: { 200: z.array(RoleChange) },
};

/** An administrator sees the record of role changes, their own work, without reading the rest of the audit log (NIST 800-53 AC-5 keeps those two jobs apart). */
async function listRoleChanges(h: Hub, req: FastifyRequest) {
  await mustBeAdmin(h, req);
  const rows = await h.audit.recentSuccesses("user.roles", ROLE_CHANGES_SHOWN);
  const ids = [
    ...new Set(
      rows.flatMap((r) => [r.actor_id, r.resource_id]).filter(Boolean),
    ),
  ];
  const people = await q<{ id: string; display_name: string }>(
    h.d.db,
    "SELECT id, display_name FROM users WHERE agency_id=$1 AND id = ANY($2)",
    [h.d.cfg.agencyId, ids],
  );
  const names = new Map(people.map((n) => [n.id, n.display_name]));
  return rows.map((r) => {
    const d = JSON.parse(r.detail) as { added?: string[]; removed?: string[] };
    return {
      at: new Date(r.ts).toISOString(),
      account: names.get(r.resource_id ?? "") ?? "An account",
      by: names.get(r.actor_id ?? "") ?? "The agency sign-in system",
      added: d.added ?? [],
      removed: d.removed ?? [],
    };
  });
}

async function viewConfig(h: Hub, req: FastifyRequest) {
  await mustHold(
    h,
    req,
    "config:read",
    "Ask an agency administrator for access to the settings.",
  );
  const { auth: a, ...rest } = h.d.cfg;
  const pick = (x: { id: string; label: string }) => ({
    id: x.id,
    label: x.label,
  });
  return {
    ...rest,
    auth: {
      ...a,
      oidc: { providers: a.oidc.providers.map(pick) },
      saml: { providers: a.saml.providers.map(pick) },
    },
  };
}

async function viewAudit(h: Hub, req: FastifyRequest) {
  await mustHold(
    h,
    req,
    "audit:read",
    "Ask your security manager for access to the audit log.",
  );
  // The log stores only the actor's id; the reader also needs the name. Names are read at view time and never written into the log.
  const rows = await h.audit.recent(300);
  const ids = [...new Set(rows.map((r) => r.actor_id).filter(Boolean))];
  const names = ids.length
    ? await q<{ id: string; display_name: string }>(
        h.d.db,
        "SELECT id, display_name FROM users WHERE agency_id=$1 AND id = ANY($2)",
        [h.d.cfg.agencyId, ids],
      )
    : [];
  const byId = new Map(names.map((n) => [n.id, n.display_name]));
  // What each entry is about, in words: the person's name for an account, the review number for a case. Read at view time, never written into the log.
  const ofType = (t: string) => [
    ...new Set(
      rows.flatMap((r) =>
        r.resource_type === t && r.resource_id ? [r.resource_id] : [],
      ),
    ),
  ];
  const people = ofType("user");
  const cases = ofType("case");
  const about = new Map<string, string>([
    ...(people.length
      ? await q<{ id: string; display_name: string }>(
          h.d.db,
          "SELECT id, display_name FROM users WHERE agency_id=$1 AND id = ANY($2)",
          [h.d.cfg.agencyId, people],
        )
      : []
    ).map((n) => [`user:${n.id}`, n.display_name] as [string, string]),
    ...(cases.length
      ? await q<{ id: string; review_no: string }>(
          h.d.db,
          "SELECT id, review_no FROM cases WHERE agency_id=$1 AND id = ANY($2)",
          [h.d.cfg.agencyId, cases],
        )
      : []
    ).map((c) => [`case:${c.id}`, `Review ${c.review_no}`] as [string, string]),
  ]);
  return {
    rows: rows.map((r) => ({
      ...r,
      actor_name: r.actor_id ? (byId.get(r.actor_id) ?? null) : null,
      resource_name:
        r.resource_type && r.resource_id
          ? (about.get(`${r.resource_type}:${r.resource_id}`) ?? null)
          : null,
    })),
  };
}

async function verifyAudit(h: Hub, req: FastifyRequest) {
  const p = await mustHold(
    h,
    req,
    "audit:verify",
    "Ask your security manager for access to check the audit log.",
  );
  const r = await h.audit.verify();
  await h.audit.append({
    actorId: p.id,
    action: "audit.verify",
    outcome: r.ok ? "success" : "failure",
    detail: r,
  });
  return r;
}

export function registerAdminRoutes(h: Hub): void {
  const { app } = h;
  // ---------- administration: accounts, roles, audit (no case access) ----------
  app.get("/api/admin/users", (req) => listUsers(h, req));
  app.post("/api/admin/users", { schema: createUserSchema }, (req) =>
    createUser(h, req),
  );
  app.post("/api/admin/users/:id/roles", { schema: setRolesSchema }, (req) =>
    setRoles(h, req),
  );
  app.post("/api/admin/users/:id/disable", (req) => disableUser(h, req));
  app.post("/api/admin/users/:id/enable", (req) => enableUser(h, req));
  app.post(
    "/api/admin/users/:id/reset-sign-in",
    { schema: resetSchema },
    (req) => resetSignIn(h, req),
  );
  app.post("/api/admin/users/:id/api-key", (req) => createApiKey(h, req));
  app.get("/api/admin/role-changes", { schema: listRoleChangesSchema }, (req) =>
    listRoleChanges(h, req),
  );
  app.get("/api/admin/role-grants", { schema: listGrantsSchema }, (req) =>
    listRoleGrants(h, req),
  );
  app.post(
    "/api/admin/role-grants/:id/decide",
    { schema: decideGrantSchema },
    (req) => decideRoleGrant(h, req),
  );
  app.get("/api/admin/config", (req) => viewConfig(h, req));
  app.get("/api/audit", (req) => viewAudit(h, req));
  app.get("/api/audit/verify", (req) => verifyAudit(h, req));
}
