// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies registry and workbook Z3 versions merge without losing sources.
 * @module jawnarch_all_z3.test
 * @remarks
 * Data handled: captured public policy source records. No database writes.
 * Access: test-only source readers; no application sessions or hosted data.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  jawnarchAllZ3Axiom,
  jawnarchAllZ3Axioms,
} from '../server/rules/jawnarch_all_z3.js';

test('registry and workbook source versions share the governed proposal path', () => {
  const capture = jawnarchAllZ3Axioms();
  assert.equal(capture.registryRuleVersions, 584);
  assert.equal(capture.workbookRuleVersions, 565);
  assert.equal(capture.linkedVersionGroups, 107);
  assert.equal(capture.rules.length, 1042);
  assert.equal(
    capture.rules.filter(rule => rule.proposal.available).length,
    430,
  );
  assert.equal(
    capture.rules.filter(rule => !rule.proposal.available).length,
    612,
  );
  assert.equal(capture.branchCount, 47);
  assert.equal(capture.revisionCount, 46);
});

test('linked versions retain both original source payloads and occurrences', () => {
  const capture = jawnarchAllZ3Axioms();
  const linked = capture.rules.find(
    rule => rule.sourceFamily === 'registry_and_workbook_z3',
  );
  assert.ok(linked);
  assert.equal(linked.sourceRecordCopies?.length, 1);
  assert.equal(linked.sourceRecordCopies?.[0]?.family, 'workbook_z3');
  assert.ok(linked.sourceOccurrences?.some(item => item.sourceKey));
  assert.ok(
    linked.sourceOccurrences?.some(item =>
      item.sourcePath.includes('workbook'),
    ),
  );
  assert.ok(linked.sourceRecordJson);
  assert.ok(linked.sourceRecordCopies?.[0]?.payloadJson);
  assert.equal(jawnarchAllZ3Axiom(linked.captureId), linked);
});
