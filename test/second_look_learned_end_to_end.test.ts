// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the learning path end to end on seeded labels: learn rules, publish them with digests, load them through the same loader as delivered lists, refuse a tampered list or model card at load and at approval, and score them with the evidence service and its promotion gates.
 * @module second_look_learned_end_to_end.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: synthetic cases made from a fixed pseudo-random sequence and test users only; no real data. Output goes to a temporary folder, never the live delivery folder.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {apiEnv} from './support.js';
import type {LabelledCase} from '../server/domain/second_look_backtest.js';
import {SecondLookEvidenceService} from '../server/domain/second_look_evidence.js';
import {DomainError} from '../server/domain/errors.js';
import {publishLearned} from '../server/domain/second_look_publish.js';
import {SecondLookSettingsService} from '../server/domain/second_look_settings.js';
import {
  loadDeliveredList,
  RuleListError,
  SECOND_LOOK_DIR,
} from '../server/domain/second_look_rules.js';
import {
  FEATURE_NAMES,
  type FeatureSet,
} from '../server/domain/second_look_features.js';
import {learnRules} from '../server/domain/second_look_train.js';
import type {Principal} from '../server/policy/permissions.js';

function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296;
}
function cases(months: string[], per: number, seed: number): LabelledCase[] {
  const r = rng(seed);
  const out: LabelledCase[] = [];
  let k = 0;
  for (const month of months)
    for (let i = 0; i < per; i++) {
      const earned = r() < 0.3 ? Math.round(200 + r() * 1200) : 0;
      const f = Object.fromEntries(
        FEATURE_NAMES.map(n => [
          n,
          n === 'HH_size_n'
            ? {ok: true, value: 2}
            : n === 'earned_by_hh_size'
              ? {ok: true, value: earned}
              : {ok: false, needs: ['x.' + n]},
        ]),
      ) as FeatureSet;
      const err = r() < (earned > 0 ? 0.4 : 0.07);
      out.push({
        key: `${seed}-${k++}`,
        month,
        features: f,
        error: err,
        errorDollars: err ? 60 : 0,
        groups: {g: i % 2 ? 'A' : 'B'},
      });
    }
  return out;
}
const M23 = ['2023-01', '2023-02', '2023-03', '2023-04', '2023-05', '2023-06'];
const M24 = ['2024-01', '2024-02', '2024-03', '2024-04', '2024-05', '2024-06'];
const M25 = ['2025-01', '2025-02', '2025-03', '2025-04', '2025-05', '2025-06'];

test('a learned list is published, loads like a delivered list, and a tampered copy is refused', () => {
  const dir = mkdtempSync(join(tmpdir(), 'learned-'));
  const res = learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: 'seeded',
  });
  assert.ok(res.list.rules.length >= 1);
  const out = publishLearned(dir, 'learned_test.csv', res);
  const list = loadDeliveredList(dir, 'learned_test.csv');
  assert.equal(list.fileSha256, out.csvSha256);
  assert.equal(list.rules.length, res.list.rules.length);
  assert.ok(list.rules.every(r => r.pool === 'state'));
  const manifest = JSON.parse(
    readFileSync(join(dir, 'MANIFEST.json'), 'utf8'),
  ) as Manifest;
  assert.equal(manifest.learned['learned_test.csv'].claimAllowed, false);
  writeFileSync(
    join(dir, 'lists', 'learned_test.csv'),
    readFileSync(join(dir, 'lists', 'learned_test.csv'), 'utf8') +
      '\n# edited\n',
  );
  assert.throws(
    () => loadDeliveredList(dir, 'learned_test.csv'),
    RuleListError,
  );
});

test('seeded labels cannot be published into the live delivery folder, and bad names are refused', () => {
  const res = learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: 'seeded',
  });
  assert.throws(
    () => publishLearned(SECOND_LOOK_DIR, 'learned_test.csv', res),
    /seeded labels/,
  );
  assert.throws(
    () => publishLearned(tmpdir(), '../x.csv', res),
    /file names look like/,
  );
});

