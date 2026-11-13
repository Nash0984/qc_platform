// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies explicit software ownership, full human capabilities, safe bootstrap, MFA, solo approvals and tenant isolation using synthetic fixtures.
 * @module software_owner.test
 * @remarks
 * Data handled: synthetic accounts only, in isolated test storage.
 * Access: exercises trusted owner setup and rejects ownership from ordinary account or provider provisioning.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {LanguageAccessService} from '../server/domain/language_access.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {Policy, type Principal} from '../server/policy/permissions.js';
import {loadStateConfig} from '../server/config.js';
import {checkLegalFloor} from '../server/policy/fixed_permission_limits.js';
import {PAGES, pagesFor} from '../server/domain/page_registry.js';
interface Me {
  authenticated: boolean;
  permissions?: string[];
  softwareOwner?: {enabled: boolean; soloApproval: boolean};
}

test('software ownership grants every human capability without bypassing MFA or default independent approval', () => {
  const cfg = loadStateConfig();
  cfg.softwareOwnership.soloApproval = false;
  const policy = new Policy(cfg);
  const owner: Principal = {
    id: 'synthetic-owner',
    kind: 'human',
    roles: ['software_owner'],
    aal: 2,
    mfaAt: new Date(),
  };
  const human = new Set(
    Object.values(cfg.roles)
      .filter(role => role.kind === 'human')
      .flatMap(role => role.permissions),
  );
  assert.deepEqual(policy.permissionsOf(owner), human);
  assert.deepEqual(
    pagesFor([...human], {callCenter: true}).map(page => page.key),
    PAGES.map(page => page.key),
    'every registered screen is available when its integration switch is enabled',
  );
  assert.equal(policy.readsEveryCase(owner), true);
  assert.equal(policy.analyticsScope(owner), 'state');
  assert.equal(
    policy.canDecide(owner, 'HG-7', {proposedBy: owner.id}).allow,
    false,
  );
  cfg.softwareOwnership.soloApproval = true;
  cfg.environment = 'production';
  assert.equal(
    policy.canDecide(owner, 'HG-7', {proposedBy: owner.id}).allow,
    true,
  );
  for (const gate of cfg.humanGates) {
    assert.equal(policy.canDecide(owner, gate.id).allow, true, gate.id);
    assert.equal(
      policy.canDecide({...owner, aal: 1}, gate.id).allow,
      false,
      gate.id,
    );
    if (gate.stepUp)
      assert.equal(
        policy.canDecide({...owner, mfaAt: new Date(0)}, gate.id).needsStepUp,
        true,
        gate.id,
      );
  }
  assert.equal(policy.soloOwner({...owner, roles: ['system_admin']}), false);
  assert.equal(policy.isSoftwareOwner({...owner, kind: 'service'}), false);
  assert.equal(
    policy.permissionsOf({...owner, kind: 'service'}).has('user:admin'),
    false,
  );
  assert.equal(
    checkLegalFloor(cfg, cfg.roles, [
      {role: 'software_owner', add: ['config:read'], remove: []},
    ]).ok,
    false,
  );
  assert.equal(
    checkLegalFloor(cfg, cfg.roles, [
      {role: 'county_staff', add: ['software:own'], remove: []},
    ]).ok,
    false,
  );
});

