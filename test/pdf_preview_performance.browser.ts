// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Measures authenticated first-letter PDF transfer and page readiness under approved network profiles.
 * @module pdf_preview_performance.browser
 * @remarks Data handled: isolated letter fixtures; reports contain timing and asset sizes only.
 * Access: developer benchmark using the application's real sign-in and PDF route.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cpSync, mkdirSync, writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {chromium, type CDPSession, type Page} from 'playwright-core';
import {apiEnv, BASE_URL, WEB_ROOT} from './support.js';
import {createTestActor} from './actor_fixture.js';
import {createCaseEligibilityScenario} from './case_eligibility_scenario.js';
import {LanguageAccessService} from '../server/domain/language_access.js';
import {LetterService} from '../server/domain/letters.js';
import {
  closePdfBrowser,
  pdfBrowserOptions,
} from '../server/domain/letters_pdf.js';
import {NoticeClockService} from '../server/domain/notice_clocks.js';

const profiles = [
  {name: 'desktop', width: 1365, height: 900, mbps: 10, latency: 40, cpu: 1},
  {
    name: 'constrained-laptop',
    width: 1365,
    height: 900,
    mbps: 1.6,
    latency: 150,
    cpu: 4,
  },
  {name: 'phone', width: 390, height: 844, mbps: 1.6, latency: 150, cpu: 4},
  {name: 'tablet', width: 768, height: 1024, mbps: 1.6, latency: 150, cpu: 4},
];

async function configure(cdp: CDPSession, profile: (typeof profiles)[number]) {
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', {cacheDisabled: true});
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: profile.latency,
    downloadThroughput: (profile.mbps * 1_000_000) / 8,
    uploadThroughput: (profile.mbps * 1_000_000) / 8,
    connectionType: 'cellular4g',
  });
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: profile.cpu});
}

async function signIn(page: Page, email: string, password: string) {
  const cdp = await page.context().newCDPSession(page);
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
  await page.getByRole('textbox', {name: 'Email', exact: true}).fill(email);
  await page.getByLabel('Password', {exact: true}).fill(password);
  const [response] = await Promise.all([
    page.waitForResponse(
      r =>
        new URL(r.url()).pathname === '/api/auth/login' &&
        r.request().method() === 'POST',
    ),
    page.getByRole('button', {name: 'Sign in', exact: true}).click(),
  ]);
  assert.equal(response.status(), 200);
  await page
    .getByRole('button', {
      name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
    })
    .click();
  await page.getByRole('heading', {name: 'Home', exact: true}).waitFor();
  const me = (await page.evaluate(async () =>
    (await fetch('/api/auth/me')).json(),
  )) as {authenticated: boolean; stage: string};
  assert.equal(me.authenticated, true);
  assert.equal(me.stage, 'full');
}

async function twoFrames(page: Page) {
  await page.evaluate(
    'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
  );
}

