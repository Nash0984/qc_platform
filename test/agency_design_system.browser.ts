// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {attachApplication} from './browser_transport.js';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';

test('the agency design can be previewed, saved, used while signed out, and restored', async () => {
  for (const key of [
    'DATABASE_URL',
    'DATABASE_URL_DIRECT',
    'TEST_DATABASE_URL',
    'TEST_DATABASE_URL_DIRECT',
  ])
    assert.equal(
      process.env[key],
      undefined,
      'Browser checks require isolated storage.',
    );
  const e = await apiEnv();
  const jar = await e.signin('admin@demo.example');
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext({
      viewport: {width: 1280, height: 820},
    });
    await attachApplication(context, e.app);
    const split = jar.cookie!.indexOf('=');
    await context.addCookies([
      {
        name: jar.cookie!.slice(0, split),
        value: jar.cookie!.slice(split + 1),
        url: BASE_URL,
      },
    ]);
    const visitor = await browser.newContext();
    await attachApplication(visitor, e.app);
    const signedOut = await visitor.newPage();
    const page = await context.newPage();
    const fetchedDesignPackages = new Set<string>();
    page.on('request', request => {
      if (/\/assets\/harbor-[^/]+\.css$/.test(request.url()))
        fetchedDesignPackages.add(request.url());
    });
    await page.goto(`${BASE_URL}/#/configuration`);
    const design = page.getByLabel('Agency design system');
    await design.waitFor();
    assert.equal(await design.inputValue(), 'qc-standard');
    assert.equal(
      fetchedDesignPackages.size,
      0,
      'The default page does not load Harbor.',
    );
    await design.focus();
    assert.equal(
      await design.evaluate(
        node =>
          node === node.ownerDocument.activeElement &&
          node.ownerDocument.defaultView!.getComputedStyle(node)
            .outlineStyle !== 'none',
      ),
      true,
    );
    await design.selectOption('harbor');
    await page.locator('html[data-design-system="harbor"]').waitFor();
    assert.equal(
      fetchedDesignPackages.size,
      1,
      'Preview loads the selected package.',
    );
    assert.equal(
      await page
        .locator('html')
        .evaluate(node =>
          node.ownerDocument
            .defaultView!.getComputedStyle(node)
            .getPropertyValue('--primary')
            .trim(),
        ),
      '#075b5a',
    );
    await signedOut.goto(`${BASE_URL}/benefits-glossary`);
    await signedOut
      .getByRole('heading', {name: 'Public benefits glossary'})
      .waitFor();
    await signedOut.locator('html[data-design-system="qc-standard"]').waitFor();
    await page.getByRole('button', {name: 'Cancel preview'}).click();
    await page.locator('html[data-design-system="qc-standard"]').waitFor();

    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({width, height: 820});
      await design.scrollIntoViewIfNeeded();
      assert.equal(
        await page
          .locator('html')
          .evaluate(node => node.scrollWidth <= node.clientWidth),
        true,
        `No horizontal overflow at ${width}px`,
      );
    }
    await design.selectOption('harbor');
    await page.getByRole('button', {name: 'Save for this agency'}).click();
    await page.getByText('Design saved for this agency.').waitFor();
    await page.reload();
    await design.waitFor();
    assert.equal(await design.inputValue(), 'harbor');
    await signedOut.reload();
    await signedOut.locator('html[data-design-system="harbor"]').waitFor();
    const masthead = signedOut.locator('.glossary-entry__topbar');
    await masthead.waitFor();
    assert.equal(
      await masthead.evaluate(
        node =>
          node.ownerDocument.defaultView!.getComputedStyle(node)
            .backgroundColor,
      ),
      'rgb(23, 56, 59)',
    );
    for (const width of [390, 768, 1280]) {
      await signedOut.setViewportSize({width, height: 820});
      assert.equal(
        await signedOut.evaluate<boolean>(
          'document.documentElement.scrollWidth <= innerWidth',
        ),
        true,
        `The selected public design fits at ${width}px`,
      );
    }
    await signedOut.goto(BASE_URL);
    const signIn = signedOut.locator('.auth-frame');
    await signIn.waitFor();
    await signedOut.locator('html[data-design-system="harbor"]').waitFor();
    assert.equal(
      await signedOut
        .locator('.auth-frame__rail')
        .evaluate(
          node =>
            node.ownerDocument.defaultView!.getComputedStyle(node)
              .backgroundColor,
        ),
      'rgb(23, 56, 59)',
    );
    for (const width of [390, 768, 1280]) {
      await signedOut.setViewportSize({width, height: 820});
      assert.equal(
        await signedOut.evaluate<boolean>(
          'document.documentElement.scrollWidth <= innerWidth',
        ),
        true,
        `The selected sign-in design fits at ${width}px`,
      );
    }

    await design.selectOption('qc-standard');
    await page.getByRole('button', {name: 'Save for this agency'}).click();
    await page.getByText('Design saved for this agency.').waitFor();
    await signedOut.goto(BASE_URL);
    await signedOut.locator('html[data-design-system="qc-standard"]').waitFor();
    await signedOut.locator('.auth-frame').waitFor();
  } finally {
    await browser.close();
  }
});
