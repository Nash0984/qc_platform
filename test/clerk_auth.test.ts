// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Synthetic signed-Clerk-cookie integration tests for explicit links, sessions, owner access and agency separation.
 * @module clerk_auth.test
 * @remarks
 * Data handled: throwaway signing keys and synthetic database records only; no provider API requests.
 * Access: exercises normal HTTP routes and real application MFA with a software passkey.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair, exportSPKI, SignJWT} from 'jose';
import type {FastifyRequest} from 'fastify';
import {apiEnv, BASE_URL, usePasskey} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {clerkVerifier, ClerkAccounts} from '../server/auth/clerk.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {Provisioning} from '../server/auth/provisioning.js';
import {ScimService} from '../server/auth/scim.js';

interface ClerkReply {
  id: string;
  authenticated: boolean;
  stage: string;
  csrf: string;
  error: string;
  softwareOwner: {enabled: boolean};
  pages: {key: string}[];
  stepUpValid: boolean;
}

async function fixture() {
  const keys = await generateKeyPair('RS256');
  const issuer = 'https://synthetic-qcp.clerk.accounts.dev';
  const publishableKey = `pk_test_${Buffer.from('synthetic-qcp.clerk.accounts.dev$').toString('base64')}`;
  const verify = clerkVerifier(BASE_URL, {
    publishableKey,
    jwtKey: await exportSPKI(keys.publicKey),
  });
  const cookie = async (
    subject = 'user_synthetic_owner',
    extra: Record<string, unknown> = {},
  ) => {
    const now = Math.floor(Date.now() / 1000);
    const token = await new SignJWT({
      iss: issuer,
      sub: subject,
      sid: 'sess_synthetic',
      azp: BASE_URL,
      iat: now,
      nbf: now - 5,
      exp: now + 300,
      v: 2,
      sts: 'active',
      fva: [0, -1],
      ...extra,
    })
      .setProtectedHeader({alg: 'RS256', kid: 'synthetic-key', typ: 'JWT'})
      .sign(keys.privateKey);
    return `__session=${token}; __client_uat=${now - 10}; __clerk_db_jwt=synthetic-browser`;
  };
  return {verify, cookie, issuer};
}

test('Clerk cookie verifier rejects tampering, expiry, wrong tenant, wrong party, impersonation and bearer-only browser auth', async () => {
  const f = await fixture();
  const request = (cookie?: string, authorization?: string) =>
    ({
      url: '/api/auth/clerk/session',
      headers: {cookie, authorization},
    }) as FastifyRequest;
  assert.equal(
    (await f.verify(request(await f.cookie())))?.subject,
    'user_synthetic_owner',
  );
  for (const claims of [
    {exp: 1},
    {iss: 'https://sibling.clerk.accounts.dev'},
    {azp: 'https://another-product.example'},
    {act: {sub: 'user_impersonator'}},
  ])
    assert.equal(
      await f.verify(request(await f.cookie(undefined, claims))),
      null,
    );
  const valid = await f.cookie();
  const token = valid.split(';')[0].slice('__session='.length);
  assert.equal(await f.verify(request(undefined, `Bearer ${token}`)), null);
  const parts = token.split('.');
  parts[1] = Buffer.from(
    JSON.stringify({sub: 'user_rogue', exp: 9999999999}),
  ).toString('base64url');
  assert.equal(await f.verify(request(`__session=${parts.join('.')}`)), null);
});

