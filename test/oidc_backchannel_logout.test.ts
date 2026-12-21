// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests OpenID Connect Back-Channel Logout: a logout token signed by the provider ends every session of that person; tokens with the wrong audience, issuer or signature, a nonce, no logout event, or a repeated token id are refused and logged; a token for someone unknown is accepted and changes nothing.
 * @module oidc_backchannel_logout.test
 * @see DE-7.4; OpenID Connect Back-Channel Logout 1.0 sec. 2.6
 * @remarks
 * Data handled: invented test accounts and a throwaway signing key; no real data.
 * Access: none - a stand-in identity provider runs on a local port; the platform runs in an in-memory test database.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { SignJWT, exportJWK, generateKeyPair } from "jose";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import type { AgencyConfig } from "../server/config.js";
import type { AddressInfo } from "node:net";

const CLIENT = "qc-platform-test";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const { privateKey: otherKey } = await generateKeyPair("RS256");
const jwk = {
  ...(await exportJWK(publicKey)),
  kid: "k1",
  alg: "RS256",
  use: "sig",
};

/** A stand-in provider: discovery document and published keys, nothing else. */
const idp: Server = createServer((req, res) => {
  const base = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;
  res.setHeader("content-type", "application/json");
  if (req.url === "/.well-known/openid-configuration")
    return res.end(
      JSON.stringify({
        issuer: base,
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
        response_types_supported: ["code"],
        subject_types_supported: ["public"],
        id_token_signing_alg_values_supported: ["RS256"],
        backchannel_logout_supported: true,
      }),
    );
  if (req.url === "/jwks") return res.end(JSON.stringify({ keys: [jwk] }));
  res.statusCode = 404;
  return res.end("{}");
});
await new Promise<void>((r) => idp.listen(0, "127.0.0.1", r));
after(() => idp.close());
const ISSUER = `http://127.0.0.1:${(idp.address() as AddressInfo).port}`;

async function world() {
  const e = await apiEnv((c: AgencyConfig) => {
    c.auth.oidc.providers = [
      {
        id: "test",
        label: "Test provider",
        issuer: ISSUER,
        clientId: CLIENT,
        clientSecret: "x",
        allowInsecureHttp: true,
      },
    ];
    // X-21.1: the test provider is the only host this deployment may call.
    c.outboundHosts = [new URL(ISSUER).host];
  });
  const reviewer = await createTestActor(e, {
    email: "oidc-reviewer@example.test",
    name: "Test OIDC reviewer",
    roles: ["qc_reviewer"],
  });
  const uid = reviewer.id;
  await e.db.query(
    "UPDATE users SET idp_issuer=$2, idp_subject=$3 WHERE id=$1",
    [uid, ISSUER, "sub-reviewer1"],
  );
  await e.auth.newSession(uid, "full", {});
  await e.auth.newSession(uid, "full", {});
  const sessions = async () =>
    (
      await e.db.query<{ 1: unknown }>(
        "SELECT 1 FROM sessions WHERE user_id=$1 AND revoked_at IS NULL",
        [uid],
      )
    ).rows.length;
  const post = (t: string) =>
    e.app.inject({
      method: "POST",
      url: "/api/auth/oidc/test/backchannel-logout",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({ logout_token: t }).toString(),
    });
  return { e, uid, sessions, post };
}
const logoutToken = (
  over: Record<string, unknown> = {},
  opts: { key?: CryptoKey; aud?: string; iss?: string } = {},
) =>
  new SignJWT({
    events: { "http://schemas.openid.net/event/backchannel-logout": {} },
    sid: "kc-session-1",
    ...over,
  })
    .setProtectedHeader({ alg: "RS256", kid: "k1", typ: "logout+jwt" })
    .setIssuer(opts.iss ?? ISSUER)
    .setAudience(opts.aud ?? CLIENT)
    .setSubject(String(over.sub ?? "sub-reviewer1"))
    .setIssuedAt()
    .setJti(randomUUID())
    .sign(opts.key ?? privateKey);

test("a valid logout token ends every session of that person, with no cookie or CSRF token, and is logged", async () => {
  const { e, sessions, post } = await world();
  assert.equal(await sessions(), 2);
  const r = await post(await logoutToken());
  assert.equal(r.statusCode, 200);
  assert.equal(r.headers["cache-control"], "no-store");
  assert.equal(await sessions(), 0);
  const a = (
    await e.db.query<{ detail: string }>(
      "SELECT detail FROM audit_log WHERE action='auth.backchannel_logout' AND outcome='success'",
    )
  ).rows;
  const detail =
    typeof a[0].detail === "string" ? JSON.parse(a[0].detail) : a[0].detail;
  assert.equal(detail.ended, 2);
});

test("refused: wrong audience, wrong issuer, another key, a nonce, no logout event; nothing ends and each refusal is logged", async () => {
  const { e, sessions, post } = await world();
  const bad = [
    await logoutToken({}, { aud: "someone-else" }),
    await logoutToken({}, { iss: "http://127.0.0.1:1" }),
    await logoutToken({}, { key: otherKey }),
    await logoutToken({ nonce: "n" }),
    await logoutToken({ events: { other: {} } }),
    "not-a-jwt",
  ];
  for (const t of bad) assert.equal((await post(t)).statusCode, 400);
  assert.equal(await sessions(), 2);
  const denies = (
    await e.db.query<{ 1: unknown }>(
      "SELECT 1 FROM audit_log WHERE action='auth.backchannel_logout' AND outcome='deny'",
    )
  ).rows.length;
  assert.equal(denies, 6);
});

test("the same token cannot be used twice", async () => {
  const { e, uid, post } = await world();
  const t = await logoutToken();
  assert.equal((await post(t)).statusCode, 200);
  await e.auth.newSession(uid, "full", {});
  assert.equal((await post(t)).statusCode, 400, "replayed token id");
});

test("a token for a person the platform does not know is accepted and changes nothing", async () => {
  const { sessions, post } = await world();
  assert.equal(
    (await post(await logoutToken({ sub: "someone-unknown" }))).statusCode,
    200,
  );
  assert.equal(await sessions(), 2);
});

test("a request without a logout token is refused", async () => {
  const { e } = await world();
  const r = await e.app.inject({
    method: "POST",
    url: "/api/auth/oidc/test/backchannel-logout",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: "",
  });
  assert.equal(r.statusCode, 400);
});

test("a production deployment refuses an identity provider reached over plain http", async () => {
  const { loadStateConfig, validateInvariants } =
    await import("../server/config.js");
  const c = loadStateConfig("dev-keycloak");
  assert.equal(validateInvariants(c).length, 0, "fine for a test deployment");
  c.environment = "production";
  c.auth.localSignIn = "break_glass_only";
  assert.ok(validateInvariants(c).some((m) => m.includes("https")));
});
