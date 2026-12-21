// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that guardFetch does not follow a redirect to a host nobody checked: the call fails by default, and a caller that sets redirect itself keeps its choice.
 * @module outbound_redirects.test
 * @see X-21.1
 * @remarks
 * Data handled: none - a local test server on the loopback address that returns a redirect.
 * Access: none - the server listens on a random local port for the length of the test.
 */
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { guardFetch } from "../server/outbound.js";

async function withRedirectServer(
  run: (url: string, followed: () => number) => Promise<void>,
) {
  let followed = 0;
  const server = createServer((req, res) => {
    if (req.url === "/target") {
      followed += 1;
      res.writeHead(200).end("reached");
    } else {
      res.writeHead(302, { location: "/target" }).end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    await run(
      `http://127.0.0.1:${(server.address() as AddressInfo).port}/start`,
      () => followed,
    );
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

test("guardFetch refuses to follow a redirect by default", async () => {
  await withRedirectServer(async (url, followed) => {
    await assert.rejects(
      guardFetch(["127.0.0.1"])(url, { headers: { "x-api-key": "test-key" } }),
    );
    assert.equal(followed(), 0);
  });
});

test("guardFetch leaves a redirect setting the caller chose", async () => {
  await withRedirectServer(async (url) => {
    const response = await guardFetch(["127.0.0.1"])(url, {
      redirect: "manual",
    });
    assert.equal(response.status, 302);
  });
});

test("guardFetch passes redirect error to the underlying fetch when none is set", async () => {
  const seen: unknown[] = [];
  const guarded = guardFetch(
    ["api.example.gov"],
    (_input: unknown, init?: RequestInit) => {
      seen.push(init?.redirect);
      return Promise.resolve(new Response("ok"));
    },
  );
  await guarded("https://api.example.gov/x");
  await guarded("https://api.example.gov/x", { redirect: "manual" });
  assert.deepEqual(seen, ["error", "manual"]);
});
