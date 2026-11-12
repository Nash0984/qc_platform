// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the signed-in rule coverage inventory in Chromium using an isolated synthetic account and database.
 * @module rules_coverage_ui.browser
 * @remarks
 * Data handled: fabricated rule records and the seeded synthetic demo account only; screenshots are ignored generated output.
 * Access: a normal test session; refuses external database configuration.
 */
import {cpSync, mkdirSync, writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';

test('rule coverage inventory is understandable, navigable, and responsive', async () => {
  assert.ok(
    [
      'DATABASE_URL',
      'DATABASE_URL_DIRECT',
      'TEST_DATABASE_URL',
      'TEST_DATABASE_URL_DIRECT',
    ].every(key => !process.env[key]),
    'Browser checks require isolated synthetic storage.',
  );

  const out = 'generated-artifacts/reports/verification';
  mkdirSync(out, {recursive: true});
  const e = await apiEnv();
  cpSync('public', WEB_ROOT, {recursive: true});
  const browser = await chromium.launch(pdfBrowserOptions());
  const errors: string[] = [];
  const results: object[] = [];
  try {
    const jar = await e.signin('director@demo.example');
    await e.app.listen({port: 3999, host: '127.0.0.1'});
    const context = await browser.newContext();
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
    page.on('pageerror', error => errors.push(error.message));

    for (const [label, width, height] of [
      ['phone', 390, 844],
      ['tablet', 768, 1024],
      ['desktop', 1280, 900],
    ] as const) {
      await page.setViewportSize({width, height});
      await page.goto(`${BASE_URL}/#/rules`);
      await page
        .getByRole('heading', {name: 'Rules and sources'})
        .waitFor({timeout: 30_000});
      const coverageTab = page.getByRole('tab', {name: 'Coverage and gaps'});
      await coverageTab.click();
      await page
        .getByText(
          'This is a rule-record inventory, not a completeness certification.',
        )
        .waitFor();
      await page
        .getByRole('heading', {name: 'Source inventory', exact: true})
        .waitFor();
      await page
        .getByRole('heading', {
          name: 'Captured rule-shaped records',
          exact: true,
        })
        .waitFor();
      const sourceSearch = page.getByLabel(
        'Search sources and external catalog',
      );
      await sourceSearch.fill('neon-catalog');
      await page
        .getByRole('heading', {
          name: 'research/rules-mining/neon-catalog.json',
          exact: true,
        })
        .waitFor();
      await sourceSearch.fill('synthetic-no-match-zz');
      await page
        .getByText('No sources match this search.', {exact: true})
        .waitFor();
      await sourceSearch.fill('');
      const downloaded = page.waitForEvent('download');
      await page
        .getByRole('button', {name: 'Download JSON', exact: true})
        .click();
      const download = await downloaded;
      assert.equal(download.suggestedFilename(), 'rules-inventory.json');
      assert.match(
        await page.locator('body').innerText(),
        /neither list is the complete U\.S\. program or jurisdiction universe/i,
      );
      assert.match(
        await page.locator('body').innerText(),
        /American Samoa \(AS\).*Northern Mariana Islands \(MP\).*Puerto Rico \(PR\)/s,
      );
      await page.getByLabel('Program').selectOption('SNAP');
      await page.getByLabel('As-of date').fill('2026-10-01');
      await page.getByRole('heading', {name: 'California'}).waitFor();
      await page.getByLabel('Find a jurisdiction').fill('Guam');
      await page.getByRole('heading', {name: 'Guam'}).waitFor();
      assert.equal(
        await page.getByRole('heading', {name: 'California'}).count(),
        0,
        'jurisdiction search filters the grid',
      );
      const noOverflow = await page.evaluate<boolean>(
        'document.documentElement.scrollWidth <= innerWidth + 1',
      );
      assert.ok(noOverflow, `${label} layout has no horizontal overflow`);
      await page.screenshot({
        path: `${out}/rule-coverage-${label}.png`,
        fullPage: true,
      });
      results.push({viewport: label, noOverflow, program: 'SNAP'});
    }

    await page.getByRole('tab', {name: /^Rules \(/}).focus();
    await page.keyboard.press('ArrowRight');
    assert.match(
      await page.locator(':focus').innerText(),
      /Coverage and gaps/,
      'keyboard arrow navigation reaches the new tab',
    );
    assert.deepEqual(errors, [], 'the browser reported no page errors');
    writeFileSync(
      `${out}/rule-coverage-browser.json`,
      JSON.stringify(
        {data: 'isolated synthetic fixtures', results, pageErrors: errors},
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