test('the evidence service scores a learned list and names every gate; a seeded run still needs a second person', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'learned-'));
  const res = learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: 'seeded',
  });
  publishLearned(dir, 'learned_test.csv', res);
  const e = await apiEnv();
  const agency = (
    await e.db.query<{agency_id: string}>('SELECT agency_id FROM cases LIMIT 1')
  ).rows[0].agency_id;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('adm-9',$1,'adm-9@example.test','adm-9','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('adm-9','system_admin')",
  );
  const admin: Principal = {
    id: 'adm-9',
    kind: 'human',
    roles: ['system_admin'],
    aal: 2,
    office: null,
    mfaAt: new Date(),
  };
  const svc = new SecondLookEvidenceService(e.db, e.cfg, e.audit, dir);
  const later = [...cases(M24, 300, 3), ...cases(M25, 300, 4)];
  const out = await svc.prepare(admin, {
    listFile: 'learned_test.csv',
    roles: 'core',
    cases: later,
    groupName: 'g',
    attestRandomSample: true,
  });
  assert.ok(out.gates.length >= 4);
  assert.ok(out.gates.every(g => typeof g.id === 'string'));
  const rec = await svc.get(out.id);
  assert.equal(rec.listFile, 'learned_test.csv');
  assert.equal(rec.preparedBy, 'adm-9');
  assert.equal(svc.check(rec, 'adm-9', false).pass, false); // the person who prepared it cannot approve it
});

/** The parts of MANIFEST.json these tests read. */
interface Manifest {
  learned: Record<string, {claimAllowed?: boolean; cardSha256?: string}>;
}

/** Publishes a seeded learned list into a new temporary folder and returns the folder and the card path. */
function published() {
  const dir = mkdtempSync(join(tmpdir(), 'learned-'));
  const res = learnRules({
    train: cases(M23, 300, 1),
    validation: cases(M24, 300, 2),
    provenance: 'seeded',
  });
  publishLearned(dir, 'learned_test.csv', res);
  return {dir, card: join(dir, 'cards', 'learned_test.card.json')};
}

test('a model card edited after publishing is refused at load, also after a load was cached', () => {
  const {dir, card} = published();
  assert.ok(loadDeliveredList(dir, 'learned_test.csv').rules.length >= 1);
  const c = JSON.parse(readFileSync(card, 'utf8')) as Record<string, unknown>;
  writeFileSync(card, JSON.stringify({...c, claimAllowed: true}));
  assert.throws(
    () => loadDeliveredList(dir, 'learned_test.csv'),
    (e: Error) =>
      e instanceof RuleListError &&
      e.message.includes(
        'model card of "learned_test.csv" does not match its manifest digest',
      ) &&
      e.message.includes('Publish "learned_test.csv" again'),
  );
});

test('a learned list whose manifest entry has no card digest, or whose card is gone, is refused', () => {
  const a = published();
  const mp = join(a.dir, 'MANIFEST.json');
  const m = JSON.parse(readFileSync(mp, 'utf8')) as Manifest;
  delete m.learned['learned_test.csv'].cardSha256;
  writeFileSync(mp, JSON.stringify(m));
  assert.throws(
    () => loadDeliveredList(a.dir, 'learned_test.csv'),
    /names no model card digest/,
  );
  const b = published();
  rmSync(b.card);
  assert.throws(
    () => loadDeliveredList(b.dir, 'learned_test.csv'),
    /model card of "learned_test\.csv" cannot be read/,
  );
});

test('approval checks the list and its card again and says what to do when either changed after the proposal', async () => {
  const e = await apiEnv();
  const agency = (
    await e.db.query<{agency_id: string}>('SELECT agency_id FROM cases LIMIT 1')
  ).rows[0].agency_id;
  const mk = async (id: string, role: string): Promise<Principal> => {
    await e.db.query(
      "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ($1,$2,$3,$4,'human','active')",
      [id, agency, `${id}@example.test`, id],
    );
    await e.db.query(
      'INSERT INTO user_roles (user_id, role_id) VALUES ($1,$2)',
      [id, role],
    );
    return {
      id,
      kind: 'human',
      roles: [role],
      aal: 2,
      office: null,
      mfaAt: new Date(),
    };
  };
  const admin = await mk('adm-8', 'system_admin'),
    director = await mk('dir-8', 'qc_director');
  for (const edit of ['card', 'list'] as const) {
    const {dir, card} = published();
    const settings = new SecondLookSettingsService(e.db, e.cfg, e.audit, dir);
    const {id} = await settings.propose(admin, {
      enabled: false,
      listFile: 'learned_test.csv',
      roles: 'core',
      reason: 'Name the learned list while the screen stays off',
    });
    const path =
      edit === 'card' ? card : join(dir, 'lists', 'learned_test.csv');
    writeFileSync(path, readFileSync(path, 'utf8') + ' ');
    await assert.rejects(
      settings.decide(director, id, {
        approve: true,
        note: 'Approved for the pilot',
      }),
      (err: DomainError) =>
        err instanceof DomainError &&
        err.code === 'bad_list' &&
        err.status === 400 &&
        err.message.includes('does not match its manifest digest') &&
        err.message.endsWith(
          'Reject this change. Publish the list again, prepare new evidence, then propose the change again',
        ),
      edit,
    );
    assert.equal(await settings.current(), null, edit);
  }
});
