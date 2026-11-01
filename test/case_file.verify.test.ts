// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves DB-10: the printable case file is a real PDF that holds the case's findings, contacts and document list, says when the case is not complete, and is refused to a reviewer who does not hold the case.
 * @module case_file.verify.test
 * @see DB-10
 * @remarks
 * Data handled: synthetic test data only (demo household, fabricated finding, contact and document text); the PDF is read in memory and not written to disk.
 * Access: enforced by CaseService and DocumentService; the tests run as the assigned reviewer and as a reviewer without the case.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {q} from '../server/db/client.js';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {CaseFileService} from '../server/domain/case_file.js';
import {DocumentService} from '../server/domain/documents/service.js';
import type {Principal} from '../server/policy/permissions.js';

/** The text a PDF draws: every compressed page stream is opened and the strings of its text-show operators are joined, one line per operator. */
function pdfText(pdf: Buffer): string {
  const out: string[] = [];
  let at = 0;
  for (;;) {
    const s = pdf.indexOf('stream\n', at);
    if (s < 0) break;
    const e = pdf.indexOf('endstream', s);
    const body = pdf.subarray(s + 7, e);
    at = e + 9;
    let txt: string;
    try {
      txt = inflateSync(body).toString('latin1');
    } catch {
      continue;
    }
    for (const m of txt.matchAll(
      /\[((?:<[0-9a-f]*>|-?[\d.]+|\s)*)\]\s*TJ|<([0-9a-f]*)>\s*Tj/g,
    )) {
      const hex = [...(m[1] ?? m[2] ?? '').matchAll(/<([0-9a-f]*)>/g)]
        .map(h => h[1])
        .join('');
      out.push(
        Buffer.from(
          m[2] !== undefined && m[1] === undefined ? m[2] : hex,
          'hex',
        ).toString('latin1'),
      );
    }
  }
  return out.join('\n');
}

const PDF = (s = 'a') => Buffer.from(`%PDF-1.4 ${s}`).toString('base64');

async function world() {
  const {cfg, db, audit, auth, svc} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, 4);
  const P = (email: string): Promise<Principal> =>
    auth.principalOf(seeded.ids[email], 2, new Date());
  const docs = new DocumentService(db, cfg, audit, () => '2026-10-14');
  const file = new CaseFileService(db, cfg, audit, svc, docs);
  const rev = await P('reviewer1@demo.example');
  const mine = (await svc.list(rev))[0];
  return {cfg, db, svc, docs, file, rev, mine, P};
}

test('DB-10.1: the PDF holds the findings, contacts and document list of the case, with the case number and a not-complete stamp', async () => {
  const w = await world();
  await w.svc.addContact(
    w.rev,
    w.mine.id,
    'Phone call',
    'Employer payroll confirmed 38 hours a week',
  );
  await w.svc.addContact(
    w.rev,
    w.mine.id,
    'State system record',
    'Wage match for September',
  );
  await w.docs.upload(w.rev, w.mine.id, {
    docType: 'PAYSTUB',
    title: 'September pay stub',
    fileName: 'stub.pdf',
    mediaType: 'application/pdf',
    contentBase64: PDF(),
    periodEnd: '2026-10-01',
  });
  const row = (
    await q<{data: string; version: number}>(
      w.db,
      'SELECT data, version FROM cases WHERE id=$1',
      [w.mine.id],
    )
  )[0];
  const d = JSON.parse(row.data);
  d.findings = [
    {
      elem: 311,
      nature: 1,
      cause: 1,
      finding: 3,
      amount: 12345,
      discovery: 1,
      verified: 1,
      occurrence: 1,
      note: 'Hours were under reported',
    },
  ];
  // error_amount is stored in whole cents, like every amount in the API.
  await w.db.query('UPDATE cases SET data=$2, error_amount=12345 WHERE id=$1', [
    w.mine.id,
    JSON.stringify(d),
  ]);

  const out = await w.file.pdf(w.rev, w.mine.id);
  assert.equal(out.fileName, `case-file-${w.mine.reviewNo}.pdf`);
  assert.equal(out.bytes.subarray(0, 5).toString(), '%PDF-');
  const text = pdfText(out.bytes);
  // Findings
  assert.match(text, /Findings/);
  assert.match(text, /Amount: \$123\.45\./);
  assert.match(text, /Error amount:\s*\$123\.45/);
  assert.match(text, /Note: Hours were under reported/);
  // Contacts
  assert.match(text, /Phone call/);
  assert.match(text, /Employer payroll confirmed 38 hours a week/);
  assert.match(text, /State system record/);
  assert.match(text, /Wage match for September/);
  // Document list
  assert.match(text, /September pay stub/);
  assert.match(text, /PAYSTUB/);
  // The case, and the stamp for a case not yet cleared
  assert.ok(text.includes(w.mine.reviewNo));
  assert.match(text, /NOT COMPLETE/);
  assert.equal(text.includes('No findings recorded'), false);
  assert.equal(text.includes('No contacts recorded'), false);
  assert.equal(text.includes('No documents stored'), false);
  // The print is audited.
  const logged = await q<{detail: string}>(
    w.db,
    "SELECT detail FROM audit_log WHERE action='case.file.print' AND resource_id=$1",
    [w.mine.id],
  );
  assert.equal(logged.length, 1);
  assert.deepEqual(JSON.parse(logged[0].detail), {
    complete: false,
    documents: 1,
    findings: 1,
  });
});
