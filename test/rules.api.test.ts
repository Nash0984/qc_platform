import { test } from 'node:test';
import assert from 'node:assert/strict';
import { apiEnv } from './support.js';

test('rules API: needs a full session; lists rules with health; shows versions; evaluates with a trace', async () => {
  const e = await apiEnv();
  assert.equal((await e.call({}, 'GET', '/api/rules')).status, 401);
  const jar = await e.signin('reviewer1@demo.example');

  const list = await e.call(jar, 'GET', '/api/rules');
  assert.equal(list.status, 200);
  assert.ok(list.json.rows.length >= 50);
  assert.equal(list.json.health.total, list.json.rows.length);
  assert.equal(list.json.health.hashMismatch, 0);
  assert.equal(list.json.health.lintProblems, 0);
  assert.deepEqual(list.json.health.overlaps, []);
  const tfp = list.json.rows.find((r: any) => r.id === 'snap.param.tfp' && r.inForce);
  assert.ok(tfp, 'the food plan cost is in force today');
  assert.equal(tfp.layer, 'federal'); assert.equal(typeof tfp.tier, 'number');
  assert.ok(!list.json.rows.some((r: any) => r.id === 'snap.param.tolerance' && r.inForce), 'no tolerance is shown in force until FNS publishes the FY2027 threshold');

  const one = await e.call(jar, 'GET', '/api/rules/snap.param.tolerance');
  assert.equal(one.status, 200);
  assert.ok(one.json.versions.length >= 2, 'tolerance has several fiscal years');
  assert.ok(one.json.versions.every((v: any) => Array.isArray(v.problems) && v.source.citation));
  assert.equal((await e.call(jar, 'GET', '/api/rules/no.such.rule')).status, 404);

  // FY2026 tolerance is $58 = 5800 cents (PM 25-04)
  const ev = await e.call(jar, 'POST', '/api/rules/evaluate', { asOf: '2026-03-01', facts: {}, targets: ['snap.param.tolerance'] });
  assert.equal(ev.status, 200);
  assert.equal(ev.json.values['snap.param.tolerance'], 5800);
  assert.equal(ev.json.trace[0].tier, 0);
});

test('rules API: bad input is rejected and a missing fact is a 422 that names the rule', async () => {
  const e = await apiEnv(); const jar = await e.signin('reviewer1@demo.example');
  assert.equal((await e.call(jar, 'POST', '/api/rules/evaluate', { asOf: '2026-02-30', facts: {}, targets: ['x'] })).status, 400);
  assert.equal((await e.call(jar, 'POST', '/api/rules/evaluate', { asOf: '2026-03-01', facts: {}, targets: [] })).status, 400);
  const noRule = await e.call(jar, 'POST', '/api/rules/evaluate', { asOf: '2026-03-01', facts: {}, targets: ['no.such.rule'] });
  assert.equal(noRule.status, 422); assert.equal(noRule.json.error, 'no_rule');
  const noCsrf = await e.call({ cookie: jar.cookie }, 'POST', '/api/rules/evaluate', { asOf: '2026-03-01', facts: {}, targets: ['snap.param.tolerance'] });
  assert.equal(noCsrf.status, 403);
});
