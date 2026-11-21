// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the FNS-245 review form and negative upload choice through real application sessions.
 * @module fns245_transmittal_ui.browser
 * @remarks
 * Data handled: isolated synthetic cases only. The browser cannot reach external endpoints.
 * Access: application password/passkey sign-in, with separate reviewer and director accounts.
 */
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {BASE_URL, WEB_ROOT, apiEnv} from './support.js';
import {attachApplication} from './browser_transport.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {synthCase} from '../tools/demo/seed.js';
import {completeFns245} from './fns245_fixture.js';

test(
  'reviewer saves the current FNS-245 form and the director drafts a negative upload',
  {timeout: 120_000},
  async () => {
    const e = await apiEnv();
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      const supervisorEmail = 'supervisor@demo.example';
      const reviewerEmail = 'reviewer1@demo.example';
      const directorEmail = 'director@demo.example';
      const principal = (email: string) =>
        e.auth.principalOf(e.seeded.ids[email], 2, new Date());
      const [supervisor, reviewer] = await Promise.all([
        principal(supervisorEmail),
        principal(reviewerEmail),
      ]);
      const id = await e.svc.intake(
        await e.auth.principalOf(e.seeded.adapterId),
        {
          ...synthCase(64, 7, '2025-10'),
          type: 'Negative',
          caseNumber: 'SYN-B-01',
        },
      );
      await e.svc.assign(supervisor, id, reviewer.id);
      let row = await e.svc.get(reviewer, id);
      await e.svc.advance(reviewer, id, row.summary.version);
      row = await e.svc.get(reviewer, id);
      await e.svc.update(
        reviewer,
        id,
        {
          tasks: row.data.tasks.map(t => ({...t, st: 'Done' as const})),
        },
        row.summary.version,
      );
      row = await e.svc.get(reviewer, id);
      await e.svc.advance(reviewer, id, row.summary.version);
      row = await e.svc.get(reviewer, id);
      await e.svc.update(
        reviewer,
        id,
        {disposition: '1', fns245: completeFns245},
        row.summary.version,
      );

      async function page(email: string) {
        const jar = await e.signin(email);
        assert.ok(jar.cookie);
        const context = await browser.newContext();
        await attachApplication(context, e.app);
        const i = jar.cookie.indexOf('=');
        await context.addCookies([
          {
            name: jar.cookie.slice(0, i),
            value: jar.cookie.slice(i + 1),
            url: BASE_URL,
          },
        ]);
        return context.newPage();
      }

      const review = await page(reviewerEmail);
      await review.goto(`${BASE_URL}/#/case/${id}?tab=comp`);
      const description = review.getByLabel(
        'V. Explanation of review findings',
      );
      for (const width of [390, 768, 1280]) {
        await review.setViewportSize({width, height: 900});
        await description.waitFor();
        assert.ok((await description.boundingBox())!.width <= width);
      }
      const explanation =
        'Synthetic browser example: the revised explanation supports the finding.';
      await description.fill(explanation);
      const save = review.getByRole('button', {name: 'Save FNS-245 answers'});
      await save.focus();
      await review.keyboard.press('Enter');
      await review.getByText('FNS-245 answers saved.', {exact: true}).waitFor();
      await review.reload();
      await description.waitFor();
      assert.equal(await description.inputValue(), explanation);
      row = await e.svc.get(reviewer, id);
      assert.equal(row.data.fns245?.narrative, explanation);
      await e.svc.advance(reviewer, id, row.summary.version);
      row = await e.svc.get(reviewer, id);
      await e.svc.update(
        reviewer,
        id,
        {
          narrE: explanation,
          narrF: explanation,
          docs: row.data.docs.map(d => ({...d, st: 'Requested' as const})),
        },
        row.summary.version,
      );
      row = await e.svc.get(reviewer, id);
      await e.svc.advance(reviewer, id, row.summary.version);
      const sup = await page(supervisorEmail);
      await sup.goto(`${BASE_URL}/#/case/${id}?tab=comp`);
      await sup.getByText(explanation, {exact: true}).first().waitFor();
      assert.equal(
        await sup.getByRole('button', {name: 'Save FNS-245 answers'}).count(),
        0,
      );
      await e.svc.clearance(supervisor, id, {decision: 'cleared'});

      const director = await page(directorEmail);
      await director.goto(`${BASE_URL}/#/transmittal`);
      await director
        .getByLabel('Fiscal year', {exact: true})
        .selectOption('2026');
      await director
        .getByLabel('Case type', {exact: true})
        .selectOption('Negative');
      await director
        .getByRole('button', {name: 'Make an upload file from cleared cases'})
        .click();
      await director
        .getByText('1 review · FY2026 · Negative', {exact: true})
        .waitFor();
      await director
        .getByRole('button', {name: 'View file', exact: true})
        .click();
      const dialog = director.getByRole('dialog');
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /\$Negative/);
      assert.match(
        await dialog.innerText(),
        /\{245\.V\}Synthetic browser example/,
      );
    } finally {
      await browser.close();
      await e.app.close();
    }
  },
);
