// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the learning path end to end on seeded labels: learn rules, publish them with digests, load them through the same loader as delivered lists, refuse a tampered file, and score them with the evidence service and its promotion gates.
 * @module second_look_learned_end_to_end.test
 * @see docs/SECOND_LOOK_DESIGN.md
 * @remarks
 * Data handled: synthetic cases made from a fixed pseudo-random sequence and test users only; no real data. Output goes to a temporary folder, never the live delivery folder.
 * Access: none - runs in an in-memory test database with test principals.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {apiEnv} from './support.js';
import type {LabelledCase} from '../server/domain/second_look_backtest.js';
import {SecondLookEvidenceService} from '../server/domain/second_look_evidence.js';
import {publishLearned} from '../server/domain/second_look_publish.js';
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
  const manifest = JSON.parse(readFileSync(join(dir, 'MANIFEST.json'), 'utf8'));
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
  ).rows[0].agency_id as string;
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
