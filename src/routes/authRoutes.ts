// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Public deployment settings and every sign-in route: password, authenticator codes, step-up, security keys, and the OIDC and SAML hand-offs.
 * @module routes/authRoutes
 * @remarks
 * Data handled: Passwords and one-time codes arrive in request bodies and go straight to the sign-in service; nothing is stored here. Session cookies are set HttpOnly and SameSite strict.
 * Access: public for the settings and sign-in start routes; the rest need a signed-in session at the stage shown (sign-in, authenticator set-up, or full). The services check the rest.
 */
import { pagesFor } from "../domain/pageRegistry.js";
import type { Hub } from "./hub.js";
import { z } from "zod";
import { AuthError } from "../auth/service.js";
import { stageMarks } from "../domain/stages.js";
import { openDecisions } from "../domain/deployment.js";

export function registerAuthRoutes(h: Hub): void {
  const { app, d, auth, bg, fed, wa, principalOf, need, ctxOf, setCookie } = h;
  const cookieName = d.cfg.auth.session.cookie;
  // ---------- public ----------
  app.get("/api/health", async () => ({ ok: true }));
  // What this deployment is and what its State has yet to decide. Needs a full session; holds no secrets.
  app.get("/api/config/deployment", async (req) => {
    await principalOf(req);
    return {
      tenantId: d.cfg.tenantId,
      brand: d.cfg.brand,
      environment: d.cfg.environment,
      roles: Object.keys(d.cfg.roles),
      stages: d.cfg.workflow.stages,
      openDecisions: openDecisions(d.cfg),
    };
  });
  app.get("/api/config/public", async () => ({
    brand: (({ emailSender: _e, ...b }) => b)(d.cfg.brand),
    vocabulary: d.cfg.vocabulary,
    stageMarks: stageMarks(d.cfg),
    environment: d.cfg.environment,
    callCenterEnabled:
      !!d.cfg.callCenter?.enabled && !!process.env.CALL_HASH_KEY,
    providers: fed.list(),
    mfaMethods: d.cfg.auth.mfa.methods,
    localSignIn: d.cfg.auth.localSignIn,
  }));
  app.get("/api/auth/providers", async () => fed.list());

  // ---------- authentication ----------
  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (req, reply) => {
      const b = z
        .object({
          email: z.string().email(),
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
      };
    },
  );
  app.get("/api/auth/me", async (req) => {
    const s = req.sess;
    if (!s) return { authenticated: false };
    const p = s.principal;
    const perms = [...auth.policy.permissionsOf(p)];
    return {
      authenticated: true,
      stage: s.stage,
      csrf: s.csrf,
      user: {
        id: s.user.id,
        email: s.user.email,
        name: s.user.display_name,
        office: s.user.office,
        roles: p.roles,
        kind: p.kind,
      },
      aal: p.aal,
      keyOnly: await auth.keyOnly(s.userId),
      notices: s.stage === "full" ? await auth.accountNotices(s.userId) : [],
      permissions: perms,
      pages: pagesFor(perms, {
        callCenter: !!d.cfg.callCenter?.enabled && !!process.env.CALL_HASH_KEY,
      }),
      stepUpValid: !!(
        p.mfaAt &&
        Date.now() - p.mfaAt.getTime() <= d.cfg.auth.mfa.stepUpMinutes * 60_000
      ),
    };
  });
  app.post("/api/auth/notices/:id/read", async (req) => {
    const s = req.sess;
    if (!s || s.stage !== "full")
      throw new AuthError("unauthenticated", "Sign in first", 401);
    await auth.markNoticeRead(s.userId, (req.params as { id: string }).id);
    return { ok: true };
  });
  app.post("/api/auth/logout", async (req, reply) => {
    if (req.sess) await auth.logout(req.sess.idHash, req.sess.userId);
    reply.clearCookie(cookieName, { path: "/" });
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
      const b = z
        .object({
          code: z.string().optional(),
          recoveryCode: z.string().optional(),
        })
        .parse(req.body);
      if (req.sess!.stage === "enroll")
        throw new AuthError(
          "enroll_first",
          "Set up an authenticator first",
          403,
        );
      if (b.recoveryCode) await auth.verifyRecovery(req.sess!, b.recoveryCode);
      else await auth.verifyTotp(req.sess!, b.code ?? "", "login");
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
    await wa.registerVerify(
      req.sess!,
      (req.body as any).response,
      (req.body as any).label,
    );
    return { ok: true };
  });
  app.post("/api/auth/webauthn/auth/options", async (req) =>
    wa.authOptions(req.sess!),
  );
  app.post("/api/auth/webauthn/auth/verify", async (req) => {
    await wa.authVerify(
      req.sess!,
      (req.body as any).response,
      (req.body as any).purpose === "stepup" ? "stepup" : "login",
    );
    return { ok: true };
  });

  app.get("/api/auth/oidc/:id/start", async (req, reply) =>
    reply.redirect(await fed.oidcStart((req.params as any).id)),
  );
  app.get("/api/auth/oidc/:id/callback", async (req, reply) => {
    const u = new URL(req.url, d.baseUrl);
    const s = await fed.oidcCallback((req.params as any).id, u, ctxOf(req));
    setCookie(reply, s.token);
    return reply.redirect("/");
  });
  // OpenID Connect Back-Channel Logout 1.0: the provider posts a form with a signed logout_token. No cookie and no CSRF token: the signature is the credential.
  app.post("/api/auth/oidc/:id/backchannel-logout", async (req, reply) => {
    const t = (req.body as { logout_token?: unknown } | undefined)
      ?.logout_token;
    reply.header("Cache-Control", "no-store");
    if (typeof t !== "string" || t.length > 16_000)
      return reply.status(400).send({ error: "invalid_request" });
    await fed.oidcBackchannelLogout((req.params as any).id, t);
    return reply.status(200).send();
  });
  app.get("/api/auth/saml/:id/login", async (req, reply) =>
    reply.redirect(await fed.samlStart((req.params as any).id)),
  );
  app.post("/api/auth/saml/:id/acs", async (req, reply) => {
    const s = await fed.samlAcs(
      (req.params as any).id,
      req.body as any,
      ctxOf(req),
    );
    setCookie(reply, s.token);
    return reply.redirect("/");
  });
}
