// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file API tests for the eligibility-system routes: the mapping lifecycle by role, loading an extract only under the approved mapping, a refused file loading nothing, and reject reasons without row content.
 * @module iee_routes.test
 * @see docs/IEE_ADAPTERS_DESIGN.md; gate HG-11
 * @remarks
 * Data handled: synthetic test data only.
 * Access: none - tests; sign-ins act as the seeded demo users.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {apiEnv, type Jar} from './support.js';
import {generate} from './iee/composite.js';

process.env.QCP_DATA_KEY = process.env.QCP_DATA_KEY ?? '11'.repeat(32);
const base = JSON.parse(
  readFileSync(
    new URL('../settings/iee/composite-test.json', import.meta.url),
    'utf8',
  ),
);
const mapping = (state: string) => ({
  ...base,
  id: `${state.toLowerCase()}-api`,
  state,
  testOnly: false,
});

test('mapping lifecycle over the API, then a load under the approved mapping', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example'),
    dir = await e.signin('director@demo.example'),
    rev = await e.signin('reviewer1@demo.example');
  const g = generate('api', 6);
  const up = (jar: Jar, extra: object = {}) =>
    e.call(jar, 'POST', '/api/iee/extracts', {
      stateCode: 'DE',
      sourceLabel: 'nightly',
      cases: g.cases,
      members: g.members,
      ...extra,
    });
  assert.equal((await e.call(rev, 'GET', '/api/iee')).status, 403);
  assert.equal((await up(dir)).status, 409, 'no mapping approved yet');
  const prop = await e.call(admin, 'POST', '/api/iee/mappings', {
    stateCode: 'DE',
    mapping: mapping('DE'),
    reason: 'Delaware extract layout',
  });
  assert.equal(prop.status, 200);
  assert.equal(
    (
      await e.call(admin, 'POST', `/api/iee/mappings/${prop.json.id}/approve`, {
        note: 'I should not be able to',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(dir, 'POST', `/api/iee/mappings/${prop.json.id}/approve`, {
        note: 'Checked against the layout',
      })
    ).status,
    200,
  );
  const view = await e.call(dir, 'GET', '/api/iee');
  assert.equal(view.json.active.DE.version, 1);
  assert.equal((await up(admin)).status, 403, 'the administrator cannot load');
  const ok = await up(dir);
  assert.equal(ok.status, 200);
  assert.equal(ok.json.nCases, 6);
  assert.equal((await up(dir)).json.alreadyLoaded, true);
  assert.equal((await e.call(dir, 'GET', '/api/iee')).json.extracts.length, 1);
});

test('a damaged file is refused whole and loads nothing; rejects show reasons, never content', async () => {
  const e = await apiEnv();
  const admin = await e.signin('admin@demo.example'),
    dir = await e.signin('director@demo.example');
  const p = await e.call(admin, 'POST', '/api/iee/mappings', {
    stateCode: 'MD',
    mapping: mapping('MD'),
    reason: 'Maryland extract layout',
  });
  await e.call(dir, 'POST', `/api/iee/mappings/${p.json.id}/approve`, {
    note: 'Checked against the layout',
  });
  const g = generate('dmg', 4);
  const bad = await e.call(dir, 'POST', '/api/iee/extracts', {
    stateCode: 'MD',
    sourceLabel: 'x',
    cases: g.cases.replace('CASE_NO', 'CASE_ID'),
    members: g.members,
  });
  assert.equal(bad.status, 422);
  assert.equal(bad.json.error, 'extract_refused');
  assert.match(JSON.stringify(bad.json), /header mismatch/);
  assert.equal((await e.call(dir, 'GET', '/api/iee')).json.extracts.length, 0);
  const part = await e.call(dir, 'POST', '/api/iee/extracts', {
    stateCode: 'MD',
    sourceLabel: 'y',
    cases: g.cases + 'short|row\n',
    members: g.members + 'secret words\n',
  });
  assert.equal(part.status, 200);
  const rj = await e.call(
    dir,
    'GET',
    `/api/iee/extracts/${part.json.id}/rejects`,
  );
  assert.equal(rj.json.length, 2);
  assert.ok(
    !JSON.stringify(rj.json).includes('secret') &&
      !JSON.stringify(rj.json).includes('short'),
  );
  assert.equal(
    (
      await e.call(
        await e.signin('reviewer1@demo.example'),
        'GET',
        `/api/iee/extracts/${part.json.id}/rejects`,
      )
    ).status,
    403,
  );
});
