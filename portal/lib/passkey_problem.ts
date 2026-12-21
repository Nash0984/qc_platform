// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Maps browser passkey error names to actionable, non-sensitive guidance.
 * @module lib/passkey_problem
 * @remarks Uses the error name only; it does not expose browser error text.
 * Data handled: In-memory error type and name only; no account or passkey data.
 * Access: none - pure display-message mapping.
 */
export function passkeyProblem(e: unknown, embedded: boolean): Error {
  const name = e instanceof Error ? e.name : "";
  if (name === "NotAllowedError" || name === "AbortError")
    return new Error(
      embedded
        ? "The browser did not complete the passkey request. Embedded previews can block passkeys. Open this app in a new tab and try again with the device or password manager that holds your passkey."
        : "The passkey request was cancelled, timed out, or no matching passkey was available. Try again with the device or password manager where you saved it, using the same app address.",
    );
  if (name === "InvalidStateError")
    return new Error(
      "This passkey or security key is already set up for your account. Use it to sign in, or choose a different one.",
    );
  if (name === "SecurityError")
    return new Error(
      "Your browser would not use a passkey at this web address. Open the platform at its usual web address and try again. If it still fails, ask the platform team.",
    );
  if (name === "NotSupportedError")
    return new Error(
      "This browser cannot use passkeys or security keys. Use a current version of Chrome, Edge, Firefox or Safari.",
    );
  return new Error(
    "The passkey or security key step did not work. Try again. If it keeps failing, ask the platform team.",
  );
}
