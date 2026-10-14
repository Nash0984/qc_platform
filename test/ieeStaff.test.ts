// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the eligibility-system staff roles (iee_worker, iee_supervisor) and the trainer: scoping to own or team cases, nothing before transmission, no hand-granted staff roles, SCIM provisioning, and the trainer's limits.
 * @module ieeStaff.test
 * @see QC Policy Memo 16-02
 * @remarks
 * Data handled: synthetic test data only (invented staff ids and case numbers).
 * Access: enforced by the services under test.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bootWorld } from './support.js';
import { seedDemo } from '../tools/demo/seed.js';

const GROUPS = { 'iee-workers': ['iee_worker'], 'iee-supervisors': ['iee_supervisor'], 'admins': ['qc_admin'] };
async function world() {
  const w = await bootWorld((c) => { c.brand.stateCode = 'DE'; c.auth.idpRoleMapping.map = GROUPS as any; });
  const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, 4);
  const mk = async (email: string, roles: string[], staffRef?: string, manager?: string) => {
    const id = await w.auth.createUser({ email, name: email, roles, staffRef, viaIdp: true, password: 'Correct-Horse-9!x' });
    if (manager) await w.db.query('UPDATE users SET staff_manager_ref=$2 WHERE id=$1', [id, manager]);
    return w.auth.principalOf(id, 2, new Date());
  };
  const sup = await mk('sup@iee.example', ['iee_supervisor'], 'S1');
  const a = await mk('a@iee.example', ['iee_worker'], 'W1', 'S1');
  const b = await mk('b@iee.example', ['iee_worker'], 'W2', 'S1');
  const other = await mk('c@iee.example', ['iee_worker'], 'W3', 'S9');
  const [c0, c1, c2, c3] = seeded.caseIds;
  const finding = { elem: 311, nature: 41, cause: 2, finding: 2, amount: 100 };
  const put = async (id: string, ew: string | null, sent: boolean, withFinding: boolean) => {
    const row = (await w.db.query('SELECT data FROM cases WHERE id=$1', [id])).rows[0] as any;
    const data = JSON.parse(row.data); data.findings = withFinding ? [finding] : [];
    await w.db.query(`UPDATE cases SET ew_ref=$2, data=$3, transmitted_at=${sent ? 'now()' : 'NULL'} WHERE id=$1`, [id, ew, JSON.stringify(data)]);
  };
  await put(c0, 'W1', true, true); await put(c1, 'W2', true, false); await put(c2, 'W3', true, true); await put(c3, 'W1', false, true);
  return { ...w, seeded, sup, a, b, other, ids: { c0, c1, c2, c3 }, mk };
}

test('an eligibility worker sees only their own cases that have been sent to FNA, with findings', async () => {
  const w = await world();
  const r: any = await w.svc.staffFindings(w.a);
  assert.equal(r.scope, 'self'); assert.deepEqual(r.cases.map((c: any) => c.id), [w.ids.c0]);
  assert.equal(r.cases[0].findings.length, 1); assert.equal(r.cases[0].workerRef, undefined, 'a worker view carries no worker column');
});

test('nothing is shown before the case is sent to FNA (QC Policy Memo 16-02)', async () => {
  const w = await world();
  const r: any = await w.svc.staffFindings(w.a);
  assert.ok(!r.cases.some((c: any) => c.id === w.ids.c3));
});

test('a supervisor sees cases handled by the people the eligibility system names them manager of, and no one else', async () => {
  const w = await world();
  const r: any = await w.svc.staffFindings(w.sup);
  assert.equal(r.scope, 'team'); assert.deepEqual(r.cases.map((c: any) => c.id).sort(), [w.ids.c0, w.ids.c1].sort());
  assert.ok(!r.cases.some((c: any) => c.id === w.ids.c2), 'another supervisor\'s worker is outside the team');
  const keys = JSON.stringify(r); for (const banned of ['rate', 'score', 'rank', 'reviewer']) assert.ok(!keys.toLowerCase().includes(banned), `no ${banned} in the response`);
});

test('a worker with no staff id gets a plain 409, not an empty list', async () => {
  const w = await world();
  const p = await w.mk('nostaff@iee.example', ['iee_worker']);
  await assert.rejects(() => w.svc.staffFindings(p), (e: any) => e.status === 409 && e.code === 'no_staff_ref');
});

test('other roles cannot read staff findings', async () => {
  const w = await world();
  const rev = await w.auth.principalOf(w.seeded.ids['supervisor@demo.example'], 2, new Date());
  await assert.rejects(() => w.svc.staffFindings(rev));
});

test('an administrator cannot hand out the eligibility staff roles', async () => {
  const w = await world();
  await assert.rejects(() => w.auth.createUser({ email: 'x@demo.example', name: 'x', roles: ['iee_worker'], password: 'Correct-Horse-9!x' }), (e: any) => e.code === 'iee_role_from_idp');
  const id = w.seeded.ids['supervisor@demo.example'];
  await assert.rejects(() => w.auth.setRoles(id, ['iee_supervisor'], 'admin'), (e: any) => e.code === 'iee_role_from_idp');
});

test('the trainer writes lessons but cannot verify, assign, or touch corrective actions', async () => {
  const w = await world();
  const t = await w.mk('t@demo.example', ['trainer']);
  assert.ok(w.auth.policy.has(t, 'training:author'));
  assert.ok(!w.auth.policy.has(t, 'training:verify'), 'someone else must check each lesson');
  assert.ok(!w.auth.policy.has(t, 'ca:write')); assert.ok(!w.auth.policy.has(t, 'case:read'));
});

async function scim(w: any, body: any, token = 'x'.repeat(40)) {
  const before = process.env.SCIM_TOKEN; process.env.SCIM_TOKEN = 'x'.repeat(40);
  try { return await w.app.inject({ method: 'POST', url: '/scim/v2/Users', payload: body, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/scim+json' } }); }
  finally { if (before === undefined) delete process.env.SCIM_TOKEN; else process.env.SCIM_TOKEN = before; }
}
const ENT = 'urn:ietf:params:scim:schemas:extension:enterprise:2.0:User';
const user = (over: any = {}) => ({ schemas: ['urn:ietf:params:scim:schemas:core:2.0:User', ENT], userName: 'new@iee.example', displayName: 'New Worker', groups: [{ value: 'iee-workers' }], [ENT]: { employeeNumber: 'W77', department: 'Dover', manager: { value: 'S1' } }, ...over });

test('SCIM creates an eligibility worker with staff id, office and manager, and no usable password', async () => {
  const w = await world();
  const r = await scim(w, user()); assert.equal(r.statusCode, 201);
  const row = (await w.db.query("SELECT staff_ref, staff_manager_ref, office, password_hash FROM users WHERE lower(email)='new@iee.example'")).rows[0] as any;
  assert.deepEqual([row.staff_ref, row.staff_manager_ref, row.office, row.password_hash], ['W77', 'S1', 'Dover', null]);
});

test('SCIM refuses a missing staff id, a wrong token, a duplicate, and a group that maps to a non-staff role', async () => {
  const w = await world();
  assert.equal((await scim(w, user({ [ENT]: { department: 'Dover' } }))).statusCode, 400);
  assert.equal((await scim(w, user(), 'y'.repeat(40))).statusCode, 401);
  assert.equal((await scim(w, user())).statusCode, 201); assert.equal((await scim(w, user())).statusCode, 409);
  assert.equal((await scim(w, user({ userName: 'adm@iee.example', groups: [{ value: 'admins' }] }))).statusCode, 400);
});
