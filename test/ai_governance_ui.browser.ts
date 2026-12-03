// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the signed-in AI governance workspace at desktop, tablet, and phone widths.
 * @module ai_governance_ui.browser
 * @remarks
 * Data handled: one test agency use case and a human assessment in a disposable database.
 * Access: uses the normal password sign-in and server-created session; refuses external test databases.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {chromium} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {attachApplication} from './browser_transport.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {installRuleFixture} from './rule_fixture.js';
import {readRuleFiles} from '../server/rules/store.js';

test('AI governance is usable and truthful across screen sizes', async () => {
  assert.equal(process.env.TEST_DATABASE_URL, undefined);
  assert.equal(process.env.TEST_DATABASE_URL_DIRECT, undefined);
  const e = await apiEnv();
  const requiredRuleIds = new Set([
    'qc.disposition_days',
    'snap.app.processing_days',
  ]);
  const rules = readRuleFiles()
    .filter(({rule}) => requiredRuleIds.has(rule.id))
    .map(({rule}) => rule);
  assert.deepEqual(
    [...requiredRuleIds].filter(id => !rules.some(rule => rule.id === id)),
    [],
  );
  await installRuleFixture(e, rules);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {recursive: true});
  const browser = await chromium.launch(pdfBrowserOptions());
  const errors: string[] = [];
  try {
    const director = await createTestActor(e, {
      name: 'AI governance browser reviewer',
      roles: ['qc_director'],
    });
    const jar = await director.signIn();
    const created = await e.call(jar, 'POST', '/api/ai-governance', {
      name: 'Policy response assistant',
      purpose: 'Help policy staff find approved source passages.',
      owner: 'Policy operations',
      systemName: 'Policy response workspace',
      modelName: 'Agency language model',
      provider: 'Agency provider',
      providerVersion: '2026.1',
      dataUseSummary: 'Receives policy questions and retrieves approved sources.',
      affectedGroups: ['Public-benefit participants'],
      intendedUsers: ['Agency policy staff'],
      lifecycleStatus: 'active',
      sourceReferences: [],
      evidenceLinks: [],
      nextReviewOn: null,
    });
    assert.equal(created.status, 200);
    const authInfo = await e.call(jar, 'GET', '/api/auth/me');
    assert.equal(authInfo.status, 200);
    assert.ok(
      authInfo.json.pages.some((item: {key: string}) => item.key === 'ai-governance'),
      'the authenticated agency role is granted the page',
    );
    if (authInfo.json.recheck?.due) {
      assert.equal(await e.stepUp(director.email, jar), 200);
    }

    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = jar.cookie!.indexOf('=');
    await context.addCookies([{
      name: jar.cookie!.slice(0, cut),
      value: jar.cookie!.slice(cut + 1),
      url: BASE_URL,
      httpOnly: true,
      sameSite: 'Lax',
    }]);
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));

    for (const [label, width, height] of [
      ['desktop', 1280, 900],
      ['tablet', 820, 900],
      ['phone', 390, 844],
    ] as const) {
      await page.setViewportSize({width, height});
      await page.goto(`${BASE_URL}/#/ai-governance`);
      try {
        await page.getByRole('heading', {name: 'AI governance', exact: true})
          .waitFor({timeout: 15_000});
      } catch {
        const body = await page.locator('body').innerText();
        throw new Error(`page did not load at ${label}: ${body.slice(0, 700)}; browser errors: ${errors.join('; ')}`);
      }
      const pageBody = await page.locator('body').innerText();
      assert.match(pageBody, /AI governance/, `page did not load at ${label}: ${pageBody.slice(0, 700)}; browser errors: ${errors.join('; ')}`);
      await page.getByRole('heading', {name: 'Policy response assistant'}).waitFor();
      await page.getByText('Undetermined', {exact: true}).first().waitFor();
      assert.match(await page.locator('body').innerText(), /does not determine legal applicability/i);
      await page.getByText('No open governance follow-ups.').waitFor();
      assert.equal(await page.locator('h1').count(), 1, 'one primary page heading');
      assert.ok(
        await page.evaluate<boolean>('document.documentElement.scrollWidth <= innerWidth + 1'),
        `${label} viewport has no horizontal overflow`,
      );
      await page.getByRole('button', {name: 'Record assessment'}).click();
      await page.getByRole('heading', {name: 'Human assessment'}).waitFor();
      await page.getByRole('button', {name: 'Record assessment version'}).click();
      await page.getByText('Assessment fields remain incomplete. This is not a pass/fail result.').waitFor();
      assert.match(await page.locator('body').innerText(), /NIST AI RMF 1\.0/);
      assert.match(await page.locator('body').innerText(), /OMB M-25-21/);
    }
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
  }
});
