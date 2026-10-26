// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file End-to-end tests of the HTTP API through the real app: session stages and CSRF, API keys, step-up re-confirmation, and OIDC sign-in with a mock identity provider.
 * @module api.test
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); passwords, TOTP secrets and tokens are throwaway test values.
 * Access: enforced by the API under test; the tests sign in as demo roles (reviewer, supervisor, admin, adapter key).
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {loadStateConfig} from '../server/config.js';
import {DEMO_PASSWORD, seedDemo, synthCase} from '../tools/demo/seed.js';
import {currentCode} from '../server/auth/totp.js';

type Jar = {cookie?: string; csrf?: string};
async function env(mut?: (c: ReturnType<typeof loadStateConfig>) => void) {
  const {cfg, db, ...built} = await bootWorld(mut);
  const seeded = await seedDemo(db, cfg, built.auth, built.svc, 8);
  const call = async (
    jar: Jar,
    method: string,
    url: string,
    body?: unknown,
    headers: Record<string, string> = {},
  ) => {
    const r = await built.app.inject({
      method: method as 'GET',
      url,
      payload: body as object,
      headers: {
        ...(jar.cookie ? {cookie: jar.cookie} : {}),
        ...(jar.csrf && method !== 'GET' ? {'x-csrf-token': jar.csrf} : {}),
        ...headers,
      },
    });
    const sc = r.headers['set-cookie'];
    if (sc) jar.cookie = String(Array.isArray(sc) ? sc[0] : sc).split(';')[0];
    let json = null;
    try {
      json = r.json();
    } catch {
      /* not json */
    }
    return {status: r.statusCode, json, headers: r.headers, body: r.body};
  };
  const secrets: Record<string, string> = {};
  const signin = async (email: string): Promise<Jar> => {
    const jar: Jar = {};
    const l = await call(jar, 'POST', '/api/auth/login', {
      email,
      password: DEMO_PASSWORD,
    });
    assert.equal(l.status, 200);
    jar.csrf = l.json.csrf;
    if (l.json.stage === 'enroll') {
      const s = await call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
      secrets[email] = s.json.secret;
      const c = await call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
        code: currentCode(s.json.secret),
      });
      assert.equal(c.status, 200);
    }
    return jar;
  };
  return {...built, cfg, db, seeded, call, signin, secrets};
}

test('session stages: password alone cannot reach data; MFA enrolment unlocks it; CSRF is required', async () => {
  const e = await env();
  const jar: Jar = {};
  const l = await e.call(jar, 'POST', '/api/auth/login', {
    email: 'reviewer1@demo.example',
    password: DEMO_PASSWORD,
  });
  assert.equal(l.status, 200);
  assert.equal(l.json.stage, 'enroll');
  jar.csrf = l.json.csrf;
  assert.match(String(l.headers['set-cookie']), /HttpOnly/i);
  assert.match(String(l.headers['set-cookie']), /SameSite=Strict/i);
  assert.equal(
    (await e.call(jar, 'GET', '/api/cases')).json.error,
    'mfa_required',
  );
  assert.equal((await e.call({}, 'GET', '/api/cases')).status, 401);
  const noCsrf = await e.call(
    {cookie: jar.cookie},
    'POST',
    '/api/auth/mfa/totp/enroll/start',
  );
  assert.equal(noCsrf.status, 403);
  assert.equal(noCsrf.json.error, 'csrf');
  const s = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  assert.match(s.json.qr, /^data:image\/png/);
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
        code: '123456',
      })
    ).status,
    401,
  );
  const c = await e.call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
    code: currentCode(s.json.secret),
  });
  assert.equal(c.json.recoveryCodes.length, 10);
  const me = await e.call(jar, 'GET', '/api/auth/me');
  assert.equal(me.json.aal, 2);
  assert.equal(me.json.stage, 'full');
  assert.equal((await e.call(jar, 'GET', '/api/cases')).status, 200);
  assert.ok(e.cfg.auth.session.cookie);
  assert.equal(me.headers['x-frame-options'], 'DENY');
  assert.match(
    String(me.headers['content-security-policy']),
    /default-src 'self'/,
  );
});

