// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that rules and jurisdictions are seeded into the database once, read back from it, and that a database edit or an added jurisdiction survives a re-seed.
 * @module rules.store.test
 * @remarks
 * Data handled: none (rules only).
 * Access: none - test code.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {q} from '../server/db/client.js';
import {openTestDb} from './support.js';
import {
  loadJurisdictionTree,
  loadRuleSet,
  readRuleFiles,
  ruleKey,
  seedJurisdictions,
  seedRules,
  seedRulesReport,
} from '../server/rules/store.js';
import {readJurisdictionFile} from '../server/rules/jurisdictions.js';
import {ruleSetFromSourceFiles} from '../server/rules/load.js';

test('rules are seeded into the database once and read back from it', async () => {
  const db = await openTestDb();
  const files = readRuleFiles();
  assert.equal(await seedRules(db), files.length);
  assert.equal(await seedRules(db), 0, 'a second seed adds nothing');
  const [{n}] = await q<{n: number}>(
    db,
    'SELECT COUNT(*)::int AS n FROM rule_records',
  );
  assert.equal(n, files.length);
  const fromDb = await loadRuleSet(db);
  assert.deepEqual(fromDb.ids(), ruleSetFromSourceFiles().ids());
  assert.deepEqual(
    fromDb
      .all()
      .map(r => r.id)
      .sort(),
    files.map(f => f.rule.id).sort(),
  );
});

test('an edit in the database survives a re-seed', async () => {
  const db = await openTestDb();
  await seedRules(db);
  await db.query(
    "UPDATE rule_records SET status='retired', record = jsonb_set(record,'{status}','\"retired\"') WHERE id='qc.disposition_days'",
  );
  await seedRules(db);
  const rs = await loadRuleSet(db);
  assert.throws(
    () => rs.resolve('qc.disposition_days', {rulesInForceOn: '2026-10-01'}),
    /No rule/,
  );
});

test('a corrected start date in a rule file reaches a database seeded earlier, and an edited rule is left alone', async () => {
  const db = await openTestDb();
  await seedRules(db);
  const id = 'snap.state.pa.liheap_route_without_elderly_disabled';
  const file = readRuleFiles().find(f => f.rule.id === id)!.rule;
  const [old] = await q<{rule_key: string}>(
    db,
    'SELECT rule_key FROM rule_records WHERE id=$1',
    [id],
  );
  // Put the row back to a later start date, as a database seeded before the correction would hold it.
  const stale = {
    ...file,
    effective: {...file.effective, from: '2026-10-12'},
  };
  await db.query(
    "UPDATE rule_records SET rule_key=$1, effective_from='2026-10-12', record=$2::jsonb WHERE rule_key=$3",
    [ruleKey(stale), JSON.stringify(stale), old.rule_key],
  );
  const r = await seedRulesReport(db);
  assert.deepEqual(r, {added: 0, corrected: 1});
  const rows = await q<{effective_from: string}>(
    db,
    "SELECT to_char(effective_from,'YYYY-MM-DD') AS effective_from FROM rule_records WHERE id=$1",
    [id],
  );
  assert.deepEqual(
    rows.map(x => x.effective_from),
    [file.effective.from],
    'one row, at the file date',
  );
  const log = await q<{start_before: string}>(
    db,
    'SELECT start_before::text FROM rule_start_corrections WHERE rule_id=$1',
    [id],
  );
  assert.equal(log.length, 1);
  await assert.rejects(
    db.query('DELETE FROM rule_start_corrections'),
    /cannot be changed/,
  );
  // A rule a person edited is not touched.
  const edited = {...stale, changedBy: 'someone'};
  await db.query(
    "UPDATE rule_records SET rule_key=$1, effective_from='2026-10-12', record=$2::jsonb WHERE id=$3",
    [ruleKey(stale), JSON.stringify(edited), id],
  );
  assert.deepEqual(await seedRulesReport(db), {added: 1, corrected: 0});
});

test('jurisdictions are seeded once, read back as a tree, and an added one survives a re-seed', async () => {
  const db = await openTestDb();
  const start = readJurisdictionFile();
  assert.equal(await seedJurisdictions(db), start.length);
  assert.equal(await seedJurisdictions(db), 0, 'a second seed adds nothing');
  assert.deepEqual(
    (await loadJurisdictionTree(db)).chain('NYC').map(l => l.id),
    ['NYC', 'NY', 'US'],
  );
  await db.query(
    "INSERT INTO jurisdictions (id,name,type,parents) VALUES ('NJ-ESX','Essex County','county','{NJ}')",
  );
  await db.query(
    "UPDATE jurisdictions SET name='Changed in the app' WHERE id='DE'",
  );
  assert.equal(await seedJurisdictions(db), 0);
  const tree = await loadJurisdictionTree(db);
  assert.deepEqual(
    tree.chain('NJ-ESX').map(l => l.id),
    ['NJ-ESX', 'NJ', 'US'],
  );
  assert.equal(tree.get('DE').name, 'Changed in the app');
});

test('a database seeded before the 18 or more cap picks up the capped line 32 for FY2027 and keeps the old one for earlier months', async () => {
  const db = await openTestDb();
  const isNew = (r: {id: string; effective: {from: string}}) =>
    r.id === 'snap.param.tfp_18_plus' ||
    (r.id === 'snap.l32' && r.effective.from === '2026-10-01');
  const all = readRuleFiles();
  assert.equal(
    await seedRules(
      db,
      all.filter(f => !isNew(f.rule)),
    ),
    all.length - 2,
  );
  assert.equal(await seedRules(db), 2, 'only the two new records are added');
  const rules = await loadRuleSet(db);
  const at = (rulesInForceOn: string) =>
    rules.resolve('snap.l32', {rulesInForceOn, jurisdiction: 'US'}).rule;
  assert.equal(at('2026-11-15').effective.from, '2026-10-01');
  assert.ok(
    JSON.stringify(at('2026-11-15').expr).includes('snap.param.tfp_18_plus'),
  );
  assert.equal(at('2026-05-01').effective.from, '2000-01-01');
  assert.ok(
    !JSON.stringify(at('2026-05-01').expr).includes('snap.param.tfp_18_plus'),
  );
});
