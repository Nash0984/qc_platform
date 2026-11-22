// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the independent QA contractor view: the role reads configuration, rule editions, test results and change history, cannot write or read cases, other roles are refused, and every read and refusal is in the audit log.
 * @module assurance.test
 * @see X-21.4
 * @remarks
 * Data handled: invented users and configuration; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AssuranceService} from '../server/domain/assurance.js';
import type {PageView} from '../server/domain/page_registry.js';
import {agencyDay, apiEnv, failingDb} from './support.js';

const QA = 'qa.contractor@demo.example';
async function withContractor() {
  const e = await apiEnv();
  await e.auth.createUser({
    email: QA,
    name: 'Independent QA',
    password: 'Demo-Passphrase-2026!',
    roles: ['qa_contractor'],
    office: 'QA Contractor',
  });
  return e;
}

test('the contractor reads all four sections', async () => {
  const e = await withContractor();
  const jar = await e.signin(QA);
  const me = (await e.call(jar, 'GET', '/api/auth/me')).json as {
    pages: PageView[];
  };
  assert.equal(
    me.pages.some(p => p.key === 'assurance'),
    true,
  );
  assert.equal(
    me.pages.some(p => p.key === 'cases'),
    false,
  );
  const cfg = (await e.call(jar, 'GET', '/api/assurance/configuration'))
    .json as {
    roles: Record<string, {readOnly: boolean}>;
    brand: object;
  };
  assert.ok(cfg.roles.qa_contractor.readOnly);
  assert.equal('emailSender' in cfg.brand, false);
  const rules = (await e.call(jar, 'GET', '/api/assurance/rules')).json as {
    health: {total: number};
    editions: unknown[];
  };
  assert.ok(
    rules.health.total > 0 && rules.editions.length === rules.health.total,
  );
  assert.ok(
    Array.isArray((await e.call(jar, 'GET', '/api/assurance/tests')).json),
  );
  assert.deepEqual(
    Object.keys(
      (await e.call(jar, 'GET', '/api/assurance/changes')).json,
    ).sort(),
    ['policyDocuments', 'releases', 'ruleChanges'],
  );
  assert.equal((await e.call(jar, 'GET', '/api/assurance/cases')).status, 400);
});

test('the contractor cannot read cases or write anything', async () => {
  const e = await withContractor();
  const jar = await e.signin(QA);
  assert.deepEqual(
    (await e.call(jar, 'GET', '/api/cases')).json,
    [],
    'the case list is empty for this role',
  );
  assert.equal(
    (await e.call(jar, 'POST', '/api/ops/evidence', {kind: 'pen_test'})).status,
    403,
  );
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/rule-changes', {
        record: {},
        reason: 'x',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(jar, 'POST', '/api/model-sources', {
        basis: 'own_work',
        name: 'Mine',
      })
    ).status,
    403,
  );
});

test('other roles are refused, and every read and refusal is logged', async () => {
  const e = await withContractor();
  const rev = await e.signin('reviewer1@demo.example');
  const jar = await e.signin(QA);
  const me = (await e.call(rev, 'GET', '/api/auth/me')).json as {
    pages: PageView[];
  };
  assert.equal(
    me.pages.some(p => p.key === 'assurance'),
    false,
  );
  assert.equal((await e.call(rev, 'GET', '/api/assurance/rules')).status, 403);
  await e.call(jar, 'GET', '/api/assurance/tests');
  const rows = (
    await e.db.query<{outcome: string; resource_id: string | null}>(
      "SELECT outcome, resource_id FROM audit_log WHERE action='assurance.read' ORDER BY seq",
    )
  ).rows;
  assert.deepEqual(
    rows.map(r => `${r.outcome}:${r.resource_id}`),
    ['deny:rules', 'success:tests'],
  );
});

test('a failed read of the feature switches stops the configuration section; it never shows no switches', async () => {
  const e = await withContractor();
  const svc = new AssuranceService(
    // Only the switch read fails; every other query runs.
    failingDb(e.db, 'FROM feature_switches'),
    e.cfg,
    e.audit,
    () => agencyDay(),
  );
  const {id} = (
    await e.db.query<{id: string}>('SELECT id FROM users WHERE email=$1', [QA])
  ).rows[0];
  await assert.rejects(
    svc.read(await e.auth.principalOf(id, 2, new Date()), 'configuration'),
    /database unavailable/,
  );
});
