// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Load test for DQ-6: 80 signed-in reviewers (twice the 40 the spec names) work through the real web interface for a set time on a database holding twice the monthly case volume, and the script reports response times and errors per call.
 * @module scripts/load_test
 * @see DQ-6; DB-1
 * @remarks
 * Data handled: synthetic demo cases and generated users only; nothing leaves the process. Results are printed and, with --write, saved to docs/LOAD_TEST.md.
 * Access: run by a developer from the command line; it creates its own users in memory.
 */
import {writeFileSync} from 'node:fs';
import {bootWorld} from '../test/support.js';
import {seedDemo, DEMO_PASSWORD} from '../tools/demo/seed.js';
import {currentCode} from '../server/auth/totp.js';

const arg = (k: string, d: string) => {
  const i = process.argv.indexOf(`--${k}`);
  return i > 0 ? process.argv[i + 1] : d;
};
const USERS = Number(arg('users', '80')),
  SECONDS = Number(arg('seconds', '60')),
  CASES = Number(arg('cases', '320'));
/** Provisional pass line until the State sets one: 95 of 100 calls finish within this many milliseconds, and no call fails. */
const P95_TARGET_MS = Number(arg('p95', '2000'));

const w = await bootWorld();
const t0 = performance.now();
const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, CASES);
console.log(
  `loaded ${CASES} cases in ${Math.round(performance.now() - t0)} ms`,
);
const supervisorId = seeded.ids['supervisor@demo.example'];
type Jar = {cookie?: string; csrf?: string; ip?: string};
const call = async (jar: Jar, method: string, url: string, body?: unknown) => {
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
  let json: unknown = null;
  try {
    json = r.json();
  } catch {
    /* not json */
  }
  return {status: r.statusCode, json};
};
const jars: Jar[] = [];
const userIds: string[] = [];
const ts = performance.now();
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
  jar.csrf = (l.json as {csrf: string}).csrf;
  if (l.status !== 200)
    throw new Error(
      `sign-in failed for ${email}: ${l.status} ${JSON.stringify(l.json)}`,
    );
  const s = await call(jar, 'POST', '/api/auth/mfa/totp/enroll/start');
  await call(jar, 'POST', '/api/auth/mfa/totp/enroll/confirm', {
    code: currentCode((s.json as {secret: string}).secret),
  });
  jars.push(jar);
}
console.log(
  `signed in ${USERS} users in ${Math.round(performance.now() - ts)} ms`,
);
const sup = await w.auth.principalOf(supervisorId, 2, new Date());
const caseIds: string[] = (await w.svc.list(sup)).map(c => c.id);

/** Each reviewer is given their share of the cases, as a supervisor would, and opens only those. */
const mine: string[][] = userIds.map(() => []);
for (let i = 0; i < caseIds.length; i++) {
  const u = i % userIds.length;
  await w.svc.assign(
    sup,
    caseIds[i],
    userIds[u],
    'Load test: spread the cases across the test reviewers',
  );
  mine[u].push(caseIds[i]);
}

const samples: Record<string, number[]> = {};
const errors: Record<string, number> = {};
const timed = async (label: string, fn: () => Promise<{status: number}>) => {
  const s = performance.now();
  try {
    const r = await fn();
    (samples[label] ??= []).push(performance.now() - s);
    if (r.status >= 400) errors[label] = (errors[label] ?? 0) + 1;
  } catch {
    errors[label] = (errors[label] ?? 0) + 1;
  }
};
const QUESTIONS = [
  'What is the standard deduction for a household?',
  'How does the excess shelter deduction work?',
  'When does an error count toward the error rate?',
];
const end = performance.now() + SECONDS * 1000;
await Promise.all(
  jars.map(async (jar, u) => {
    let k = u;
    while (performance.now() < end) {
      await timed('list cases', () => call(jar, 'GET', '/api/cases'));
      await timed('open one case', () =>
        call(jar, 'GET', `/api/cases/${mine[u][k % mine[u].length]}`),
      );
      await timed('chat status', () =>
        call(jar, 'GET', '/api/policy-chat/status'),
      );
      if (k % 4 === 0)
        await timed('policy chat question', () =>
          call(jar, 'POST', '/api/policy-chat/ask', {
            question: QUESTIONS[k % QUESTIONS.length],
          }),
        );
      k++;
      await new Promise(r => setTimeout(r, 500 + Math.random() * 1500)); // think time between actions
    }
  }),
);

const pct = (a: number[], p: number) =>
  a.slice().sort((x, y) => x - y)[
    Math.min(a.length - 1, Math.floor(a.length * p))
  ] ?? 0;
const rows = Object.entries(samples).map(([label, a]) => ({
  label,
  calls: a.length,
  p50: pct(a, 0.5),
  p95: pct(a, 0.95),
  p99: pct(a, 0.99),
  max: Math.max(...a),
  errors: errors[label] ?? 0,
}));
const total = rows.reduce((n, r) => n + r.calls, 0),
  failed = Object.values(errors).reduce((n, v) => n + v, 0);
const worst95 = Math.max(...rows.map(r => r.p95));
const pass = failed === 0 && worst95 <= P95_TARGET_MS;
const table = [
  '| Call | Calls | Median ms | 95th ms | 99th ms | Slowest ms | Failed |',
  '| --- | --- | --- | --- | --- | --- | --- |',
  ...rows.map(
    r =>
      `| ${r.label} | ${r.calls} | ${r.p50.toFixed(0)} | ${r.p95.toFixed(0)} | ${r.p99.toFixed(0)} | ${r.max.toFixed(0)} | ${r.errors} |`,
  ),
].join('\n');
console.log(table);
console.log(
  `${USERS} users, ${CASES} cases, ${SECONDS} s: ${total} calls, ${failed} failed, worst 95th ${worst95.toFixed(0)} ms against ${P95_TARGET_MS} ms. ${pass ? 'PASS' : 'FAIL'}`,
);
if (process.argv.includes('--write')) {
  writeFileSync(
    'docs/LOAD_TEST.md',
    [
      '# Load test result (DQ-6)',
      '',
      `Run ${new Date().toISOString().slice(0, 10)} on the embedded test database (PGlite, one connection), through the real web interface.`,
      '',
      `- ${USERS} signed-in reviewers (twice the 40 in the spec), each acting every 0.5 to 2 seconds for ${SECONDS} seconds`,
      `- ${CASES} cases loaded (twice the monthly volume)`,
      `- ${total} calls, ${failed} failed`,
      `- Provisional pass line: no failed call and every call type at or under ${P95_TARGET_MS} ms at the 95th percentile. The State has not set a target. Result: ${pass ? 'passed' : 'did not pass'}.`,
      '',
      table,
      '',
      '## What this does not cover',
      '',
      '- Email (60 a day) and letter mailings (400 to 600 a month) are low and batch shaped. They are not simulated here; the letter batch calls need approved templates first.',
      "- Each virtual user has its own network address. Sign-in is limited to 20 a minute per address, so 80 staff behind one gateway address would be refused at a busy start of day unless the proxy passes each person's address (TRUSTED_PROXIES).",
      '- A hosted Postgres (Neon or another) will behave differently from the embedded test database, which serves one query at a time. Run this against a deployed copy before promising response times.',
      '',
    ].join('\n'),
  );
}
process.exit(pass ? 0 : 1);
