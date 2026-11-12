// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Tests source extraction, review freshness, and runtime/source separation.
 * @module rules.inventory.test
 * @remarks
 * Data handled: synthetic source files and rule records only.
 * Access: none; local temporary fixtures.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {
  collectInventorySources,
  countStructuredRecords,
  summarizeInstalledRecords,
  canonicalJson,
  inventoryRuleIdentity,
  projectCapturedRule,
} from '../server/rules/inventory.js';

test('structured counts describe actual arrays, not filenames or comments', () => {
  assert.equal(countStructuredRecords({rules: [{}, {}]}), 2);
  assert.equal(countStructuredRecords({description: '10,000 rules'}), null);
  assert.equal(countStructuredRecords(null), null);
  assert.equal(countStructuredRecords(['=====END=====']), 1);
  assert.equal(
    canonicalJson({a: 1, b: {z: 0, y: 2}}),
    canonicalJson({b: {y: 2, z: 0}, a: 1}),
  );
  const rule = {
    id: 'limit',
    jurisdiction: 'US',
    effective: {from: '2026-01-01'},
  };
  assert.notEqual(
    inventoryRuleIdentity({...rule, program: 'TAX'}),
    inventoryRuleIdentity({...rule, program: 'BENEFIT'}),
  );
});

test('native sibling projection retains codes and never invents approval or execution', () => {
  const projected = projectCapturedRule({
    id: 'synthetic-tax-rule',
    jurisdictionCode: 'test-city',
    programCode: 'test_tax_program',
    ruleType: 'filing_test',
    effectiveDate: '2026-01-01',
    expirationDate: null,
    ownerProduct: 'synthetic-sibling',
    representation: 'z3',
    z3Logic: '(assert true)',
    ownerApprovalForReuse: true,
  });
  assert.equal(projected?.program, 'test_tax_program');
  assert.equal(projected?.jurisdiction, 'test-city');
  assert.equal(projected?.sourceDeclaredProduct, 'synthetic-sibling');
  assert.equal(projected?.status, 'not_recorded_in_source');
  assert.equal(projectCapturedRule({id: 'filename-only'}), null);
  assert.equal(
    projectCapturedRule({
      id: 'synthetic-undated',
      jurisdictionCode: 'test-city',
      programCode: 'other_program',
      ruleType: 'rule',
      effectiveDate: null,
      ownerProduct: 'synthetic-sibling',
      representation: 'z3',
    })?.effective.from,
    null,
    'Undated source records must not be silently dropped or assigned invented dates',
  );
});

test('hash and parse do not certify inspection; reviews expire on content change', async () => {
  const root = await mkdtemp(join(tmpdir(), 'qcp-inventory-'));
  try {
    await mkdir(join(root, 'settings/rules'), {recursive: true});
    await mkdir(join(root, 'research/rules-inventory'), {recursive: true});
    const text = '{"rules":[{"id":"synthetic"}]}';
    await writeFile(join(root, 'settings/rules/arbitrary.data'), text);
    const snapshots = new Map<string, unknown>();
    let source = (await collectInventorySources(root, snapshots)).find(
      s => s.locator === 'settings/rules/arbitrary.data',
    )!;
    assert.equal(source.inspection, 'discovered_unread');
    assert.equal(source.classification, 'unclassified');
    assert.equal(source.recordCount, 1);
    assert.equal(source.extraction, 'parsed');
    await writeFile(
      join(root, 'research/rules-inventory/reviews.json'),
      JSON.stringify({
        schemaVersion: 1,
        reviews: [
          {
            locator: source.locator,
            sha256: createHash('sha256').update(text).digest('hex'),
            inspection: 'classified_after_review',
            classification: 'synthetic_fixture',
            note: 'Full synthetic fixture reviewed; no policy approval implied.',
          },
        ],
      }),
    );
    source = (await collectInventorySources(root)).find(
      s => s.locator === source.locator,
    )!;
    assert.equal(source.reviewFreshness, 'current');
    assert.equal(source.inspection, 'classified_after_review');
    const id = source.id;
    await writeFile(join(root, source.locator), '{"rules":[]}');
    assert.deepEqual(
      snapshots.get(source.locator),
      {rules: [{id: 'synthetic'}]},
      'Later filesystem changes cannot alter the parsed snapshot used for source provenance',
    );
    source = (await collectInventorySources(root)).find(s => s.id === id)!;
    assert.equal(source.reviewFreshness, 'changed_since_review');
    assert.equal(source.inspection, 'discovered_unread');
    assert.equal(source.classification, 'unclassified');
    assert.equal(source.recordCount, 0);
    assert.equal(summarizeInstalledRecords([]).totalRecords, 0);
  } finally {
    await rm(root, {recursive: true, force: true});
  }
});
