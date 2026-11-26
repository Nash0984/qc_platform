// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DESIGN_SYSTEMS_PATH} from '../shared/design_systems.js';
import {createTestActor} from './actor_fixture.js';
import {apiEnv} from './support.js';

const brandingFor = (accent: string) => ({
  agency: 'North County Benefits Office',
  product: 'North County Benefits',
  returnAddress: '100 Civic Plaza\nNorth City, ST 12345',
  accent,
  legalFooter: 'North County public benefits services.',
  helpPhone: '555-0101',
  helpEmail: 'help@north.example.gov',
  languageAccessNotice: 'Free interpretation is available.',
});

test('shared profile applies tenant branding, modules, and package limits without changing policy', async () => {
  const e = await apiEnv();
  const supervisor = await createTestActor(e, {
    name: 'Test QC supervisor',
    roles: ['qc_supervisor'],
  });
  const reviewerActor = await createTestActor(e, {
    name: 'Test QC reviewer',
    roles: ['qc_reviewer'],
    supervisorId: supervisor.id,
  });
  const adminActor = await createTestActor(e, {
    name: 'Test agency administrator',
    roles: ['system_admin'],
  });
  const admin = await adminActor.signIn();
  const reviewer = await reviewerActor.signIn();
  const originalJurisdiction = e.cfg.brand.jurisdictionId;
  const branding = brandingFor(e.cfg.brand.accent);

  assert.equal(
    (await e.call({}, 'GET', '/api/config/white-label')).status,
    401,
  );
  assert.equal(
    (await e.call(reviewer, 'GET', '/api/config/white-label')).status,
    403,
  );
  const initial = await e.call(admin, 'GET', '/api/config/white-label');
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.json.branding.profile, {
    id: 'demo-shared',
    dataBoundary: 'shared_database',
    status: 'declared_not_independently_verified',
  });
  assert.deepEqual(
    (await e.call(admin, 'GET', DESIGN_SYSTEMS_PATH)).json.installed,
    ['qc-standard', 'harbor'],
  );

  const updated = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/branding',
    branding,
  );
  assert.equal(updated.status, 200, JSON.stringify(updated.json));
  assert.equal(updated.json.effective.agency, branding.agency);
  assert.equal(updated.json.effective.returnAddress, branding.returnAddress);
  assert.equal(updated.json.sources.returnAddress, 'agency');
  const publicConfig = await e.call({}, 'GET', '/api/config/public');
  assert.equal(publicConfig.json.brand.agency, branding.agency);
  assert.equal(publicConfig.json.brand.product, branding.product);
  assert.equal(publicConfig.json.brand.accent, branding.accent);

  const badProviderSetting = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/branding',
    {...branding, scannerUrl: 'https://unapproved.example'},
  );
  assert.equal(badProviderSetting.status, 400);
  const badPolicySetting = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/branding',
    {...branding, jurisdictionId: 'OTHER'},
  );
  assert.equal(badPolicySetting.status, 400);

  const disabled = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/modules',
    {modules: [{id: 'policy-chat', enabled: false}]},
  );
  assert.equal(disabled.status, 200, JSON.stringify(disabled.json));
  const me = await e.call(admin, 'GET', '/api/auth/me');
  const pageKeys = (me.json.pages as {key: string}[]).map(page => page.key);
  assert.equal(pageKeys.includes('chat'), false);
  assert.equal(pageKeys.includes('rules'), true);
  assert.equal(e.cfg.brand.jurisdictionId, originalJurisdiction);
  assert.equal(
    (
      await e.db.query(
        "SELECT 1 FROM audit_log WHERE action='config.agency_branding' AND agency_id=$1",
        [e.cfg.agencyId],
      )
    ).rows.length,
    1,
  );
});

test('dedicated profile inherits deployment-owned modules and limits agency overrides', async () => {
  const e = await apiEnv(undefined, undefined, undefined, 'training');
  const adminActor = await createTestActor(e, {
    name: 'Test agency administrator',
    roles: ['system_admin'],
  });
  const admin = await adminActor.signIn();
  const branding = brandingFor(e.cfg.brand.accent);
  const initial = await e.call(admin, 'GET', '/api/config/white-label');
  assert.equal(initial.status, 200);
  assert.deepEqual(initial.json.branding.profile, {
    id: 'training-dedicated',
    dataBoundary: 'agency_dedicated',
    status: 'declared_not_independently_verified',
  });
  assert.deepEqual(
    (await e.call(admin, 'GET', DESIGN_SYSTEMS_PATH)).json.installed,
    ['qc-standard'],
  );
  assert.equal(
    initial.json.modules.find(
      (module: {id: string}) => module.id === 'policy-chat',
    ).enabled,
    true,
  );
  assert.equal(
    (
      await e.call(
        admin,
        'PUT',
        '/api/config/white-label/modules',
        {modules: [{id: 'policy-chat', enabled: false}]},
      )
    ).status,
    403,
  );

  const updated = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/branding',
    branding,
  );
  assert.equal(updated.status, 200, JSON.stringify(updated.json));
  assert.equal(updated.json.effective.agency, branding.agency);
  assert.equal(updated.json.effective.returnAddress, branding.returnAddress);
  const forbiddenProvider = await e.call(
    admin,
    'PUT',
    '/api/config/white-label/branding',
    {...branding, emailSender: 'unapproved@example.gov'},
  );
  assert.equal(forbiddenProvider.status, 400);

  const me = await e.call(admin, 'GET', '/api/auth/me');
  const pageKeys = (me.json.pages as {key: string}[]).map(page => page.key);
  assert.equal(pageKeys.includes('chat'), true);
  assert.equal(pageKeys.includes('rules'), true);
});
