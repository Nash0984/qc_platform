// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks the real policy chat transport with synthetic event streams only.
 * @module policy_stream.test
 * @remarks
 * Data handled: synthetic public policy text; no database or external service.
 * Access: local tests only.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readPolicyEvents} from '../portal/lib/policy_events.js';

const stream = (...chunks: string[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder();
      chunks.forEach(chunk => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    },
  });

test('policy stream delivers sources before the checked answer across fragmented CRLF frames', async () => {
  const events: string[] = [];
  await readPolicyEvents(
    stream(
      'event: sources\r\ndata: {"passages":',
      '[{"id":"synthetic","label":"Sample policy"}]}\r',
      '\n\r\nevent: answer\r\ndata: {"id":"turn","threadId":"thread","mode":"model","passages":[],"answer":"Checked sample answer"}\r\n\r\n',
    ),
    (event, data) => {
      events.push(event);
      if (event === 'sources') assert.equal(data.passages?.[0].id, 'synthetic');
      if (event === 'answer')
        assert.equal(data.answer, 'Checked sample answer');
    },
  );
  assert.deepEqual(events, ['sources', 'answer']);
});

test('policy stream rejects an incomplete final frame rather than presenting a finished answer', async () => {
  await assert.rejects(
    readPolicyEvents(
      stream('event: answer\ndata: {"answer":"Incomplete"}'),
      () => assert.fail('No complete event'),
    ),
    /ended before/,
  );
});

test('policy stream rejects malformed data and preserves problem events', async () => {
  await assert.rejects(
    readPolicyEvents(stream('event: answer\ndata: not-json\n\n'), () => {}),
  );
  const events: string[] = [];
  await readPolicyEvents(
    stream('event: problem\ndata: {"message":"Unavailable","status":503}\n\n'),
    (event, data) => {
      events.push(event);
      assert.equal(data.status, 503);
    },
  );
  assert.deepEqual(events, ['problem']);
});

test('policy stream rejects invalid payload shapes before calling the UI', async () => {
  for (const payload of [
    'null',
    '{"passages":"not an array"}',
    '{"passages":[{"id":7}]}',
  ]) {
    await assert.rejects(
      readPolicyEvents(stream(`event: sources\ndata: ${payload}\n\n`), () =>
        assert.fail('Invalid event delivered'),
      ),
      /invalid event/,
    );
  }
  await assert.rejects(
    readPolicyEvents(stream('event: answer\ndata: {}\n\n'), () =>
      assert.fail('Incomplete answer delivered'),
    ),
    /invalid event/,
  );
});

test('policy stream preserves split UTF-8 characters', async () => {
  const bytes = new TextEncoder().encode(
    'event: sources\ndata: {"passages":[{"id":"sample","label":"Policy café"}]}\n\n',
  );
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
      controller.close();
    },
  });
  await readPolicyEvents(body, (_event, data) => {
    assert.equal(data.passages?.[0].label, 'Policy café');
  });
});

test('policy stream reports a dropped connection and releases its reader', async () => {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.error(new Error('Connection lost'));
    },
  });
  await assert.rejects(
    readPolicyEvents(body, () => {}),
    /Connection lost/,
  );
  assert.equal(body.locked, false);
});

test(
  'policy sources reach the caller while the answer stream is still open',
  {timeout: 2000},
  async () => {
    const encoder = new TextEncoder();
    let markSourceSeen!: () => void;
    const sourceSeen = new Promise<void>(resolve => {
      markSourceSeen = resolve;
    });
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const body = new ReadableStream<Uint8Array>({
      start(current) {
        controller = current;
        controller.enqueue(
          encoder.encode('event: sources\ndata: {"passages":[]}\n\n'),
        );
      },
    });
    const events: string[] = [];
    const reading = readPolicyEvents(body, event => {
      events.push(event);
      if (event === 'sources') markSourceSeen();
    });
    await sourceSeen;
    assert.deepEqual(events, ['sources']);
    controller.enqueue(
      encoder.encode(
        'event: answer\ndata: {"id":"sample","threadId":"sample-thread","mode":"retrieval_only","passages":[],"answer":null}\n\n',
      ),
    );
    controller.close();
    await reading;
    assert.deepEqual(events, ['sources', 'answer']);
  },
);
