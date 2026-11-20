// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the signed-in corrective action screen can reconcile and confirm a SNAP underpayment.
 * @module snap_payment_correction.browser
 * @remarks Data handled: generated test-case data, sessions and payment references only.
 * Access: actual policy staff and director fixture sign-ins with step-up where required.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {apiEnv, agencyDay, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {clearedSnapPaymentCase, reviewNo} from './snap_payment_case_fixture.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';

test(
  'staff can confirm a SNAP payment from the corrective action screen',
  {timeout: 90_000},
  async () => {
    const env = await apiEnv();
    const {caseId, author, dir, okay, release} =
      await clearedSnapPaymentCase(env);
    await release();
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      const context = await browser.newContext({
        viewport: {width: 390, height: 844},
      });
      await attachApplication(context, env.app);
      const cut = author.cookie!.indexOf('=');
      await context.addCookies([
        {
          name: author.cookie!.slice(0, cut),
          value: author.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(`${BASE_URL}/#/corrective-actions`);
      const title = 'Reconcile the SNAP test-fixture payment';
      await page.getByLabel('Title', {exact: true}).fill(title);
      await page
        .getByRole('checkbox', {name: 'Verify a SNAP underpayment correction'})
        .check();
      await page.getByLabel('Review number', {exact: false}).fill(reviewNo);
      await page
        .getByLabel('Owner', {exact: false})
        .fill('Test-fixture plan owner');
      await page.getByLabel('Due date', {exact: false}).fill(agencyDay(5));
      const created = page.waitForResponse(
        r =>
          new URL(r.url()).pathname === '/api/corrective-actions' &&
          r.request().method() === 'POST',
      );
      await page.getByRole('button', {name: 'Add plan'}).click();
      const createResponse = await created;
      assert.equal(createResponse.status(), 200, await createResponse.text());
      const {id} = (await createResponse.json()) as {id: string};
      const move = `/api/corrective-actions/${id}/move`;
      await okay(author, 'POST', move, {to: 'submitted'});
      await okay(dir, 'POST', move, {to: 'approved'});
      await okay(author, 'POST', move, {to: 'in_progress'});

      await page.reload();
      const row = page.getByRole('row').filter({hasText: title});
      assert.equal(
        await row
          .getByRole('link', {name: `Review ${reviewNo}`})
          .getAttribute('href'),
        `#/case/${caseId}`,
      );
      await row.getByRole('button', {name: /Verify payment/}).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText('Original agency authorization: $198').waitFor();
      await dialog.getByText('Expected QC amount: $298').waitFor();
      await dialog.getByText(/FNS-380-1.*Item 10/).waitFor();
      await dialog.getByLabel('Original payment ($)').fill('198.00');
      const supplemental = dialog.getByLabel('Supplemental payment ($)');
      await supplemental.fill('99.99');
      await dialog
        .getByLabel('Agency payment record reference')
        .fill('FIX-ISSUANCE-9990');
      const confirm = dialog.getByRole('button', {
        name: 'Confirm payment and close',
      });
      await confirm.click();
      await dialog
        .getByRole('alert')
        .filter({hasText: 'do not add up'})
        .waitFor();
      await supplemental.fill('100.00');
      await confirm.click();
      await row
        .getByText('Payment correction confirmed', {exact: true})
        .waitFor();
      await page.reload();
      await row.getByRole('button', {name: /History/}).click();
      await dialog.getByText('Confirmed total: $298').waitFor();
      await dialog
        .getByText('Agency payment record: FIX-ISSUANCE-9990')
        .waitFor();
      await dialog.getByText(/from in progress/).waitFor();
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  },
);
