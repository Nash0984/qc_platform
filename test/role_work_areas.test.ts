// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that every configured human role sees all and only its authorized home-page destinations.
 * @module role_work_areas.test
 * @remarks Data handled: configured role ids, permissions and screen paths only.
 * Access: pure configuration test; no database or user records.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadStateConfig} from '../server/config.js';
import {pagesFor} from '../server/domain/page_registry.js';
import {Policy} from '../server/policy/permissions.js';
import {roleWorkAreas} from '../portal/lib/role_work_areas.js';

test('all human roles get their authorized pages and service roles get no browser work areas', () => {
  const cfg = loadStateConfig('demo');
  const policy = new Policy(cfg);

  for (const [roleId, role] of Object.entries(cfg.roles)) {
    const permissions = policy.permissionsOf({
      id: `role-test-${roleId}`,
      kind: role.kind,
      roles: [roleId],
      aal: 0,
    });
    const pages = pagesFor(permissions, {
      callCenter: true,
      policyChat: true,
    });
    const areas = roleWorkAreas(role.kind, pages);
    const destinations = areas.flatMap(area =>
      area.pages.map(page => page.key),
    );

    if (role.kind === 'service') {
      assert.deepEqual(areas, [], `${roleId} is API-only`);
      continue;
    }

    const expected = pages
      .filter(
        page =>
          !!page.group &&
          !!page.key &&
          !(page.key === 'chat' && pages.some(p => p.key === 'manual')),
      )
      .map(page => page.key);
    assert.deepEqual(
      [...destinations].sort(),
      [...expected].sort(),
      `${roleId} destinations`,
    );
    assert.equal(
      areas[0]?.group,
      'My queue',
      `${roleId} starts with the first server-defined navigation group`,
    );
  }
});

test('legacy chat is shown only when the unified manual page is unavailable', () => {
  const chatOnly = roleWorkAreas('human', [
    {key: 'chat', label: 'Policy chat', group: 'Policy and guidance'},
  ]);
  assert.deepEqual(chatOnly[0]?.pages, [{key: 'chat', label: 'Policy chat'}]);

  const both = roleWorkAreas('human', [
    {key: 'chat', label: 'Policy chat', group: 'Policy and guidance'},
    {key: 'manual', label: 'Policy manual', group: 'Policy and guidance'},
  ]);
  assert.deepEqual(both[0]?.pages, [
    {key: 'manual', label: 'Living policy manual'},
  ]);
});