test('trusted owner claim preserves credentials, is idempotent and agency-bound, and enables real solo approval routes', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    const email = 'admin@demo.example';
    const user = (
      await e.db.query<{id: string; password_hash: string}>(
        'SELECT id, password_hash FROM users WHERE agency_id=$1 AND email=$2',
        [e.cfg.agencyId, email],
      )
    ).rows[0];
    assert.ok(user, 'the synthetic administrator fixture must exist');
    const earlier = await e.signin(email);
    const [, claimed] = await Promise.all([
      e.auth.setRoles(user.id, ['system_admin'], user.id, true),
      claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email),
    ]);
    assert.deepEqual(claimed, {changed: true});
    assert.equal(
      ((await e.call(earlier, 'GET', '/api/auth/me')).json as Me).authenticated,
      false,
    );
    assert.deepEqual(
      await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email),
      {changed: false},
    );
    assert.equal(
      (
        await e.db.query<{password_hash: string}>(
          'SELECT password_hash FROM users WHERE id=$1',
          [user.id],
        )
      ).rows[0].password_hash,
      user.password_hash,
    );
    await assert.rejects(
      () =>
        claimSoftwareOwner(
          e.db,
          e.audit,
          e.cfg.agencyId,
          'reviewer1@demo.example',
        ),
      /already has a software owner/,
    );
    await assert.rejects(
      () => claimSoftwareOwner(e.db, e.audit, 'another-agency', email),
      /existing active human/,
    );
    for (const viaIdp of [false, true]) {
      await assert.rejects(
        () =>
          e.auth.createUser({
            email: `rogue-${viaIdp}@fixture.example`,
            name: 'Synthetic rejected owner',
            roles: ['software_owner'],
            viaIdp,
          }),
        /trusted operator/,
      );
      await assert.rejects(
        () =>
          e.auth.setRoles(
            e.seeded.ids['reviewer1@demo.example'],
            ['software_owner'],
            user.id,
            viaIdp,
          ),
        /trusted operator/,
      );
    }
    await assert.rejects(() =>
      e.auth.setRoles(user.id, ['qc_reviewer'], user.id),
    );
    await e.auth.setRoles(user.id, ['system_admin'], user.id, true);
    assert.ok(
      (
        await e.db.query(
          'SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id=$2',
          [user.id, 'software_owner'],
        )
      ).rows.length,
    );
    const jar = await e.signin(email);
    const principal: Principal = {
      id: user.id,
      kind: 'human',
      roles: ['software_owner'],
      aal: 2,
      mfaAt: new Date(),
    };
    await e.watch.reviews(new Date());
    const review = (await e.watch.reviewList(principal)).find(
      item => item.scope === 'privileged',
    );
    assert.ok(review);
    await assert.rejects(
      e.db.query(
        "UPDATE access_review_items SET decision='keep', decided_by=user_id, solo_owner_approval=true WHERE review_id IN (SELECT id FROM access_reviews WHERE scope='standard')",
      ),
      /requires the agency software owner/,
    );
    await e.watch.decide(
      principal,
      review.id,
      user.id,
      'keep',
      'Synthetic solo owner access review',
    );
    const template = await e.call(jar, 'POST', '/api/letter-templates', {
      kind: 'verification_request',
      language: 'en',
      title: 'Synthetic owner notice',
      summary: 'Synthetic review notice',
      body: 'Synthetic notice for review {{review_no}}.',
    });
    assert.equal(template.status, 200, JSON.stringify(template.json));
    const legalText = new LanguageAccessService(e.db, e.cfg, e.audit);
    await legalText.setLanguage(principal, 'en', {
      label: 'English',
      tagline: 'Synthetic language assistance text.',
      enabled: true,
    });
    await legalText.setSection(principal, 'en', 'fair_hearing', {
      title: 'Synthetic hearing rights',
      content: 'Synthetic hearing text, not legal guidance.',
      source: 'Synthetic fixture',
      sortOrder: 1,
      enabled: true,
    });
    const letterApproval = await e.call(
      jar,
      'POST',
      `/api/letter-templates/${(template.json as {id: string}).id}/approve`,
    );
    assert.equal(
      letterApproval.status,
      200,
      JSON.stringify(letterApproval.json),
    );
    e.cfg.breakGlass = {email: 'emergency-owner@fixture.example', maxHours: 1};
    await e.bg.provision(principal, DEMO_PASSWORD + '-emergency');
    const emergency = await e.bg.request(
      principal,
      'Synthetic solo owner emergency authorization',
    );
    assert.equal(
      (
        await e.bg.approve(
          principal,
          emergency.id,
          'Synthetic explicit solo owner approval',
        )
      ).enabled,
      true,
    );
    const me = (await e.call(jar, 'GET', '/api/auth/me')).json as Me;
    assert.deepEqual(me.softwareOwner, {
      enabled: true,
      soloApproval: true,
    });
    assert.equal((await e.call(jar, 'GET', '/api/findings/mine')).status, 200);
    assert.ok(me.permissions);
    for (const permission of [
      'user:admin',
      'case:read:all',
      'case:clear',
      'param:propose',
      'access:approve',
      'policy:concur',
      'analytics:read:state',
    ])
      assert.ok(me.permissions.includes(permission), permission);
    const proposal = await e.call(jar, 'POST', '/api/access/changes', {
      changes: [{role: 'county_staff', add: ['config:read'], remove: []}],
      reason: 'Synthetic owner validates the complete solo workflow',
      basisKind: 'operational',
      basisText: 'Synthetic local office settings access',
    });
    assert.equal(proposal.status, 200, JSON.stringify(proposal.json));
    const path = `/api/access/changes/${(proposal.json as {id: string}).id}`;
    for (const action of ['approve', 'concur']) {
      const decision = await e.call(jar, 'POST', `${path}/${action}`, {
        note: 'Synthetic solo owner review with explicit authorization',
      });
      assert.equal(decision.status, 200, JSON.stringify(decision.json));
    }
    assert.ok(
      (
        await e.db.query(
          "SELECT 1 FROM audit_log WHERE actor_id=$1 AND detail LIKE '%soloApprovalEnabled%'",
          [user.id],
        )
      ).rows.length,
    );
    e.cfg.auth.localSignIn = 'off';
    const invalidCredential = DEMO_PASSWORD + '-invalid';
    const login = await e.call({}, 'POST', '/api/auth/login', {
      email,
      password: invalidCredential,
    });
    assert.equal(
      login.status,
      401,
      'owner local fallback still verifies passwords',
    );
    const normal = await e.call({}, 'POST', '/api/auth/login', {
      email: 'reviewer1@demo.example',
      password: invalidCredential,
    });
    assert.equal(
      normal.status,
      401,
      'the fallback does not open password sign-in for normal accounts',
    );
    e.cfg.auth.mfa.appCodeRoles = ['software_owner', 'system_admin'];
    assert.equal(
      await e.auth.keyOnly(user.id),
      true,
      'owner sign-in cannot be downgraded to app-code MFA by a role setting',
    );
    const ownerAgain = await e.signin(email);
    assert.equal(
      ((await e.call(ownerAgain, 'GET', '/api/auth/me')).json as Me)
        .authenticated,
      true,
      'owner local sign-in remains usable when normal local sign-in is off',
    );
    await e.db.query("UPDATE users SET status='disabled' WHERE id=$1", [
      user.id,
    ]);
    await assert.rejects(
      () =>
        claimSoftwareOwner(
          e.db,
          e.audit,
          e.cfg.agencyId,
          'reviewer1@demo.example',
          {transferFrom: 'wrong@fixture.example'},
        ),
      /already has/,
    );
    assert.deepEqual(
      await claimSoftwareOwner(
        e.db,
        e.audit,
        e.cfg.agencyId,
        'reviewer1@demo.example',
        {transferFrom: email},
      ),
      {changed: true},
      'trusted recovery can transfer even a disabled owner without changing credentials',
    );
    assert.equal(
      (
        await e.db.query(
          'SELECT 1 FROM user_roles WHERE user_id=$1 AND role_id=$2',
          [user.id, 'software_owner'],
        )
      ).rows.length,
      0,
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});
