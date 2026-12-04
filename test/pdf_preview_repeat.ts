// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies sequential saved-letter previews reuse viewer assets and release their PDF workers.
 * @module pdf_preview_repeat
 * @remarks Data handled: isolated letter fixtures and asset measurements only.
 * Access: browser-test helper; caller supplies a real signed-in browser context.
 */
import assert from 'node:assert/strict';
import type {BrowserContext, Page} from 'playwright-core';
import {BASE_URL} from './support.js';

async function waitForPdfWorkerCount(page: Page, count: number) {
  const workerUrls = () =>
    page
      .workers()
      .map(worker => worker.url())
      .filter(url => /pdf\.worker.*\.mjs(?:[?#]|$)/i.test(url));
  const deadline = Date.now() + 10_000;
  let urls = workerUrls();
  while (urls.length !== count && Date.now() < deadline) {
    await page.waitForTimeout(25);
    urls = workerUrls();
  }
  assert.equal(
    urls.length,
    count,
    `Expected ${count} active PDF workers; found ${urls.length}: ${urls.join(', ')}`,
  );
  return urls;
}

export async function verifyRepeatPdfPreviews(
  context: BrowserContext,
  fixtures: {reviewNo: string; household: string; pageCount: number}[],
) {
  assert.equal(fixtures.length, 2);
  const page = await context.newPage();
  const errors: string[] = [];
  const networkResponses: {
    phase: 'first' | 'second' | 'idle';
    path: string;
    status: number;
    encodedBytes: number;
    fromDiskCache: boolean;
    fromServiceWorker: boolean;
  }[] = [];
  let phase: 'first' | 'second' | 'idle' = 'idle';
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  cdp.on('Network.responseReceived', event => {
    const response = event.response;
    const path = new URL(response.url).pathname;
    if (!/\.(js|mjs)$/.test(path) || response.encodedDataLength < 100_000)
      return;
    networkResponses.push({
      phase,
      path,
      status: response.status,
      encodedBytes: response.encodedDataLength,
      fromDiskCache: response.fromDiskCache ?? false,
      fromServiceWorker: response.fromServiceWorker ?? false,
    });
  });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('response', response => {
    if (response.status() >= 400)
      errors.push(`${response.status()} ${new URL(response.url()).pathname}`);
  });
  try {
    await page.goto(`${BASE_URL}/#/letters`);
    await page.getByRole('heading', {name: 'Letters', exact: true}).waitFor();
    await page.getByRole('tab', {name: 'Mailed letters'}).click();

    const openAndVerify = async (fixture: (typeof fixtures)[number]) => {
      await page
        .getByRole('button', {
          name: `View the Request for documents for case ${fixture.reviewNo} (PDF)`,
          exact: true,
        })
        .click();
      await page
        .getByRole('heading', {
          name: `Request for documents for case ${fixture.reviewNo}`,
          exact: true,
        })
        .waitFor();
      await page
        .locator('.react-pdf__Page__canvas')
        .waitFor({state: 'visible'});
      const textLayer = page.locator('.react-pdf__Page__textContent');
      await textLayer.waitFor({state: 'visible'});
      assert.ok((await textLayer.innerText()).includes(fixture.household));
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
      for (const name of ['Download the PDF', 'Print the PDF'])
        assert.equal(
          await toolbar.getByRole('button', {name}).isEnabled(),
          true,
        );
      await page
        .getByText(`Page 1 of ${fixture.pageCount}`, {exact: true})
        .waitFor();
      await page.evaluate(
        'new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))',
      );
      await page.waitForLoadState('networkidle');
      return page.evaluate(() =>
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
    const closeAndVerify = async (reviewNo: string) => {
      await page.keyboard.press('Escape');
      await page
        .getByRole('heading', {
          name: `Request for documents for case ${reviewNo}`,
          exact: true,
        })
        .waitFor({state: 'hidden'});
      await waitForPdfWorkerCount(page, 0);
    };

    await page.evaluate(() => performance.clearResourceTimings());
    phase = 'first';
    const firstAssets = await openAndVerify(fixtures[0]);
    assert.ok(firstAssets.some(resource => resource.path.endsWith('.js')));
    assert.ok(firstAssets.some(resource => resource.path.endsWith('.mjs')));
    const firstWorkerUrls = await waitForPdfWorkerCount(page, 1);
    await closeAndVerify(fixtures[0].reviewNo);

    await page.evaluate(() => performance.clearResourceTimings());
    phase = 'second';
    const secondAssets = await openAndVerify(fixtures[1]);
    const secondWorkerUrls = await waitForPdfWorkerCount(page, 1);
    const assetReuse = firstAssets.map(asset => {
      const repeat = secondAssets.find(item => item.path === asset.path);
      const repeatResponse = networkResponses.find(
        response => response.phase === 'second' && response.path === asset.path,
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
    await closeAndVerify(fixtures[1].reviewNo);
    assert.deepEqual(errors, []);
    return {
      profile: 'desktop-cache-enabled',
      authenticatedSession: true,
      firstPreview: {
        reviewNo: fixtures[0].reviewNo,
        viewerAssets: firstAssets,
        activePdfWorkers: firstWorkerUrls,
      },
      secondPreview: {
        reviewNo: fixtures[1].reviewNo,
        viewerAssets: secondAssets,
        activePdfWorkers: secondWorkerUrls,
      },
      assetReuse,
      networkResponses,
      activePdfWorkersAfterEachClose: 0,
      errors,
    };
  } finally {
    await cdp.detach();
    await page.close();
  }
}
