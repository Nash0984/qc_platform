// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The shared pieces every route module receives: the settings, the services built at start, and the helpers that say who is calling.
 * @module routes/hub
 * @remarks
 * Data handled: none - types only.
 * Access: none - types only.
 */
import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest,
  FastifyServerOptions,
} from "fastify";
import type { Principal } from "../policy/permissions.js";
import type { Db } from "../db/client.js";
import type { AgencyConfig } from "../config.js";
import type { Audit } from "../audit/chain.js";
import type { AuthService } from "../auth/service.js";
import type { Federation } from "../auth/federation.js";
import type { WebAuthn } from "../auth/webauthn.js";
import type { BreakGlassService } from "../auth/break_glass.js";
import type { CaseService } from "../domain/cases.js";
import type { QcRules } from "../domain/qc_rules.js";
import type { DisputeService } from "../domain/disputes.js";
import type { AccessSettingsService } from "../domain/access_settings.js";
import type { DocumentScanner } from "../domain/documents/virus_scan.js";

declare module "fastify" {
  interface FastifyRequest {
    sess?: Awaited<ReturnType<AuthService["getSession"]>>;
  }
}

export interface Deps {
  /** Deployment-owned delivery adapter; isolated tests use an in-memory mailbox, never an auth bypass. */
  practiceEmail?: {
    send: (
      email: string,
      code: string,
      message?: { subject: string; text: string },
    ) => Promise<void>;
  };
  /** Deployment-owned scanner implementation. Never populated from request or tenant settings. */
  documentScanner?: DocumentScanner | null;
  /** Deployment-owned artifact directory; isolated tests supply a temporary directory. */
  secondLookDir?: string;
  db: Db;
  cfg: AgencyConfig;
  key: Buffer;
  baseUrl: string;
  /** Deployment-owned aliases that permanently redirect to baseUrl. */
  redirectHosts?: readonly string[];
  /** Absolute path of the built web app (the folder `npm run build` writes). A missing folder only logs a warning, so the API runs without it. */
  webRoot: string;
  secureCookies?: boolean;
  rpId?: string;
  /** IP/CIDR list of the reverse proxies to trust for X-Forwarded-*; unset = trust none (req.ip is the socket peer). */ trustedProxies?: string[];
  /** Fastify's built-in Pino logger: `true` writes JSON lines at level info to standard output, an object sets Pino options. Unset = off, which tests use. The server turns it on so failures in the scheduled jobs and route errors leave a record. */
  logger?: FastifyServerOptions["logger"];
}

/** What a route module needs. `d` keeps its old name so the moved route code reads the same as before. */
export interface Hub {
  app: FastifyInstance;
  d: Deps;
  audit: Audit;
  auth: AuthService;
  svc: CaseService;
  qc: QcRules;
  disputes: DisputeService;
  bg: BreakGlassService;
  access: AccessSettingsService;
  fed: Federation;
  wa: WebAuthn;
  principalOf: (req: FastifyRequest) => Promise<Principal>;
  need: (req: FastifyRequest) => NonNullable<FastifyRequest["sess"]>;
  /** Event streams that end when the caller's session or key stops being valid (routes/gate). */
  openStream: (
    req: FastifyRequest,
    reply: FastifyReply,
    start: (send: (e: unknown) => void) => (() => void) | Promise<() => void>,
  ) => Promise<void>;
  ctxOf: (req: FastifyRequest) => { ip: string; ua: string };
  setCookie: (reply: FastifyReply, tok: string) => unknown;
}
