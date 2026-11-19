// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Provides a top-level retry path when embedded browsers restrict WebAuthn.
 * @module components/app/passkey_help
 * @remarks Uses only the current app URL; no credentials or session tokens are copied.
 * Data handled: Current page URL (path, query and fragment) used as the same-app new-tab link.
 * Access: informational only; existing authentication and authorization still apply.
 */
export function PasskeyHelp() {
  if (typeof window === 'undefined' || window.self === window.top) return null;
  return (
    <p className="my-3 text-sm" role="note">
      Passkeys may be blocked inside this embedded preview.{' '}
      <a
        className="underline"
        href={window.location.href}
        target="_blank"
        rel="noopener noreferrer"
      >
        Open this app in a new tab
      </a>{' '}
      and try there. You may need to sign in again. Use the same device or
      password manager that holds your passkey.
    </p>
  );
}
