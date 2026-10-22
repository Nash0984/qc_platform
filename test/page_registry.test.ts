// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the page registry: every page has a screen and every screen has a page, menu groups are known, and a role sees only the pages its abilities unlock.
 * @module page_registry.test
 * @remarks
 * Data handled: invented users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PAGES, MENU_GROUPS, pagesFor} from '../server/domain/page_registry.js';
import {apiEnv} from './support.js';

const app = readFileSync(new URL('../portal/app.tsx', import.meta.url), 'utf8');
const block = app.slice(
  // The screen map's declaration, whatever props type it carries.
  app.search(/const P: Record<string, ComponentType<[^\n]*> = \{/),
);
const screens = new Set(
  [
    ...block
      .slice(0, block.indexOf('\n  };'))
      .matchAll(/^ {4}('[^']*'|[a-z-]+): [A-Za-z]+,/gm),
  ].map(m => m[1].replace(/'/g, '')),
);
screens.add('case');

test('every page in the registry has a screen, and every screen has a page', () => {
  assert.ok(screens.size > 10, 'the screen map in portal/app.tsx was found');
  const keys = new Set(PAGES.map(p => p.key));
  assert.equal(keys.size, PAGES.length, 'page keys are unique');
  for (const k of keys) assert.ok(screens.has(k), `no screen for page "${k}"`);
  for (const k of screens)
    assert.ok(keys.has(k), `screen "${k}" is not in the registry`);
});

test('menu groups are known and every rule names at least one ability or is open', () => {
  for (const p of PAGES) {
    if (p.group)
      assert.ok((MENU_GROUPS as readonly string[]).includes(p.group), p.key);
    assert.ok('open' in p.rule || p.rule.any.length > 0, p.key);
  }
});

test('a user sees only the pages their abilities unlock, and the calls page also needs its switch', () => {
  const none = pagesFor([], {callCenter: true}).map(p => p.key);
  assert.deepEqual(none, [
    '',
    'notifications',
    'training',
    'chat',
    'rules',
    'how-it-works',
    'configuration',
    'account',
  ]);
  assert.ok(
    pagesFor(['call:handle'], {callCenter: true}).some(p => p.key === 'calls'),
  );
  assert.ok(
    !pagesFor(['call:handle'], {callCenter: false}).some(
      p => p.key === 'calls',
    ),
  );
});

test('the sign-in session returns the page list for the signed-in role', async () => {
  const e = await apiEnv();
  const jar = await e.signin('policy@demo.example');
  const me = (await e.call(jar, 'GET', '/api/auth/me')).json;
  const keys = me.pages.map((p: {key: string}) => p.key);
  assert.ok(keys.includes('rules'));
  assert.ok(!keys.includes('audit'), 'policy staff cannot read the audit log');
});
