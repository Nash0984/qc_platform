// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Drives case verification, advisory chat, and supervisory replay in Chromium with real staff sign-ins.
 * @module case_eligibility_replay.browser
 * @remarks
 * Data handled: fabricated case facts in a disposable test database.
 * Access: application-created sessions for the reviewer and supervisor.
 */
import assert from 'node:assert/strict';
import {cpSync} from 'node:fs';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {DEMO_PASSWORD} from '../tools/demo/seed.js';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {attachApplication} from './browser_transport.js';
import {installEligibilityExample} from './case_eligibility_fixture.js';
import {workCase} from './case_work_fixture.js';

test('the reviewer can verify and replay the chat calculation, then the supervisor can link it when clearing the case', async () => {
  assert.ok(
    [
      'DATABASE_URL',
      'DATABASE_URL_DIRECT',
      'TEST_DATABASE_URL',
      'TEST_DATABASE_URL_DIRECT',
    ].every(key => !process.env[key]),
    'Browser checks require a disposable local database.',
  );
  const e = await apiEnv();
  const id = e.seeded.caseIds[0];
  await installEligibilityExample(e.db, [{id}]);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const pageErrors: string[] = [];
  const reviewer = 'reviewer1@demo.example';
  try {
    const login = async (email: string) => {
      const context = await browser.newContext({
        viewport: {width: 1280, height: 900},
      });
      await attachApplication(context, e.app);
      const page = await context.newPage();
      page.on('pageerror', error => pageErrors.push(error.message));
      const cdp = await context.newCDPSession(page);
      await cdp.send('WebAuthn.enable');
      await cdp.send('WebAuthn.addVirtualAuthenticator', {
        options: {
          protocol: 'ctap2',
          transport: 'internal',
          hasResidentKey: true,
          hasUserVerification: true,
          isUserVerified: true,
          automaticPresenceSimulation: true,
        },
      });
      await page.goto(BASE_URL);
      await page.getByLabel('Email', {exact: true}).fill(email);
      await page.getByLabel('Password', {exact: true}).fill(DEMO_PASSWORD);
      await page.getByRole('button', {name: 'Sign in', exact: true}).click();
      await page
        .getByRole('button', {
          name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
        })
        .click();
      await page.waitForFunction(async () => {
        const response = await fetch('/api/auth/me');
        const session = (await response.json()) as {stage?: string};
        return response.ok && session.stage === 'full';
      });
      return page;
    };
    const page = await login(reviewer);
    await page.goto(`${BASE_URL}/#/case/${id}`);
    await page
      .getByText('Verify the current case inputs', {exact: true})
      .click();
    await page
      .getByLabel('Evidence reference')
      .fill('Reviewed the October case evidence.');
    await page.getByRole('button', {name: 'I verified these inputs'}).click();
    await page.getByText('Verification recorded.', {exact: true}).waitFor();
    await page.getByRole('link', {name: 'Open case chat to calculate'}).click();
    const calculate = page.getByRole('button', {
      name: 'Calculate SNAP eligibility',
    });
    assert.ok(
      await calculate.isVisible(),
      'the case calculation action is visible without expanding optional context',
    );
    await calculate.click();
    await page
      .getByText('Advisory SNAP calculation — not a decision', {exact: true})
      .waitFor();
    const link = page.getByRole('link', {
      name: 'Replay this calculation on the case',
    });
    const replayUrl = await link.getAttribute('href');
    assert.ok(replayUrl);
    await link.click();
    await page
      .getByText('The archived rules reproduced the saved result.')
      .waitFor();
    await page.getByText('Rule versions and citations', {exact: true}).click();
    await page
      .getByRole('region', {name: 'Rule versions and citations'})
      .getByText(/273\./)
      .waitFor();
    assert.equal(
      await page
        .getByRole('button', {name: 'Link this calculation to my QC decision'})
        .count(),
      0,
    );

    const actor = await e.auth.principalOf(
      e.seeded.ids[reviewer],
      2,
      new Date(),
    );
    await workCase(e.svc, actor, id);
    const supervisor = await login('supervisor@demo.example');
    await supervisor.goto(`${BASE_URL}/${replayUrl}`);
    await supervisor
      .getByRole('button', {name: 'Link this calculation to my QC decision'})
      .click();
    await supervisor
      .getByText(/will be linked when you clear or return the review/)
      .waitFor();
    await supervisor
      .getByRole('button', {name: 'Clear the case', exact: true})
      .click();
    await supervisor.waitForURL('**/#/review');
    assert.equal(
      (
        await e.db.query(
          'SELECT clearance_id FROM case_clearance_eligibility_evidence WHERE case_id=$1',
          [id],
        )
      ).rows.length,
      1,
      'the browser decision filed the calculation',
    );
    await supervisor.goto(`${BASE_URL}/${replayUrl}`);
    await supervisor.reload();
    await supervisor
      .getByText(/Dana Whitfield\s+cleared\s+the\s+QC review/)
      .waitFor();
    assert.deepEqual(pageErrors, []);
  } finally {
    await browser.close();
  }
});
