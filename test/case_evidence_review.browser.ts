// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises manual and scan-assisted evidence on the signed-in case screen.
 * @module case_evidence_review.browser
 * @remarks
 * Data handled: fabricated wage records and cookies created by isolated test sign-ins.
 * Access: authenticated case review with isolated staff accounts.
 */
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {attachApplication} from './browser_transport.js';
import {
  caseEvidenceFixture,
  payImage,
  proposeWageRule,
  type CaseReply,
  type EvidenceSheet,
} from './case_evidence_fixture.js';
import {apiEnv, BASE_URL, WEB_ROOT, type Jar} from './support.js';

test(
  'staff verify manual and extracted wage evidence on the case screen',
  {timeout: 100_000},
  async t => {
    const e = await apiEnv();
    t.after(async () => {
      await e.app.close();
      await e.db.close();
    });
    const {caseId, path, okay, reviewer, supervisor} =
      await caseEvidenceFixture(e);
    const approval = await proposeWageRule(e);
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    t.after(() => browser.close());
    const errors: string[] = [];
    async function staff(jar: Jar) {
      const ctx = await browser.newContext({
        viewport: {width: 390, height: 844},
      });
      await attachApplication(ctx, e.app);
      const cut = jar.cookie!.indexOf('=');
      await ctx.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const p = await ctx.newPage();
      p.on('pageerror', error => errors.push(error.message));
      await p.goto(`${BASE_URL}/#/case/${caseId}?tab=docs`);
      return p;
    }
    const verifier = await staff(supervisor);
    const worker = await staff(reviewer);
    await worker
      .getByText(/Unresolved: no supported, approved evidence requirement/)
      .waitFor();
    await approval();
    await worker.reload();
    await verifier.reload();
    const standard = verifier.getByRole('heading', {
      name: 'Verify reported wages and salaries',
    });
    await standard.waitFor();
    await verifier
      .getByText(/FNA Handbook 310.*1021\.1.*Effective 2026-10-01/)
      .waitFor();
    const choose = async (label: string, value: string) => {
      const select = verifier.getByRole('combobox', {name: label});
      await select.focus();
      await select.selectOption({label: value});
    };
    await choose('Evidence source', 'Employer verification');
    await verifier
      .getByLabel('Employer verification reference')
      .fill('Test payroll record 101');
    await verifier.getByLabel('Employer evidence date').fill('2026-10-19');
    await verifier
      .getByLabel('Confirmed monthly gross earned income ($)')
      .fill('660');
    await verifier
      .getByLabel('Reason for the evidence decision')
      .fill('Verified amount and frequency from the employer payroll record.');
    await verifier
      .getByRole('button', {name: 'Record evidence decision'})
      .click();
    await verifier
      .getByText('Decision recorded. The case calculation has not changed.')
      .waitFor();
    await worker.reload();
    await worker
      .getByRole('button', {name: 'Review change to calculation'})
      .click();
    await worker.getByText(/Replace the current QC wage figure/).waitFor();
    await worker.getByRole('button', {name: 'Apply confirmed figure'}).click();
    await worker.getByText(/Confirmed figure applied/).waitFor();
    assert.equal(
      (await okay<CaseReply>(reviewer, 'GET', `/api/cases/${caseId}`)).variance
        ?.b.L[1],
      66000,
    );

    const png = await payImage();
    await worker
      .getByRole('combobox', {name: 'Kind of document'})
      .selectOption('PAYSTUB');
    await worker.getByLabel('Title', {exact: true}).fill('Case pay image');
    await worker.getByLabel('File', {exact: true}).setInputFiles({
      name: 'case-pay.png',
      mimeType: 'image/png',
      buffer: png,
    });
    await worker
      .getByRole('button', {name: 'Upload the document', exact: true})
      .click();
    await worker.getByText('Document added', {exact: true}).waitFor();
    await verifier.reload();
    await standard.waitFor();
    await choose('Document reviewed', 'Case pay image (version 1)');
    await verifier.getByRole('button', {name: 'View original page 1'}).click();
    const image = verifier.getByRole('img', {
      name: 'Original page 1, version 1 of Case pay image',
    });
    await image.waitFor();
    await verifier.waitForFunction(
      'document.querySelector(\'img[alt^="Original page 1"]\')?.naturalWidth > 0',
    );
    await verifier.getByRole('button', {name: 'Suggest payment facts'}).click();
    await verifier
      .getByText(/Unconfirmed suggestion from page 1, version 1/)
      .waitFor();
    assert.equal(
      await verifier.getByLabel('Reviewed gross payment ($)').inputValue(),
      '240.00',
    );
    assert.equal(
      await verifier
        .getByLabel('Confirmed monthly gross earned income ($)')
        .inputValue(),
      '',
    );
    await verifier.getByLabel('Reviewed gross payment ($)').fill('242.00');
    await verifier.getByLabel('Reviewed pay date').fill('2026-10-17');
    await verifier
      .getByLabel('Confirmed monthly gross earned income ($)')
      .fill('720.00');
    await verifier
      .getByLabel('Reason for the evidence decision')
      .fill(
        'Reviewed the original and corrected the payment; verified the entire month against payroll totals.',
      );
    await verifier
      .getByRole('button', {name: 'Record evidence decision'})
      .click();
    await verifier
      .getByText('Decision recorded. The case calculation has not changed.')
      .waitFor();
    await worker.reload();
    await worker
      .getByRole('button', {name: 'Review change to calculation'})
      .click();
    await worker.getByRole('button', {name: 'Apply confirmed figure'}).click();
    await worker.getByText(/Confirmed figure applied/).waitFor();
    await worker
      .getByText(/Evidence decisions and calculation history/)
      .click();
    await worker.getByText(/Reviewed payment: \$242.*2026-10-17/).waitFor();
    await worker
      .getByText(/Calculation saved at case version/)
      .first()
      .click();
    await worker
      .getByText(/QC calculation: gross earned income \$720/)
      .waitFor();
    const review = await okay<EvidenceSheet>(reviewer, 'GET', path);
    const recorded = review.reviews[0];
    assert.equal(recorded.source.kind, 'document');
    assert.equal(recorded.source.extraction?.suggestion.paidOn, '2026-10-16');
    assert.equal(recorded.fact?.payment?.paidOn, '2026-10-17');
    for (const width of [390, 768, 1280]) {
      await worker.setViewportSize({width, height: 900});
      const overflow =
        await worker.evaluate<string>(`JSON.stringify([...document.querySelectorAll('main *')]
        .filter(el => { const box = el.getBoundingClientRect(); return box.width && box.right > innerWidth + 1 && !el.closest('.overflow-x-auto'); })
        .slice(0, 12).map(el => ({tag: el.tagName, class: el.getAttribute('class'), width: el.getBoundingClientRect().width})))`);
      assert.equal(
        await worker.evaluate(
          'document.documentElement.scrollWidth <= innerWidth + 1',
        ),
        true,
        `case sheet overflows at ${width}px: ${overflow}`,
      );
    }
    await okay(reviewer, 'POST', `/api/cases/${caseId}/documents`, {
      documentId: recorded.source.documentId,
      mediaType: 'image/png',
      fileName: 'replacement.png',
      contentBase64: png.toString('base64'),
    });
    await worker.reload();
    await worker.getByText(/Re-verification required: the evidence/).waitFor();
    await worker.goto(`${BASE_URL}/#/case/${caseId}?tab=comp`);
    await worker
      .getByRole('heading', {name: 'Computation needs re-verification'})
      .waitFor();
    assert.deepEqual(errors, []);
  },
);
