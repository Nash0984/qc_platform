// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that the number of reverse proxies in front of the server (network.proxyHops) decides whether the 20 sign-ins a minute per address limit counts each forwarded client address or the one socket address.
 * @module sign_in_proxy_hops.test
 * @remarks
 * Data handled: invented sign-in emails and a fake password in a test database; no real accounts.
 * Access: test runner only; no permission needed.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, type Jar } from "./support.js";

/** Sends one sign-in per fake client address and returns how many were refused for too many tries from one address. */
async function refusedCount(proxyHops: number): Promise<number> {
  const e = await apiEnv((cfg) => {
    cfg.network.proxyHops = proxyHops;
  });
  try {
    let refused = 0;
    for (let i = 0; i < 25; i++) {
      const jar: Jar = {};
      const r = await e.call(
        jar,
        "POST",
        "/api/auth/login",
        { email: `nobody${i}@example.test`, password: "not-a-password" },
        { "x-forwarded-for": `203.0.113.${i + 1}` },
      );
      if (r.status === 429) refused++;
    }
    return refused;
  } finally {
    await e.app.close();
  }
}

test("with no proxy the address list is ignored, so 25 sign-ins from one socket hit the 20 a minute limit", async () => {
  assert.equal(await refusedCount(0), 5);
});

test("with one proxy hop each forwarded client address has its own count, so none is refused", async () => {
  assert.equal(await refusedCount(1), 0);
});
