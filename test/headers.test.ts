// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fails the test run if any source file lacks its top matter, declares the wrong @module, leaves a TODO, or has an Access line that no longer names the permissions its code checks.
 * @module headers.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none (reads source files only).
 * Access: none - pure computation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkHeaders, expectedModule } from '../scripts/check-headers.js';

test('every source file carries current top matter', () => {
  const problems = checkHeaders();
  assert.deepEqual(problems.map((p) => `${p.file}: ${p.message}`), [], 'fix the header, or run: npm run headers:fix -- <file>');
});
test('@module is the path below the source root, without extension', () => {
  assert.equal(expectedModule('src/domain/identity.ts'), 'domain/identity');
  assert.equal(expectedModule('web/src/pages/People.tsx'), 'pages/People');
  assert.equal(expectedModule('test/headers.test.ts'), 'headers.test');
  assert.equal(expectedModule('scripts/scan-secrets.ts'), 'scripts/scan-secrets');
});
