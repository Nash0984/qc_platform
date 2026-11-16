// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Tests the application-wide, feature-neutral LLM provider boundary.
 * @module llm_provider.test
 * @remarks
 * Data handled: synthetic prompts, fake credentials and stubbed provider responses only.
 * Access: creates no listeners or database connections; all outbound requests are stubbed.
 */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {
  createConfiguredLlmProvider,
  createLlmProvider,
} from '../server/domain/llm/provider.js';

test('shared adapter serves feature-neutral prompts through Anthropic', async () => {
  let requestUrl = '';
  let request: RequestInit | undefined;
  const provider = createLlmProvider('anthropic', {
    apiKey: 'synthetic-test-key', // test-only fake key
    outboundHosts: ['api.anthropic.com'],
    fetchFn: (url, init) => {
      requestUrl =
        typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      request = init;
      return Promise.resolve(
        Response.json({
          content: [{type: 'text', text: '{"result":"synthetic"}'}],
        }),
      );
    },
  });

  assert.equal(provider.configured(), true);
  assert.equal(
    await provider.generate({
      system: 'Only classify this synthetic sample.',
      user: '{"sample":"not a case record"}',
    }),
    '{"result":"synthetic"}',
  );
  assert.equal(requestUrl, 'https://api.anthropic.com/v1/messages');
  assert.equal(
    new Headers(request?.headers).get('x-api-key'),
    'synthetic-test-key',
  );
  assert.equal(typeof request?.body, 'string');
  assert.match(request?.body as string, /not a case record/);
});

test('shared adapter supports tenant-selected OpenAI-compatible endpoints', async () => {
  let requestUrl = '';
  const provider = createLlmProvider('openai-compatible', {
    model: 'tenant-model',
    apiKey: 'synthetic-tenant-key', // test-only fake key
    baseUrl: 'https://llm.tenant.example/v1/',
    outboundHosts: ['llm.tenant.example'],
    fetchFn: (url, init) => {
      requestUrl =
        typeof url === 'string' ? url : url instanceof URL ? url.href : url.url;
      assert.equal(typeof init?.body, 'string');
      assert.match(init?.body as string, /tenant-model/);
      return Promise.resolve(
        Response.json({
          choices: [{message: {content: 'synthetic model output'}}],
        }),
      );
    },
  });

  assert.equal(provider.id, 'openai-compatible:tenant-model');
  assert.equal(
    await provider.generate({system: 'Classify.', user: 'Synthetic.'}),
    'synthetic model output',
  );
  assert.equal(requestUrl, 'https://llm.tenant.example/v1/chat/completions');
});

test('tenant provider settings select a shared adapter without exposing secrets', () => {
  const provider = createConfiguredLlmProvider(
    {provider: 'anthropic', model: 'tenant-selected-model'},
    ['api.anthropic.com'],
  );
  assert.equal(provider.id, 'anthropic:tenant-selected-model');
  assert.equal(provider.configured(), !!process.env.ANTHROPIC_API_KEY);
});

test('shared adapter fails closed on unapproved hosts and does not expose keys', async () => {
  let calls = 0;
  const blocked = createLlmProvider('anthropic', {
    apiKey: 'synthetic-secret', // test-only fake key
    fetchFn: () => {
      calls++;
      return Promise.resolve(Response.json({}));
    },
  });
  await assert.rejects(
    () => blocked.generate({system: 'Classify.', user: 'Synthetic.'}),
    (error: {code?: string; message?: string}) =>
      error.code === 'OUTBOUND_HOST_BLOCKED' &&
      !error.message?.includes('synthetic-secret'),
  );
  assert.equal(calls, 0);

  const failed = createLlmProvider('anthropic', {
    apiKey: 'synthetic-secret', // test-only fake key
    outboundHosts: ['api.anthropic.com'],
    fetchFn: () =>
      Promise.resolve(new Response('private provider detail', {status: 503})),
  });
  await assert.rejects(
    () => failed.generate({system: 'Classify.', user: 'Synthetic.'}),
    (error: {message?: string}) =>
      error.message === 'anthropic returned 503' &&
      !error.message.includes('synthetic-secret'),
  );

  for (const baseUrl of [
    'http://llm.tenant.example/v1',
    'https://user:password@llm.tenant.example/v1',
  ]) {
    const invalid = createLlmProvider('openai-compatible', {
      apiKey: 'synthetic-secret', // test-only fake key
      baseUrl,
      outboundHosts: ['llm.tenant.example'],
      fetchFn: () => {
        calls++;
        return Promise.resolve(Response.json({}));
      },
    });
    await assert.rejects(() =>
      invalid.generate({system: 'Classify.', user: 'Synthetic.'}),
    );
  }
  assert.equal(calls, 0);
});
