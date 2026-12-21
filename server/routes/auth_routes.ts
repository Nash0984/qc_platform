// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Public deployment settings and every sign-in route: password, setting your own password (first after a password an administrator set), passkeys and security keys, authenticator app codes for the roles allowed them, step-up, and the OIDC and SAML hand-offs.
 * @module routes/auth_routes
 * @remarks
 * Data handled: Passwords and one-time codes arrive in request bodies and go straight to the sign-in service; nothing is stored here. Session cookies are set HttpOnly and SameSite strict.
 * Access: public for the settings and sign-in start routes; the rest need a signed-in session at the stage shown (sign-in, authenticator set-up, or full). The services check the rest. /api/auth/me sends the pages and agency-assigned job functions for the signed-in person and, from the first role that sets one, the start kind and main menu keys (cut down to those pages, so it never widens access). A start route records the caller's own session only when it came from that same provider and is fully signed in, so the hourly check (DE-7.4) can keep it.
 */
import { pagesFor } from "../domain/page_registry.js";
import { PRACTICE_SANDBOX_ROLES } from "../../shared/practice.js";
import { ensurePracticeSandboxSeeded } from "../practice/sandbox_seed.js";
import type { Hub } from "./hub.js";
import type { FastifyReply, FastifyRequest } from "fastify";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { token } from "../auth/crypto.js";
import type { RoundTrip } from "../auth/federation.js";
import { z } from "zod";
import { AuthError } from "../auth/service.js";
import { currentPasswordMinimum } from "../auth/password_minimum.js";
import { stageMarks } from "../domain/stages.js";
import { openDecisions } from "../domain/deployment.js";
import { WhiteLabelService } from "../domain/white_label.js";

