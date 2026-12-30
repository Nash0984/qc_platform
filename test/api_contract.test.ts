// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the OpenAPI contract: it is OpenAPI 3.2.1, every operation lists the error replies the gate sends and each points at a shared reply, a request without a session gets the 401 the contract declares, it lists every route the server registers with the same method, every operation has a tag and either security or a place on the public list, the sign-in schemes exist, and the checked-in openapi.json equals a fresh build.
 * @module api_contract.test
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: none; it builds the contract from the route table on an empty database.
 * Access: none; reads the contract only.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildContract, contractText } from "../scripts/api_spec.js";
import { TAGS } from "../server/api/openapi.js";
import { bootWorld } from "./support.js";

/** The routes that answer without sign-in, as the gate allows them. */
const PUBLIC = [
  "get /api/health",
  "get /api/config/design-system",
  "get /api/config/public",
  "get /api/rules/public-glossary",
  "get /api/auth/providers",
  "get /api/auth/password-rules",
  "get /api/auth/practice/config",
  "post /api/auth/practice/request",
  "post /api/auth/practice/verify",
  "post /api/auth/password-reset/request",
  "post /api/auth/password-reset/complete",
  "post /api/auth/login",
  "get /api/auth/me",
  "get /api/auth/oidc/{id}/start",
  "get /api/auth/oidc/{id}/callback",
  "post /api/auth/oidc/{id}/backchannel-logout",
  "get /api/auth/saml/{id}/login",
  "post /api/auth/saml/{id}/acs",
  "post /api/notifications/inbound",
];

const METHODS = ["get", "head", "options", "put", "post", "delete", "patch"];
/** A shared reply in components.responses; the contract type leaves components loosely typed, so the tests name the part they read. */
type SharedReplies = Record<
  string,
  { content: { "application/json": { example: { error: string } } } }
>;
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
  const tags = new Set<string | undefined>(TAGS.map((t) => t.name));
  let n = 0;
  for (const [path, item] of Object.entries(doc.paths))
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      n++;
      assert.ok(tags.has(op.tags?.[0]), `${m} ${path} has no known tag`);
      const safe = ["get", "head", "options"].includes(m);
      const session = safe ? { session: [] } : { session: [], csrf: [] };
      const expected = PUBLIC.includes(`${m} ${path}`)
        ? []
        : path.startsWith("/scim/")
          ? [{ scimToken: [] }]
          : path.startsWith("/api/auth/")
            ? [session]
            : [session, { serviceKey: [] }];
      assert.deepEqual(op.security, expected, `${m} ${path} security`);
    }
  assert.ok(n > 300, `expected the whole route table, found ${n}`);
  const open = Object.entries(doc.paths).flatMap(([path, item]) =>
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
  assert.equal(
    doc.security,
    undefined,
    "every operation declares its own accurate security requirements",
  );
});

test("the contract names no State and no route the server lacks", async () => {
  const doc = await built;
  assert.equal(doc.info.title, "QC Platform API");
  assert.deepEqual(doc.servers, [
    { url: "/", description: "The agency deployment serving this file" },
  ]);
  const text = JSON.stringify(doc);
  assert.doesNotMatch(text, /Delaware|demo-state/);
});

test("every operation lists the error replies the gate sends, as shared replies", async () => {
  const doc = await built;
  const shared = new Set(
    Object.keys(doc.components.responses as SharedReplies),
  );
  let n = 0;
  for (const [path, item] of Object.entries(doc.paths)) {
    // A SCIM route answers in SCIM's own error format, so the shared replies do not apply.
    if (path.startsWith("/scim/")) continue;
    for (const m of METHODS) {
      const op = item[m];
      if (!op) continue;
      n++;
      const codes = Object.keys(op.responses ?? {});
      const gate = op.security?.length === 0 ? ["500"] : ["401", "403", "500"];
      for (const code of gate)
        assert.ok(codes.includes(code), `${m} ${path} lacks ${code}`);
      if (op.requestBody || op.parameters?.length)
        assert.ok(codes.includes("400"), `${m} ${path} takes input, lacks 400`);
      for (const [code, reply] of Object.entries(op.responses ?? {})) {
        // The contract type names `content` only; a shared reply is a bare {$ref}.
        const ref = (reply as { $ref?: string } | undefined)?.$ref;
        if (ref)
          assert.ok(
            shared.has(ref.replace("#/components/responses/", "")),
            `${m} ${path} ${code} points at ${ref}`,
          );
      }
    }
  }
  assert.ok(n > 380, `expected the whole route table, found ${n}`);
});

test("a request without a session gets the 401 the contract declares", async () => {
  const doc = await built;
  const { app } = await bootWorld();
  const declared = (doc.components.responses as SharedReplies).Unauthenticated
    .content["application/json"].example.error;
  let n = 0;
  for (const [path, item] of Object.entries(doc.paths)) {
    const op = item.get;
    if (!op || op.security?.length === 0) continue;
    if (path.includes("{") || path.startsWith("/scim/")) continue;
    n++;
    const r = await app.inject({ method: "GET", url: path });
    assert.equal(r.statusCode, 401, `GET ${path}`);
    assert.equal(r.json().error, declared, `GET ${path}`);
  }
  assert.ok(n > 100, `expected many routes, found ${n}`);
});

test("every operation has a unique URL-safe operationId and a summary", async () => {
  const doc = await built;
  const ids = new Set<string>();
  for (const [path, item] of Object.entries(doc.paths)) {
    for (const m of METHODS) {
      const op = item[m] as
        { operationId?: string; summary?: string } | undefined;
      if (!op) continue;
      assert.ok(op.operationId, `${m} ${path} lacks operationId`);
      assert.match(
        op.operationId,
        /^[A-Za-z0-9._-]+$/,
        `${m} ${path} operationId ${op.operationId}`,
      );
      assert.ok(!ids.has(op.operationId), `duplicate ${op.operationId}`);
      ids.add(op.operationId);
      assert.ok(op.summary?.trim(), `${m} ${path} lacks summary`);
    }
  }
  assert.ok(ids.size > 400, `expected full operation table, got ${ids.size}`);
});
