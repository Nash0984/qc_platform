// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises candidate evidence, owner decisions, exact-version monitoring and both forecast screens with real application sessions.
 * @module predictive_workflows_ui.browser
 * @remarks Data handled: explicitly stored fabricated review history in isolated databases.
 * Access: ordinary sign-in routes create the server sessions used in the browser.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {cpSync, mkdirSync} from 'node:fs';
import {chromium, type Browser, type Page} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {claimSoftwareOwner} from '../server/auth/software_owner.js';
import {pdfBrowserOptions} from '../server/domain/letters_pdf.js';
import {storePredictiveReviews} from './predictive_review_fixture.js';
import {storeForecastHistory} from './predictive_forecast_fixture.js';
import {attachApplication} from './browser_transport.js';
import type {TrainingRun} from '../server/domain/second_look_training.js';
type Env = Awaited<ReturnType<typeof apiEnv>>;
const out = 'generated-artifacts/reports/predictive-workflows';

async function authenticatedPage(browser: Browser, e: Env, cookie: string) {
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? 'public', WEB_ROOT, {
    recursive: true,
  });
  const context = await browser.newContext();
  await attachApplication(context, e.app);
  const cut = cookie.indexOf('=');
  await context.addCookies([
    {
      name: cookie.slice(0, cut),
      value: cookie.slice(cut + 1),
      url: BASE_URL,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ]);
  return context.newPage();
}
async function dimensions(page: Page, name: string) {
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({width, height: 900});
    await page.screenshot({path: `${out}/${name}-${width}.png`});
    assert.ok(
      await page.evaluate<boolean>(
        'document.documentElement.scrollWidth<=innerWidth+1',
      ),
      `${name} fits ${width}px: ${await page.evaluate<string>(`JSON.stringify({width:innerWidth,scroll:document.documentElement.scrollWidth,
       last:[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(-10).map(e=>({tag:e.tagName,classes:e.className,text:e.textContent?.slice(0,80)})),
       table:[...document.querySelectorAll('table')].map(t=>{const a=[];for(let e=t;e;e=e.parentElement)a.push({tag:e.tagName,classes:e.className,width:e.getBoundingClientRect().width,overflow:getComputedStyle(e).overflowX});return a;})})`)}`,
    );
  }
}

