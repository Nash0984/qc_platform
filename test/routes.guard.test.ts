// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Calls every route the server registers with no sign-in, and again with a made-up API key, and fails if any route other than the few public ones answers with anything but "sign in required". A new route that forgets to check who is calling fails here.
 * @module routes.guard.test
 * @see docs/AUTH_DESIGN.md
 * @remarks
 * Data handled: synthetic test data only; every request is refused before it reaches any case data.
 * Access: none - this test checks that access is refused to callers with no valid credentials.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { bootWorld } from "./support.js";

/** Public on purpose: sign-in itself, the health check, the sign-in provider list, and the three callers that carry their own credential (provider signature, SCIM token, identity-provider redirect). */
const PUBLIC = [
  /^\/api\/health$/,
  /^\/api\/config\/public$/,
  /^\/api\/auth\/login$/,
  /^\/api\/auth\/me$/,
  /^\/api\/auth\/providers$/,
  /^\/api\/auth\/(oidc|saml)\//,
  /^\/api\/notifications\/inbound$/,
  /^\/scim\/v2\//,
  /^\/api\/openapi\.json$/,
  /^\/api\/docs(\/|$)/,
];

function registeredRoutes(): { method: string; url: string }[] {
  const files = [
    "src/app.ts",
    ...readdirSync("src/routes").map((f) => `src/routes/${f}`),
  ];
  const out = new Map<string, { method: string; url: string }>();
  for (const f of files) {
    for (const m of readFileSync(f, "utf8").matchAll(
      /\b(?:app|r)\.(get|post|put|patch|delete)(?:<[^>]*>)?\(\s*['"`]([^'"`$]+)['"`]/g,
    )) {
      const url = m[2].replace(/:[A-Za-z]+/g, "x");
      if (PUBLIC.some((p) => p.test(url))) continue;
      out.set(`${m[1]} ${url}`, { method: m[1].toUpperCase(), url });
    }
  }
  return [...out.values()];
}

test("every non-public route refuses a caller who has not signed in", async () => {
  const { app } = await bootWorld();
  const routes = registeredRoutes();
  assert.ok(
    routes.length > 120,
    `expected to find the whole route table, found ${routes.length}`,
  );
  const open: string[] = [];
  for (const r of routes) {
    const res = await app.inject({
      method: r.method as "GET",
      url: r.url,
      payload: r.method === "GET" ? undefined : {},
    });
    if (res.statusCode !== 401)
      open.push(`${r.method} ${r.url} -> ${res.statusCode}`);
  }
  assert.deepEqual(
    open,
    [],
    "these routes answered a caller who is not signed in",
  );
});
test("a made-up API key does not open any route", async () => {
  const { app } = await bootWorld();
  const open: string[] = [];
  for (const r of registeredRoutes()) {
    const res = await app.inject({
      method: r.method as "GET",
      url: r.url,
      payload: r.method === "GET" ? undefined : {},
      headers: {
        authorization: "Bearer qcp_notarealkey0000000000000000000000",
      },
    });
    if (res.statusCode !== 401)
      open.push(`${r.method} ${r.url} -> ${res.statusCode}`);
  }
  assert.deepEqual(
    open,
    [],
    "these routes answered a caller with an invalid API key",
  );
});
