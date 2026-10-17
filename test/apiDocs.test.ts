// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the published contract routes: /api/openapi.json and /api/docs answer without sign-in, the served contract is the checked-in one with this State's name and address filled in, and with the State setting off both ask for sign-in like any unknown address.
 * @module apiDocs.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: synthetic test configuration only.
 * Access: checks that the two contract paths are public and that the State setting closes them.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { bootWorld } from "./support.js";

test("the contract and its reference page are public, and carry this State's details", async () => {
  const { app, cfg } = await bootWorld();
  const r = await app.inject({ method: "GET", url: "/api/openapi.json" });
  assert.equal(r.statusCode, 200);
  assert.match(String(r.headers["content-type"]), /application\/openapi\+json/);
  const served = r.json();
  const file = JSON.parse(readFileSync("openapi.json", "utf8"));
  assert.equal(served.info.title, `${cfg.brand.product} API`);
  assert.deepEqual(served.servers, [
    { url: "http://localhost:3999", description: cfg.brand.stateName },
  ]);
  assert.deepEqual(served.paths, file.paths);
  assert.deepEqual(served.components, file.components);
  const page = await app.inject({ method: "GET", url: "/api/docs/" });
  assert.equal(page.statusCode, 200);
  assert.match(page.body, /swagger/i);
  const ui = await app.inject({ method: "GET", url: "/api/docs/json" });
  assert.deepEqual(ui.json().paths, file.paths);
});

test("a State that turns the contract off serves neither path", async () => {
  const { app } = await bootWorld((c) => {
    c.apiDocs.public = false;
  });
  for (const url of ["/api/openapi.json", "/api/docs/", "/api/docs/json"]) {
    const r = await app.inject({ method: "GET", url });
    // No route answers, and like any unknown /api address it asks for sign-in, so it reveals nothing (NIST SP 800-228 REC-API-23).
    assert.equal(r.statusCode, 401, url);
  }
});