test('owner trains, reviews evidence, rejects, approves and switches off an element from the UI', async () => {
  const e = await apiEnv(c => {
    c.softwareOwnership.soloApproval = true;
    c.softwareOwnership.localSignIn = true;
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  mkdirSync(out, {recursive: true});
  try {
    await storePredictiveReviews(e);
    const owner = await createTestActor(e, {
      name: 'Predictive browser owner',
      roles: ['system_admin'],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
    const jar = await owner.signIn();
    const page = await authenticatedPage(browser, e, jar.cookie!);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/second-look`);
    await page.getByRole('tab', {name: 'Model training'}).click();
    const response = page.waitForResponse(
      r =>
        r.request().method() === 'POST' &&
        new URL(r.url()).pathname === '/api/second-look/training',
    );
    await page
      .getByRole('button', {name: 'Request training', exact: true})
      .click();
    const trainingResponse = await response;
    assert.equal(trainingResponse.status(), 200);
    const run = (await trainingResponse.json()) as TrainingRun;
    assert.equal(run.status, 'candidate');
    const disclosure = page
      .locator('summary')
      .filter({hasText: 'Element outcomes (53)'});
    await disclosure.focus();
    await page.keyboard.press('Enter');
    await page.getByText(/360 true flags, 240 false flags/).waitFor();
    await dimensions(page, 'element-results');
    const review = page.getByRole('button', {
      name: 'Review element 311 in settings',
    });
    await review.focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('Model scope', {exact: true}).waitFor();
    assert.equal(
      await page.getByLabel('Model scope', {exact: true}).inputValue(),
      '311',
    );
    await page
      .getByRole('heading', {name: 'Evidence on file', exact: true})
      .waitFor();
    await dimensions(page, 'element-settings');
    const propose = async () => {
      await page
        .getByLabel('Why are you making this change?', {exact: true})
        .fill('Owner reviews independently verified wage-element evidence');
      const pending = page.waitForResponse(
        r =>
          r.request().method() === 'POST' &&
          new URL(r.url()).pathname === '/api/second-look/settings/changes',
      );
      await page
        .getByRole('button', {name: 'Send for approval', exact: true})
        .click();
      assert.equal((await pending).status(), 200);
      await page.getByLabel('Note for your decision', {exact: true}).waitFor();
    };
    await propose();
    await page
      .getByLabel('Note for your decision', {exact: true})
      .fill('Owner rejects this proposal to verify the decision path');
    const rejected = page.waitForResponse(
      r =>
        r.request().method() === 'POST' &&
        new URL(r.url()).pathname.endsWith('/decision'),
    );
    await page.getByRole('button', {name: 'Reject', exact: true}).click();
    assert.equal((await rejected).status(), 200);
    await page.getByText('Rejected', {exact: true}).waitFor();
    await propose();
    // The same-owner note must exist, accept keyboard input, and be sent.
    const note = page.getByLabel('Note for your decision', {exact: true});
    await note.focus();
    await page.keyboard.type(
      'Owner approves after reviewing the untouched evaluation',
    );
    const decided = page.waitForResponse(
      r =>
        r.request().method() === 'POST' &&
        new URL(r.url()).pathname.endsWith('/decision'),
    );
    await page.getByRole('button', {name: 'Approve', exact: true}).click();
    assert.equal((await decided).status(), 200);
    await page.getByRole('button', {name: 'Switch the list off now'}).waitFor();
    await dimensions(page, 'approved-element');
    await page
      .getByRole('tab', {name: 'Model monitoring', exact: true})
      .click();
    await page
      .getByText(/Unmeasured: no scoreable random QC outcomes/)
      .waitFor();
    await dimensions(page, 'model-monitoring');
    await page
      .getByRole('tab', {name: 'Settings and evidence', exact: true})
      .click();
    await page.getByLabel('Model scope', {exact: true}).selectOption('311');
    await page
      .getByLabel('Why are you making this change?', {exact: true})
      .first()
      .fill('Owner switches off the element while reviewing its outcomes');
    const off = page.waitForResponse(
      r =>
        r.request().method() === 'POST' &&
        new URL(r.url()).pathname.endsWith('/emergency-off'),
    );
    await page
      .getByRole('button', {name: 'Switch the list off now', exact: true})
      .click();
    assert.equal((await off).status(), 200);
    await page
      .getByText('Version 2 switched it off.', {exact: false})
      .waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});

test('both forecast screens show stored results and distinguish uncertainty at all screen widths', async () => {
  const e = await apiEnv();
  const browser = await chromium.launch(pdfBrowserOptions());
  mkdirSync(out, {recursive: true});
  try {
    await storeForecastHistory(e);
    const actor = await createTestActor(e, {
      name: 'Forecast browser director',
      roles: ['qc_director'],
    });
    const jar = await actor.signIn();
    const page = await authenticatedPage(browser, e, jar.cookie!);
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/payment-error-rate`);
    await page
      .getByRole('heading', {
        name: "Next month's error rate: forecast",
        exact: true,
      })
      .waitFor();
    await page.getByText(/planning estimate 20/).waitFor();
    await page
      .getByText(/This measures sample uncertainty, not the range/)
      .waitFor();
    await dimensions(page, 'error-rate-forecast');
    await page.goto(`${BASE_URL}/#/unit-workload`);
    await page.getByText('150 new QC reviews', {exact: true}).waitFor();
    const more = page
      .locator('summary')
      .filter({hasText: 'What goes into this estimate?'});
    await more.focus();
    await page.keyboard.press('Enter');
    await page.getByText(/Pre-sample QA reviews are excluded/).waitFor();
    await dimensions(page, 'intake-forecast');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
