// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests how the server serves the built web app: a file added after the server started is served without a restart, hashed assets are cached while pages and API replies are not, a missing asset is a real 404 (not the app's HTML page), and page addresses still fall back to the app.
 * @module static.test
 * @remarks
 * Data handled: none - a stand-in web app folder made for the test (WEB_ROOT in support.ts).
 * Access: none - the built web app is public; case data stays behind sign-in and is never cached.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv, bootWorld, WEB_ROOT } from "./support.js";

const ASSETS = join(WEB_ROOT, "assets");

test("static: a file added after startup is served at once, with the right type and long caching", async () => {
  const w = await bootWorld();
  const name = `zz-test-${process.pid}-${Date.now()}.js`;
  try {
    mkdirSync(ASSETS, { recursive: true });
    const before = await w.app.inject({
      method: "GET",
      url: `/assets/${name}`,
    });
    assert.equal(before.statusCode, 404, "not there yet");
    writeFileSync(join(ASSETS, name), "export const x = 1;\n");
    const r = await w.app.inject({ method: "GET", url: `/assets/${name}` });
    assert.equal(r.statusCode, 200);
    assert.match(String(r.headers["content-type"]), /javascript/);
    assert.equal(
      r.headers["cache-control"],
      "public, max-age=31536000, immutable",
    );
    assert.equal(r.headers["x-content-type-options"], "nosniff");
  } finally {
    rmSync(join(ASSETS, name), { force: true });
    await w.app.close();
  }
});

test("static: the app page is never cached and page addresses fall back to it", async () => {
  const w = await bootWorld();
  try {
    for (const url of ["/", "/index.html", "/cases", "/case/abc123"]) {
      const r = await w.app.inject({ method: "GET", url });
      assert.equal(r.statusCode, 200, url);
      assert.match(String(r.headers["content-type"]), /html/, url);
      assert.equal(r.headers["cache-control"], "no-cache", url);
    }
  } finally {
    await w.app.close();
  }
});

test("static: a missing asset or API path is a real 404, never the app page", async () => {
  const w = await bootWorld();
  try {
    const a = await w.app.inject({
      method: "GET",
      url: "/assets/index-doesnotexist.js",
    });
    assert.equal(a.statusCode, 404);
    assert.doesNotMatch(String(a.headers["content-type"]), /html/);
    assert.doesNotMatch(a.body, /<html/i);
    const b = await w.app.inject({
      method: "GET",
      url: "/favicon-missing.ico?x=1",
    });
    assert.equal(b.statusCode, 404);
    const signedOut = await w.app.inject({ method: "GET", url: "/api/nope" });
    assert.equal(signedOut.statusCode, 404);
    assert.equal(signedOut.headers["cache-control"], "no-store");
  } finally {
    await w.app.close();
  }
  const e = await apiEnv();
  try {
    const director = await createTestActor(e, {
      name: "Test QC director",
      roles: ["qc_director"],
    });
    const jar = await director.signIn();
    const c = await e.app.inject({
      method: "GET",
      url: "/api/nope",
      headers: { cookie: jar.cookie ?? "" },
    });
    assert.equal(c.statusCode, 404);
    assert.equal(c.json().error, "not_found");
    assert.equal(c.headers["cache-control"], "no-store");
  } finally {
    await e.app.close();
  }
});

test("static: API replies are not cached, and the files outside the public folder and dotfiles are not served", async () => {
  const w = await bootWorld();
  try {
    const h = await w.app.inject({ method: "GET", url: "/api/health" });
    assert.equal(h.headers["cache-control"], "no-store");
    for (const url of [
      "/../package.json",
      "/%2e%2e/package.json",
      "/..%2fpackage.json",
      "/assets/../../package.json",
      "/.env",
      "/.git/config",
      "/%2e%2e%2f%2e%2e%2fetc/passwd",
    ]) {
      const r = await w.app.inject({ method: "GET", url });
      assert.doesNotMatch(
        r.body,
        /"name":\s*"qc-platform"|root:x:|\[core\]/,
        url,
      );
    }
  } finally {
    await w.app.close();
  }
});

test("public config: the Calls page is offered only when the call-center module can actually run", async () => {
  const saved = process.env.CALL_HASH_KEY;
  delete process.env.CALL_HASH_KEY;
  try {
    const w = await bootWorld();
    const r = await w.app.inject({ method: "GET", url: "/api/config/public" });
    assert.equal(r.statusCode, 200);
    assert.equal(
      r.json().callCenterEnabled,
      false,
      "no caller-matching key: the sidebar must not offer a page that cannot load",
    );
  } finally {
    if (saved !== undefined) process.env.CALL_HASH_KEY = saved;
  }
});