export function registerAuthRoutes(h: Hub): void {
  const {
    app,
    d,
    auth,
    bg,
    fed,
    wa,
    audit,
    principalOf,
    need,
    ctxOf,
    setCookie,
  } = h;
  const cookieName = d.cfg.auth.session.cookie;
  /**
   * The hourly provider check for a session from a State identity provider (DE-7.4), or null for any other session.
   * The web app takes the trip on the person's next page change after `earlyAt`, so few people are stopped in the middle of a form; at `dueAt` the server refuses everything else.
   */
  const recheckOf = (s: {
    idpProvider: string | null;
    recheckDueAt: Date | null;
    recheckDue: boolean;
  }) => {
    if (!s.idpProvider || !s.recheckDueAt) return null;
    const o = d.cfg.auth.oidc.providers.find((x) => x.id === s.idpProvider);
    const m = o
      ? null
      : d.cfg.auth.saml.providers.find((x) => x.id === s.idpProvider);
    if (!o && !m) return null;
    const period = d.cfg.auth.session.idpRecheckMinutes * 60_000;
    const lead = Math.min(10 * 60_000, period / 4);
    return {
      provider: s.idpProvider,
      label: (o ?? m)!.label,
      start: o
        ? `/api/auth/oidc/${encodeURIComponent(s.idpProvider)}/start`
        : `/api/auth/saml/${encodeURIComponent(s.idpProvider)}/login`,
      dueAt: s.recheckDueAt.toISOString(),
      earlyAt: new Date(s.recheckDueAt.getTime() - lead).toISOString(),
      due: s.recheckDue,
    };
  };
  // ---------- public ----------
  app.get("/api/health", { config: { public: true } }, async () => ({
    ok: true,
  }));
  // What this deployment is and what its State has yet to decide. Needs a full session; holds no secrets.
  app.get("/api/config/deployment", async (req) => {
    await principalOf(req);
    return {
      agencyId: d.cfg.agencyId,
      brand: d.cfg.brand,
      environment: d.cfg.environment,
      deploymentProfile: d.cfg.deploymentProfile
        ? {
            id: d.cfg.deploymentProfile.id,
            dataBoundary: d.cfg.deploymentProfile.dataBoundary,
            status: "declared_not_independently_verified",
          }
        : null,
      roles: Object.keys(d.cfg.roles),
      stages: d.cfg.workflow.stages,
      openDecisions: openDecisions(d.cfg),
    };
  });
  app.get("/api/config/public", { config: { public: true } }, async () => ({
    brand: (({ emailSender: _e, ...b }) => b)(d.cfg.brand),
    vocabulary: d.cfg.vocabulary,
    stageMarks: stageMarks(d.cfg),
    environment: d.cfg.environment,
    callCenterEnabled:
      !!d.cfg.callCenter?.enabled && !!process.env.CALL_HASH_KEY,
    providers: fed.list(),
    mfaMethods: d.cfg.auth.mfa.methods,
    localSignIn: d.cfg.auth.localSignIn,
    ownerLocalSignIn: d.cfg.softwareOwnership.localSignIn,
    practiceRegistration: d.cfg.auth.practiceRegistration,
    // The agency's own time zone, so screens count today, days left and the fiscal year as the server does.
    agencyTimeZone: d.cfg.accountManagement.workHours.timeZone,
  }));
  app.get("/api/auth/providers", { config: { public: true } }, async () =>
    fed.list(),
  );

  // ---------- authentication ----------
  app.post(
    "/api/auth/login",
    {
      config: { public: true, rateLimit: { max: 20, timeWindow: "1 minute" } },
    },
    async (req, reply) => {
      const b = z
        .object({
          // 254 characters is the longest address SMTP allows (RFC 5321, section 4.5.3.1.3); the cap keeps the audit record small.
          email: z.string().email().max(254),
          password: z.string().min(1).max(256),
        })
        .parse(req.body);
      await bg.sweep();
      const s = await auth.login(b.email, b.password, ctxOf(req));
      await bg.recordUse(b.email, req.ip);
      setCookie(reply, s.token);
      return {
        stage: s.stage,
        csrf: s.csrf,
        keyOnly: s.keyOnly,
        // The person must set their own password before the second sign-in step (an administrator set this one).
        mustChangePassword: s.mustChangePassword,
        ...(s.mustChangePassword
          ? { passwordRules: await passwordRules() }
          : {}),
      };
    },
  );
  /** The agency's password rules (auth.password) the screen shows before the person types a new one. */
  const passwordRules = async () => ({
    minLength: await currentPasswordMinimum(
      d.db,
      d.cfg.agencyId,
      d.cfg.auth.password.minLength,
    ),
    denyCommon: d.cfg.auth.password.denyCommon,
  });
  app.post(
    "/api/auth/password",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        operationId: "auth.changePassword",
        summary:
          "Set your own password: needed first after signing in with a password an administrator set",
        // Optional here so a caller who is not signed in hears "sign in" first; the handler requires both after the session check.
        body: z
          .object({
            currentPassword: z.string().optional(),
            newPassword: z.string().optional(),
          })
          .optional(),
        response: {
          200: z.object({
            ok: z.literal(true),
            stage: z.enum(["pending", "enroll", "full"]),
          }),
        },
      },
    },
    async (req) => {
      const s = req.sess;
      if (!s) throw new AuthError("unauthenticated", "Sign in first", 401);
      const b = z
        .object({
          currentPassword: z
            .string({ error: "Enter the password you signed in with." })
            .min(1, "Enter the password you signed in with.")
            .max(256),
          newPassword: z
            .string({ error: "Enter a new password." })
            .min(1, "Enter a new password.")
            .max(256, "Use a password of 256 characters or fewer."),
        })
        .parse(req.body ?? {});
      const done = await auth.changePassword(
        s,
        b.currentPassword,
        b.newPassword,
      );
      return { ok: true as const, ...done };
    },
  );
  app.get("/api/auth/me", { config: { public: true } }, async (req) => {
    const s = req.sess;
    if (!s) return { authenticated: false };
    // Until the person sets their own password, the web app learns only that, and the agency's password rules.
    if (s.user.must_change_password)
      return {
        authenticated: true,
        stage: s.stage,
        csrf: s.csrf,
        mustChangePassword: true,
        passwordRules: await passwordRules(),
      };
    // While the hourly check is due, the web app learns only that it must go back to the provider (DE-7.4).
    if (s.recheckDue)
      return {
        authenticated: true,
        stage: s.stage,
        csrf: s.csrf,
        recheck: recheckOf(s),
      };
    const p = s.principal;
    const perms = [...auth.policy.permissionsOf(p)];
    const effectiveRoles = auth.policy.effectiveRoles(p);
    const modules = await new WhiteLabelService(d.db, d.cfg, audit).modules();
    const PRACTICE_HIDDEN_PAGES = new Set([
      "accounts",
      "access",
      "security-notices",
      "access-reviews",
      "emergency",
      "ops",
      "eligibility-system",
      "second-look",
    ]);
    const basePages = pagesFor(perms, {
      callCenter: !!modules.find(
        (module) => module.id === "call-center" && module.enabled,
      ),
    });
    const pages = p.practice
      ? basePages.filter((page) => !PRACTICE_HIDDEN_PAGES.has(page.key))
      : basePages;
    // The first of the person's effective roles that sets a menu decides. Keys the person cannot open are dropped, so the menu never widens access.
    const menuRole = effectiveRoles.find((r) => d.cfg.roles[r]?.menu);
    const menu = menuRole ? d.cfg.roles[menuRole].menu! : null;
    const open = new Set(pages.map((page) => page.key));
    const jobFunctions = Object.entries(d.cfg.roleFunctions)
      .filter(([, roleIds]) =>
        effectiveRoles.some((role) => roleIds.includes(role)),
      )
      .map(([name]) => name);
    const practiceSandboxSeeded = p.practice
      ? await ensurePracticeSandboxSeeded(
          d.db,
          d.cfg,
          audit,
          s.userId,
          p.practiceRole ?? "qc_reviewer",
          p.practiceEpoch ?? 1,
        )
      : false;
    return {
      authenticated: true,
      practice: !!p.practice,
      ...(p.practice
        ? {
            practiceRole: p.practiceRole ?? "qc_reviewer",
            practiceRoles: [...PRACTICE_SANDBOX_ROLES],
            practiceSandboxSeeded,
          }
        : {}),
      stage: s.stage,
      csrf: s.csrf,
      user: {
        id: s.user.id,
        email: s.user.email,
        name: s.user.display_name,
        office: s.user.office,
        roles: p.practice ? effectiveRoles : p.roles,
        kind: p.kind,
      },
      aal: p.aal,
      // DE-7.4: when this session must next go back to the State's sign-in, and the address that starts the trip.
      recheck: recheckOf(s),
      keyOnly: await auth.keyOnly(s.userId),
      notices: s.stage === "full" ? await auth.accountNotices(s.userId) : [],
      permissions: perms,
      jobFunctions,
      softwareOwner: {
        enabled: auth.policy.isSoftwareOwner(p),
        soloApproval: auth.policy.soloOwner(p),
      },
      pages,
      menu: menu
        ? { start: menu.start, main: menu.main.filter((key) => open.has(key)) }
        : null,
      stepUpValid: !!(
        p.mfaAt &&
        Date.now() - p.mfaAt.getTime() <= d.cfg.auth.mfa.stepUpMinutes * 60_000
      ),
      stepUpProvider: (() => {
        const provider = d.cfg.auth.oidc.providers.find(
          (x) => x.id === s.idpProvider && x.trustIdpMfa,
        );
        return provider
          ? {
              label: provider.label,
              start: `/api/auth/oidc/${encodeURIComponent(provider.id)}/step-up`,
            }
          : null;
      })(),
    };
  });
  app.post("/api/auth/notices/:id/read", async (req) => {
    const s = req.sess;
    if (!s || s.stage !== "full")
      throw new AuthError("unauthenticated", "Sign in first", 401);
    await auth.markNoticeRead(s.userId, (req.params as { id: string }).id);
    return { ok: true };
  });
  app.post("/api/auth/logout", async (req) => {
    if (req.sess) await auth.logout(req.sess.idHash, req.sess.userId);
    return { ok: true };
  });
  app.post("/api/auth/mfa/totp/enroll/start", async (req) => {
    const s = req.sess!;
    return auth.startTotpEnroll(s, s.user.email);
  });
  app.post("/api/auth/mfa/totp/enroll/confirm", async (req) => {
    const b = z.object({ code: z.string() }).parse(req.body);
    return auth.confirmTotpEnroll(req.sess!, b.code, ctxOf(req));
  });
  app.post(
    "/api/auth/mfa/verify",
    { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
    async (req) => {
      const b = z.object({ code: z.string().optional() }).parse(req.body);
      const s = req.sess;
      if (!s) throw new AuthError("unauthenticated", "Sign in first", 401);
      if (s.stage === "enroll")
        throw new AuthError(
          "enroll_first",
          "Register a passkey or security key first",
          403,
        );
      await auth.verifyTotp(s, b.code ?? "", "login");
      return { ok: true };
    },
  );
  app.post(
    "/api/auth/stepup",
    { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } },
    async (req) => {
      const s = need(req);
      const b = z.object({ code: z.string() }).parse(req.body);
      await auth.verifyTotp(s, b.code, "stepup");
      return { ok: true };
    },
  );
  app.post("/api/auth/webauthn/register/options", async (req) =>
    wa.registerOptions(req.sess!, req.sess!.user.email),
  );
  app.post("/api/auth/webauthn/register/verify", async (req) => {
    const b = req.body as {
      response: RegistrationResponseJSON;
      label?: string;
    };
    await wa.registerVerify(req.sess!, b.response, b.label);
    return { ok: true };
  });
  app.post("/api/auth/webauthn/auth/options", async (req) =>
    wa.authOptions(req.sess!),
  );
  app.post("/api/auth/webauthn/auth/verify", async (req) => {
    const b = req.body as {
      response: AuthenticationResponseJSON;
      purpose?: string;
    };
    await wa.authVerify(
      req.sess!,
      b.response,
      b.purpose === "stepup" ? "stepup" : "login",
    );
    return { ok: true };
  });

  /** What a sign-in round trip carries: the page to come back to, and, for a signed-in person going back for the hourly check, which session (DE-7.4). */
  // One random value per browser ties each provider round trip to the browser that started it (RFC 9700 sec. 4.7.1).
  // SameSite=None over https because a SAML provider returns with a cross-site POST; HttpOnly, Secure, 10 minutes.
  // Over https the name takes the __Host- prefix (Secure, path /, no Domain), so a sibling site cannot plant a known value.
  const tripSecure =
    d.secureCookies ?? new URL(d.baseUrl).protocol === "https:";
  const tripCookie = `${tripSecure ? "__Host-" : ""}${cookieName}_trip`;
  const tripSameSite: "none" | "lax" = tripSecure ? "none" : "lax";
  const tripCookieOpts = {
    httpOnly: true,
    secure: tripSecure,
    sameSite: tripSameSite,
    path: "/",
    maxAge: 600,
  };
  const browserOf = (req: FastifyRequest, reply: FastifyReply): string => {
    const have = req.cookies[tripCookie];
    const v = have && /^[A-Za-z0-9_-]{43}$/.test(have) ? have : token(32);
    reply.setCookie(tripCookie, v, tripCookieOpts);
    return v;
  };
  const tripOf = (req: FastifyRequest, reply: FastifyReply): RoundTrip => ({
    browser: browserOf(req, reply),
    returnTo: (req.query as { return?: unknown } | undefined)?.return as
      string | undefined,
    sessionHash:
      req.sess &&
      req.sess.idpProvider === (req.params as { id: string }).id &&
      req.sess.stage === "full"
        ? req.sess.idHash
        : undefined,
  });
  const backTo = (s: { returnTo?: string }) =>
    s.returnTo ? `/#${s.returnTo}` : "/";
  /** A failed provider return lands on the sign-in screen with a short code the screen turns into a plain message. Only known codes pass; nothing from the request is echoed. */
  const SIGNIN_CODES = new Set([
    "idp_refused",
    "bad_state",
    "saml_invalid",
    "disabled",
    "no_role",
    "no_account",
    "identity_in_use",
    "step_up_identity_changed",
    "step_up_assurance_required",
    "step_up_session_changed",
  ]);
  const failedSignIn = async (
    req: FastifyRequest,
    reply: FastifyReply,
    e: unknown,
  ) => {
    if (!(e instanceof AuthError)) throw e;
    if (e.code.startsWith("step_up_"))
      await h.audit.append({
        actorId: req.sess?.userId,
        action: "auth.mfa.stepup",
        outcome: "deny",
        detail: { provider: (req.params as { id: string }).id, reason: e.code },
      });
    // Refusals the account model has not already logged (a return from another browser, a reused or unrequested answer, the provider saying no).
    if (["bad_state", "saml_invalid", "idp_refused"].includes(e.code))
      await h.audit.append({
        action: "auth.federated",
        outcome: "failure",
        detail: { provider: (req.params as { id: string }).id, reason: e.code },
      });
    return reply.redirect(
      `/?signin=${SIGNIN_CODES.has(e.code) ? e.code : "failed"}`,
    );
  };
  app.get(
    "/api/auth/oidc/:id/start",
    { config: { public: true } },
    async (req, reply) =>
      reply.redirect(
        await fed.oidcStart(
          (req.params as { id: string }).id,
          tripOf(req, reply),
        ),
      ),
  );
  app.get("/api/auth/oidc/:id/step-up", async (req, reply) => {
    const session = need(req);
    const id = (req.params as { id: string }).id;
    const provider = d.cfg.auth.oidc.providers.find(
      (item) => item.id === id && item.trustIdpMfa,
    );
    if (!provider || session.stage !== "full" || session.idpProvider !== id)
      throw new AuthError(
        "step_up_provider_unavailable",
        "This sign-in provider cannot confirm a fresh sign-in step for this account.",
        403,
      );
    return reply.redirect(
      await fed.oidcStart(id, {
        ...tripOf(req, reply),
        stepUp: true,
      }),
    );
  });
  app.get(
    "/api/auth/oidc/:id/callback",
    { config: { public: true } },
    async (req, reply) => {
      const u = new URL(req.url, d.baseUrl);
      let s;
      try {
        s = await fed.oidcCallback(
          (req.params as { id: string }).id,
          u,
          ctxOf(req),
          req.cookies[tripCookie],
        );
      } catch (e) {
        return failedSignIn(req, reply, e);
      }
      setCookie(reply, s.token);
      return reply.redirect(backTo(s));
    },
  );
  // OpenID Connect Back-Channel Logout 1.0: the provider posts a form with a signed logout_token. No cookie and no CSRF token: the signature is the credential.
  app.post(
    "/api/auth/oidc/:id/backchannel-logout",
    { config: { public: true } },
    async (req, reply) => {
      const t = (req.body as { logout_token?: unknown } | undefined)
        ?.logout_token;
      reply.header("Cache-Control", "no-store");
      if (typeof t !== "string" || t.length > 16_000)
        return reply.status(400).send({ error: "invalid_request" });
      await fed.oidcBackchannelLogout((req.params as { id: string }).id, t);
      return reply.status(200).send();
    },
  );
  app.get(
    "/api/auth/saml/:id/login",
    { config: { public: true } },
    async (req, reply) =>
      reply.redirect(
        await fed.samlStart(
          (req.params as { id: string }).id,
          tripOf(req, reply),
        ),
      ),
  );
  app.post(
    "/api/auth/saml/:id/acs",
    { config: { public: true } },
    async (req, reply) => {
      let s;
      try {
        s = await fed.samlAcs(
          (req.params as { id: string }).id,
          req.body as { SAMLResponse: string },
          ctxOf(req),
          req.cookies[tripCookie],
        );
      } catch (e) {
        return failedSignIn(req, reply, e);
      }
      setCookie(reply, s.token);
      return reply.redirect(backTo(s));
    },
  );
}
