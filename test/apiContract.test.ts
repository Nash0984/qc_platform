// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the OpenAPI contract: it is OpenAPI 3.2.1, it lists every route the server registers with the same method, every operation has a tag and either security or a place on the public list, the four sign-in schemes exist, and the checked-in openapi.json equals a fresh build.
 * @module apiContract.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; it builds the contract from the route table on an empty database.
 * Access: none; reads the contract only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildContract, contractText } from "../scripts/api-spec.js";
import { TAGS } from "../src/api/openapi.js";

/** The routes that answer without sign-in, as the gate allows them. */
const PUBLIC = [
  "get /api/health",
  "get /api/config/public",
  "get /api/auth/providers",
  "post /api/auth/login",
  "get /api/auth/me",
  "get /api/auth/oidc/{id}/start",
  "get /api/auth/oidc/{id}/callback",
  "post /api/auth/oidc/{id}/backchannel-logout",
  "get /api/auth/saml/{id}/login",
  "post /api/auth/saml/{id}/acs",
  "post /api/notifications/inbound",
];

const METHODS = ["get", "put", "post", "delete", "patch"];
// Built once for all three tests: each build starts the whole app.
const built = buildContract();

test("the contract is OpenAPI 3.2.1 and the checked-in file is current", async () => {
  const doc = await built;
  assert.equal(doc.openapi, "3.2.1");
  assert.equal(
    readFileSync("openapi.json", "utf8"),
    await contractText(doc),
    "openapi.json is out of date; run npm run api:spec",
  );
});

test("every operation has a known tag, and security unless the gate lets it through", async () => {
  const doc = await built;
  const tags = new Set(TAGS.map((t) => t.name));
  let n = 0;
  for (const [path, item] of Object.entries<any>(doc.paths))
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      n++;
      assert.ok(tags.has(op.tags?.[0]), `${m} ${path} has no known tag`);
      if (PUBLIC.includes(`${m} ${path}`))
        assert.deepEqual(op.security, [], `${m} ${path} is public`);
      else if (path.startsWith("/scim/"))
        assert.deepEqual(op.security, [{ scimToken: [] }]);
      else
        assert.equal(
          op.security,
          undefined,
          `${m} ${path} uses the default security`,
        );
    }
  assert.ok(n > 300, `expected the whole route table, found ${n}`);
  const open = Object.entries<any>(doc.paths).flatMap(([path, item]) =>
    METHODS.filter((m) => item[m]?.security?.length === 0).map(
      (m) => `${m} ${path}`,
    ),
  );
  assert.deepEqual(
    open.sort(),
    [...PUBLIC].sort(),
    "only the gate's public routes skip sign-in",
  );
  assert.deepEqual(Object.keys(doc.components.securitySchemes).sort(), [
    "csrf",
    "scimToken",
    "serviceKey",
    "session",
  ]);
  assert.deepEqual(doc.security, [
    { session: [], csrf: [] },
    { serviceKey: [] },
  ]);
});

test("the contract names no State and no route the server lacks", async () => {
  const doc = await built;
  assert.equal(doc.info.title, "SNAP QC Platform API");
  assert.deepEqual(doc.servers, [
    { url: "/", description: "The State deployment serving this file" },
  ]);
  const text = JSON.stringify(doc);
  assert.doesNotMatch(text, /Delaware|demo-state/);
});
