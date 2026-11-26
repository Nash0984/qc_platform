// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opens the staff app in a browser to check that an administrator can preview, save and restore the agency design, that a signed-out visitor sees the saved design, and that the default page does not load the other design's styles.
 * @module agency_design_system.browser
 * @remarks
 * Data handled: none - uses the demo administrator account and no real person's data.
 * Access: none - test; signs in as the demo administrator.
 */
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {test} from 'node:test';
import {chromium, type Locator} from 'playwright-core';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {attachApplication} from './browser_transport.js';
import {createTestActor} from './actor_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';

/** The parts of a page element the in-browser callbacks read; the test build has no DOM types. */
interface PageNode {
  scrollWidth: number;
  clientWidth: number;
  ownerDocument: {
    activeElement: unknown;
    defaultView: {
      getComputedStyle: (node: PageNode) => {
        getPropertyValue: (name: string) => string;
      };
    };
  };
}

const computedStyle = (locator: Locator, property: string) =>
  locator.evaluate(
    (node: PageNode, name: string) =>
      node.ownerDocument.defaultView
        .getComputedStyle(node)
        .getPropertyValue(name)
        .trim(),
    property,
  );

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
  await createCaseEligibilityScenario(e);
  const admin = await createTestActor(e, {
    name: 'Test agency administrator',
    roles: ['system_admin'],
  });
  const jar = await admin.signIn();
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
        (node: PageNode) =>
          node === node.ownerDocument.activeElement &&
          node.ownerDocument.defaultView
            .getComputedStyle(node)
            .getPropertyValue('outline-style') !== 'none',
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
    assert.notEqual(
      await computedStyle(
        page.locator('[data-testid="design-system-specimen"] h3'),
        'font-family',
      ),
      'Public Sans Web, Helvetica Neue, Helvetica, Roboto, Arial, sans-serif',
      'Preview changes the sample heading font.',
    );
    assert.equal(
      await page.evaluate(
        async () =>
          (
            (await (await fetch('/api/config/design-system')).json()) as {
              active: string;
            }
          ).active,
      ),
      'qc-standard',
      'Preview does not change the saved agency design.',
    );
    const manualLink = page.locator('nav.workspace-rail a[href="#/manual"]');
    if (!(await manualLink.isVisible()))
      await page.getByRole('button', {name: 'Policy and guidance'}).click();
    await manualLink.click();
    await page.getByRole('heading', {name: 'Living policy manual'}).waitFor();
    await page.locator('.pm-manual').waitFor();
    await page.locator('.pc-chat').waitFor();
    const previewScreen = await page.evaluate<{
      workspaceBackground: string;
      manualText: string;
      manualHeadingFont: string;
      chatText: string;
      activeDesign: string;
      previewNotice: boolean;
    }>(`(() => {
      const shell = document.querySelector('.workspace-shell');
      const manual = document.querySelector('.pm-manual');
      const chat = document.querySelector('.pc-chat');
      const get = (element, property) =>
        getComputedStyle(element).getPropertyValue(property).trim();
      return {
        workspaceBackground: get(shell, 'background-color'),
        manualText: get(manual, 'color'),
        manualHeadingFont: get(manual.querySelector('h1'), 'font-family'),
        chatText: get(chat, 'color'),
        activeDesign: document.documentElement.dataset.designSystem,
        previewNotice: !!document.querySelector(
          '[data-testid="design-system-preview-notice"]',
        ),
      };
    })()`);
    assert.equal(previewScreen.activeDesign, 'harbor');
    assert.equal(previewScreen.previewNotice, true);
    assert.equal(previewScreen.workspaceBackground, 'rgb(230, 238, 233)');
    assert.equal(previewScreen.manualText, 'rgb(25, 56, 58)');
    assert.match(previewScreen.manualHeadingFont, /Georgia/);
    assert.equal(previewScreen.chatText, 'rgb(25, 56, 58)');
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({width, height: 820});
      assert.equal(
        await page.evaluate<boolean>(
          'document.documentElement.scrollWidth <= innerWidth',
        ),
        true,
        `The live manual and chat preview fits at ${width}px`,
      );
    }
    await page.setViewportSize({width: 1280, height: 820});
    if (process.env.QCP_DESIGN_SYSTEM_SCREENSHOTS)
      await page.screenshot({
        path: '/tmp/qc-platform-harbor-manual.png',
        fullPage: true,
      });
    await page.getByRole('button', {name: 'End preview'}).click();
    await page.locator('html[data-design-system="qc-standard"]').waitFor();
    assert.equal(
      await page
        .locator('[data-testid="design-system-preview-notice"]')
        .count(),
      0,
      'Ending the preview restores the saved package and removes the notice.',
    );
    await signedOut.goto(`${BASE_URL}/benefits-glossary`);
    await signedOut
      .getByRole('heading', {name: 'Public benefits glossary'})
      .waitFor();
    await signedOut.locator('html[data-design-system="qc-standard"]').waitFor();

    await page.goto(`${BASE_URL}/#/configuration`);
    await design.waitFor();
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({width, height: 820});
      await design.scrollIntoViewIfNeeded();
      assert.equal(
        await page
          .locator('html')
          .evaluate((node: PageNode) => node.scrollWidth <= node.clientWidth),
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
    await page.goto(`${BASE_URL}/#/manual`);
    await page.getByRole('heading', {name: 'Living policy manual'}).waitFor();
    const savedManual = await page.evaluate<{
      activeDesign: string;
      workspaceBackground: string;
      chatText: string;
      previewNotice: boolean;
    }>(`(() => ({
      activeDesign: document.documentElement.dataset.designSystem,
      workspaceBackground: getComputedStyle(
        document.querySelector('.workspace-shell'),
      ).backgroundColor,
      chatText: getComputedStyle(document.querySelector('.pc-chat')).color,
      previewNotice: !!document.querySelector(
        '[data-testid="design-system-preview-notice"]',
      ),
    }))()`);
    assert.equal(savedManual.activeDesign, 'harbor');
    assert.equal(savedManual.workspaceBackground, 'rgb(230, 238, 233)');
    assert.equal(savedManual.chatText, 'rgb(25, 56, 58)');
    assert.equal(savedManual.previewNotice, false);
    if (process.env.QCP_DESIGN_SYSTEM_SCREENSHOTS)
      await page.screenshot({
        path: '/tmp/qc-platform-harbor-manual-saved.png',
        fullPage: true,
      });
    await signedOut.reload();
    await signedOut.locator('html[data-design-system="harbor"]').waitFor();
    const masthead = signedOut.locator('.glossary-entry__topbar');
    await masthead.waitFor();
    assert.equal(
      await computedStyle(masthead, 'background-color'),
      'rgb(36, 79, 113)',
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
      await computedStyle(
        signedOut.locator('.auth-frame__rail'),
        'background-color',
      ),
      'rgb(36, 79, 113)',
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

    await page.goto(`${BASE_URL}/#/configuration`);
    await design.waitFor();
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
