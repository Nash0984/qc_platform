// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies retained route aliases preserve the intended page and nested path.
 * @module route_aliases.test
 * @remarks Data handled: route strings only.
 * Access: pure mapping test; no user or case data.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {canonicalRoutePath, MOVED_ROUTES} from '../portal/lib/route_aliases.js';

test('all retained routes resolve to a registered page without dropping nested paths', () => {
  assert.equal(Object.keys(MOVED_ROUTES).length, 7);
  for (const [oldRoute, currentRoute] of Object.entries(MOVED_ROUTES)) {
    assert.equal(canonicalRoutePath(`/${oldRoute}`), `/${currentRoute}`);
    assert.equal(
      canonicalRoutePath(`/${oldRoute}/details`),
      `/${currentRoute}/details`,
    );
  }
});

test('unrelated routes remain unchanged', () => {
  for (const path of ['/', '/rules?tab=coverage', '/case/abc-123'])
    assert.equal(canonicalRoutePath(path), path);
});
