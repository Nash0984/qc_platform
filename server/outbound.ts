// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The outbound host check (X-21.1): the shape of an outboundHosts entry, a test of an address against the deployment's list (an entry with the scheme's default port, such as :443 for https, matches an address that leaves the port out), and a fetch wrapper that refuses any host not on it. Model providers, the mail server and text gateway, the security log collector, the sign-in provider, interpreter booking and extract loads all call out through it.
 * @module outbound
 * @see X-21.1; S-8; X-20.3
 * @remarks
 * Data handled: none - addresses only; the request body passes through unread.
 * Access: none - callers decide who may start a call. A refused call is reported to the listeners registered for the outboundHosts list it was checked against; each app registers one for its own list and writes the outbound.blocked audit row.
 */
import { z } from "zod";
import { DomainError } from "./domain/errors.js";
import { activePracticeAgencyId } from "./practice/sandbox_context.js";

/** One entry of `outboundHosts`: a host name, with an optional port. No scheme, path or wildcard. */
export const OutboundHost = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^(?=.{1,253}(:\d{1,5})?$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d{1,5})?$/,
    "Write a host name such as api.example.gov, or host:port. Leave out https:// and any path",
  );

/** The host part of an address, in lower case, or null when it is not an address. */
function hostOf(url: string | URL): URL | null {
  try {
    return url instanceof URL ? url : new URL(url);
  } catch {
    return null;
  }
}

/** The port a scheme uses when an address leaves it out. URL drops these from `host` (WHATWG URL Standard, "special scheme"). */
const DEFAULT_PORT: Readonly<Record<string, string>> = {
  "https:": "443",
  "wss:": "443",
  "http:": "80",
  "ws:": "80",
};

/**
 * True when the address is on the list. An entry without a port allows that host on any port; an entry with a port allows only that port.
 * An entry that names the scheme's default port (api.example.gov:443 for https) matches an address that leaves the port out.
 */
export function hostAllowed(
  url: string | URL,
  hosts: readonly string[],
): boolean {
  const u = hostOf(url);
  if (!u) return false;
  const host = u.host.toLowerCase(),
    name = u.hostname.toLowerCase();
  const port = u.port || DEFAULT_PORT[u.protocol];
  const withPort = port ? `${name}:${port}` : host;
  return hosts.some((h) => h === host || h === name || h === withPort);
}

/** What a refused call reports: the host it tried, or null when the address was not a URL. */
export interface OutboundRefusal {
  host: string | null;
}
type RefusalListener = (r: OutboundRefusal) => void;
/** Listeners by the outboundHosts list they watch. Every caller inside one app passes that app's own `cfg.outboundHosts` array, so a refusal reaches only the app whose call it was. */
const refusalListeners = new WeakMap<readonly string[], Set<RefusalListener>>();
/**
 * Registers a listener told about every refused outbound call made with `hosts` (the same array instance), so the server can audit it (NIST AU-2, AU-12, SC-7) without each of the callers carrying the audit log.
 * Two apps in one process each register their own list, and neither hears the other's refusals. Returns the function that removes the listener; the server removes its listener when it closes.
 */
export function onOutboundRefused(
  hosts: readonly string[],
  listener: RefusalListener,
): () => void {
  let set = refusalListeners.get(hosts);
  if (!set) refusalListeners.set(hosts, (set = new Set()));
  set.add(listener);
  return () => set.delete(listener);
}

/** X-21.1: refuses an address whose host is not in the deployment's `outboundHosts`, and tells the refusal listeners. */
export function checkOutbound(
  url: string | URL,
  hosts: readonly string[],
  options?: { allowInPractice?: boolean },
): void {
  if (activePracticeAgencyId() && !options?.allowInPractice) {
    throw new DomainError(
      "PRACTICE_OUTBOUND_BLOCKED",
      "Outbound network requests are blocked inside the practice sandbox.",
      403,
    );
  }
  if (hostAllowed(url, hosts)) return;
  const u = hostOf(url);
  for (const l of refusalListeners.get(hosts) ?? [])
    l({ host: u ? u.host : null });
  throw new DomainError(
    "OUTBOUND_HOST_BLOCKED",
    u
      ? `This deployment may not call ${u.host}. To allow it, add "${u.host}" to outboundHosts in deployment.json.`
      : "This deployment may not call that address. Use a full address whose host is in outboundHosts in deployment.json.",
    503,
  );
}

type FetchFn = typeof fetch;

/** The address a fetch call goes to, whatever form the caller passed. */
function targetOf(input: unknown): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return String((input as { url?: unknown })?.url ?? "");
}

/** X-21.1: a fetch that checks the host before every call. Every outbound HTTP call in server goes through this, or through checkOutbound for a client that is not fetch (the SMTP mail server). Libraries that take their own fetch type (openid-client, jose) get the same wrapper. A call that does not set `redirect` gets `redirect: 'error'`, because fetch would otherwise follow a redirect to a host that was never checked and send the request headers (API keys) along. The oauth libraries set `redirect: 'manual'` themselves and keep it. */
export function guardFetch<
  F extends (...args: never[]) => Promise<unknown> = FetchFn,
>(hosts: readonly string[], f: F = fetch as unknown as F): F {
  // async, so a refused host comes back as a rejected promise, the way fetch reports any failure.
  return (async (input: unknown, init?: unknown) => {
    checkOutbound(targetOf(input), hosts);
    const options = { ...(init as RequestInit | undefined) };
    options.redirect ??= "error";
    return (
      f as unknown as (input: unknown, init?: unknown) => Promise<unknown>
    )(input, options);
  }) as unknown as F;
}
