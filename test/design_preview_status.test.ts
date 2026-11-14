// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Prevents sandbox references from claiming to be the running application.
 * @module design_preview_status.test
 * @remarks
 * Data handled: static preview labels and component locators only.
 * Access: no network, database or account access.
 */
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {test} from 'node:test';
import {previewStatus} from '../artifacts/mockup-sandbox/src/preview-status.js';

test('known mockups are classified and point to an existing application implementation', () => {
  for (const [path, status] of [
    ['policy-manual/Current', 'historical'],
    ['policy-manual/Modern', 'design-reference'],
  ] as const) {
    const preview = previewStatus(path);
    assert.equal(preview.status, status);
    assert.ok(preview.applicationPath);
    assert.ok(existsSync(preview.applicationPath));
    assert.ok(
      existsSync(`artifacts/mockup-sandbox/src/components/mockups/${path}.tsx`),
    );
  }
  const app = readFileSync('portal/app.tsx', 'utf8');
  assert.match(app, /import Manual from '@\/pages\/manual'/);
  assert.match(app, /chat: Manual/);
  assert.match(app, /manual: Manual/);
  assert.doesNotMatch(app, /mockup-sandbox/);
});

test('unknown and inherited names cannot accidentally claim application status', () => {
  for (const path of ['new/Mockup', '__proto__', 'constructor']) {
    const preview = previewStatus(path);
    assert.equal(preview.status, 'unreviewed');
    assert.equal(preview.applicationPath, undefined);
  }
  const first = previewStatus('policy-manual/Current');
  first.status = 'design-reference';
  assert.equal(previewStatus('policy-manual/Current').status, 'historical');
});
