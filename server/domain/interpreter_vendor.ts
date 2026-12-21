// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The interpreter booking call: the provider interface a State's approved interpreter service plugs into, a registry that picks it by configuration, and a call that never loses a request when the service is down, slow or says no. A provider is handed a fetch that refuses any host not on outboundHosts (X-21.1).
 * @module domain/interpreter_vendor
 * @see X-13.5; X-21.1
 * @remarks
 * Data handled: the language, type of help, place and date needed pass to the provider and a booking reference and time come back. No household name, address or case number is sent. The test provider keeps nothing. No real provider is shipped: the contract, price and approval are the State's to settle.
 * Access: none - a pure helper; the language access service decides who may request or retry a booking.
 */
import { guardFetch } from "../outbound.js";

export interface BookingRequest {
  language: string;
  serviceType: string;
  context: string;
  neededOn: string | null;
}
export type BookingResult =
  | { result: "booked"; reference: string; scheduledFor: string | null }
  | { result: "declined"; reason: string };
/** What a provider is handed for each booking. A provider that calls a service over the network must use this `fetch`: it refuses a host not on the deployment's outboundHosts (X-21.1). */
export interface BookingContext {
  fetch: typeof fetch;
}
export interface InterpreterProvider {
  name: string;
  book(req: BookingRequest, ctx: BookingContext): Promise<BookingResult>;
}
/** What the request record keeps. `unavailable` means the service did not answer; the request stays open. */
export type BookingOutcome =
  | (BookingResult & { provider: string })
  | { result: "unavailable"; provider: string }
  | { result: "not_booked"; provider: null };

/**
 * For tests and demos only. A language code of `xx` is declined ("no interpreter for that language"), `yy` makes the service fail, and anything else is booked with a made-up reference.
 * It is refused in a production deployment.
 */
export const testInterpreterProvider: InterpreterProvider = {
  name: "test-interpreters",
  async book(req) {
    if (req.language === "yy") throw new Error("service unavailable");
    if (req.language === "xx")
      return { result: "declined", reason: "No interpreter for that language" };
    return {
      result: "booked",
      reference: `TEST-${req.language}-${req.serviceType}`,
      scheduledFor: req.neededOn,
    };
  },
};

const registry = new Map<string, InterpreterProvider>([
  [testInterpreterProvider.name, testInterpreterProvider],
]);
/** @public Extension point: a State deployment registers its vendor here at start-up. No caller in this repo yet. */
export function registerInterpreterProvider(p: InterpreterProvider): void {
  registry.set(p.name, p);
}

/**
 * Runs the State's configured booking. With no provider configured nothing is booked and the request waits for a person. A provider that fails, times out, is unknown, or is the test provider in production gives `unavailable`: the request is never lost.
 */
export async function bookInterpreter(
  req: BookingRequest,
  cfg: {
    provider?: string;
    timeoutMs?: number;
    production: boolean;
    outboundHosts: readonly string[];
  },
): Promise<BookingOutcome> {
  if (!cfg.provider) return { result: "not_booked", provider: null };
  const p = registry.get(cfg.provider);
  if (!p || (p.name === testInterpreterProvider.name && cfg.production))
    return { result: "unavailable", provider: cfg.provider };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      p.book(req, { fetch: guardFetch(cfg.outboundHosts) }),
      new Promise<never>((_, no) => {
        timer = setTimeout(() => {
          no(new Error("timeout"));
        }, cfg.timeoutMs ?? 10000);
      }),
    ]);
    return { ...r, provider: p.name };
  } catch {
    return { result: "unavailable", provider: p.name };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
