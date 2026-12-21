// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Redirect configured secondary hostnames to the application origin.
 * @module http/primary_host_redirect
 * @remarks
 * Data handled: request host and URL only; the redirect destination comes from
 * deployment configuration and never from a caller-controlled forwarded host.
 * Access: public requests are redirected before application routes run.
 */
import type { FastifyInstance } from "fastify";

function configuredHostname(value: string): string {
  const input = value.trim().toLowerCase();
  let parsed: URL;
  try {
    parsed = new URL(`https://${input}`);
  } catch {
    throw new Error(`Invalid REDIRECT_HOSTS hostname: ${value}`);
  }
  if (
    parsed.username ||
    parsed.password ||
    parsed.port ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    parsed.hostname !== input
  )
    throw new Error(`REDIRECT_HOSTS entries must be hostnames: ${value}`);
  return parsed.hostname;
}

function requestHostname(value: string | undefined): string | null {
  if (!value || /[\s,/@\\?#]/.test(value)) return null;
  try {
    const parsed = new URL(`http://${value}`);
    if (
      parsed.username ||
      parsed.password ||
      parsed.pathname !== "/" ||
      parsed.search ||
      parsed.hash
    )
      return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

export function parseRedirectHosts(value: string | undefined): string[] {
  if (!value?.trim()) return [];
  const hosts = value.split(",").map(configuredHostname);
  return [...new Set(hosts)];
}

export function installPrimaryHostRedirect(
  app: FastifyInstance,
  baseUrl: string,
  redirectHosts: readonly string[],
) {
  const primary = new URL(baseUrl);
  const primaryHost = primary.hostname.toLowerCase();
  const secondary = new Set(redirectHosts.map(configuredHostname));
  if (secondary.has(primaryHost))
    throw new Error("REDIRECT_HOSTS must not include the BASE_URL hostname.");

  app.addHook("onRequest", async (request, reply) => {
    const hostname = requestHostname(request.headers.host);
    if (!hostname || !secondary.has(hostname)) return;

    const target = new URL(request.raw.url ?? request.url, primary.origin);
    if (target.origin !== primary.origin)
      return reply.code(400).send({ error: "invalid_request_target" });

    return reply.code(308).header("Location", target.toString()).send();
  });
}
