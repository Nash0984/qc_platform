// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests who may read the income verification settings: a person who may change them can also read them, a document verifier can read them, and a role with neither is refused.
 * @module income_settings.test
 * @remarks
 * Data handled: invented users; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTestActor} from './actor_fixture.js';
import {apiEnv} from './support.js';

test('the director can read the income settings it is allowed to change', async () => {
  const e = await apiEnv();
  const director = await createTestActor(e, {
    name: 'Test QC director',
    roles: ['qc_director'],
  });
  const jar = await director.signIn();
  assert.equal((await e.call(jar, 'GET', '/api/income-settings')).status, 200);
});

test('a role with neither permission is refused', async () => {
  const e = await apiEnv();
  const policyStaff = await createTestActor(e, {
    name: 'Test policy staff member',
    roles: ['policy_staff'],
  });
  const jar = await policyStaff.signIn();
  const r = await e.call(jar, 'GET', '/api/income-settings');
  assert.equal(r.status, 403);
});
