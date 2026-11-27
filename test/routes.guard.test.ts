// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Calls every route the server registers with no sign-in, and again with a made-up API key, and fails if any route other than the few public ones answers with anything but "sign in required". A new route that forgets to check who is calling fails here. Also checks the gate's security headers (each one, and HSTS only over https) and the Fetch Metadata rule: a change sent by another site is refused, except the SAML return. Also checks that the server logs errors as JSON lines with their stack, says "database error <code>" in place of a database error's message (in the stack too), removes the row values a database error carries, and writes no line per request.
 * @module routes.guard.test
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: an isolated test user; requests are checked before any case data is reached, and log lines are kept in memory.
 * Access: one test-only director signs in to verify the cross-site logout guard.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {apiEnv, BASE_URL, bootWorld, openTestDb, WEB_ROOT} from './support.js';
import {loadStateConfig} from '../server/config.js';
import {buildApp} from '../server/app.js';
import {parsePublishableKey} from '@clerk/shared/keys';

/** Public on purpose: sign-in itself, the health check, the sign-in provider list, and the three callers that carry their own credential (provider signature, SCIM token, identity-provider redirect). */
const PUBLIC = [
  /^\/api\/health$/,
  /^\/api\/config\/public$/,
  /^\/api\/auth\/login$/,
  /^\/api\/auth\/me$/,
  /^\/api\/auth\/providers$/,
  /^\/api\/auth\/clerk\/session$/,
  /^\/api\/auth\/(oidc|saml)\//,
  /^\/api\/notifications\/inbound$/,
  /^\/scim\/v2\//,
  /^\/api\/openapi\.json$/,
  /^\/api\/docs(\/|$)/,
];

