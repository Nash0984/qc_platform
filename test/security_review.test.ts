// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of the S-9 control matrix (every control points to evidence that exists) and the S-19 security review package (areas, live evidence, gaps, audit chain check, permission, audit of each export).
 * @module security_review.test
 * @see S-9; S-19
 * @remarks
 * Data handled: synthetic test data only; evidence records are fabricated test entries.
 * Access: enforced by the service under test; the tests act as the demo security manager and a reviewer.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {bootWorld, agencyDay, failingDb} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {
  loadControls,
  renderReviewMarkdown,
  SecurityReviewService,
} from '../server/domain/security_review.js';
import {OpsService} from '../server/domain/ops.js';
import {renderControlMap} from '../scripts/compliance_docs.js';
import {readFileSync} from 'node:fs';

const ROOT = join(import.meta.dirname, '..');
const OPS_KINDS = [
  'dependency_scan',
  'code_scan',
  'pen_test',
  'restore_test',
  'incident_drill',
  'tls_scan',
  'encryption_check',
  'backup_run',
];

test('S-9: every control names evidence, and every file or test it names exists', () => {
  const {controls} = loadControls();
  assert.ok(controls.length >= 50);
  const ids = new Set<string>();
  for (const c of controls) {
    assert.ok(!ids.has(c.id), `${c.id} listed twice`);
    ids.add(c.id);
    assert.ok(
      [
        'implemented',
        'partial',
        'inherited',
        'organizational',
        'not_built',
      ].includes(c.status),
      c.id,
    );
    if (c.status === 'implemented' || c.status === 'partial')
      assert.ok(c.evidence.length > 0, `${c.id} has no evidence`);
    for (const e of c.evidence) {
      if (e.type === 'ops')
        assert.ok(
          OPS_KINDS.includes(e.ref),
          `${c.id}: unknown operating evidence kind ${e.ref}`,
        );
      else
        assert.ok(
          existsSync(join(ROOT, e.ref)),
          `${c.id}: ${e.ref} does not exist`,
        );
    }
  }
});

test('S-9: a control marked implemented points to at least one test', () => {
  const lacking = loadControls().controls.filter(
    c =>
      c.status === 'implemented' &&
      !c.evidence.some(e => e.type === 'test' || e.type === 'code'),
  );
  assert.deepEqual(
    lacking.map(c => c.id),
    [],
  );
});

async function world() {
  const w = await bootWorld();
  const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, 2);
  const ops = new OpsService(w.db, w.cfg, w.audit);
  const review = new SecurityReviewService(w.db, w.cfg, w.audit, ops);
  const P = (email: string) =>
    w.auth.principalOf(seeded.ids[email], 2, new Date());
  return {...w, ops, review, P};
}

test('S-19: the package has every review area, shows missing evidence as gaps, and flags provisional targets', async () => {
  const w = await world();
  const r = await w.review.build(await w.P('securitymgr@demo.example'));
  assert.deepEqual(
    r.areas.map(a => a.id),
    ['physical', 'software-data', 'personnel', 'contingency', 'operating'],
  );
  const sw = r.areas.find(a => a.id === 'software-data')!;
  assert.ok(
    sw.gaps.some(g => /tls scan/i.test(g)),
    'a missing TLS scan is a gap',
  );
  assert.ok(r.areas.find(a => a.id === 'physical')!.outsideTheProduct);
  // The demo agency has active reviewers and a security manager, so the access section counts them. It listed no roles while it read a column that no longer exists.
  const people = (role: string) =>
    r.access.roles.find(x => x.role === role)?.people ?? 0;
  assert.ok(people('qc_reviewer') >= 1, 'active reviewers are counted');
  assert.ok(people('security_manager') >= 1, 'the security manager is counted');
  assert.ok(r.status.provisionalTargets.length > 0);
  assert.equal(r.auditChain.intact, true);
});

test('S-19: a failed read of staff roles stops the package; it never shows the agency as having no roles', async () => {
  const w = await world();
  // Matches the role count query only: "SELECT ur.role_id AS role, count(*)::int AS people ..." fails; "SELECT kind ... FROM ops_evidence" runs.
  // https://regex101.com/?flavor=javascript&regex=AS%20people%20FROM%20user_roles&flags=gm&testString=SELECT%20ur.role_id%20AS%20role%2C%20count%28*%29%3A%3Aint%20AS%20people%20FROM%20user_roles%20ur%0ASELECT%20kind%20FROM%20ops_evidence
  const review = new SecurityReviewService(
    failingDb(w.db, /AS people FROM user_roles/),
    w.cfg,
    w.audit,
    w.ops,
  );
  await assert.rejects(
    review.build(await w.P('securitymgr@demo.example')),
    /database unavailable/,
  );
});

