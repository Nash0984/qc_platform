// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that every color in the portal comes from a theme token: no hex color or Tailwind palette class in portal code, no hex or rgb() value in a style file outside portal/index.css and portal/design-systems, every var(--color-...) names a token that exists, every fixed chrome token has a value in each installed design, and Tailwind's default color palette is switched off.
 * @module portal_color_tokens.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none - reads portal source files only.
 * Access: none - test; no sign-in, no network.
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {test} from 'node:test';
import {scan} from '../scripts/check_portal_ui.js';
import {
  DEFAULT_DESIGN_SYSTEM,
  DESIGN_SYSTEMS,
} from '../shared/design_systems.js';

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, '');
const portalFiles = (pattern: RegExp) =>
  readdirSync('portal', {recursive: true, encoding: 'utf8'})
    .map(path => `portal/${path}`.replaceAll('\\', '/'))
    .filter(
      path =>
        pattern.test(path) &&
        !path.includes('node_modules/') &&
        !path.endsWith('.d.ts'),
    );
const tokenCss = readFileSync('portal/index.css', 'utf8');

test('no portal code file holds a hex color or a Tailwind palette class', () => {
  const found = scan('.');
  for (const category of ['hexInTsx', 'namedPaletteClass'] as const)
    assert.deepEqual(
      found[category].locations,
      [],
      `${category}: use a token from portal/index.css`,
    );
  const palette =
    /(?<![\w-])[a-z]+-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}(?![\w-])/;
  for (const file of portalFiles(/\.tsx?$/))
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      palette,
      `${file} uses a Tailwind palette class`,
    );
});

test('no style file outside the token file and the design packages holds a color value', () => {
  assert.deepEqual(scan('.').colorLiteralInCss.locations, []);
  for (const file of portalFiles(/\.css$/)) {
    if (
      file === 'portal/index.css' ||
      file.startsWith('portal/design-systems/')
    )
      continue;
    const css = stripComments(readFileSync(file, 'utf8'));
    assert.doesNotMatch(css, /#[\da-f]{3,8}\b/i, `${file} has a hex color`);
    assert.doesNotMatch(css, /\brgba?\(/i, `${file} has an rgb() color`);
  }
});

test('Tailwind default color palette is off and the semantic color classes remain', () => {
  assert.match(stripComments(tokenCss), /@theme\s*\{\s*--color-\*:\s*initial;/);
  const reset = stripComments(tokenCss).indexOf('--color-*: initial');
  const inline = stripComments(tokenCss).indexOf('@theme inline');
  assert.ok(
    reset > 0 && inline > reset,
    'the reset comes before @theme inline',
  );
  for (const name of ['background', 'foreground', 'primary', 'border', 'muted'])
    assert.match(tokenCss, new RegExp(`--color-${name}:`));
});

test('every var(--color-...) in the portal names a token that index.css defines', () => {
  const defined = new Set(
    [...stripComments(tokenCss).matchAll(/(--color-[\w-]+)\s*:/g)].map(
      m => m[1],
    ),
  );
  const missing: string[] = [];
  for (const file of portalFiles(/\.(?:css|tsx?)$/)) {
    if (file.startsWith('portal/design-systems/')) continue;
    const text = stripComments(readFileSync(file, 'utf8'));
    for (const m of text.matchAll(/var\((--color-[\w-]+)/g))
      if (!defined.has(m[1])) missing.push(`${file}: ${m[1]}`);
  }
  assert.deepEqual(missing, []);
});

test('each installed design sets every fixed chrome color token', () => {
  const block =
    /LAYER 2b[\s\S]*?(?=\/\* Names the components already use)/.exec(tokenCss);
  assert.ok(block, 'index.css has the fixed chrome color group');
  const fixed = [...block[0].matchAll(/^\s*(--color-[\w-]+)\s*:/gm)].map(
    m => m[1],
  );
  assert.ok(fixed.length > 0);
  for (const {id} of DESIGN_SYSTEMS) {
    if (id === DEFAULT_DESIGN_SYSTEM) continue;
    const css = stripComments(
      readFileSync(`portal/design-systems/${id}.css`, 'utf8'),
    );
    for (const token of fixed)
      assert.match(
        css,
        new RegExp(`${token}\\s*:`),
        `${id} sets ${token}, so it does not fall back to the QC Standard value`,
      );
  }
});
