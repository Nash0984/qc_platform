// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Demo users and synthetic cases for tests and for training copies: the fixtures the tests use, and the opt-in command that fills an empty training database. The product itself never creates demo data.
 * @module tools/demo/seed
 * @remarks
 * Data handled: synthetic test data only: fictional names, a shared demo password and generated case values.
 * Access: none - start-up script; blocked when the environment is production.
 */
import { syncWorkflowMarks } from '../../src/domain/stages.js';
import { openDb, type Db } from '../../src/db/client.js';
import { loadTenantConfig, type TenantConfig } from '../../src/config.js';
import { Audit } from '../../src/audit/chain.js';
import { AuthService } from '../../src/auth/service.js';
import { seedRules } from '../../src/rules/store.js';
import { QcRules } from '../../src/domain/qcRules.js';
import { CaseService, type CaseData } from '../../src/domain/cases.js';
import { loadDataKey } from '../../src/auth/crypto.js';
import type { Inputs } from '../../src/domain/calc.js';

export const DEMO_PASSWORD = 'Demo-Passphrase-2026!';
/** Eligibility-system staff. Their roles come from the eligibility system's own sign-in and cannot be granted by hand, so the seed creates them the way that sign-in does (`viaIdp`), with a staff id and a manager id. */
export const DEMO_IEE_STAFF = [
  { email: 'ieesupervisor@demo.example', name: 'Grace Lindqvist', role: 'iee_supervisor', staffRef: 'DEMO-S1', managerRef: undefined as string | undefined },
  { email: 'ieeworker@demo.example', name: 'Victor Almeida', role: 'iee_worker', staffRef: 'DEMO-W1', managerRef: 'DEMO-S1' },
];
export const DEMO_USERS = [
  { email: 'supervisor@demo.example', name: 'Dana Whitfield', roles: ['qc_supervisor'], office: 'State QC Unit' },
  { email: 'reviewer1@demo.example', name: 'Rosa Alvarez', roles: ['qc_reviewer'], office: 'Riverside County' },
  { email: 'reviewer2@demo.example', name: 'Tom Brennan', roles: ['qc_reviewer'], office: 'Riverside County' },
  { email: 'director@demo.example', name: 'Marcus Hale', roles: ['qc_director'], office: 'State QC Unit' },
  { email: 'policy@demo.example', name: 'Priya Nair', roles: ['policy_staff'], office: 'State Policy' },
  { email: 'county@demo.example', name: 'Luis Ortega', roles: ['county_staff'], office: 'Riverside County' },
  { email: 'fns@demo.example', name: 'Federal Reviewer', roles: ['fns_reviewer'], office: 'FNS Regional Office' },
  { email: 'admin@demo.example', name: 'Sam Okafor', roles: ['system_admin'], office: 'IT' },
  { email: 'securitymgr@demo.example', name: 'Dana Whitfield', roles: ['security_manager'], office: 'Security' },
  { email: 'auditor@demo.example', name: 'Ines Duarte', roles: ['security_auditor'], office: 'Security' },
  { email: 'trainer@demo.example', name: 'Noor Haddad', roles: ['trainer'], office: 'State QC Unit' },
];

function rng(seed: number) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const OFFICES = ['Riverside County', 'Lakeview County', 'Harbor City', 'Ridgeway County', 'Summit County'];
const NAMES = ['Alvarez', 'Brooks', 'Chen', 'Diaz', 'Evans', 'Foster', 'Garcia', 'Hughes', 'Ibrahim', 'Jensen', 'Khan', 'Lopez', 'Moore', 'Nguyen', 'Owens', 'Patel', 'Quinn', 'Reyes', 'Singh', 'Turner', 'Underwood', 'Vance', 'Walker', 'Young'];

export function synthCase(i: number, seed = 7) {
  const r = rng(seed * 1000 + i);
  const hh = 1 + Math.floor(r() * 5);
  const earned = r() < 0.55 ? Math.round(700 + r() * 1500) : 0;
  const unearned = r() < 0.4 ? Math.round(300 + r() * 700) : 0;
  const rent = Math.round(450 + r() * 900), util = Math.round(80 + r() * 250);
  const ew: Inputs = { hh, ed: r() < 0.2, cat: r() < 0.8, earned: earned * 100, unearned: unearned * 100, medical: (r() < 0.15 ? Math.round(60 + r() * 200) : 0) * 100, depcare: (r() < 0.1 ? Math.round(100 + r() * 300) : 0) * 100, child: 0, rent: rent * 100, util: util * 100, homeless: false };
  const sq = { ...ew };
  const roll = r();
  if (roll < 0.3 && earned) sq.earned = Math.round(earned * (1.1 + r() * 0.5)) * 100;
  else if (roll < 0.4) sq.rent = Math.max(0, rent - Math.round(150 + r() * 250)) * 100;
  else if (roll < 0.5 && unearned) sq.unearned = (unearned + Math.round(60 + r() * 120)) * 100;
  const month = ['2026-05', '2026-06', '2026-07', '2026-08'][i % 4];
  return { type: 'Active' as const, reviewNo: String(260000 + i + 1).padStart(6, '0'), caseNumber: `SYN-${100000 + Math.floor(r() * 899999)}`, sampleMonth: month, office: OFFICES[i % OFFICES.length], face: { head: `${NAMES[i % NAMES.length]} household`, hh, program: 'SNAP', participation: 'Participating', address: `${100 + i} Demo Street, Demo City` }, ew, sq };
}

