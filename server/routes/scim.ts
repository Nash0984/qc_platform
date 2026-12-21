// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file HTTP routes for SCIM 2.0 under /scim/v2 (RFC 7644): Users, Groups and the three discovery documents, with the bearer-token check, SCIM content type and SCIM error bodies. The work is done in auth/scim.
 * @module routes/scim
 * @see DE-7.4; docs/PROVISIONING.md
 * @remarks
 * Data handled: what auth/scim handles (work email, names, external id, staff id, office, manager, groups). Protection: TLS in production, bearer token compared by hash in constant time, 600 requests a minute per client address.
 * Access: none from the role system. The State's SCIM client only: auth.scim must be set and the token in its environment variable must be at least 32 characters; otherwise every route answers 404. The token decides the agency (RFC 7644 sec. 6.1).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AgencyConfig } from "../config.js";
import { AuthError } from "../auth/service.js";
import { S_ERROR, ScimError, type ScimService } from "../auth/scim.js";

const sha = (s: string) => createHash("sha256").update(s).digest();
const TYPE = "application/scim+json; charset=utf-8";

export function registerScimRoutes(
  app: FastifyInstance,
  d: { cfg: AgencyConfig; svc: ScimService },
): void {
  /** RFC 7644 sec. 3.1: SCIM clients send application/scim+json. Fastify only reads application/json unless told. */
  app.addContentTypeParser(
    "application/scim+json",
    { parseAs: "string", bodyLimit: 1024 * 1024 },
    (_req, body, done) => {
      try {
        done(null, body ? JSON.parse(body as string) : {});
      } catch {
        done(
          new ScimError(
            400,
            "The request body is not valid JSON",
            "invalidSyntax",
          ),
          undefined,
        );
      }
    },
  );
  const tokenOk = (req: FastifyRequest) => {
    const want = d.cfg.auth.scim
      ? process.env[d.cfg.auth.scim.tokenEnv]
      : undefined;
    const got = String(req.headers.authorization ?? "").replace(
      /^Bearer\s+/i,
      "",
    );
    return !!want && want.length >= 32 && timingSafeEqual(sha(got), sha(want));
  };
  const send = (reply: FastifyReply, status: number, body?: unknown) => {
    reply.status(status).header("content-type", TYPE);
    return body === undefined ? reply.send() : reply.send(body);
  };
  const fail = (reply: FastifyReply, e: unknown) => {
    if (e instanceof ScimError)
      return send(reply, e.status, {
        schemas: [S_ERROR],
        status: String(e.status),
        ...(e.scimType ? { scimType: e.scimType } : {}),
        detail: e.message,
      });
    if (e instanceof AuthError)
      return send(reply, e.status === 404 ? 404 : 400, {
        schemas: [S_ERROR],
        status: String(e.status === 404 ? 404 : 400),
        scimType: "invalidValue",
        detail: e.message,
      });
    // Two identical creates at the same moment: the database's unique index decides, and the loser gets the SCIM answer (RFC 7644 sec. 3.3).
    if ((e as { code?: string } | undefined)?.code === "23505")
      return send(reply, 409, {
        schemas: [S_ERROR],
        status: "409",
        scimType: "uniqueness",
        detail: "This user or group already exists",
      });
    const zod = (e as { issues?: unknown } | undefined)?.issues;
    if (zod)
      return send(reply, 400, {
        schemas: [S_ERROR],
        status: "400",
        scimType: "invalidValue",
        detail: "The request does not match the schema",
      });
    req500(e);
    return send(reply, 500, {
      schemas: [S_ERROR],
      status: "500",
      detail:
        "Something went wrong on our side. Try again; if it keeps failing, tell the platform team.",
    });
  };
  const req500 = (e: unknown) => app.log?.error?.(e);
  type H = (
    req: FastifyRequest,
  ) => Promise<{ status: number; body?: unknown; location?: string }>;
  const route = (
    method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    url: string,
    h: H,
  ) =>
    app.route({
      method,
      url,
      config: { rateLimit: { max: 600, timeWindow: "1 minute" } },
      handler: async (req, reply) => {
        if (!d.cfg.auth.scim)
          return send(reply, 404, {
            schemas: [S_ERROR],
            status: "404",
            detail: "SCIM is not set up for this State",
          });
        if (!tokenOk(req))
          return send(reply, 401, {
            schemas: [S_ERROR],
            status: "401",
            detail: "The bearer token is missing or wrong",
          });
        try {
          const r = await h(req);
          if (r.location) reply.header("location", r.location);
          return send(reply, r.status, r.body);
        } catch (e) {
          return fail(reply, e);
        }
      },
    });
  const id = (req: FastifyRequest) => (req.params as { id: string }).id;
  const qs = (req: FastifyRequest) =>
    (req.query ?? {}) as Record<string, unknown>;

  route("GET", "/scim/v2/ServiceProviderConfig", async () => ({
    status: 200,
    body: d.svc.serviceProviderConfig(),
  }));
  route("GET", "/scim/v2/ResourceTypes", async () => ({
    status: 200,
    body: d.svc.resourceTypes(),
  }));
  route("GET", "/scim/v2/Schemas", async () => ({
    status: 200,
    body: d.svc.schemas(),
  }));

  route("GET", "/scim/v2/Users", async (req) => ({
    status: 200,
    body: await d.svc.listUsers(qs(req)),
  }));
  route("GET", "/scim/v2/Users/:id", async (req) => ({
    status: 200,
    body: await d.svc.getUser(id(req)),
  }));
  route("POST", "/scim/v2/Users", async (req) => {
    const b = await d.svc.createUser(req.body);
    return { status: 201, body: b, location: b.meta.location };
  });
  route("PUT", "/scim/v2/Users/:id", async (req) => ({
    status: 200,
    body: await d.svc.replaceUser(id(req), req.body),
  }));
  route("PATCH", "/scim/v2/Users/:id", async (req) => ({
    status: 200,
    body: await d.svc.patchUser(id(req), req.body),
  }));
  // Records are kept for 7 CFR 275 retention and the audit trail. Okta never deletes users; it sets active to false.
  route("DELETE", "/scim/v2/Users/:id", async () => {
    throw new ScimError(
      501,
      "Users are not deleted here. Set active to false to switch the account off.",
    );
  });

  route("GET", "/scim/v2/Groups", async (req) => ({
    status: 200,
    body: await d.svc.listGroups(qs(req)),
  }));
  route("GET", "/scim/v2/Groups/:id", async (req) => ({
    status: 200,
    body: await d.svc.getGroup(id(req), qs(req)),
  }));
  route("POST", "/scim/v2/Groups", async (req) => {
    const b = await d.svc.createGroup(req.body);
    return { status: 201, body: b, location: b.meta.location };
  });
  route("PUT", "/scim/v2/Groups/:id", async (req) => ({
    status: 200,
    body: await d.svc.replaceGroup(id(req), req.body),
  }));
  route("PATCH", "/scim/v2/Groups/:id", async (req) => ({
    status: 200,
    body: await d.svc.patchGroup(id(req), req.body),
  }));
  route("DELETE", "/scim/v2/Groups/:id", async (req) => {
    await d.svc.deleteGroup(id(req));
    return { status: 204 };
  });
}
