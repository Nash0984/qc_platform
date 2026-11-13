// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks deterministic source-population classification and non-executing syntax inspection.
 * @module rules.compressed_reconciliation.test
 * @remarks
 * Data handled: synthetic paths, rule fragments and search events only.
 * Access: no networks, databases, credentials or source-code execution.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import path from 'node:path';

const {classifyRow, inspectObject} = await import(
  pathToFileURL(path.resolve('tools/dev/reconcile_compressed_sources.mjs')).href
);

test('file observations are not counted as rules and extra policy fields are not discarded', () => {
  assert.equal(classifyRow({path: 'rules.json', kind: 'file', bytes: 42}), 'path_metadata');
  assert.equal(classifyRow({path: 'rules.json', kind: 'file', bytes: 42, logic: 'income < limit'}), 'other_record');
  assert.equal(classifyRow({path: 'rules.json', kind: 'file', bytes: -1}), 'other_record');
});

test('search-log events and wrapped rule-table records remain separate populations', () => {
  assert.equal(classifyRow({type: 'match', data: {lines: {text: 'policy excerpt'}}}), 'search_log_event');
  assert.equal(classifyRow({source: {table: 'rules'}, record: {rule_key: 'synthetic', record: {logic: 'x'}}}), 'stored_rule_row');
  assert.equal(classifyRow({record: {rule_key: 'synthetic', record: {logic: 'x'}}}), 'other_record');
});

test('syntax inspection extracts actual object properties and literal values without running expressions', () => {
  const parsed = inspectObject(`{
    jurisdictionCode: 'US',
    programCode: 'SYNTHETIC',
    z3Logic: '(assert true)',
    dangerous: (() => { throw new Error('must never execute'); })()
  }`);
  assert.equal(parsed.state, 'parsed_without_execution');
  assert.deepEqual(parsed.fields, ['jurisdictionCode', 'programCode', 'z3Logic', 'dangerous']);
  assert.equal(parsed.literals.z3Logic, '(assert true)');
  assert.equal('dangerous' in parsed.literals, false);
});

test('invalid and non-object source fragments are recorded rather than promoted to rules', () => {
  assert.equal(inspectObject('{ z3Logic: ').state, 'syntax_unresolved');
  assert.equal(inspectObject('someFunction()').state, 'not_an_object_literal');
});

test('comments and quoted property-like text do not become code fields', () => {
  const parsed = inspectObject(`{ note: 'z3Logic: fake', /* statutoryCitation: fake */ actual: 3 }`);
  assert.deepEqual(parsed.fields, ['note', 'actual']);
  assert.equal(parsed.fields.includes('z3Logic'), false);
});