export async function seedDemo(db: Db, cfg: TenantConfig, auth: AuthService, svc: CaseService, count = 24) {
  if (cfg.environment === 'production') throw new Error('Demo seed is only for test and training deployments');
  const ids: Record<string, string> = {};
  for (const u of DEMO_USERS) ids[u.email] = await auth.createUser({ email: u.email, name: u.name, password: DEMO_PASSWORD, roles: u.roles, office: u.office,
    supervisorId: u.roles.includes('qc_reviewer') ? ids['supervisor@demo.example'] : undefined }); // DEMO_USERS lists the supervisor before the reviewers
  for (const u of DEMO_IEE_STAFF) {
    ids[u.email] = await auth.createUser({ email: u.email, name: u.name, password: DEMO_PASSWORD, roles: [u.role], staffRef: u.staffRef, viaIdp: true });
    if (u.managerRef) await db.query('UPDATE users SET staff_manager_ref=$2 WHERE id=$1', [ids[u.email], u.managerRef]);
  }
  // Letter languages: English and Spanish are named, and their legal wording is left blank for the State to enter.
  for (const [code, label] of [['en', 'English'], ['es', 'Spanish']]) await db.query('INSERT INTO letter_languages (tenant_id,language,label) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [cfg.tenantId, code, label]);
  // Demonstration word list, stored in the database like any State's: the State edits it on the Language access page.
  for (const [t, pl] of [['adverse action', 'change to your benefits'], ['recertification', 'renewal'], ['verification', 'proof'], ['ineligible', 'not eligible'], ['utilize', 'use'], ['terminate', 'end'], ['prior to', 'before']]) await db.query('INSERT INTO plain_language_terms (tenant_id,term,plain) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [cfg.tenantId, t, pl]);
  const adapterId = await auth.createUser({ email: 'ies-extract@demo.example', name: 'IES extract adapter', roles: ['service_adapter'], kind: 'service' });
  const adapter = await auth.principalOf(adapterId);
  const caseIds: string[] = [];
  for (let i = 0; i < count; i++) { const c = synthCase(i); caseIds.push(await svc.intake(adapter, { ...c })); }
  const sup = await auth.principalOf(ids['supervisor@demo.example'], 2, new Date());
  const r1 = ids['reviewer1@demo.example'], r2 = ids['reviewer2@demo.example'];
  for (let i = 0; i < caseIds.length; i++) await svc.assign(sup, caseIds[i], i % 2 ? r2 : r1);
  return { ids, adapterId, caseIds };
}

if (process.argv[1] && process.argv[1].endsWith('seed.ts')) {
  // Usage: seed.ts [folder]. The folder is the argument, else QCP_DB_DIR, else data/pgdata. It only seeds an empty database, so running it twice cannot damage one.
  const dir = process.argv[2] ?? process.env.QCP_DB_DIR ?? 'data/pgdata';
  const cfg = loadTenantConfig();
  if (cfg.environment === 'production') { console.error('Refusing to seed: the demo seed is only for test and training deployments.'); process.exit(1); }
  const db = await openDb(dir);
  const existing = (await db.query<{ n: number }>('SELECT COUNT(*)::int AS n FROM users')).rows[0].n;
  if (existing > 0) { console.error(`Refusing to seed ${dir}: it already has ${existing} users. Seeding only fills an empty database; give a new folder to start fresh.`); await db.close(); process.exit(1); }
  await seedRules(db);
  await syncWorkflowMarks(db, cfg);
  const audit = new Audit(db, cfg.tenantId);
  const auth = new AuthService(db, cfg, audit, loadDataKey());
  const svc = new CaseService(db, cfg, audit, await QcRules.fromDb(db, cfg.brand.stateCode));
  const r = await seedDemo(db, cfg, auth, svc);
  console.log(`Seeded ${DEMO_USERS.length + DEMO_IEE_STAFF.length} users and ${r.caseIds.length} synthetic cases into ${dir}. Demo password for every demo user: ${DEMO_PASSWORD}`);
  await db.close();
}
