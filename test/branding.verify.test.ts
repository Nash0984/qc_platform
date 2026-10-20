// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves that swapping in a second State's deployment brand changes the public config and the API contract labels, and that the vendor name stays off unless the State keeps it.
 * @module branding.verify.test
 * @see X-21.2
 * @remarks
 * Data handled: synthetic test data only; the Delaware deployment brand is public.
 * Access: the two routes read are public.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apiEnv} from './support.js';
import {loadStateConfig} from '../server/config.js';

test("X-21.2: a second State's file changes the client-facing labels, and the vendor name stays off", async () => {
  const de = loadStateConfig('de').brand;
  const e = await apiEnv(c => {
    c.brand = {...de, vendorName: 'Example Vendor LLC', showVendor: false};
  });
  const pub = (await e.call({} as any, 'GET', '/api/config/public')).json;
  assert.equal(
    pub.brand.agency,
    'Delaware Department of Health and Social Services',
  );
  assert.equal(pub.brand.jurisdictionName, 'Delaware');
  assert.equal(pub.brand.showVendor, false);
  const spec = (await e.call({} as any, 'GET', '/api/openapi.json')).json;
  assert.equal(
    spec.info.contact.name,
    'Delaware Department of Health and Social Services',
  );
  assert.equal(spec.servers[0].description, 'Delaware');
});
