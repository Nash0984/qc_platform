// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the color contrast math in shared/contrast.ts against known WCAG 2 pairs, invalid input, and the light or dark text choice on accent colors.
 * @module contrast.test
 * @see https://www.w3.org/TR/WCAG21/#dfn-contrast-ratio
 * @remarks
 * Data handled: none - color values only.
 * Access: none - test; no sign-in.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contrastRatio,
  relativeLuminance,
  textToneOnAccent,
} from "../shared/contrast.js";

test("relative luminance is 0 for black and 1 for white", () => {
  assert.equal(relativeLuminance("#000000"), 0);
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.equal(relativeLuminance("#FFFFFF"), 1);
});

test("contrast ratio matches known pairs and does not depend on the order", () => {
  assert.equal(contrastRatio("#000000", "#ffffff"), 21);
  assert.equal(contrastRatio("#ffffff", "#000000"), 21);
  assert.equal(contrastRatio("#336699", "#336699"), 1);
  const gray = contrastRatio("#767676", "#ffffff");
  assert.ok(gray !== null && gray >= 4.5 && gray < 4.6, `got ${gray}`);
  const ink = contrastRatio("#1b1b1b", "#ffffff");
  assert.ok(ink !== null && Math.abs(ink - 17.22) < 0.01, `got ${ink}`);
});

test("a value that is not a six-digit hex color has no luminance or ratio", () => {
  for (const bad of ["", "red", "#fff", "#12345", "#1234567", "ffffff", "#ggg"])
    assert.equal(relativeLuminance(bad), null, bad);
  assert.equal(contrastRatio("#000000", "nope"), null);
  assert.equal(contrastRatio("nope", "#ffffff"), null);
});

test("text tone on an accent color is light on dark colors and dark on light colors", () => {
  assert.equal(textToneOnAccent("#162e51"), "light");
  assert.equal(textToneOnAccent("#000000"), "light");
  assert.equal(textToneOnAccent("#005ea2"), "light");
  assert.equal(textToneOnAccent("#767676"), "light");
  assert.equal(textToneOnAccent("#ffffff"), "dark");
  assert.equal(textToneOnAccent("#ffbe2e"), "dark");
  assert.equal(textToneOnAccent("#d9e8f6"), "dark");
  assert.equal(textToneOnAccent("not a color"), "light");
});
