// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies current FNS-245 upload bytes and the signed-in state transmittal workflow.
 * @module snapqcs_transmittal.test
 * @see https://snapqcs.fns.usda.gov/Get380Schema.aspx
 * @remarks
 * Data handled: fabricated reviews only; no federal endpoint is contacted.
 * Access: real application password/passkey sessions in an isolated test database.
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import {z} from 'zod';
import {
  buildNegativeUpload,
  validateNegativeExport,
} from '../server/export/snapqcs_negative.js';
import {completeFns245, fns245Identification} from './fns245_fixture.js';
import {apiEnv} from './support.js';
import {workCase} from './case_work_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';

const options = {
  fy: 2026,
  jurisdictionFips: '42',
  jurisdictionName: 'Pennsylvania',
};
const negative = {
  reviewNo: '900001',
  caseNumber: 'SYN-N-01',
  lac: '047',
  sampleMonth: '2025-10',
  disposition: '1',
  report: completeFns245,
};

test('a complete negative export uses current numbered FNS-245 fields and omits Section I', () => {
  const file = buildNegativeUpload([negative], options);
  for (const line of [
    '$Negative',
    '900001',
    '{245.2}SYN-N-01',
    '{245.3}047',
    '{245.4}202510',
    '{245.6}10/07/2025',
    '{245.7}10/10/2025',
    '{245.10a}1',
    '{245.11}1',
    '{245.12a}11',
    '{245.13}1',
    '{245.14d}11',
    '{245.19.1}01',
    '{245.20.1}04',
    '$TRAIL$2026$42$Pennsylvania$1',
  ])
    assert.ok(file.split('\n').includes(line), line);
  assert.doesNotMatch(file, /\{(?:380\.|245\.[A-G]|\b245\.10b)/);
  assert.equal(file.split('\n').filter(l => l === '900001').length, 1);
});

test('the negative exporter rejects missing NSTR and completed findings, and omits inapplicable answers', () => {
  const notSubject = {...negative, disposition: '2'};
  assert.ok(
    validateNegativeExport([notSubject], options).some(p =>
      p.includes('10(b)'),
    ),
  );
  const file = buildNegativeUpload(
    [
      {
        ...notSubject,
        report: {...completeFns245, noticeSent: 'no', nstrReason: '08'},
      },
    ],
    options,
  );
  assert.match(file, /\{245\.6\}99\/99\/9999\n/);
  assert.match(file, /\{245\.10b\}08\n/);
  assert.doesNotMatch(file, /\{245\.(11|12a|V)\}/);
  assert.throws(
    () =>
      buildNegativeUpload(
        [
          {
            ...negative,
            report: {...completeFns245, finding: '2'},
          },
        ],
        options,
      ),
    /at least one element and nature code/,
  );
  assert.throws(
    () => buildNegativeUpload([negative, negative], options),
    /Duplicate review number/,
  );
});

test('an isolated signed-in transmittal can be withdrawn and redrafted without claiming federal receipt', async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, {
    caseCount: 1,
    sampleMonth: negative.sampleMonth,
    localAgencyCode: negative.lac,
    authorizedCents: 29_800,
    includeStaffReferences: true,
  });
  const directorEmail = scenario.emails.director;
  const [directorJar, reviewerJar] = await Promise.all([
    e.signin(directorEmail, scenario.password),
    e.signin(scenario.emails.reviewerOne, scenario.password),
  ]);
  const principal = (role: keyof typeof scenario.ids) =>
    e.auth.principalOf(scenario.ids[role], 2, new Date());
  const [reviewer, supervisor] = await Promise.all([
    principal('reviewerOne'),
    principal('supervisor'),
  ]);
  const id = await e.svc.intake(
    await e.auth.principalOf(scenario.adapterId),
    {
    reviewNo: negative.reviewNo,
    caseNumber: negative.caseNumber,
    type: 'Negative',
    sampleMonth: negative.sampleMonth,
    office: reviewer.office!,
    localAgencyCode: negative.lac,
    face: {
      head: 'Test negative household',
      hh: 1,
      program: 'SNAP',
      participation: 'Not Participating',
      address: '999 Test Avenue, Test City',
    },
    ew: {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    },
    authorized: {cents: 0},
    },
  );
  await e.svc.assign(supervisor, id, reviewer.id);
  const get = () => e.svc.get(reviewer, id);
  let record = await get();
  await e.svc.advance(reviewer, id, record.summary.version);
  record = await get();
  await e.svc.update(
    reviewer,
    id,
    {
      tasks: record.data.tasks.map(t => ({...t, st: 'Done' as const})),
    },
    record.summary.version,
  );
  record = await get();
  await e.svc.advance(reviewer, id, record.summary.version);
  const save = async (fns245: typeof completeFns245, disposition?: string) =>
    e.call(reviewerJar, 'PATCH', `/api/cases/${id}`, {
      version: (await get()).summary.version,
      patch: {fns245, ...(disposition ? {disposition} : {})},
    });
  assert.equal((await save(fns245Identification, '1')).status, 200);
  await assert.rejects(
    async () => e.svc.advance(reviewer, id, (await get()).summary.version),
    (err: {code?: string}) => err.code === 'gate_open',
  );
  assert.equal((await save(completeFns245)).status, 200);
  await e.svc.advance(reviewer, id, (await get()).summary.version);
  record = await get();
  await e.svc.update(
    reviewer,
    id,
    {
      narrE: completeFns245.narrative!,
      narrF: completeFns245.narrative!,
      docs: record.data.docs.map(d => ({...d, st: 'Requested' as const})),
    },
    record.summary.version,
  );
  await e.svc.advance(reviewer, id, (await get()).summary.version);
  await e.svc.clearance(supervisor, id, {decision: 'cleared'});
  const [activeId] = scenario.caseIds;
  await workCase(e.svc, reviewer, activeId);
  await e.svc.clearance(supervisor, activeId, {decision: 'cleared'});

  async function draft(caseType: 'Active' | 'Negative') {
    const result = await e.call(directorJar, 'POST', '/api/transmittals', {
      fiscalYear: 2026,
      caseType,
    });
    assert.equal(result.status, 200, JSON.stringify(result.json));
    const payload = z
      .object({count: z.literal(1), id: z.string().uuid()})
      .parse(result.json);
    return payload.id;
  }
  const fetchFile = async (tx: string) => {
    const result = await e.call(directorJar, 'GET', `/api/transmittals/${tx}`);
    assert.equal(result.status, 200);
    return z
      .object({file: z.string(), hash: z.string(), status: z.string()})
      .parse(result.json);
  };
  const approve = (tx: string) =>
    e.call(directorJar, 'POST', `/api/transmittals/${tx}/approve`, {});
  const recordSent = (tx: string, confirmed: boolean) =>
    e.call(directorJar, 'POST', `/api/transmittals/${tx}/record-sent`, {
      confirmed,
    });
  assert.equal(
    (
      await e.call(reviewerJar, 'POST', '/api/transmittals', {
        fiscalYear: 2026,
        caseType: 'Negative',
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(directorJar, 'POST', '/api/transmittals', {
        fiscalYear: 2026,
        caseType: 'Other',
      })
    ).status,
    400,
  );
  const active = await draft('Active');
  const first = await draft('Negative');
  const payload = await fetchFile(first);
  assert.match(payload.file, /^\$Negative\n900001\n/);
  assert.match((await fetchFile(active)).file, /^\$Active\n/);
  assert.equal(
    payload.hash,
    createHash('sha256').update(payload.file).digest('hex'),
  );
  assert.equal(
    (await recordSent(first, true)).status,
    409,
    'draft cannot be recorded sent',
  );
  assert.equal((await approve(first)).status, 200);

  const reopened = await e.svc.reopen(
    supervisor,
    id,
    'Synthetic exercise: the file needs to be regenerated',
  );
  assert.deepEqual(reopened.withdrawn, [first]);
  assert.equal((await fetchFile(first)).status, 'withdrawn');
  assert.equal((await recordSent(first, true)).status, 409);
  await e.svc.clearance(supervisor, id, {decision: 'cleared'});
  const replacement = await draft('Negative');
  assert.notEqual(replacement, first);
  assert.equal((await approve(replacement)).status, 200);
  assert.equal((await recordSent(replacement, false)).status, 400);
  assert.equal((await recordSent(replacement, true)).status, 200);
  assert.equal((await fetchFile(replacement)).status, 'released');
  assert.equal((await fetchFile(active)).status, 'drafted');
  const row = await e.db.query<{note: string}>(
    "SELECT detail::jsonb->>'note' AS note FROM audit_log WHERE resource_id=$1 AND action='transmittal.record_sent' AND outcome='success'",
    [replacement],
  );
  assert.deepEqual(row.rows, [
    {note: 'Staff confirmed an external upload; not a federal acceptance'},
  ]);
});
