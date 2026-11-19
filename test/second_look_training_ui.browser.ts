// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the authorized model-training tab at desktop, tablet, and phone widths with the normal sign-in flow.
 * @module second_look_training_ui.browser
 * @remarks
 * Data handled: synthetic demo account and cases only.
 * Access: signs in as the seeded QC Director; no auth bypass or real records.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, writeFileSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';

test('QC Director training tab is reachable and responsive', async t => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  const out = 'generated-artifacts/reports/verification';
  mkdirSync(out, {recursive: true});
  const e = await apiEnv();
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const pageErrors: string[] = [];
  try {
    const jar = await e.signin('director@demo.example');
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = jar.cookie!.indexOf('=');
    await context.addCookies([
      {
        name: jar.cookie!.slice(0, cut),
        value: jar.cookie!.slice(cut + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const page = await context.newPage();
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(BASE_URL + '/#/second-look');
    const trainingTab = page.getByRole('tab', {name: 'Model training'});
    await trainingTab.waitFor({timeout: 30_000});
    for (const [label, width, height] of [
      ['phone', 390, 844],
      ['tablet', 768, 1024],
      ['desktop', 1280, 900],
    ] as const) {
      await t.test(label, async () => {
        await page.setViewportSize({width, height});
        await trainingTab.focus();
        await page.keyboard.press('Enter');
        await page
          .getByText(
            /Training uses only this agency’s eligible, closed random SNAP QC reviews/,
          )
          .waitFor({timeout: 30_000});
        await page.getByRole('button', {name: 'Request training'}).waitFor();
        const noOverflow = await page.evaluate<boolean>(
          'document.documentElement.scrollWidth <= innerWidth + 1',
        );
        assert.ok(noOverflow, 'no horizontal page overflow');
        await page.screenshot({
          path: `${out}/training-${label}.png`,
          fullPage: true,
        });
      });
    }
    assert.deepEqual(pageErrors, []);
    writeFileSync(
      `${out}/training-browser.json`,
      JSON.stringify({data: 'synthetic demo account', pageErrors}, null, 2),
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