function pdfWorkerUrls(page: Page) {
  return page
    .workers()
    .map(worker => worker.url())
    .filter(url => /pdf\.worker.*\.mjs(?:[?#]|$)/i.test(url));
}

async function waitForPdfWorkerCount(page: Page, count: number) {
  const deadline = Date.now() + 10_000;
  let urls = pdfWorkerUrls(page);
  while (urls.length !== count && Date.now() < deadline) {
    await page.waitForTimeout(25);
    urls = pdfWorkerUrls(page);
  }
  assert.equal(
    urls.length,
    count,
    `Expected ${count} active PDF workers; found ${urls.length}: ${urls.join(', ')}`,
  );
  return urls;
}

test(
  'measure authenticated PDF readiness and repeat-preview asset reuse',
  {timeout: 900_000},
  async () => {
    for (const key of [
      'DATABASE_URL',
      'DATABASE_URL_DIRECT',
      'TEST_DATABASE_URL',
      'TEST_DATABASE_URL_DIRECT',
    ])
      assert.equal(process.env[key], undefined, 'Requires isolated storage');
    assert.ok(
      process.env.QCP_BROWSER_BUILD_DIR,
      'Select a retained browser build with QCP_BROWSER_BUILD_DIR',
    );

    const env = await apiEnv(cfg => {
      cfg.auth.localSignIn = 'demo';
    });
    const scenario = await createCaseEligibilityScenario(env, {caseCount: 2});
    const actor = await createTestActor(env, {
      email: 'pdf-preview-performance@example.test',
      name: 'PDF Preview Performance Reviewer',
      roles: ['qc_reviewer'],
      office: 'Test County',
      supervisorId: scenario.ids.supervisor,
      mustChange: false,
    });
    const supervisor = await env.auth.principalOf(
      scenario.ids.supervisor,
      2,
      new Date(),
    );
    for (const caseId of scenario.caseIds)
      await env.svc.assign(
        supervisor,
        caseId,
        actor.id,
        'Assign the isolated PDF preview fixture.',
      );

    const language = new LanguageAccessService(env.db, env.cfg, env.audit);
    const letters = new LetterService(
      env.db,
      env.cfg,
      env.audit,
      language,
      new NoticeClockService(env.db, env.cfg, env.audit),
    );
    await language.setLanguage(supervisor, 'en', {
      label: 'English',
      tagline: 'Free help is available in other languages.',
      enabled: true,
    });
    await language.setSection(supervisor, 'en', 'fair_hearing', {
      title: 'Your right to a fair hearing',
      content: 'You may ask for a hearing.',
      source: 'Performance fixture',
      sortOrder: 1,
      enabled: true,
    });
    const writer = await createTestActor(env, {
      name: 'PDF Preview Performance Writer',
      roles: ['policy_staff'],
      mustChange: false,
    });
    const template = await letters.createTemplate(writer.principal, {
      kind: 'verification_request',
      language: 'en',
      title: 'Verification request',
      summary: 'We need papers from you for review {{review_no}}.',
      body: 'Dear {{household_head}}, please send your pay stubs by {{response_due}}.',
    });
    await letters.approveTemplate(supervisor, template.id);
    const prepared = await letters.generate(actor.principal, {
      items: scenario.caseIds.map(caseId => ({
        caseId,
        kind: 'verification_request' as const,
      })),
    });
    assert.equal(prepared.letterIds.length, 2);
    await letters.createBatch(actor.principal, prepared.letterIds);

    cpSync(process.env.QCP_BROWSER_BUILD_DIR, WEB_ROOT, {recursive: true});
    const browser = await chromium.launch(pdfBrowserOptions());
    const output =
      process.env.PDF_PREVIEW_PERF_REPORT ??
      'generated-artifacts/pdf-preview-performance/current.json';
    const selectedProfiles =
      process.env.PDF_PREVIEW_PERF_PROFILES?.split(',') ??
      profiles
        .filter(profile => profile.mbps < 10)
        .map(profile => profile.name);
    assert.ok(
      selectedProfiles.length &&
        selectedProfiles.every(name => profiles.some(p => p.name === name)),
      'Unknown PDF preview profile',
    );
    const samples: object[] = [];
    const errors: string[] = [];
    const save = () => {
      mkdirSync(dirname(output), {recursive: true});
      writeFileSync(
        output,
        JSON.stringify(
          {
            browser: browser.version(),
            build: process.env.QCP_BROWSER_BUILD_DIR,
            transport: 'Real local HTTP, no response interception',
            cache:
              'Disabled for first-open profiles; enabled for sequential-preview verification',
            readiness:
              'Visible PDF canvas and readable text layer, followed by two animation frames',
            profiles,
            samples,
            errors,
          },
          null,
          2,
        ) + '\n',
      );
    };
    try {
      await env.app.listen({
        port: new URL(BASE_URL).port ? Number(new URL(BASE_URL).port) : 80,
        host: '127.0.0.1',
      });
      const context = await browser.newContext({
        viewport: {width: 1365, height: 900},
      });
      const loginPage = await context.newPage();
      await signIn(loginPage, actor.email, actor.password!);
      await loginPage.close();
      for (const profile of profiles) {
        if (!selectedProfiles.includes(profile.name)) continue;
        for (let run = 1; run <= 3; run++) {
          const page = await context.newPage();
          await page.setViewportSize({
            width: profile.width,
            height: profile.height,
          });
          page.on('pageerror', error => errors.push(error.message));
          page.on('response', response => {
            if (response.status() >= 400)
              errors.push(
                `${response.status()} ${new URL(response.url()).pathname}`,
              );
          });
          await configure(await context.newCDPSession(page), profile);
          await page.goto(`${BASE_URL}/#/letters`);
          await page
            .getByRole('heading', {name: 'Letters', exact: true})
            .waitFor();
          await page.getByRole('tab', {name: 'Mailed letters'}).click();
          const preview = page.getByRole('button', {
            name: /View the request for documents for case 990001 \(PDF\)/i,
          });
          await preview.waitFor();
          await page.evaluate(() => performance.clearResourceTimings());
          const startedAt = await page.evaluate(() => performance.now());
          await preview.click();
          await page
            .getByRole('heading', {
              name: 'Request for documents for case 990001',
              exact: true,
            })
            .waitFor();
          await page.locator('.react-pdf__Page__canvas').waitFor({
            state: 'visible',
          });
          const textLayer = page.locator('.react-pdf__Page__textContent');
          await textLayer.waitFor({state: 'visible'});
          assert.match(await textLayer.innerText(), /Test household 1/);
          const toolbar = page.getByRole('toolbar');
          for (const name of [
            'Go to the previous page',
            'Go to the next page',
            'Make it smaller',
            'Make it larger',
            'Download the PDF',
            'Print the PDF',
          ])
            await toolbar.getByRole('button', {name}).waitFor();
          assert.equal(
            await toolbar
              .getByRole('button', {name: 'Download the PDF'})
              .isEnabled(),
            true,
          );
          assert.equal(
            await toolbar
              .getByRole('button', {name: 'Print the PDF'})
              .isEnabled(),
            true,
          );
          await page.getByText('Page 1 of 1', {exact: true}).waitFor();
          await twoFrames(page);
          const readyAt = await page.evaluate(() => performance.now());
          await page.waitForLoadState('networkidle');
          const resources = await page.evaluate(() =>
            performance.getEntriesByType('resource').map(entry => {
              const resource = entry as PerformanceResourceTiming;
              return {
                path: new URL(resource.name).pathname,
                transferBytes: resource.transferSize,
                encodedBytes: resource.encodedBodySize,
                decodedBytes: resource.decodedBodySize,
              };
            }),
          );
          const pdf = resources.find(resource =>
            resource.path.endsWith('/letter.pdf'),
          );
          assert.ok(pdf, 'Authenticated letter PDF was requested');
          assert.equal(
            pdf.encodedBytes,
            pdf.decodedBytes,
            'PDF route remains outside static-asset compression',
          );
          const viewerResources = resources.filter(
            resource =>
              /\.(js|mjs)$/.test(resource.path) &&
              resource.encodedBytes > 100_000,
          );
          assert.ok(
            viewerResources.some(resource => resource.path.endsWith('.js')),
          );
          assert.ok(
            viewerResources.some(resource => resource.path.endsWith('.mjs')),
          );
          for (const resource of viewerResources)
            assert.ok(
              resource.encodedBytes < resource.decodedBytes,
              `${resource.path} is transferred compressed`,
            );
          samples.push({
            profile: profile.name,
            run,
            previewReadyMs: readyAt - startedAt,
            pdf,
            viewerResources,
            resources,
          });
          save();
          await page.close();
          console.log(`Measured ${profile.name} PDF preview run ${run}`);
        }
      }

      const repeatPage = await context.newPage();
      const repeatErrors: string[] = [];
      const networkResponses: {
        phase: 'first' | 'second' | 'idle';
        path: string;
        status: number;
        encodedBytes: number;
        fromDiskCache: boolean;
        fromServiceWorker: boolean;
      }[] = [];
      let previewPhase: 'first' | 'second' | 'idle' = 'idle';
      const repeatCdp = await context.newCDPSession(repeatPage);
      await repeatCdp.send('Network.enable');
      repeatCdp.on('Network.responseReceived', event => {
        const response = event.response;
        const path = new URL(response.url).pathname;
        if (!/\.(js|mjs)$/.test(path) || response.encodedDataLength < 100_000)
          return;
        networkResponses.push({
          phase: previewPhase,
          path,
          status: response.status,
          encodedBytes: response.encodedDataLength,
          fromDiskCache: response.fromDiskCache ?? false,
          fromServiceWorker: response.fromServiceWorker ?? false,
        });
      });
      repeatPage.on('pageerror', error => repeatErrors.push(error.message));
      repeatPage.on('console', message => {
        if (message.type() === 'error') repeatErrors.push(message.text());
      });
      repeatPage.on('response', response => {
        if (response.status() >= 400)
          repeatErrors.push(
            `${response.status()} ${new URL(response.url()).pathname}`,
          );
      });
      await repeatPage.goto(`${BASE_URL}/#/letters`);
      await repeatPage
        .getByRole('heading', {name: 'Letters', exact: true})
        .waitFor();
      await repeatPage.getByRole('tab', {name: 'Mailed letters'}).click();
      const firstLetter = repeatPage.getByRole('button', {
        name: /^View the request for documents for case 990001 \(PDF\)$/i,
      });
      const secondLetter = repeatPage.getByRole('button', {
        name: /^View the request for documents for case 990002 \(PDF\)$/i,
      });
      await firstLetter.waitFor();
      await secondLetter.waitFor();

      const openAndVerify = async (
        button: typeof firstLetter,
        reviewNo: string,
        household: string,
      ) => {
        await button.click();
        await repeatPage
          .getByRole('heading', {
            name: `Request for documents for case ${reviewNo}`,
            exact: true,
          })
          .waitFor();
        await repeatPage.locator('.react-pdf__Page__canvas').waitFor({
          state: 'visible',
        });
        const textLayer = repeatPage.locator('.react-pdf__Page__textContent');
        await textLayer.waitFor({state: 'visible'});
        assert.match(await textLayer.innerText(), new RegExp(household));
        const toolbar = repeatPage.getByRole('toolbar');
        for (const name of [
          'Go to the previous page',
          'Go to the next page',
          'Make it smaller',
          'Make it larger',
          'Download the PDF',
          'Print the PDF',
        ])
          await toolbar.getByRole('button', {name}).waitFor();
        for (const name of ['Download the PDF', 'Print the PDF'])
          assert.equal(
            await toolbar.getByRole('button', {name}).isEnabled(),
            true,
          );
        await repeatPage.getByText('Page 1 of 1', {exact: true}).waitFor();
        await twoFrames(repeatPage);
        await repeatPage.waitForLoadState('networkidle');
        return repeatPage.evaluate(() =>
          performance
            .getEntriesByType('resource')
            .map(entry => {
              const resource = entry as PerformanceResourceTiming;
              return {
                path: new URL(resource.name).pathname,
                transferBytes: resource.transferSize,
                encodedBytes: resource.encodedBodySize,
                decodedBytes: resource.decodedBodySize,
              };
            })
            .filter(
              resource =>
                /\.(js|mjs)$/.test(resource.path) &&
                resource.encodedBytes > 100_000,
            ),
        );
      };

      await repeatPage.evaluate(() => performance.clearResourceTimings());
      previewPhase = 'first';
      const firstAssets = await openAndVerify(
        firstLetter,
        '990001',
        'Test household 1',
      );
      assert.ok(firstAssets.some(resource => resource.path.endsWith('.js')));
      assert.ok(firstAssets.some(resource => resource.path.endsWith('.mjs')));
      const firstWorkerUrls = await waitForPdfWorkerCount(repeatPage, 1);

      await repeatPage.keyboard.press('Escape');
      await repeatPage
        .getByRole('heading', {
          name: 'Request for documents for case 990001',
          exact: true,
        })
        .waitFor({state: 'hidden'});
      await waitForPdfWorkerCount(repeatPage, 0);

      await repeatPage.evaluate(() => performance.clearResourceTimings());
      previewPhase = 'second';
      const secondAssets = await openAndVerify(
        secondLetter,
        '990002',
        'Test household 2',
      );
      const secondWorkerUrls = await waitForPdfWorkerCount(repeatPage, 1);
      const assetReuse = firstAssets.map(asset => {
        const repeat = secondAssets.find(item => item.path === asset.path);
        const repeatResponse = networkResponses.find(
          response =>
            response.phase === 'second' && response.path === asset.path,
        );
        return {
          path: asset.path,
          firstTransferBytes: asset.transferBytes,
          secondTransferBytes: repeat?.transferBytes ?? 0,
          secondResourceTiming: repeat ? 'observed' : 'not observed',
          secondNetworkResponse: repeatResponse ?? null,
        };
      });
      for (const asset of assetReuse)
        assert.equal(
          asset.secondTransferBytes,
          0,
          `${asset.path} transferred again on the second preview`,
        );

      await repeatPage.keyboard.press('Escape');
      await repeatPage
        .getByRole('heading', {
          name: 'Request for documents for case 990002',
          exact: true,
        })
        .waitFor({state: 'hidden'});
      await waitForPdfWorkerCount(repeatPage, 0);
      assert.deepEqual(repeatErrors, []);
      samples.push({
        repeatPreview: {
          profile: 'desktop-cache-enabled',
          authenticatedSession: true,
          firstPreview: {
            reviewNo: '990001',
            viewerAssets: firstAssets,
            activePdfWorkers: firstWorkerUrls,
          },
          secondPreview: {
            reviewNo: '990002',
            viewerAssets: secondAssets,
            activePdfWorkers: secondWorkerUrls,
          },
          assetReuse,
          networkResponses,
          activePdfWorkersAfterEachClose: 0,
          errors: repeatErrors,
        },
      });
      save();
      await repeatCdp.detach();
      await repeatPage.close();

      await context.close();
      assert.deepEqual(errors, []);
    } finally {
      save();
      await browser.close();
      await closePdfBrowser();
      await env.app.close();
      await env.db.close();
    }
  },
);