function registeredRoutes(): {method: string; url: string}[] {
  const files = [
    'server/app.ts',
    ...readdirSync('server/routes').map(f => `server/routes/${f}`),
  ];
  const out = new Map<string, {method: string; url: string}>();
  for (const f of files) {
    for (const m of readFileSync(f, 'utf8').matchAll(
      /\b(?:app|r)\.(get|post|put|patch|delete)(?:<[^>]*>)?\(\s*['"`]([^'"`$]+)['"`]/g,
    )) {
      const url = m[2].replace(/:([A-Za-z]+)/g, (_match, name: string) =>
        name === 'occurrenceId' ? '0'.repeat(64) : 'x',
      );
      if (PUBLIC.some(p => p.test(url))) continue;
      out.set(`${m[1]} ${url}`, {method: m[1].toUpperCase(), url});
    }
  }
  return [...out.values()];
}

function probePayload(method: string, url: string) {
  if (method === 'GET') return undefined;
  // These routes validate the body before checking the caller. Probe access
  // with valid input rather than requiring a particular order of rejection.
  if (method === 'POST' && url === '/api/corrective-actions')
    return {title: 'Synthetic access check'};
  if (method === 'POST' && url === '/api/corrective-actions/x/move')
    return {to: 'submitted'};
  return {};
}

test('source-detail auth probes use syntactically valid occurrence identifiers', () => {
  const routes = registeredRoutes();
  for (const kind of ['assets', 'records'])
    assert.ok(
      routes.some(
        r => r.url === `/api/rules/inventory/${kind}/${'0'.repeat(64)}`,
      ),
    );
});

test('every non-public route refuses a caller who has not signed in', async () => {
  const {app} = await bootWorld(undefined, undefined, () =>
    Promise.resolve(null),
  );
  const routes = registeredRoutes();
  assert.ok(
    routes.length > 120,
    `expected to find the whole route table, found ${routes.length}`,
  );
  const open: string[] = [];
  for (const r of routes) {
    const res = await app.inject({
      method: r.method as 'GET',
      url: r.url,
      payload: probePayload(r.method, r.url),
    });
    if (res.statusCode !== 401)
      open.push(`${r.method} ${r.url} -> ${res.statusCode}`);
  }
  assert.deepEqual(
    open,
    [],
    'these routes answered a caller who is not signed in',
  );
});
test('a made-up API key does not open any route', async () => {
  const {app} = await bootWorld(undefined, undefined, () =>
    Promise.resolve(null),
  );
  const open: string[] = [];
  for (const r of registeredRoutes()) {
    const res = await app.inject({
      method: r.method as 'GET',
      url: r.url,
      payload: probePayload(r.method, r.url),
      headers: {
        authorization: 'Bearer qcp_notarealkey0000000000000000000000',
      },
    });
    if (res.statusCode !== 401)
      open.push(`${r.method} ${r.url} -> ${res.statusCode}`);
  }
  assert.deepEqual(
    open,
    [],
    'these routes answered a caller with an invalid API key',
  );
});

test('every reply carries the security headers; HSTS is sent only over https', async () => {
  const clerkHost = parsePublishableKey(
    process.env.CLERK_PUBLISHABLE_KEY,
  )?.frontendApi;
  const source = clerkHost ? ` https://${clerkHost}` : '';
  const w = await bootWorld(undefined, undefined, () => Promise.resolve(null));
  try {
    for (const url of ['/api/health', '/api/nope', '/']) {
      const r = await w.app.inject({method: 'GET', url});
      const h = r.headers;
      assert.equal(
        h['content-security-policy'],
        `default-src 'self';img-src 'self' data:${source} https://img.clerk.com;style-src 'self' 'unsafe-inline';script-src 'self'${source} https://challenges.cloudflare.com https://cdn.protect.clerk.com https://*.client.protect.clerk.com;connect-src 'self'${source} https://challenges.cloudflare.com https://*.protect.clerk.com https://*.client.protect.clerk.com:*;frame-src 'self'${source} https://challenges.cloudflare.com;worker-src 'self' blob:;frame-ancestors 'none';base-uri 'none';form-action 'self'`,
        url,
      );
      assert.equal(h['x-frame-options'], 'DENY', url);
      assert.equal(h['referrer-policy'], 'no-referrer', url);
      assert.equal(h['x-content-type-options'], 'nosniff', url);
      assert.equal(h['cross-origin-opener-policy'], 'same-origin', url);
      assert.equal(h['cross-origin-resource-policy'], 'same-origin', url);
      assert.equal(h['origin-agent-cluster'], '?1', url);
      assert.equal(h['strict-transport-security'], undefined, url);
    }
    const api = await w.app.inject({method: 'GET', url: '/api/health'});
    assert.equal(api.headers['cache-control'], 'no-store');
  } finally {
    await w.app.close();
  }
  const cfg = loadStateConfig();
  const {app} = await buildApp({
    db: await openTestDb(),
    cfg,
    key: randomBytes(32),
    baseUrl: BASE_URL,
    webRoot: WEB_ROOT,
    secureCookies: true,
  });
  try {
    const r = await app.inject({method: 'GET', url: '/api/health'});
    assert.equal(
      r.headers['strict-transport-security'],
      'max-age=31536000; includeSubDomains',
    );
  } finally {
    await app.close();
  }
});

test('Fetch Metadata: a change sent by another site is refused; same-origin, same-site, none and no header pass; the SAML return is exempt', async () => {
  const e = await apiEnv();
  const email = 'director@example.test';
  const password = randomBytes(32).toString('base64url');
  await e.auth.createUser({
    email,
    name: 'Test Director',
    password,
    roles: ['qc_director'],
  });
  const login = (site?: string) =>
    e.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: {email: 'nobody@demo.example', password: 'wrong password'},
      headers: site ? {'sec-fetch-site': site} : {},
    });
  try {
    const refused = await login('cross-site');
    assert.equal(refused.statusCode, 403);
    assert.deepEqual(refused.json(), {
      error: 'cross_site',
      message:
        'Another website sent this request, so it was refused. Open the platform in its own tab and try again.',
    });
    for (const site of [undefined, 'same-origin', 'same-site', 'none']) {
      const r = await login(site);
      assert.notEqual(
        r.json<{error?: string}>().error,
        'cross_site',
        String(site),
      );
      assert.equal(r.statusCode, 401, String(site));
    }
    // Reading is never refused for where it came from.
    const read = await e.app.inject({
      method: 'GET',
      url: '/api/health',
      headers: {'sec-fetch-site': 'cross-site'},
    });
    assert.equal(read.statusCode, 200);
    // A signed-in change with a good CSRF token is still refused when another site sent it.
    const jar = await e.signin(email, password);
    const out = await e.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        cookie: jar.cookie ?? '',
        'x-csrf-token': jar.csrf ?? '',
        'sec-fetch-site': 'cross-site',
      },
    });
    assert.equal(out.json<{error?: string}>().error, 'cross_site');
    // The SAML return is a cross-site form POST by design: it reaches its route.
    const saml = await e.app.inject({
      method: 'POST',
      url: '/api/auth/saml/none/acs',
      payload: 'SAMLResponse=x',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'sec-fetch-site': 'cross-site',
      },
    });
    assert.notEqual(saml.statusCode, 403);
  } finally {
    await e.app.close();
  }
});

