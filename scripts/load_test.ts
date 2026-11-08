// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Load test for DQ-6: 80 signed-in reviewers (twice the 40 the spec names) work through the real web interface for a set time on a database holding twice the monthly case volume, and the script reports response times and errors per call. It exits 1 unless at least one call ran, none failed and every call type's 95th percentile is at or under the pass line (--p95).
 * @module scripts/load_test
 * @see DQ-6; DB-1
 * @remarks
 * Data handled: synthetic demo cases and generated users only; nothing leaves the process. Results are printed and, with --write, saved to docs/LOAD_TEST.md.
 * Access: run by a developer from the command line; it creates its own users in memory.
 */
import {randomInt} from 'node:crypto';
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
interface Jar {
  cookie?: string;
  csrf?: string;
  ip?: string;
}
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
      await new Promise(r => setTimeout(r, randomInt(500, 2000))); // think time between actions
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
// A run with no calls proves nothing, so it does not pass.
const pass = total > 0 && failed === 0 && worst95 <= P95_TARGET_MS;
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
      '---',
      'description: "Shows how the platform answers 80 signed-in reviewers on twice the monthly case volume, and what the test leaves out."',
      '---',
      '',
      '# Load test result',
      '',
      `On ${new Date().toLocaleDateString('en-US', {year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC'})} the load test ran on the embedded test database (PGlite, one connection) through the real web interface. It answers requirements DB-1 and DQ-6.`,
      '',
      `{% hint style="${pass ? 'success' : 'danger'}" %}`,
      `The run ${pass ? 'passed' : 'did not pass'} the provisional pass line: no failed call, and every call type at or under ${P95_TARGET_MS} ms at the 95th percentile. No jurisdiction has set a response target yet, so this line is ours.`,
      '{% endhint %}',
      '',
      '## What the test did',
      '',
      `- ${USERS} signed-in reviewers worked at once. That is twice the 40 staff in requirement DQ-6.`,
      `- Each reviewer acted every 0.5 to 2 seconds for ${SECONDS} seconds.`,
      `- ${CASES} cases were loaded. That is twice the monthly volume.`,
      `- The test made ${total} calls. ${failed} failed.`,
      '',
      '## Results',
      '',
      'Times are in milliseconds (ms). The 95th percentile (95th) is the time that 95 of 100 calls beat. Times change from run to run, and a slow computer raises them.',
      '',
      table,
      '',
      '## What this test does not cover',
      '',
      '- Email (60 a day) and letter mailings (400 to 600 a month) are low and come in batches. The test does not simulate them. The letter batch calls need approved templates first.',
      "- Each virtual user has its own network address. Sign-in allows 20 tries a minute per address. If 80 staff share one gateway address, the busy start of the day would be refused. Set `TRUSTED_PROXIES` so the proxy passes each person's address.",
      '- A hosted Postgres database (Neon or another) behaves differently from the embedded test database, which answers one query at a time. Run the test against a deployed copy before you promise response times.',
      '',
      '## Run the test again',
      '',
      '{% stepper %}',
      '{% step %}',
      'Run `npm run perf:load -- --write`. The test takes about a minute and a half. It exits with an error if the run does not pass.',
      '{% endstep %}',
      '{% step %}',
      'Read the table that the command prints. The `--write` option replaces this page with the new result.',
      '{% endstep %}',
      '{% step %}',
      'Change the load with `--users`, `--seconds`, `--cases` or `--p95`. For example, `npm run perf:load -- --users 40 --p95 1000`.',
      '{% endstep %}',
      '{% endstepper %}',
      '',
    ].join('\n'),
  );
}
process.exit(pass ? 0 : 1);
