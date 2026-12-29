// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The gate in front of every request: security headers (@fastify/helmet), the Fetch Metadata check that refuses changes started by another site, the error handler, the session, CSRF and sign-in stage checks, and the helpers that say who is calling.
 * @module routes/gate
 * @see DE-7.4
 * @remarks
 * Data handled: Session tokens are read from an HttpOnly cookie and looked up hashed; service keys are checked here before any route runs. Error replies never include internal detail; an unexpected fault is logged through the app logger, which removes the row values a database error carries, and a duplicate of a unique value answers 409.
 * Access: checks sign-in, CSRF and completed multi-factor sign-in for every /api route except the short public list; a session from a State identity provider whose hourly check is due may only sign out until the provider confirms the person again; a person who signed in with a password an administrator set may only sign out or set their own password until they do; service keys skip cookies and CSRF but must be valid.
 */
import type {
  FastifyError,
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
} from "fastify";
import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Principal } from "../policy/permissions.js";
import {
  AuthError,
  PASSWORD_FIRST_MESSAGE,
  type AuthService,
} from "../auth/service.js";
import { DomainError } from "../domain/cases.js";
import { S_ERROR, ScimError } from "../auth/scim.js";
import type { Deps } from "./hub.js";
import helmet from "@fastify/helmet";
import {
  practiceAgencyIdFor,
  runInPracticeSandbox,
  runOutsidePracticeSandbox,
} from "../practice/sandbox_context.js";
import { practiceBlockedReason } from "../practice/sandbox_guard.js";

/**
 * Style sources for the web app. 'unsafe-inline' stays: without it, a Playwright load of the built app on 2026-10-30 found 2 CSP violations on
 * each of the sign-in page, Home, Letters, Policy chat and My account. sonner 2 (`portal/components/ui/sonner.tsx`) adds a `<style>` element
 * when it loads, and react-remove-scroll (under `portal/components/ui/dialog.tsx` and `sheet.tsx`) adds one when a dialog opens.
 */
const STYLE_SRC = ["'self'", "'unsafe-inline'"];
/** Methods that only read. Every other method changes something. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);
/** The SAML return: a form POST from the identity provider, cross-site by design (SAML 2.0 HTTP-POST binding). */
const SAML_RETURN = /^\/api\/auth\/saml\/[^/]+\/acs$/;