test('the server logs errors and scheduled-job failures as JSON lines, and writes no line per request', async () => {
  const lines: string[] = [];
  const db = await openTestDb();
  const {app} = await buildApp({
    db,
    cfg: loadStateConfig(),
    key: randomBytes(32),
    baseUrl: BASE_URL,
    webRoot: WEB_ROOT,
    logger: {stream: {write: (line: string) => lines.push(line)}},
  });
  try {
    await app.inject({method: 'GET', url: '/api/health'});
    assert.deepEqual(lines, [], 'a request writes no log line');
    // The scheduled jobs report a failure through app.log.error (server/background.ts).
    app.log.error({err: 'database unavailable'}, 'alert sweep failed');
    assert.equal(lines.length, 1);
    const entry = JSON.parse(lines[0]) as {level: number; msg: string};
    assert.equal(entry.msg, 'alert sweep failed');
    assert.equal(entry.level, 50, 'Pino level 50 is error');
    // A real unique violation from the test database's driver (PGlite, or node-postgres when TEST_DATABASE_URL is set). It carries the duplicate value in detail, and PGlite also adds the query, its parameters and the query options. The log keeps the code, the constraint and table names and the stack, says "database error <code>" in place of the message, and drops every value (AU-3, SI-11).
    const marker = `log-probe-${randomBytes(6).toString('hex')}@a.example`;
    await db.exec('CREATE TABLE log_probe (email text PRIMARY KEY)');
    const insert = 'INSERT INTO log_probe (email) VALUES ($1)';
    await db.query(insert, [marker]);
    const pgError = await db.query(insert, [marker]).then(
      () => assert.fail('the second insert must fail'),
      (e: unknown) => e as Error & {code: string; detail: string},
    );
    assert.equal(pgError.code, '23505', 'SQLSTATE 23505 is unique_violation');
    assert.ok(pgError.detail.includes(marker), 'detail holds the value');
    app.log.error({err: pgError}, 'scheduled extract load failed');
    assert.equal(lines.length, 2);
    const line: string = lines[1];
    const logged = JSON.parse(line) as {err: Record<string, unknown>};
    assert.equal(logged.err.message, 'database error 23505');
    assert.equal(logged.err.code, '23505');
    assert.equal(logged.err.constraint, 'log_probe_pkey');
    assert.equal(logged.err.table, 'log_probe');
    const stack = String(logged.err.stack);
    assert.match(stack, /^\w+: database error 23505\n {4}at /);
    assert.doesNotMatch(
      stack,
      /duplicate key value/,
      'the stack drops the message',
    );
    assert.equal(logged.err.detail, '[removed]');
    for (const field of ['query', 'params', 'queryOptions'])
      if (field in pgError) assert.equal(logged.err[field], '[removed]', field);
    assert.equal(line.indexOf(marker), -1, 'no value from the error is logged');
    assert.equal(line.indexOf('VALUES ($1)'), -1, 'no query text is logged');
    // Postgres also puts a value in the message itself: text sent to an integer column fails with SQLSTATE 22P02 (invalid_text_representation) and a message that quotes the text.
    const typed = `typed-probe-${randomBytes(6).toString('hex')}`;
    await db.exec('CREATE TABLE log_probe_n (n integer)');
    const typeError = await db
      .query('INSERT INTO log_probe_n (n) VALUES ($1)', [typed])
      .then(
        () => assert.fail('text in an integer column must fail'),
        (e: unknown) => e as Error & {code: string},
      );
    assert.equal(typeError.code, '22P02');
    assert.ok(typeError.message.includes(typed), 'the message holds the value');
    app.log.error({err: typeError}, 'scheduled extract load failed');
    assert.equal(lines.length, 3);
    const typedLine: string = lines[2];
    const typedLog = JSON.parse(typedLine) as {err: Record<string, unknown>};
    assert.equal(typedLog.err.code, '22P02');
    assert.equal(typedLog.err.message, 'database error 22P02');
    assert.match(String(typedLog.err.stack), /database error 22P02\n {4}at /);
    assert.equal(
      typedLine.indexOf(typed),
      -1,
      'the value is not in the log line',
    );
    assert.notEqual(
      typedLine.indexOf('22P02'),
      -1,
      'the code is in the log line',
    );
    // A wrapper whose cause is a database error: the serializer copies the cause's message into the wrapper's message and stack, so it is replaced there too.
    app.log.error(
      {err: new Error('extract load failed', {cause: typeError})},
      'scheduled extract load failed',
    );
    const wrapped: string = lines[3];
    assert.equal(wrapped.indexOf(typed), -1, 'a cause value is not logged');
    assert.match(
      (JSON.parse(wrapped) as {err: {message: string}}).err.message,
      /^extract load failed: database error 22P02$/,
    );
    // Other errors keep their message.
    app.log.error(
      {err: new Error('alert sweep timed out')},
      'alert sweep failed',
    );
    const other = JSON.parse(lines[4]) as {err: {message: string}};
    assert.equal(other.err.message, 'alert sweep timed out');
  } finally {
    await app.close();
  }
});

