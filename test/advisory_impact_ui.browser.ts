// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the agency impact screen through a real local sign-in, keyboard navigation, and narrow, tablet, and desktop layouts.
 * @module advisory_impact_ui.browser
 * @remarks Data handled: no study or agency records; the screen is checked with an isolated test account.
 * Access: uses the product's local sign-in flow and server-created session.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {attachApplication} from './browser_transport.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {installRuleFixture} from './rule_fixture.js';
import {readRuleFiles} from '../server/rules/store.js';
import {cpSync} from 'node:fs';

test('impact screen is accessible through a signed-in session and fits common screen widths', async () => {
  const e = await apiEnv(c => {
    c.softwareOwnership.soloApproval = true;
    c.softwareOwnership.localSignIn = true;
    c.roles.system_admin.permissions = [
      ...new Set([
        ...c.roles.system_admin.permissions,
        'second_look:configure',
        'second_look:read',
      ]),
    ];
  });
  await installRuleFixture(
    e,
    readRuleFiles().map(({rule}) => rule),
  );
  const admin = await createTestActor(e, {
    name: 'Impact screen director',
    roles: ['system_admin'],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, admin.email);
  const session = await admin.signIn();
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const split = session.cookie!.indexOf('=');
    await context.addCookies([
      {
        name: session.cookie!.slice(0, split),
        value: session.cookie!.slice(split + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ]);
    const page = await context.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(`${BASE_URL}/#/second-look`);
    const impactTab = page.getByRole('tab', {name: 'Impact evaluation'});
    await impactTab.waitFor({timeout: 10_000}).catch(async (error: unknown) => {
      const auth = await page.evaluate(async () => {
        const response = await fetch('/api/auth/me');
        return {status: response.status, body: await response.text()};
      });
      throw new Error(
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error),
          auth,
          body: await page.locator('body').innerText(),
          pageErrors,
        }),
      );
    });
    await impactTab.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading', {name: 'Advisory impact'}).waitFor();
    assert.equal(
      await page
        .getByRole('button', {name: 'Save preregistered protocol'})
        .isDisabled(),
      true,
      'incomplete study plans cannot be saved',
    );
    await page.getByLabel('Random assignment unit (required)').focus();
    assert.equal(
      await page.evaluate<string>('document.activeElement?.id'),
      'impact-unit',
      'form controls can receive keyboard focus',
    );
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({width, height: 900});
      assert.ok(
        await page.evaluate<boolean>(
          'document.documentElement.scrollWidth <= innerWidth + 1',
        ),
        `impact screen should fit ${width}px without horizontal scrolling`,
      );
    }
    assert.deepEqual(pageErrors, []);
    await context.close();
  } finally {
    await browser.close();
  }
});
