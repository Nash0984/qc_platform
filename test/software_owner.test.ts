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

test('an owner-only account can review privileged-role requests without solo approval authority', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = false;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await claimSoftwareOwner(
      e.db,
      e.audit,
      e.cfg.agencyId,
      'admin@demo.example',
    );
    const ownerId = e.seeded.ids['admin@demo.example'];
    await e.db.query(
      'DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2',
      [ownerId, 'software_owner'],
    );
    const owner = await e.signin('admin@demo.example');
    const targetId = e.seeded.ids['policy@demo.example'];
    const requestId = '00000000-0000-4000-8000-000000000099';
    await e.db.query(
      'INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)',
      [
        requestId,
        e.cfg.agencyId,
        targetId,
        JSON.stringify(['policy_staff', 'security_manager']),
        JSON.stringify(['policy_staff']),
        ownerId,
      ],
    );

    assert.equal(
      (await e.call(owner, 'GET', '/api/admin/role-grants')).status,
      200,
      'the owner can read the queue shown on the owner screens',
    );
    const decision = await e.call(
      owner,
      'POST',
      `/api/admin/role-grants/${requestId}/decide`,
      {
        decision: 'refuse',
        reason: 'Independent review is required',
      },
    );
    assert.equal(
      decision.status,
      403,
      'reading the queue does not grant a solo decision',
    );
    const denied = await e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE actor_id=$1 AND action='role_grant.decide' AND outcome='deny' ORDER BY seq DESC LIMIT 1",
      [ownerId],
    );
    assert.equal(
      (JSON.parse(denied.rows[0].detail) as {reason: string}).reason,
      'holds user:admin',
      'the server records the actual denial reason',
    );
    assert.equal(
      (
        await e.db.query<{status: string}>(
          'SELECT status FROM role_grant_requests WHERE id=$1',
          [requestId],
        )
      ).rows[0].status,
      'pending',
      'a denied owner decision leaves the request untouched',
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test('explicit solo owner role-grant approval records one actor and the exception', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await claimSoftwareOwner(
      e.db,
      e.audit,
      e.cfg.agencyId,
      'admin@demo.example',
    );
    const ownerId = e.seeded.ids['admin@demo.example'];
    await e.db.query(
      'DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2',
      [ownerId, 'software_owner'],
    );
    const owner = await e.signin('admin@demo.example');
    const targetId = e.seeded.ids['policy@demo.example'];
    const requestId = '00000000-0000-4000-8000-000000000101';
    await e.db.query(
      'INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)',
      [
        requestId,
        e.cfg.agencyId,
        targetId,
        JSON.stringify(['policy_staff', 'security_manager']),
        JSON.stringify(['policy_staff']),
        ownerId,
      ],
    );

    const result = await e.call(
      owner,
      'POST',
      `/api/admin/role-grants/${requestId}/decide`,
      {
        decision: 'approve',
        reason: 'Synthetic owner approval with the explicit solo exception',
      },
    );
    assert.equal(result.status, 200, JSON.stringify(result.json));
    const stored = await e.db.query<{
      status: string;
      requested_by: string;
      decided_by: string;
      solo_owner_approval: boolean;
    }>(
      'SELECT status, requested_by, decided_by, solo_owner_approval FROM role_grant_requests WHERE id=$1',
      [requestId],
    );
    assert.deepEqual(stored.rows[0], {
      status: 'approved',
      requested_by: ownerId,
      decided_by: ownerId,
      solo_owner_approval: true,
    });
    const audit = await e.db.query<{detail: string}>(
      "SELECT detail FROM audit_log WHERE actor_id=$1 AND action='role_grant.decide' AND resource_id=$2 AND outcome='success' ORDER BY seq DESC LIMIT 1",
      [ownerId, targetId],
    );
    assert.ok(audit.rows[0], 'the decision has an audit record');
    assert.deepEqual(JSON.parse(audit.rows[0].detail), {
      request: requestId,
      decision: 'approve',
      reason: 'Synthetic owner approval with the explicit solo exception',
      roles: ['policy_staff', 'security_manager'],
      gate: 'HG-14',
      soloApprovalEnabled: true,
      ownerException: 'SOFTWARE-OWNER-SOLO',
      softwareOwnership: {soloApprovalEnabled: true},
    });
    await assert.rejects(
      e.db.query('UPDATE role_grant_requests SET decided_by=$2 WHERE id=$1', [
        requestId,
        targetId,
      ]),
      /solo role-grant approval requires the active agency software owner/i,
      'the database refuses to substitute the target account for the owner',
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test('owner decisions distinguish independent approvals, refusals and protected self-role changes', async () => {
  const e = await apiEnv(cfg => {
    cfg.softwareOwnership.soloApproval = true;
    cfg.softwareOwnership.localSignIn = true;
  });
  try {
    await claimSoftwareOwner(
      e.db,
      e.audit,
      e.cfg.agencyId,
      'admin@demo.example',
    );
    const ownerId = e.seeded.ids['admin@demo.example'];
    await e.db.query(
      'DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2',
      [ownerId, 'software_owner'],
    );
    const owner = await e.signin('admin@demo.example');
    const requester = 'synthetic-other-administrator';
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,'other-admin@example.test','Synthetic other administrator','human','active')",
      [requester, e.cfg.agencyId],
    );
    await e.db.query(
      "INSERT INTO user_roles (user_id, role_id) VALUES ($1,'system_admin')",
      [requester],
    );
    const target = e.seeded.ids['policy@demo.example'];
    const request = async (
      id: string,
      userId: string,
      requestedBy: string,
      roles: string[],
      before: string[],
    ) =>
      e.db.query(
        'INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)',
        [
          id,
          e.cfg.agencyId,
          userId,
          JSON.stringify(roles),
          JSON.stringify(before.sort()),
          requestedBy,
        ],
      );
    const independent = '00000000-0000-4000-8000-000000000102';
    await request(
      independent,
      target,
      requester,
      ['policy_staff', 'security_manager'],
      ['policy_staff'],
    );
    const approved = await e.call(
      owner,
      'POST',
      `/api/admin/role-grants/${independent}/decide`,
      {
        decision: 'approve',
        reason:
          'Synthetic owner independently reviews another administrator request',
      },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    const refused = '00000000-0000-4000-8000-000000000103';
    await request(
      refused,
      target,
      ownerId,
      ['policy_staff'],
      ['policy_staff', 'security_manager'],
    );
    assert.equal(
      (
        await e.call(
          owner,
          'POST',
          `/api/admin/role-grants/${refused}/decide`,
          {
            decision: 'refuse',
            reason: 'Synthetic owner declines this requested role change',
          },
        )
      ).status,
      200,
    );
    for (const id of [independent, refused]) {
      const row = (
        await e.db.query<{solo_owner_approval: boolean}>(
          'SELECT solo_owner_approval FROM role_grant_requests WHERE id=$1',
          [id],
        )
      ).rows[0];
      assert.equal(row.solo_owner_approval, false);
      const events = await e.db.query<{detail: string}>(
        "SELECT detail FROM audit_log WHERE action='role_grant.decide' AND outcome='success' AND detail::jsonb->>'request'=$1",
        [id],
      );
      assert.equal(events.rows.length, 1);
      assert.equal(
        (JSON.parse(events.rows[0].detail) as {ownerException?: string})
          .ownerException,
        undefined,
      );
    }
    // Ownership already supplies every human capability. Ordinary role grants
    // must not mutate the owner's own roles or replace trusted ownership setup.
    const self = '00000000-0000-4000-8000-000000000104';
    await request(
      self,
      ownerId,
      requester,
      ['software_owner', 'security_manager'],
      ['software_owner'],
    );
    const selfDecision = await e.call(
      owner,
      'POST',
      `/api/admin/role-grants/${self}/decide`,
      {
        decision: 'approve',
        reason: 'Synthetic attempt to change the owner own roles',
      },
    );
    assert.equal(selfDecision.status, 403);
    assert.match(
      JSON.stringify(selfDecision.json),
      /self_role_change|Another administrator/,
    );
    assert.deepEqual(
      (
        await e.db.query<{role_id: string}>(
          'SELECT role_id FROM user_roles WHERE user_id=$1 ORDER BY role_id',
          [ownerId],
        )
      ).rows.map(r => r.role_id),
      ['software_owner'],
    );
    assert.equal(
      (
        await e.db.query<{status: string}>(
          'SELECT status FROM role_grant_requests WHERE id=$1',
          [self],
        )
      ).rows[0].status,
      'pending',
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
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