test('a duplicate of something that must be unique answers 409 with what to do, and an unexpected fault answers 500 and is logged with its stack', async () => {
  const lines: string[] = [];
  const {app} = await buildApp({
    db: await openTestDb(),
    cfg: loadStateConfig(),
    key: randomBytes(32),
    baseUrl: BASE_URL,
    webRoot: WEB_ROOT,
    logger: {stream: {write: (line: string) => lines.push(line)}},
  });
  // Postgres raises SQLSTATE 23505 (unique_violation) for a second copy of a unique value.
  app.get('/api/health/duplicate-probe', {config: {public: true}}, () => {
    throw Object.assign(
      new Error('duplicate key value violates unique constraint'),
      {code: '23505'},
    );
  });
  app.get('/api/health/fault-probe', {config: {public: true}}, () => {
    throw new Error('unexpected fault');
  });
  try {
    const dup = await app.inject({
      method: 'GET',
      url: '/api/health/duplicate-probe',
    });
    assert.equal(dup.statusCode, 409);
    assert.equal(dup.json<{error: string}>().error, 'already_exists');
    assert.match(dup.json<{message: string}>().message, /then try again/);
    const fault = await app.inject({
      method: 'GET',
      url: '/api/health/fault-probe',
    });
    assert.equal(fault.statusCode, 500);
    assert.doesNotMatch(
      fault.body,
      /unexpected fault/,
      'the reply never shows the internal error',
    );
    const logged = lines
      .map(l => JSON.parse(l) as {msg: string; err?: {stack?: string}})
      .find(l => l.msg === 'request failed');
    assert.match(logged?.err?.stack ?? '', /unexpected fault/);
  } finally {
    await app.close();
  }
});
