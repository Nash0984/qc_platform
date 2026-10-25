// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the part of DB-1 and DQ-6 that does not depend on the machine: twice the spec's monthly review volume is loaded through intake, twice the spec's staff sign in, and a paced window of list and open-case calls from all of them finishes with no failure and each reviewer sees exactly their own cases. The 95th-percentile times are reported, not asserted, because npm run perf:load checks the pass line (docs/LOAD_TEST.md).
 * @module load.verify.test
 * @see DB-1; DQ-6
 * @remarks
 * Data handled: synthetic demo cases and generated users only; nothing leaves the process.
 * Access: the generated users are reviewers who sign in with a password and an authenticator code; the supervisor spreads the cases.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {bootWorld} from './support.js';
import {seedDemo, DEMO_PASSWORD} from '../tools/demo/seed.js';
import {currentCode} from '../server/auth/totp.js';

// Spec figures (DB-1, DQ-6), stated here as the fixed inputs of the test.
const ACTIVE_PER_YEAR = 1140,
  NEGATIVE_PER_YEAR = 780,
  SPEC_USERS = 40;
const MONTHLY = (ACTIVE_PER_YEAR + NEGATIVE_PER_YEAR) / 12;
/** Length of the paced window. scripts/load_test.ts runs 60 s; this is shorter to keep the suite fast. */
const WINDOW_MS = 12_000;

type Jar = {cookie?: string; csrf?: string; ip: string};

test('DB-1.1 and DQ-6.1: at twice the monthly volume and twice the staff, every call in a paced window succeeds and each reviewer sees exactly their own cases', async t => {
  assert.equal(MONTHLY, 160, '95 active and 65 negative reviews a month');
  const CASES = MONTHLY * 2,
    USERS = SPEC_USERS * 2;
  assert.equal(CASES, 320);
  assert.equal(USERS, 80);
  const w = await bootWorld();
  const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, CASES);
  const supervisorId = seeded.ids['supervisor@demo.example'];
  const sup = await w.auth.principalOf(supervisorId, 2, new Date());
  assert.equal(
    (await w.svc.list(sup)).length,
    CASES,
    "every case loaded through intake is in the supervisor's list",
  );

  const call = async (
    jar: Jar,
    method: string,
    url: string,
    body?: unknown,
  ) => {
    const r = await w.app.inject({
      method: method as 'GET',
      url,
      remoteAddress: jar.ip,
      payload: body as object,
      headers: {
        ...(jar.cookie ? {cookie: jar.cookie} : {}),
        ...(jar.csrf && method !== 'GET' ? {'x-csrf-token': jar.csrf} : {}),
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
    return {status: r.statusCode, json};
  };
  const jars: Jar[] = [];
  const userIds: string[] = [];
  for (let i = 0; i < USERS; i++) {
    const email = `load${i}@load.example`;
    userIds.push(
      await w.auth.createUser({
        email,
        name: `Load User ${i}`,
        password: DEMO_PASSWORD,
        roles: ['qc_reviewer'],
        office: 'Load',
        supervisorId,
      }),
    );
    const jar: Jar = {ip: `10.1.${Math.floor(i / 250)}.${(i % 250) + 1}`};
    const l = await call(jar, 'POST', '/api/auth/login', {
      email,
      password: DEMO_PASSWORD,
    });
    assert.equal(l.status, 200, `sign-in for user ${i}`);
    jar.csrf = l.json.csrf;
    const s = await call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
    const c = await call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
      code: currentCode(s.json.secret),
    });
    assert.equal(c.status, 200, `second sign-in step for user ${i}`);
    jars.push(jar);
  }
  // The supervisor gives each reviewer a share of the cases.
  const caseIds = (await w.svc.list(sup)).map(c => c.id);
  const mine: string[][] = userIds.map(() => []);
  for (let i = 0; i < caseIds.length; i++) {
    const u = i % USERS;
    await w.svc.assign(
      sup,
      caseIds[i],
      userIds[u],
      'Load test: spread the cases',
    );
    mine[u].push(caseIds[i]);
  }
  assert.ok(mine.every(m => m.length === CASES / USERS));

  // Paced work, as in scripts/load_test.ts but for a shorter window: each reviewer lists, opens a case, waits, and repeats.
  // Start times and waits are fixed so the run repeats: reviewer u starts u x 25 ms in and waits 500 to 1,700 ms between actions.
  const ms: Record<string, number[]> = {list: [], open: []};
  const failed: string[] = [];
  const sleep = (n: number) => new Promise(r => setTimeout(r, n));
  const end = performance.now() + WINDOW_MS;
  await Promise.all(
    jars.map(async (jar, u) => {
      await sleep(u * 25);
      let k = 0;
      do {
        let started = performance.now();
        const l = await call(jar, 'GET', '/api/cases');
        ms.list.push(performance.now() - started);
        const seen =
          l.status === 200
            ? (l.json as {id: string}[]).map(c => c.id).sort()
            : [];
        if (l.status !== 200 || seen.join() !== [...mine[u]].sort().join())
          failed.push(
            `list ${u}: status ${l.status}, ${seen.length} of ${mine[u].length} own cases`,
          );
        const id = mine[u][k++ % mine[u].length];
        started = performance.now();
        const o = await call(jar, 'GET', `/api/cases/${id}`);
        ms.open.push(performance.now() - started);
        if (o.status !== 200 || o.json.summary.id !== id)
          failed.push(`open ${id}: ${o.status}`);
        await sleep(500 + (u % 4) * 400);
      } while (performance.now() < end);
    }),
  );
  assert.deepEqual(
    failed,
    [],
    'no call failed and each reviewer saw exactly their own cases',
  );
  assert.ok(
    ms.list.length >= USERS,
    'every reviewer got through at least once',
  );
  assert.equal(ms.open.length, ms.list.length);
  const p95 = (a: number[]) =>
    a.slice().sort((x, y) => x - y)[Math.floor(a.length * 0.95)];
  // Times are reported only. The suite runs several files at once (--test-concurrency in the package.json test script) and in CI they share one Postgres server, so times measure the machine; Fowler, "Eradicating Non-Determinism in Tests" (2011-04-14), footnote 3: performance tests come back with different values each run. npm run perf:load is run by hand and is not part of CI or npm run verify.
  t.diagnostic(
    `95th percentile: list ${Math.round(p95(ms.list))} ms, open ${Math.round(p95(ms.open))} ms, ${ms.list.length} rounds`,
  );
});
