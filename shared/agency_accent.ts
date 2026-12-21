// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Derives agency action and navigation shades shared by the portal and contrast tests.
 * @module shared/agency_accent
 * @remarks
 * Data handled: validated agency colors only.
 * Access: pure styling, no records.
 */
const HEX6 = /^#[0-9a-f]{6}$/i;

function mix(hex: string, target: 0 | 255, amount: number) {
  return `#${hex
    .slice(1)
    .match(/.{2}/g)!
    .map((channel) =>
      Math.round(Number.parseInt(channel, 16) * (1 - amount) + target * amount)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** The server permits only accents with 4.5:1 against white; use the darker shade on tinted surfaces. */
export function agencyAccentTokens(accent: string): Record<string, string> {
  if (!HEX6.test(accent)) return {};
  const dark = mix(accent, 0, 0.18);
  const darker = mix(accent, 0, 0.3);
  const light = mix(accent, 255, 0.9);

  return {
    "--uswds-primary": dark,
    "--uswds-primary-dark": darker,
    "--uswds-primary-darker": darker,
    "--uswds-primary-lighter": light,
    "--uswds-focus": dark,
    "--color-action": dark,
    "--color-action-hover": darker,
    "--color-action-soft": light,
    "--color-action-soft-text": dark,
    "--color-focus": dark,
    "--color-nav-footer": dark,
    "--color-nav-hover": darker,
    "--color-nav-active": light,
    "--color-nav-active-text": dark,
    "--color-nav-count": light,
    "--color-nav-count-text": dark,
  };
}