export async function installGate(
  app: FastifyInstance,
  d: Deps,
  auth: AuthService,
  secure: boolean,
) {
  // Over https the cookie takes the __Host- prefix: the browser then refuses any cookie of that name set by a sibling site or for a wider path.
  const cookieName = (secure ? "__Host-" : "") + d.cfg.auth.session.cookie;
  // Security headers on every reply, set by @fastify/helmet 13.2.0 (helmet 8.3.0). Only the choices that differ from helmet's defaults are listed.
  // CSP Level 3 (W3C); Cross-Origin-Opener-Policy and Cross-Origin-Resource-Policy same-origin and Origin-Agent-Cluster (helmet defaults);
  // Strict-Transport-Security only over https (RFC 6797 sec. 7.2: a host sends it only over a secure transport).
  await app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "data:"],
        styleSrc: STYLE_SRC,
        scriptSrc: ["'self'"],
        connectSrc: ["'self'"],
        frameSrc: ["'self'"],
        workerSrc: ["'self'", "blob:"],
        frameAncestors: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
      },
    },
    xFrameOptions: { action: "deny" },
    referrerPolicy: { policy: "no-referrer" },
    strictTransportSecurity: secure
      ? { maxAge: 31_536_000, includeSubDomains: true }
      : false,
  });
  app.addHook("onSend", async (_req, reply) => {
    // Case data is never cached. The one exception is the built web app, whose static handler sets its own caching below.
    if (!reply.getHeader("cache-control"))
      reply.header("Cache-Control", "no-store");
  });

  app.setErrorHandler((err: FastifyError, req, reply) => {
    // SCIM clients read SCIM error bodies (RFC 7644 sec. 3.12), including for a body that fails before any route runs (bad JSON, too large).
    if (req.url.startsWith("/scim/v2/")) {
      const status =
        err instanceof ScimError
          ? err.status
          : err.statusCode && err.statusCode < 500
            ? err.statusCode
            : 500;
      if (status >= 500) req.log.error({ err }, "scim request failed");
      const scimType =
        err instanceof ScimError
          ? err.scimType
          : status === 400
            ? "invalidSyntax"
            : undefined;
      const detail =
        err instanceof ScimError
          ? err.message
          : status === 413
            ? "The request body is too large"
            : status < 500
              ? "The request body is not valid JSON"
              : "Something went wrong on our side. Try again; if it keeps failing, tell the platform team.";
      return reply
        .status(status)
        .header("content-type", "application/scim+json; charset=utf-8")
        .send({
          schemas: [S_ERROR],
          status: String(status),
          ...(scimType ? { scimType } : {}),
          detail,
        });
    }
    if (err instanceof AuthError || err instanceof DomainError)
      return reply.status(err.status).send({
        error: err.code,
        message: err.message,
        detail: err instanceof DomainError ? err.extra : undefined,
      });
    if (err instanceof z.ZodError)
      return reply.status(400).send({
        error: "invalid_input",
        message: err.issues
          .map((i) => `${i.path.join(".")}: ${i.message}`)
          .join("; "),
      });
    // A route schema refused the request: same code as a zod check inside a route.
    if (err.validation)
      return reply.status(400).send({
        error: "invalid_input",
        message: err.message,
      });
    if (err.statusCode === 429)
      return reply
        .status(429)
        .send({ error: "rate_limited", message: err.message });
    if (err.statusCode === 413)
      return reply.status(413).send({
        error: "too_large",
        message:
          "The file is too large. Make the file smaller, or split it into parts, and upload it again.",
      });
    if (err.statusCode && err.statusCode < 500)
      return reply
        .status(err.statusCode)
        .send({ error: err.code ?? "bad_request", message: err.message });
    // Postgres unique_violation: a second copy of something that must be unique is a conflict (RFC 9110 15.5.10), not a server fault.
    if ((err as { code?: string }).code === "23505")
      return reply.status(409).send({
        error: "already_exists",
        message:
          "This record already exists. Open the one that is there, or change the value that must be unique, then try again.",
      });
    // Through the app logger, so the stack is kept and the row values a database error carries are removed (server/app.ts LOGGER).
    req.log.error({ err }, "request failed");
    return reply.status(500).send({
      error: "server_error",
      message:
        "Something went wrong on our side. Try again; if it keeps failing, tell the platform team.",
    });
  });

  const ctxOf = (req: FastifyRequest) => ({
    ip: req.ip,
    ua: String(req.headers["user-agent"] ?? ""),
  });
  const setCookie = (reply: FastifyReply, tok: string) =>
    reply.setCookie(cookieName, tok, {
      httpOnly: true,
      sameSite: "strict",
      secure,
      path: "/",
      maxAge: d.cfg.auth.session.absoluteHours * 3600,
    });

  // Principals the gate has already resolved from a valid API key, so a route does not look the key up twice.
  const keyed = new WeakMap<object, Principal>();
  // Run in onRequest (after @fastify/cookie populates req.cookies) so unauthenticated callers are rejected before Fastify buffers/parses large bodies or runs body schema validation.
  app.addHook("onRequest", async (req, reply) => {
    req.sess = await auth.getSession(req.cookies[cookieName], {
      ip: req.ip,
      ua: req.headers["user-agent"],
    });
    // Decide on the route the router matched, never on the raw address: the router decodes %-escapes, so "/%61pi/cases" reaches "/api/cases".
    // An address that matched no route is decoded the same way; one that cannot be decoded is refused.
    let url = req.routeOptions?.url;
    if (!url) {
      try {
        url = decodeURIComponent(req.url.split("?")[0]);
      } catch {
        return reply
          .status(400)
          .send({ error: "bad_request", message: "The address is not valid" });
      }
    }
    // Fetch Metadata resource isolation (OWASP CSRF Prevention Cheat Sheet; W3C Fetch Metadata Request Headers): a browser marks a request
    // that another site started with Sec-Fetch-Site: cross-site, and such a request may not change anything. A request with no header
    // (an older browser, a service client) is allowed, and the CSRF token below still applies. The SAML return is exempt.
    const samlReturn = req.method === "POST" && SAML_RETURN.test(url);
    if (
      !SAFE_METHODS.has(req.method) &&
      req.headers["sec-fetch-site"] === "cross-site" &&
      !samlReturn
    )
      return reply.status(403).send({
        error: "cross_site",
        message:
          "Another website sent this request, so it was refused. Open the platform in its own tab and try again.",
      });
    if (!url.startsWith("/api/")) return;
    // A route opts out of sign-in with `config: { public: true }`; the API contract reads the same flag (api/openapi.ts).
    // SCIM (/scim/v2/) never reaches here: it is outside /api/ and checks its own bearer token.
    const pub =
      (req.routeOptions?.config as { public?: boolean } | undefined)?.public ===
      true;
    // Service principals use API keys: no cookies, no CSRF, no MFA stage. The key must still be valid here, so a route that
    // forgets to check who is calling cannot be opened by sending any header that merely starts with "Bearer qcp_".
    // The sign-in routes under /api/auth/ are session-only, so a key is not accepted there.
    const authorization = String(req.headers.authorization ?? "");
    if (
      !pub &&
      authorization.startsWith("Bearer qcp_") &&
      !url.startsWith("/api/auth/")
    ) {
      const p = await auth.principalFromApiKey(authorization.slice(7));
      if (!p)
        return reply
          .status(401)
          .send({ error: "bad_key", message: "Invalid API key" });
      keyed.set(req, p);
      return;
    }
    // The SAML return is a form POST from the provider. Its signed response, request id and round-trip cookie authenticate it, and a provider on the
    // same site as the platform (login.state.gov and qc.state.gov) would carry the session cookie with it, so the CSRF header cannot be asked for there.
    if (
      req.method !== "GET" &&
      req.method !== "HEAD" &&
      req.sess &&
      url !== "/api/auth/login" &&
      !samlReturn
    ) {
      if (!sameToken(req.headers["x-csrf-token"], req.sess.csrf))
        return reply
          .status(403)
          .send({ error: "csrf", message: "Missing or invalid CSRF token" });
    }
    // Practice visitors run inside their own isolated practice:<userId> tenant.
    // External transmissions, filings, and live operator/admin routes remain hard-blocked.
    if (
      req.sess?.principal.practice &&
      !/^\/api\/practice(?:\/|$)/.test(url) &&
      !url.startsWith("/api/auth/") &&
      url !== "/api/config/public"
    ) {
      const blocked = practiceBlockedReason(req.method, url);
      if (blocked)
        throw new AuthError("practice_external_blocked", blocked, 403);
    }
    if (pub) return;
    if (!req.sess)
      return reply
        .status(401)
        .send({ error: "unauthenticated", message: "Sign in required" });
    // DE-7.4: a session from a State identity provider goes back to that provider at least once an hour. Until it does, only sign-out works.
    if (req.sess.recheckDue && url !== "/api/auth/logout")
      return reply.status(401).send({
        error: "reauth_required",
        message:
          "Your State sign-in needs a quick check before you can keep working.",
        provider: req.sess.idpProvider,
      });
    // A person who signed in with a password an administrator set may only sign out or set their own password until they do (the sign-in check is public).
    if (
      req.sess.user.must_change_password &&
      url !== "/api/auth/logout" &&
      url !== "/api/auth/password"
    )
      return reply.status(403).send({
        error: "password_change_required",
        message: PASSWORD_FIRST_MESSAGE,
      });
    if (req.sess.stage !== "full" && !url.startsWith("/api/auth/"))
      return reply.status(403).send({
        error: "mfa_required",
        message: "Finish your second sign-in step first",
        stage: req.sess.stage,
      });
  });

  // Bind verified practice sessions to their isolated practice:<userId> tenant for the entire route handler.
  app.addHook("preHandler", (req, _reply, done) => {
    const url = req.routeOptions?.url ?? req.url.split("?")[0];
    if (
      req.sess?.principal.practice &&
      !/^\/api\/practice(?:\/|$)/.test(url) &&
      !url.startsWith("/api/auth/") &&
      url !== "/api/config/public"
    ) {
      runInPracticeSandbox(
        {
          userId: req.sess.userId,
          sandboxAgencyId: practiceAgencyIdFor(
            req.sess.userId,
            req.sess.principal.practiceEpoch ?? 1,
          ),
          activeRole: req.sess.principal.practiceRole ?? "qc_reviewer",
        },
        done,
      );
      return;
    }
    runOutsidePracticeSandbox(done);
  });

  const need = (req: FastifyRequest) => {
    if (!req.sess || req.sess.stage !== "full" || req.sess.recheckDue)
      throw new AuthError("unauthenticated", "Sign in required", 401);
    return req.sess;
  };
  const principalOf = async (req: FastifyRequest) => {
    const resolved = keyed.get(req);
    if (resolved) return resolved;
    const h = String(req.headers.authorization ?? "");
    if (h.startsWith("Bearer qcp_")) {
      const p = await auth.principalFromApiKey(h.slice(7));
      if (!p) throw new AuthError("bad_key", "Invalid API key", 401);
      return p;
    }
    return need(req).principal;
  };
  /**
   * An event stream that stays open only while its caller may still be signed in. Every 25 seconds the session (or service key) is checked again,
   * and a session from a State sign-in is cut when its hourly check falls due, so an open stream cannot outlast a switch-off (DE-7.4).
   */
  const openStream = async (
    req: FastifyRequest,
    reply: FastifyReply,
    start: (send: (e: unknown) => void) => (() => void) | Promise<() => void>,
  ) => {
    const sess = req.sess;
    const key = String(req.headers.authorization ?? "");
    const live = sess
      ? () => auth.sessionStillValid(sess.idHash)
      : key.startsWith("Bearer qcp_")
        ? async () => !!(await auth.principalFromApiKey(key.slice(7)))
        : async () => false;
    reply.hijack();
    const res = reply.raw;
    res.writeHead(200, {
      "content-type": "text/event-stream",
      "cache-control": "no-store",
      connection: "keep-alive",
    });
    res.write(": connected\n\n");
    let closed = false;
    let off: () => void = () => {};
    const end = () => {
      if (closed) return;
      closed = true;
      clearInterval(beat);
      if (cap) clearTimeout(cap);
      off();
      res.end();
    };
    const beat = setInterval(() => {
      void live()
        .catch(() => false)
        .then((ok) => {
          if (!ok) end();
          else if (!closed) res.write(": ping\n\n");
        });
    }, 25_000);
    const cap = sess?.recheckDueAt
      ? setTimeout(end, Math.max(0, sess.recheckDueAt.getTime() - Date.now()))
      : undefined;
    req.raw.on("close", end);
    const stop = await start((e) => {
      if (!closed) res.write(`data: ${JSON.stringify(e)}\n\n`);
    });
    if (closed) stop();
    else off = stop;
  };
  return { ctxOf, setCookie, need, principalOf, openStream };
}

/** Compares two tokens without stopping at the first differing character. */
function sameToken(sent: unknown, expected: string): boolean {
  if (typeof sent !== "string") return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