test('API keys: adapter can ingest but not read; reviewer sees only own cases; admin sees no cases but can manage users; auditor verifies chain', async () => {
  const e = await env();
  const key = await e.auth.createApiKey(
    e.seeded.adapterId,
    'test',
    e.seeded.ids['admin@demo.example'],
  );
  const c = synthCase(99);
  const ok = await e.call({}, 'POST', '/api/intake', c, {
    authorization: `Bearer ${key}`,
  });
  assert.equal(ok.status, 200);
  assert.equal(
    (
      await e.call({}, 'POST', '/api/intake', c, {
        authorization: `Bearer ${key}`,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await e.call({}, 'GET', '/api/cases', undefined, {
        authorization: `Bearer ${key}`,
      })
    ).json.length,
    0,
  );
  assert.equal(
    (
      await e.call({}, 'POST', '/api/intake', c, {
        authorization: 'Bearer qcp_wrong',
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await e.call(
        {},
        'POST',
        '/api/transmittals',
        {fiscalYear: 2026},
        {authorization: `Bearer ${key}`},
      )
    ).status,
    403,
  );

  const rev = await e.signin('reviewer1@demo.example');
  const mine = (await e.call(rev, 'GET', '/api/cases')).json;
  assert.ok(
    mine.length > 0 &&
      mine.every(
        (x: {reviewerId: string}) =>
          x.reviewerId === e.seeded.ids['reviewer1@demo.example'],
      ),
  );
  const theirs = (
    await e.call(await e.signin('reviewer2@demo.example'), 'GET', '/api/cases')
  ).json[0];
  assert.equal(
    (await e.call(rev, 'GET', `/api/cases/${theirs.id}`)).status,
    403,
  );
  assert.equal((await e.call(rev, 'GET', '/api/admin/users')).status, 403);
  assert.equal((await e.call(rev, 'GET', '/api/audit')).status, 403);

  const adm = await e.signin('admin@demo.example');
  assert.equal((await e.call(adm, 'GET', '/api/cases')).json.length, 0);
  assert.ok((await e.call(adm, 'GET', '/api/admin/users')).json.length >= 10);
  assert.equal(
    (await e.call(adm, 'GET', '/api/audit')).status,
    403,
    'admins cannot read the audit log',
  );
  const aud = await e.signin('auditor@demo.example');
  assert.equal((await e.call(aud, 'GET', '/api/audit/verify')).json.ok, true);
  assert.ok(
    (await e.call(aud, 'GET', '/api/audit')).json.rows.some(
      (r: {actor_name?: string}) => r.actor_name,
    ),
    'audit rows carry the name of the person who acted',
  );
  assert.equal((await e.call(aud, 'GET', '/api/cases')).json.length, 0);
});

test('step-up: supervisor must re-confirm with a fresh code before clearing', async () => {
  const e = await env();
  const rev = await e.signin('reviewer1@demo.example');
  const sup = await e.signin('supervisor@demo.example');
  const me = (await e.call(sup, 'GET', '/api/auth/me')).json;
  assert.equal(me.stepUpValid, true);
  // age the session's MFA time beyond the window
  await e.db.query("UPDATE sessions SET mfa_at = now() - interval '1 hour'");
  const stale = (await e.call(sup, 'GET', '/api/auth/me')).json;
  assert.equal(stale.stepUpValid, false);
  const cases = (await e.call(rev, 'GET', '/api/cases')).json;
  // push a case to supervisory review directly in the database for brevity
  await e.db.query('UPDATE cases SET stage=4 WHERE id=$1', [cases[0].id]);
  const r = await e.call(sup, 'POST', `/api/cases/${cases[0].id}/clearance`, {
    decision: 'cleared',
  });
  assert.equal(r.status, 401);
  assert.equal(r.json.error, 'step_up_required');
  const later = Date.now() + 31_000;
  const real = Date.now;
  Date.now = () => later;
  try {
    assert.equal(
      (
        await e.call(sup, 'POST', '/api/auth/stepup', {
          code: currentCode(e.secrets['supervisor@demo.example'], later),
        })
      ).status,
      200,
    );
  } finally {
    Date.now = real;
  }
  const ok = await e.call(sup, 'POST', `/api/cases/${cases[0].id}/clearance`, {
    decision: 'cleared',
  });
  assert.equal(ok.status, 200);
});

test('OIDC: authorization code + PKCE against a mock IdP; JIT provisioning by group; local MFA still required', async () => {
  const {OAuth2Server} = await import('oauth2-mock-server');
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate('RS256');
  await idp.start(0, '127.0.0.1');
  const issuer = idp.issuer.url!;
  idp.service.on(
    'beforeTokenSigning',
    (tok: {payload: Record<string, unknown>}) => {
      tok.payload.email = 'newsup@state.example';
      tok.payload.name = 'New Supervisor';
      tok.payload.groups = ['qc-sups'];
    },
  );
  const e = await env(c => {
    c.auth.oidc.providers.push({
      id: 'mock',
      label: 'State SSO',
      issuer,
      clientId: 'qc',
      clientSecret: 'secret',
      allowInsecureHttp: true,
      jitProvision: true,
      trustIdpMfa: false,
    });
    c.auth.idpRoleMapping.map = {'qc-sups': ['qc_supervisor']};
    // X-21.1: the mock provider is the only host this deployment may call.
    c.outboundHosts = [new URL(issuer).host];
  });
  try {
    // The same browser starts and finishes the round trip (RFC 9700 sec. 4.7.1): the start sets the round-trip cookie.
    const jar: Jar = {};
    const start = await e.call(jar, 'GET', '/api/auth/oidc/mock/start');
    assert.equal(start.status, 302);
    const loc = String(start.headers.location);
    assert.match(loc, /code_challenge=/);
    assert.match(loc, /code_challenge_method=S256/);
    assert.match(loc, /nonce=/);
    const authz = await fetch(loc, {redirect: 'manual'});
    const cb = new URL(String(authz.headers.get('location')));
    const done = await e.call(jar, 'GET', cb.pathname + cb.search);
    assert.equal(done.status, 302, done.body);
    assert.equal(done.headers.location, '/');
    const me = (await e.call(jar, 'GET', '/api/auth/me')).json;
    assert.equal(
      me.stage,
      'enroll',
      'federated login still needs a local second factor unless the IdP is trusted for MFA',
    );
    assert.deepEqual(me.user.roles, ['qc_supervisor']);
    // tampered state is rejected
    const bad = await e.call({}, 'GET', cb.pathname + '?code=abc&state=nope');
    assert.equal(bad.status, 302);
    assert.equal(bad.headers.location, '/?signin=bad_state');
  } finally {
    await idp.stop();
  }
});

test('OIDC: the role claim can be a path inside an object claim, the way Clerk sends custom data', async () => {
  const {OAuth2Server} = await import('oauth2-mock-server');
  const idp = new OAuth2Server();
  await idp.issuer.keys.generate('RS256');
  await idp.start(0, '127.0.0.1');
  const issuer = idp.issuer.url!;
  idp.service.on(
    'beforeTokenSigning',
    (tok: {payload: Record<string, unknown>}) => {
      tok.payload.email = 'clerksup@state.example';
      tok.payload.name = 'Clerk Supervisor';
      tok.payload.public_metadata = {groups: ['qc-sups']};
    },
  );
  const e = await env(c => {
    c.auth.oidc.providers.push({
      id: 'mock',
      label: 'State SSO',
      issuer,
      clientId: 'qc',
      clientSecret: 'secret',
      allowInsecureHttp: true,
      jitProvision: true,
      trustIdpMfa: false,
    });
    c.auth.idpRoleMapping.claim = 'public_metadata.groups';
    c.auth.idpRoleMapping.map = {'qc-sups': ['qc_supervisor']};
    c.outboundHosts = [new URL(issuer).host];
  });
  try {
    const jar: Jar = {};
    const start = await e.call(jar, 'GET', '/api/auth/oidc/mock/start');
    assert.equal(start.status, 302);
    const authz = await fetch(String(start.headers.location), {
      redirect: 'manual',
    });
    const cb = new URL(String(authz.headers.get('location')));
    const done = await e.call(jar, 'GET', cb.pathname + cb.search);
    assert.equal(done.status, 302, done.body);
    const me = (await e.call(jar, 'GET', '/api/auth/me')).json;
    assert.deepEqual(me.user.roles, ['qc_supervisor']);
  } finally {
    await idp.stop();
  }
});
