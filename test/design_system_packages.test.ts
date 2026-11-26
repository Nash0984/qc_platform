// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks each installed design's style file: styles stay inside their own design, text colors meet contrast limits, and the manual and policy chat use the shared theme values.
 * @module design_system_packages.test
 * @remarks
 * Data handled: none - reads style files only.
 * Access: none - test; no sign-in.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
} from '../shared/design_systems.js';

const luminance = (hex: string) => {
  const rgb = [1, 3, 5].map(
    offset => parseInt(hex.slice(offset, offset + 2), 16) / 255,
  );
  const [r, g, b] = rgb.map(v =>
    v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

test('each installed design has isolated styles and readable base, navigation, alert, and focus colors', () => {
  for (const {id} of DESIGN_SYSTEMS) {
    if (id === DEFAULT_DESIGN_SYSTEM) continue;
    const css = readFileSync(`portal/design-systems/${id}.css`, 'utf8');
    const source = css.replace(/\/\*[\s\S]*?\*\//g, '');
    const selectors = [...source.matchAll(/([^{}]+)\{/g)]
      .map(match => match[1].trim())
      .filter(selector => !selector.startsWith('@'));
    assert.ok(selectors.length > 0, `${id} has component styles`);
    for (const selector of selectors)
      assert.ok(
        selector.includes(`:root[data-design-system='${id}']`) ||
          selector.includes(`:root[data-design-system="${id}"]`),
        `${id} style is isolated: ${selector}`,
      );
    const tokens = new Map(
      [...css.matchAll(/(--[\w-]+)\s*:\s*(#[0-9a-f]{6})/gi)].map(match => [
        match[1],
        match[2],
      ]),
    );
    const c = (foreground: string, background: string, minimum: number) => {
      const fg = tokens.get(foreground),
        bg = tokens.get(background);
      assert.ok(fg && bg, `${id} defines ${foreground} and ${background}`);
      assert.ok(
        contrast(fg, bg) >= minimum,
        `${id}: ${foreground} on ${background} is below ${minimum}:1`,
      );
    };
    c('--uswds-ink', '--uswds-white', 4.5);
    c('--uswds-base-darker', '--uswds-white', 4.5);
    c('--uswds-primary', '--uswds-white', 4.5);
    c('--uswds-white', '--uswds-primary', 4.5);
    c('--uswds-white', '--color-nav-footer', 4.5);
    c('--uswds-primary-darker', '--uswds-primary-lighter', 4.5);
    c('--color-nav-muted', '--color-nav-footer', 4.5);
    c('--color-nav-hover-text', '--color-nav-hover', 4.5);
    c('--color-nav-active-text', '--color-nav-active', 4.5);
    c('--color-nav-count-text', '--color-nav-count', 4.5);
    c('--color-featured-text', '--color-featured-surface', 4.5);
    c('--color-header-text', '--color-header-surface', 4.5);
    c('--uswds-error', '--uswds-error-bg', 4.5);
    c('--uswds-warning', '--uswds-warning-bg', 4.5);
    c('--uswds-success', '--uswds-success-bg', 4.5);
    c('--uswds-info', '--uswds-info-bg', 4.5);
    c('--uswds-focus', '--uswds-white', 3);
    c('--uswds-focus', '--uswds-primary-lighter', 3);
    c('--uswds-focus', '--uswds-base-lightest', 3);
  }
});

test('the manual and policy chat use shared theme colors, type, and radius', () => {
  for (const path of [
    'portal/pages/manual.css',
    'portal/pages/policy_chat.css',
  ]) {
    const css = readFileSync(path, 'utf8');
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