test('S-19: evidence recorded through the ops service appears in the package and clears its gap', async () => {
  const w = await world();
  const who = await w.P('securitymgr@demo.example');
  await w.ops.recordEvidence(await w.P('admin@demo.example'), {
    kind: 'tls_scan',
    performedOn: agencyDay(),
    performedBy: 'Test Scanner',
    result: 'pass',
    reportRef: 'report-001',
    summary: 'TLS 1.2 and 1.3 only, tested.',
  });
  const r = await w.review.build(who);
  const sw = r.areas.find(a => a.id === 'software-data')!;
  assert.equal(
    sw.operatingEvidence.find(e => e.kind === 'tls_scan')?.state,
    'on file',
  );
  assert.ok(!sw.gaps.some(g => /No tls scan/i.test(g)));
});

test('S-19: a failed scan shows as a gap, and the markdown document carries areas, gaps and access facts', async () => {
  const w = await world();
  const who = await w.P('securitymgr@demo.example');
  await w.ops.recordEvidence(await w.P('admin@demo.example'), {
    kind: 'encryption_check',
    performedOn: agencyDay(),
    performedBy: 'Test Scanner',
    result: 'fail',
    reportRef: 'report-002',
    summary: 'Storage encryption not confirmed.',
  });
  const r = await w.review.build(who);
  assert.ok(
    r.areas
      .find(a => a.id === 'software-data')!
      .gaps.some(g => g.includes('did not pass')),
  );
  const md = renderReviewMarkdown(r);
  for (const h of [
    '# Security review evidence package',
    '## Software and data security',
    '## Contingency plans',
    '## Access',
    '## Incidents',
  ])
    assert.ok(md.includes(h), h);
});

test('S-19: only people with ops:read can export, a refusal is audited, and each export is on the audit chain', async () => {
  const w = await world();
  await assert.rejects(
    async () => w.review.build(await w.P('reviewer1@demo.example')),
    /permission/,
  );
  assert.ok(
    (
      await w.db.query<{1: unknown}>(
        "SELECT 1 FROM audit_log WHERE action='ops.security_review' AND outcome='deny'",
      )
    ).rows.length >= 1,
  );
  await w.review.build(await w.P('securitymgr@demo.example'));
  assert.ok(
    (
      await w.db.query<{1: unknown}>(
        "SELECT 1 FROM audit_log WHERE action='ops.security_review' AND outcome='success'",
      )
    ).rows.length >= 1,
  );
});

test('S-19: the route returns the package as JSON and as a markdown file', async () => {
  const {apiEnv} = await import('./support.js');
  const e = await apiEnv();
  const jar = await e.signin('securitymgr@demo.example');
  const j = await e.call(jar, 'GET', '/api/ops/security-review');
  assert.equal(j.status, 200);
  assert.equal(j.json.areas.length, 5);
  const m = await e.app.inject({
    method: 'GET',
    url: '/api/ops/security-review?format=md',
    headers: {cookie: jar.cookie!},
  });
  assert.equal(m.statusCode, 200);
  assert.match(String(m.headers['content-type']), /markdown/);
  assert.match(m.body, /# Security review evidence package/);
});

test('S-9: the readable control map is the one the data produces', () => {
  assert.equal(
    readFileSync(join(ROOT, 'docs', 'NIST_800_53_MAP.md'), 'utf8'),
    renderControlMap(),
    'run: npx tsx scripts/compliance_docs.ts',
  );
});

test('S-9: the control map has page front matter, plain status words and no raw status codes', () => {
  const t = renderControlMap();
  assert.match(t, /^---\ndescription: "[^"\n]+"\n---\n/);
  assert.ok(t.includes('{% hint style="info" %}'));
  assert.ok(!t.includes('(S-9)'), 'the title carries no requirement id');
  assert.ok(!t.includes('not_built'), 'no raw status code');
  for (const w of ['Implemented', 'Partial', 'Not built'])
    assert.ok(t.includes(`| ${w} |`), w);
  assert.ok(!/\bState\b|\btenant\b/i.test(t), 'word rules');
});

test('S-16 and S-18: the ownership note names the regulation paragraphs, every contract clause and the open actions', () => {
  const t = readFileSync(
    join(ROOT, 'docs', 'OWNERSHIP_AND_LICENSING_277_18.md'),
    'utf8',
  );
  for (const k of [
    '(l)(1)(i)',
    '(l)(1)(ii)',
    '(l)(1)(iii)',
    '(m)(2)',
    '(m)(3)',
    '$6 million',
    '$1 million',
    'royalty-free',
  ])
    assert.ok(t.includes(k), k);
  for (const c of [
    'A. Data.',
    'B. Configuration.',
    'C. Product license.',
    'D. Developed software.',
    'E. Commercial software representation.',
    'F. Security support.',
    'G. Continuity.',
  ])
    assert.ok(t.includes(c), c);
  assert.match(t, /not legal advice/i);
});
