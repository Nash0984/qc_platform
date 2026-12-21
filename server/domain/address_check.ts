// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The change-of-address check that runs before a letter is mailed: the provider interface a State's approved address service plugs into, a registry that picks it by configuration, and a call that never blocks the mailing when the service is down or slow.
 * @module domain/address_check
 * @see X-13.3
 * @remarks
 * Data handled: a mailing address passes to the provider and a result comes back (ok, moved with a corrected address, or undeliverable). The test provider keeps nothing. No real provider is shipped: the USPS change-of-address data is licensed through a vendor the State chooses, and its terms and approval are the State's to settle.
 * Access: none - a pure helper; the letter service decides who may prepare and review letters.
 */

export type AddressResult =
  | { result: "ok" }
  | { result: "moved"; correctedAddress: string }
  | { result: "undeliverable" };
export interface AddressCheckProvider {
  name: string;
  check(address: string): Promise<AddressResult>;
}
/** What the letter record keeps. `unavailable` means the service did not answer; the letter goes ahead. */
export type AddressCheckOutcome =
  | (AddressResult & { provider: string })
  | { result: "unavailable"; provider: string }
  | { result: "not_checked"; provider: null };

/**
 * For tests and demos only. An address that contains `[MOVED: new address]` comes back moved to that address, `[UNDELIVERABLE]` comes back undeliverable, `[OUTAGE]` makes the service fail, and anything else is fine.
 * It is refused in a production deployment.
 */
export const testAddressProvider: AddressCheckProvider = {
  name: "test-addresses",
  async check(address) {
    if (address.includes("[OUTAGE]")) throw new Error("service unavailable");
    const moved = /\[MOVED:[ \t]*([^[\]]+)\]/.exec(address);
    if (moved) return { result: "moved", correctedAddress: moved[1].trim() };
    if (address.includes("[UNDELIVERABLE]")) return { result: "undeliverable" };
    return { result: "ok" };
  },
};

const registry = new Map<string, AddressCheckProvider>([
  [testAddressProvider.name, testAddressProvider],
]);
/** @public Extension point: a State deployment registers its vendor here at start-up. No caller in this repo yet. */
export function registerAddressProvider(p: AddressCheckProvider): void {
  registry.set(p.name, p);
}

/**
 * Runs the State's configured check. With no provider configured the letter is simply not checked. A provider that fails, times out, is unknown, or is the test provider in production gives `unavailable`: the letter is never blocked by the check itself.
 */
export async function checkAddress(
  address: string,
  cfg: { provider?: string; timeoutMs?: number; production: boolean },
): Promise<AddressCheckOutcome> {
  if (!cfg.provider) return { result: "not_checked", provider: null };
  const p = registry.get(cfg.provider);
  if (!p || (p.name === testAddressProvider.name && cfg.production))
    return { result: "unavailable", provider: cfg.provider };
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const r = await Promise.race([
      p.check(address),
      new Promise<never>((_, no) => {
        timer = setTimeout(
          () => no(new Error("timeout")),
          cfg.timeoutMs ?? 5000,
        );
      }),
    ]);
    return { ...r, provider: p.name };
  } catch {
    return { result: "unavailable", provider: p.name };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