test('explicit dual-account link preserves owner, native credentials and MFA; Clerk sessions cannot switch identities or agencies', async () => {
  const f = await fixture();
  const world = await apiEnv(cfg => {
    cfg.softwareOwnership.localSignIn = true;
    cfg.softwareOwnership.soloApproval = true;
  }, f.verify);
  const e = {
    ...world,
    call: async (...args: Parameters<typeof world.call>) => {
      const r = await world.call(...args);
      return {status: r.status, json: r.json as ClerkReply};
    },
  };
  try {
    const email = 'admin@demo.example';
    const actor = await createTestActor(e, {
      email,
      name: 'Test Software Owner',
      roles: ['system_admin'],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email);
    const owner = actor.id;
    const jar = await actor.signIn();
    const original = (
      await e.db.query<{password_hash: string}>(
        'SELECT password_hash FROM users WHERE id=$1',
        [owner],
      )
    ).rows[0].password_hash;
    const clerkCookie = await f.cookie();
    const headers = {origin: BASE_URL, cookie: clerkCookie};
    // Signup/email/metadata is never account provisioning.
    const denied = await e.call(
      {},
      'POST',
      '/api/auth/clerk/session',
      {},
      headers,
    );
    assert.equal(denied.status, 403, JSON.stringify(denied.json));
    assert.equal(denied.json.error, 'identity_not_linked');
    assert.equal(
      (
        await e.call(
          {},
          'POST',
          '/api/auth/clerk/session',
          {},
          {...headers, origin: 'https://hostile.example'},
        )
      ).status,
      403,
    );
    assert.equal(
      (await e.call({}, 'POST', '/api/auth/clerk/link', {}, headers)).status,
      401,
    );
    const linkedHeaders = {...headers, cookie: `${jar.cookie}; ${clerkCookie}`};
    assert.equal(
      (
        await e.call(
          {...jar, csrf: undefined},
          'POST',
          '/api/auth/clerk/link',
          {},
          linkedHeaders,
        )
      ).status,
      403,
    );
    await e.db.query(
      "UPDATE sessions SET mfa_at=now()-interval '1 hour' WHERE user_id=$1",
      [owner],
    );
    const stale = await e.call(
      jar,
      'POST',
      '/api/auth/clerk/link',
      {},
      linkedHeaders,
    );
    assert.equal(stale.status, 401);
    assert.equal(stale.json.error, 'step_up_required');
    assert.equal(await e.stepUp(email, jar), 200);
    assert.equal(
      (await e.call(jar, 'POST', '/api/auth/clerk/link', {}, linkedHeaders))
        .status,
      200,
    );
    assert.equal(
      (await e.call(jar, 'POST', '/api/auth/clerk/link', {}, linkedHeaders))
        .status,
      200,
      'idempotent link',
    );
    assert.equal(
      (await e.db.query('SELECT * FROM clerk_identities')).rows.length,
      1,
    );
    assert.equal(
      (
        await e.db.query<{password_hash: string}>(
          'SELECT password_hash FROM users WHERE id=$1',
          [owner],
        )
      ).rows[0].password_hash,
      original,
    );
    const conflicts = {
      ...linkedHeaders,
      cookie: `${jar.cookie}; ${await f.cookie('user_other')}`,
    };
    assert.equal(
      (await e.call(jar, 'POST', '/api/auth/clerk/link', {}, conflicts)).status,
      409,
    );
    assert.equal(
      (await e.call(jar, 'POST', '/api/auth/clerk/session', {}, linkedHeaders))
        .status,
      409,
      'never silently switches a native session',
    );
    await e.call(jar, 'POST', '/api/auth/logout', {});
    const browserJar: {cookie?: string; csrf?: string} = {};
    const login = await e.call(
      browserJar,
      'POST',
      '/api/auth/clerk/session',
      {},
      headers,
    );
    assert.equal(login.status, 200, JSON.stringify(login.json));
    assert.equal(
      login.json.stage,
      'pending',
      'Clerk authentication alone never supplies application MFA',
    );
    browserJar.csrf = login.json.csrf;
    browserJar.cookie = `${browserJar.cookie ?? ''}; ${clerkCookie}`;
    assert.equal(
      (await e.call(browserJar, 'GET', '/api/config/deployment')).status,
      403,
    );
    assert.equal(
      await usePasskey(e.call, browserJar, e.passkeys.get(email)!),
      200,
    );
    assert.equal(
      (await e.call(browserJar, 'GET', '/')).status,
      200,
      'HTML reload must not revoke the Clerk-bound session',
    );
    await e.call(browserJar, 'GET', '/assets/synthetic-missing.js');
    let me = await e.call(browserJar, 'GET', '/api/auth/me');
    assert.equal(me.json.stage, 'full');
    assert.equal(me.json.softwareOwner.enabled, true);
    assert.ok(
      me.json.pages.some((p: {key: string}) => p.key === 'configuration'),
    );
    assert.equal(
      (await e.call(browserJar, 'GET', '/api/config/deployment')).status,
      200,
    );
    const provisioning = new Provisioning(e.db, e.cfg, e.audit, e.auth);
    e.cfg.auth.idpRoleMapping.map['synthetic-administrator'] = ['system_admin'];
    await provisioning.applyGroups(
      owner,
      ['synthetic-administrator'],
      'sign_in',
    );
    assert.equal(
      (await e.call(browserJar, 'GET', '/api/auth/me')).json.authenticated,
      false,
      'changed roles correctly require re-authentication',
    );
    browserJar.cookie = undefined;
    const again = await e.call(
      browserJar,
      'POST',
      '/api/auth/clerk/session',
      {},
      headers,
    );
    assert.equal(again.status, 200);
    browserJar.csrf = again.json.csrf;
    browserJar.cookie = `${browserJar.cookie ?? ''}; ${clerkCookie}`;
    assert.equal(
      await usePasskey(e.call, browserJar, e.passkeys.get(email)!),
      200,
    );
    me = await e.call(browserJar, 'GET', '/api/auth/me');
    assert.equal(
      me.json.softwareOwner.enabled,
      true,
      'provider role update preserves reserved owner',
    );
    const proposal = await e.call(browserJar, 'POST', '/api/access/changes', {
      changes: [{role: 'county_staff', add: ['config:read'], remove: []}],
      reason: 'Synthetic Clerk owner approval',
      basisKind: 'operational',
      basisText: 'Synthetic permission review',
    });
    assert.equal(proposal.status, 200);
    const approvalPath = `/api/access/changes/${proposal.json.id}/approve`;
    await e.db.query(
      "UPDATE sessions SET mfa_at=now()-interval '1 hour' WHERE user_id=$1",
      [owner],
    );
    me = await e.call(browserJar, 'GET', '/api/auth/me');
    assert.equal(me.json.stepUpValid, false);
    const principal = (await e.auth.getSession(
      browserJar.cookie.split(';')[0].split('=')[1],
    ))!.principal;
    assert.equal(e.auth.policy.canDecide(principal, 'HG-7').needsStepUp, true);
    const staleDecision = await e.call(browserJar, 'POST', approvalPath, {
      note: 'Synthetic owner decision',
    });
    assert.equal(staleDecision.status, 401);
    assert.equal(staleDecision.json.error, 'step_up_required');
    assert.equal(await e.stepUp(email, browserJar), 200);
    assert.equal(
      (
        await e.call(browserJar, 'POST', approvalPath, {
          note: 'Synthetic owner fresh-MFA decision',
        })
      ).status,
      200,
    );
    // Same signed cookie is not valid in another agency or a separate Clerk store.
    const accounts = new ClerkAccounts(e.db, e.audit, e.auth, 'another-agency');
    const identity = (await f.verify({
      url: '/api/auth/me',
      headers: {cookie: clerkCookie},
    } as FastifyRequest))!;
    assert.equal(await accounts.linkedUser(identity), undefined);
    await assert.rejects(() => accounts.signIn(identity, {}), /not linked/);
    const otherIssuer = await f.cookie(undefined, {
      iss: 'https://production.clerk.accounts.dev',
    });
    assert.equal(
      (
        await e.call(
          {},
          'POST',
          '/api/auth/clerk/session',
          {},
          {origin: BASE_URL, cookie: otherIssuer},
        )
      ).status,
      401,
    );
    const stolenLocalOnly = {
      cookie: browserJar.cookie.split(';')[0],
      csrf: browserJar.csrf,
    };
    assert.equal(
      (await e.call(browserJar, 'GET', '/api/auth/me')).json.authenticated,
      true,
      'the Clerk-bound session works while both cookies are present',
    );
    assert.equal(
      (
        await e.call(stolenLocalOnly, 'GET', '/api/auth/me')
      ).json.authenticated,
      false,
      'a copied platform cookie without the Clerk session is rejected',
    );
    const logoutJar: {cookie?: string; csrf?: string} = {};
    const logoutSession = await e.call(
      logoutJar,
      'POST',
      '/api/auth/clerk/session',
      {},
      headers,
    );
    logoutJar.csrf = logoutSession.json.csrf;
    logoutJar.cookie += `; ${clerkCookie}`;
    assert.equal(
      await usePasskey(e.call, logoutJar, e.passkeys.get(email)!),
      200,
    );
    assert.equal(
      (await e.call(logoutJar, 'POST', '/api/auth/logout', {})).status,
      200,
    );
    assert.equal(
      (await e.call(logoutJar, 'GET', '/api/auth/me')).json.authenticated,
      false,
    );
    // Normal login, MFA, and logout still work after explicit linking.
    const nativeAgain = await actor.signIn();
    assert.equal(
      (await e.call(nativeAgain, 'GET', '/api/auth/me')).json.softwareOwner
        .enabled,
      true,
    );
    await e.call(nativeAgain, 'POST', '/api/auth/logout', {});
    assert.equal(
      (await e.call(nativeAgain, 'GET', '/api/auth/me')).json.authenticated,
      false,
    );
    assert.ok((await e.audit.verify()).ok);
  } finally {
    await e.app.close();
    await e.db.close();
  }
});

test('legacy verified-email federation cannot automatically take over the software owner', async () => {
  const e = await apiEnv();
  try {
    const owner = await createTestActor(e, {
      email: 'admin@demo.example',
      name: 'Test Software Owner',
      roles: ['system_admin'],
    });
    await claimSoftwareOwner(
      e.db,
      e.audit,
      e.cfg.agencyId,
      'admin@demo.example',
    );
    const p = new Provisioning(e.db, e.cfg, e.audit, e.auth);
    const scim = new ScimService(e.db, e.cfg, e.audit, e.auth, p, '/scim/v2');
    const ownerId = owner.id;
    await assert.rejects(() => scim.getUser(ownerId), /not found/i);
    const ownerMatches = await scim.listUsers({
      filter: 'userName eq "admin@demo.example"',
    });
    assert.equal(
      ownerMatches.totalResults,
      0,
      'SCIM cannot take over the owner by email',
    );
    await assert.rejects(
      () =>
        p.resolveAtSignIn(
          {
            id: 'synthetic',
            kind: 'oidc',
            issuer: 'https://synthetic-idp.example',
            accountResolution: 'verified_email',
            jitProvision: false,
          },
          {
            sub: 'unknown-owner',
            email: 'admin@demo.example',
            emailVerified: true,
            groups: [],
          },
        ),
      /not set up/,
    );
  } finally {
    await e.app.close();
    await e.db.close();
  }
});
