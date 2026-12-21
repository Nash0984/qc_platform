// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that configured secondary application domains redirect safely.
 * @module primary_host_redirect.test
 * @remarks
 * Data handled: test-only hostnames and paths; no application data or credentials.
 * Access: local Fastify instance with no external listeners.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import Fastify from "fastify";
import {
  installPrimaryHostRedirect,
  parseRedirectHosts,
} from "../server/http/primary_host_redirect.js";

const PRIMARY = "https://qc.appliedpolicysystems.com";
const ALIAS = "qc.grahamoneill.com";

test("configured aliases are normalized and deduplicated", () => {
  assert.deepEqual(parseRedirectHosts(` ${ALIAS}, ${ALIAS.toUpperCase()} `), [
    ALIAS,
  ]);
  assert.deepEqual(parseRedirectHosts(undefined), []);
});

test("redirects alias requests to the primary origin and preserves the path", async () => {
  const app = Fastify();
  installPrimaryHostRedirect(app, PRIMARY, [ALIAS]);
  app.get("/policy/manual", () => ({ ok: true }));

  const response = await app.inject({
    method: "GET",
    url: "/policy/manual?section=rules",
    headers: { host: `${ALIAS}:443` },
  });

  assert.equal(response.statusCode, 308);
  assert.equal(
    response.headers.location,
    `${PRIMARY}/policy/manual?section=rules`,
  );
  await app.close();
});

test("does not redirect the primary or unconfigured hosts", async () => {
  const app = Fastify();
  installPrimaryHostRedirect(app, PRIMARY, [ALIAS]);
  app.get("/health", () => ({ ok: true }));

  const primary = await app.inject({
    url: "/health",
    headers: { host: "qc.appliedpolicysystems.com" },
  });
  const other = await app.inject({
    url: "/health",
    headers: { host: "unrelated.example" },
  });

  assert.equal(primary.statusCode, 200);
  assert.equal(other.statusCode, 200);
  await app.close();
});

test("does not accept an absolute request target as a redirect destination", async () => {
  const app = Fastify();
  installPrimaryHostRedirect(app, PRIMARY, [ALIAS]);

  const response = await app.inject({
    url: "//untrusted.example/path",
    headers: { host: ALIAS },
  });

  assert.equal(response.statusCode, 400);
  await app.close();
});

test("rejects invalid aliases and primary-host collisions", async () => {
  assert.throws(() => parseRedirectHosts("https://example.com"));
  const app = Fastify();
  assert.throws(() =>
    installPrimaryHostRedirect(app, PRIMARY, ["qc.appliedpolicysystems.com"]),
  );
  await app.close();
});
