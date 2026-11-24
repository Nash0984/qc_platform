// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs browser requests against the real Fastify application without a TCP listener.
 * @module browser_transport
 * @remarks Data handled: synthetic test requests, cookies and response bodies in memory only.
 * Access: test-only transport; all application authentication and authorization hooks still execute.
 */
import type {FastifyInstance} from 'fastify';
import type {BrowserContext} from 'playwright-core';
import {BASE_URL} from './support.js';

export async function attachApplication(
  context: BrowserContext,
  app: FastifyInstance,
  remoteAddress?: string,
) {
  await context.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== BASE_URL) {
      await route.abort('blockedbyclient');
      return;
    }
    const headers = await request.allHeaders();
    delete headers['content-length'];
    const response = await app.inject({
      method: request.method() as 'GET',
      url: `${url.pathname}${url.search}`,
      headers,
      remoteAddress,
      payload: request.postDataBuffer() ?? undefined,
    });
    await route.fulfill({
      status: response.statusCode,
      headers: Object.fromEntries(
        Object.entries(response.headers)
          .filter(
            ([name, value]) =>
              value !== undefined &&
              name !== 'content-length' &&
              name !== 'transfer-encoding',
          )
          .map(([name, value]) => [
            name,
            Array.isArray(value) ? value.join('\n') : String(value),
          ]),
      ),
      body: response.rawPayload,
    });
  });
}
