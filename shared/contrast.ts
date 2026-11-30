// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file WCAG 2 color contrast math on six-digit hex colors: relative luminance, contrast ratio, and the choice of light or dark text on an agency accent color. The web app and, later, the server both read it.
 * @module shared/contrast
 * @remarks
 * Data handled: none - color values only.
 * Access: none - pure functions.
 */
const HEX6 = /^#([0-9a-f]{6})$/i;

/** Luminance offset in the WCAG contrast formula, (L1 + 0.05) / (L2 + 0.05). */
const FLARE = 0.05;
/** Denominator the portal has always used for its dark text option. Kept as it was so results do not change. */
const DARK_TEXT_DENOMINATOR = 0.0505;

/** WCAG 2 relative luminance of a #rrggbb color, from 0 (black) to 1 (white). Returns null when the value is not a six-digit hex color. */
export function relativeLuminance(hex: string): number | null {
  const m = HEX6.exec(hex);
  if (!m) return null;
  const [r, g, b] = [0, 2, 4].map(i => {
    const v = parseInt(m[1].slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio of two #rrggbb colors, from 1 to 21. Returns null when either value is not a six-digit hex color. */
export function contrastRatio(a: string, b: string): number | null {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  if (la === null || lb === null) return null;
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + FLARE) / (lo + FLARE);
}

/** Which text shade reads better on an agency accent color: "light" (white) or "dark" (near-black). A value that is not a six-digit hex color gets "light". */
export function textToneOnAccent(accent: string): 'light' | 'dark' {
  const L = relativeLuminance(accent);
  if (L === null) return 'light';
  return (1 + FLARE) / (L + FLARE) >= (L + FLARE) / DARK_TEXT_DENOMINATOR
    ? 'light'
    : 'dark';
}
