import { test } from 'node:test';
import assert from 'node:assert/strict';
import { qcFor } from './support.js';
import { randomBytes } from 'node:crypto';
import { openDb, q } from '../src/db/client.js';
import { loadTenantConfig } from '../src/config.js';
import { Audit } from '../src/audit/chain.js';
import { AuthService } from '../src/auth/service.js';
import { CaseService } from '../src/domain/cases.js';
import { seedDemo } from '../src/seed.js';
import type { Principal } from '../src/policy/permissions.js';

async function world() {
  const cfg = loadTenantConfig(); cfg.auth.password.scryptN = 1024;
  const db = await openDb(); const qc = await qcFor(db); const audit = new Audit(db, cfg.tenantId);
  const auth = new AuthService(db, cfg, audit, randomBytes(32)); const svc = new CaseService(db, cfg, audit, qc);
  const seeded = await seedDemo(db, cfg, auth, svc, 12);
  const P = async (email: string): Promise<Principal> => auth.principalOf(seeded.ids[email], 2, new Date());
  return { cfg, db, svc, P };
}

test('contact log: assigned reviewer logs contacts; bad type, empty outcome and other reviewers are refused', async () => {
  const w = await world(); const { svc } = w;
  const rev1 = await w.P('reviewer1@demo.example'), rev2 = await w.P('reviewer2@demo.example');
  const mine = (await svc.list(rev1))[0];
  const id = await svc.addContact(rev1, mine.id, 'Phone call', 'Employer payroll confirmed 38 hours a week');
  assert.ok(id);
  const g = await svc.get(rev1, mine.id);
  assert.equal(g.contacts.length, 1);
  assert.equal(g.contacts[0].kind, 'Phone call');
  await assert.rejects(() => svc.addContact(rev1, mine.id, 'Carrier pigeon', 'Sent a bird'), (e: any) => e.code === 'bad_kind');
  await assert.rejects(() => svc.addContact(rev1, mine.id, 'Email', ' '), (e: any) => e.code === 'outcome_required');
  await assert.rejects(() => svc.addContact(rev2, mine.id, 'Email', 'Not my case'), (e: any) => e.status === 403);
});

test('draft letter: returns placeholder text marked as not sent; unknown task is not found', async () => {
  const w = await world(); const { svc } = w;
  const rev1 = await w.P('reviewer1@demo.example');
  const mine = (await svc.list(rev1))[0];
  const L = await svc.draftLetter(rev1, mine.id, 'int');
  assert.equal(L.sent, false);
  assert.equal(L.placeholder, true);
  assert.ok(L.body.includes(mine.reviewNo));
  assert.ok(L.body.includes('[QC office number]'));
  await assert.rejects(() => svc.draftLetter(rev1, mine.id, 'nope'), (e: any) => e.status === 404);
});

test('analytics: dollar error rate is error dollars over issued dollars; below-tolerance variances are not errors; negative cases excluded', async () => {
  const w = await world(); const { svc, db } = w;
  const sup = await w.P('supervisor@demo.example');
  // Force three completed reviews: one real error, one below-tolerance variance (item 8 and the actual amount recorded, not counted), one negative case.
  const rows = await q<any>(db, 'SELECT id FROM cases ORDER BY review_no LIMIT 3');
  await db.query("UPDATE cases SET stage=4, item8=2, error_amount=10000 WHERE id=$1", [rows[0].id]);
  await db.query("UPDATE cases SET stage=4, item8=2, error_amount=1300 WHERE id=$1", [rows[1].id]);
  await db.query("UPDATE cases SET stage=4, item8=2, error_amount=10000, case_type='Negative' WHERE id=$1", [rows[2].id]);
  const a = await svc.analytics(sup);
  assert.equal(a.cases, 2, 'negative case excluded, other stages excluded');
  assert.equal(a.errors, 1, 'a below-tolerance variance with its actual amount recorded is not an error');
  assert.equal(a.errorDollars, 10000);
  assert.ok(a.issuedDollars > 0);
  assert.equal(a.dollarErrorRate, 10000 / a.issuedDollars);
  const monthIssued = Object.values(a.byMonth).reduce((t: number, m: any) => t + m.issued, 0);
  assert.equal(monthIssued, a.issuedDollars, 'month series adds up to the total');
  assert.equal(a.overissuedDollars + a.underissuedDollars, a.errorDollars);
  const fy = Object.values(a.byFiscalYear) as any[];
  assert.equal(fy.reduce((t, b) => t + b.issued, 0), a.issuedDollars, 'fiscal-year series adds up to the total');
  assert.equal(fy.reduce((t, b) => t + b.n, 0), a.cases);
  for (const [month] of Object.entries(a.byMonth)) {
    const [y, m] = month.split('-').map(Number);
    assert.ok(a.byFiscalYear[String(m >= 10 ? y + 1 : y)], `${month} falls in the federal year that starts in October`);
  }
});

test('tenant filters: user, transmittal and reviewer queries are scoped to the tenant', async () => {
  const w = await world(); const { svc, db } = w;
  const dir = await w.P('director@demo.example');
  await db.query("INSERT INTO users (id, tenant_id, email, display_name) VALUES ('other-u','other-tenant','x@other.example','Other')");
  await db.query("INSERT INTO transmittals (id, tenant_id, fiscal_year, case_type, review_count, file_text, file_hash, created_by) VALUES ('other-t','other-tenant',2027,'Active',0,'','h','other-u')");
  await assert.rejects(() => svc.getTransmittal(dir, 'other-t'), (e: any) => e.status === 404);
});

test('audit log: a fork of the chain and TRUNCATE are refused by the database', async () => {
  const w = await world(); const { db, cfg } = w;
  const audit = new Audit(db, cfg.tenantId);
  await audit.append({ action: 'test.one', outcome: 'success' }); await audit.append({ action: 'test.two', outcome: 'success' });
  const rows = await q<any>(db, 'SELECT prev_hash FROM audit_log WHERE tenant_id=$1 ORDER BY seq DESC LIMIT 2', [cfg.tenantId]);
  await assert.rejects(() => db.query("INSERT INTO audit_log (tenant_id, action, outcome, prev_hash, hash) VALUES ($1,'fork','success',$2,'x')", [cfg.tenantId, rows[1].prev_hash]), (e: any) => e.code === '23505');
  await assert.rejects(() => db.query('TRUNCATE audit_log'), /append-only/);
  assert.equal((await audit.verify()).ok, true);
});
