// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests document screening: a blurred test picture is flagged with a plain reason and a wrong document type is flagged for its item (X-5.1), a flag is advice that a non-uploader confirms or dismisses with who and when kept (X-5.2), and the checks are measured against a labelled sample whose result is on file (X-5.4).
 * @module document_screening.verify.test
 * @see X-5.1; X-5.2; X-5.4
 * @remarks
 * Data handled: synthetic picture bytes and short text files made in the test; nothing real.
 * Access: the tests run as a reviewer who uploads, a supervisor who decides flags and a director who records a measurement.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {crc32, deflateSync} from 'node:zlib';
import {bootWorld} from './support.js';
import {seedDemo} from '../tools/demo/seed.js';
import {DocumentService} from '../server/domain/documents/service.js';
import {DOC_TYPE_LABEL} from '../server/domain/documents/reference.js';
import {DocumentScreeningService} from '../server/domain/documents/screening.js';
import {screenFile} from '../server/domain/documents/screen_file.js';

/** A grey 8-bit PNG of `n` by `n` pixels; `px(x, y)` gives each pixel's grey value. */
function png(n: number, px: (x: number, y: number) => number): Buffer {
  const chunk = (type: string, body: Buffer) => {
    const t = Buffer.from(type, 'latin1');
    const len = Buffer.alloc(4);
    len.writeUInt32BE(body.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(Buffer.concat([t, body])));
    return Buffer.concat([len, t, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(n, 0);
  ihdr.writeUInt32BE(n, 4);
  ihdr[8] = 8;
  const raw = Buffer.alloc((n + 1) * n);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) raw[y * (n + 1) + 1 + x] = px(x, y);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const CTX = {today: '2026-10-17'};
// A smooth ramp has no edges (blurred); a 2-pixel checkerboard is all edges (sharp).
const blurred = png(640, x => Math.floor((x / 640) * 255));
const sharp = png(640, (x, y) => (((x >> 1) + (y >> 1)) % 2 ? 230 : 20));

test('X-5.1: a blurred test image is flagged with a plain reason, a sharp one is not, and a wrong document type is flagged for its item', () => {
  assert.deepEqual(screenFile(blurred, 'image/png', CTX), [
    {
      code: 'blurry',
      reason:
        'The picture looks blurry: its edges are soft. Ask for a clearer copy.',
    },
  ]);
  assert.deepEqual(screenFile(sharp, 'image/png', CTX), []);
  assert.deepEqual(
    screenFile(sharp, 'image/png', {
      ...CTX,
      docType: 'LEASE',
      acceptedTypes: ['PAYSTUB'],
      requirementTitle: 'wages',
    }),
    [
      {
        code: 'wrong_type',
        reason:
          'This kind of document (LEASE) is not on the list that proves wages.',
      },
    ],
  );
});

const b64 = (s: string) => Buffer.from(s).toString('base64');
async function world() {
  const {cfg, db, audit, auth, svc} = await bootWorld();
  const seeded = await seedDemo(db, cfg, auth, svc, 6);
  const P = (email: string) =>
    auth.principalOf(seeded.ids[email], 2, new Date());
  const docs = new DocumentService(db, cfg, audit, () => '2026-10-17');
  const screening = new DocumentScreeningService(
    db,
    cfg,
    audit,
    docs,
    () => '2026-10-17',
  );
  const r1 = await P('reviewer1@demo.example');
  const caseId = (await svc.list(r1))[0].id;
  const up = await docs.upload(r1, caseId, {
    docType: 'PAYSTUB',
    title: 'Short note',
    fileName: 'note.txt',
    mediaType: 'text/plain',
    contentBase64: b64('hi'),
  });
  return {db, P, screening, r1, caseId, docId: up.documentId};
}

test('X-5.2: a flag is advice; a person other than the uploader dismisses it with a reason and the flag shows who and when', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const run = await w.screening.run(sup, w.docId, {});
  assert.deepEqual(
    run.flags.map(f => f.code),
    ['too_short'],
  );
  const open = (await w.screening.forCase(sup, w.caseId)).flags;
  assert.equal(open.length, 1);
  assert.equal(open[0].status, 'open');
  assert.equal(open[0].decidedBy, null);

  // The uploader cannot decide, and a dismissal needs a reason.
  await assert.rejects(
    () => w.screening.decide(w.r1, open[0].id, {outcome: 'confirmed'}),
    (e: {code: string; status: number}) => e.status >= 400 && e.status < 500,
  );
  await assert.rejects(
    () => w.screening.decide(sup, open[0].id, {outcome: 'dismissed'}),
    (e: {status?: number; code?: string; message?: string}) =>
      e.code === 'note_required' && e.status === 422,
  );
  assert.equal(
    (await w.screening.forCase(sup, w.caseId)).flags[0].status,
    'open',
  );
  await w.screening.decide(sup, open[0].id, {
    outcome: 'dismissed',
    note: 'A short note is enough for this item',
  });
  const done = (await w.screening.forCase(sup, w.caseId)).flags[0];
  assert.equal(done.status, 'dismissed');
  assert.equal(done.decidedBy, 'Dana Whitfield');
  assert.ok(done.decidedAt);
  assert.equal(done.note, 'A short note is enough for this item');
  await assert.rejects(
    () => w.screening.decide(sup, open[0].id, {outcome: 'confirmed'}),
    (e: {code?: string}) => e.code === 'already_decided',
  );
});

test('X-5.4: flags are not yet measured until a labelled sample is measured, and the measured agreement is on file', async () => {
  const w = await world();
  const sup = await w.P('supervisor@demo.example');
  const dir = await w.P('director@demo.example');
  assert.equal((await w.screening.run(sup, w.docId, {})).measured, false);
  assert.equal(await w.screening.latestMeasurement(), null);

  const long = 'This text file holds enough words to pass';
  const sample = (name: string, text: string, expected: string[]) => ({
    fileName: name,
    mediaType: 'text/plain' as const,
    contentBase64: b64(text),
    expected,
  });
  const samples = [
    sample('a.txt', 'hi', ['too_short']),
    sample('b.txt', 'ok', ['too_short']),
    sample('c.txt', long, []),
    sample('d.txt', long + ' again', []),
    sample('e.txt', 'no', []), // the State expected no flag; the check raises one
  ];
  // Fewer than 5 samples are refused.
  await assert.rejects(() =>
    w.screening.measure(dir, {samples: samples.slice(0, 4)}),
  );
  const m = await w.screening.measure(dir, {samples});
  assert.equal(m.sampleSize, 5);
  assert.equal(m.agreement, 80);
  assert.deepEqual(m.byFlag, [
    {
      code: 'too_short',
      expected: 2,
      raised: 3,
      matched: 2,
      missed: 0,
      extra: 1,
    },
  ]);
  assert.deepEqual(
    {
      ...(await w.screening.latestMeasurement()),
      id: undefined,
      runAt: undefined,
    },
    {id: undefined, runAt: undefined, sampleSize: 5, agreement: 80},
  );
  assert.equal((await w.screening.run(sup, w.docId, {})).measured, true);
  // A supervisor cannot record a measurement.
  await assert.rejects(
    () => w.screening.measure(sup, {samples}),
    (e: {status?: number}) => e.status === 403,
  );
});

test('a wrong kind is named in words, not by its code', async () => {
  const r = screenFile(sharp, 'image/png', {
    ...CTX,
    docType: 'PAYSTUB',
    acceptedTypes: ['W2'],
    requirementTitle: 'wages',
  });
  assert.equal(
    r[0].reason,
    `This kind of document (${DOC_TYPE_LABEL.PAYSTUB}) is not on the list that proves wages.`,
  );
});
