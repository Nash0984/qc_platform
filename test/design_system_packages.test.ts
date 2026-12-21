// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks each installed design's style file: styles stay inside their own design, and the manual and policy chat use the shared theme values.
 * @module design_system_packages.test
 * @remarks
 * Data handled: none - reads style files only.
 * Access: none - test; no sign-in.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DESIGN_SYSTEMS } from "../shared/design_systems.js";
import { stripComments } from "../shared/theme_css.js";

test("each installed design has isolated styles (contrast is checked in test/design_theme_contract.test.ts)", () => {
  for (const { id } of DESIGN_SYSTEMS) {
    const css = readFileSync(`portal/design-systems/${id}.css`, "utf8");
    const source = stripComments(css);
    const selectors = [...source.matchAll(/([^{}]+)\{/g)]
      .map((match) => match[1].trim())
      .filter((selector) => !selector.startsWith("@"));
    assert.ok(selectors.length > 0, `${id} has component styles`);
    for (const selector of selectors)
      assert.ok(
        selector.includes(`:root[data-design-system='${id}']`) ||
          selector.includes(`:root[data-design-system="${id}"]`),
        `${id} style is isolated: ${selector}`,
      );
  }
});

test("the manual and policy chat use shared theme colors, type, and radius", () => {
  for (const path of [
    "portal/pages/manual.css",
    "portal/pages/policy_chat.css",
  ]) {
    const css = readFileSync(path, "utf8");
    assert.doesNotMatch(
      css,
      /--(?:pc-|pm-(?:ink|muted|teal|page|paper|soft|line|gold))/,
    );
    assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i);
    assert.match(css, /var\(--color-/);
    assert.match(css, /var\(--design-font-body\)/);
    assert.match(css, /var\(--radius\)/);
  }
});
