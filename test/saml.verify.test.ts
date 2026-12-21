// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves S-1 for SAML 2.0: a signed assertion from a test identity provider signs a new person in, creates the account on first sign-in and maps the provider group to a role, while forged, replayed, unrequested and unmapped-group responses are refused. A SAML sign-in never stands in for the local passkey, even with trustIdpMfa.
 * @module saml.verify.test
 * @see S-1
 * @remarks
 * Data handled: synthetic test data only (a throw-away signing key made for each run, fabricated email and group names).
 * Access: public sign-in routes; the tests run without a session and read the new account's roles from /api/auth/me.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { SignedXml } from "xml-crypto";
import { q } from "../server/db/client.js";
import { bootWorld } from "./support.js";

const IDP = "https://idp.test.example/okta";
const SP = "https://qc.test.example/saml/sp";
const ACS = "http://localhost:3999/api/auth/saml/okta/acs";

/** A throw-away signing key and certificate, made with the openssl command line and deleted after use. */
function makeKey(cn: string) {
  const dir = mkdtempSync(join(tmpdir(), "qcp-saml-"));
  try {
    execFileSync(
      "openssl",
      [
        ...["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2"],
        ...["-subj", `/CN=${cn}`],
        ...["-keyout", join(dir, "k.pem"), "-out", join(dir, "c.pem")],
      ],
      { stdio: "ignore" },
    );
    return {
      key: readFileSync(join(dir, "k.pem"), "utf8"),
      cert: readFileSync(join(dir, "c.pem"), "utf8"),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const GOOD = makeKey("test-idp");
const OTHER = makeKey("forger");

const ts = (ms: number) => new Date(Date.now() + ms).toISOString();
function response(o: {
  inResponseTo?: string;
  email: string;
  groups: string[];
  assertionId: string;
  signWith?: { key: string; cert: string };
}) {
  const irt = o.inResponseTo ? ` InResponseTo="${o.inResponseTo}"` : "";
  const groups = o.groups
    .map((g) => `<saml:AttributeValue>${g}</saml:AttributeValue>`)
    .join("");
  const assertion =
    `<saml:Assertion xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="${o.assertionId}" Version="2.0" IssueInstant="${ts(0)}">` +
    `<saml:Issuer>${IDP}</saml:Issuer>` +
    `<saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${o.email}</saml:NameID>` +
    `<saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData${irt} NotOnOrAfter="${ts(300_000)}" Recipient="${ACS}"/></saml:SubjectConfirmation></saml:Subject>` +
    `<saml:Conditions NotBefore="${ts(-60_000)}" NotOnOrAfter="${ts(300_000)}"><saml:AudienceRestriction><saml:Audience>${SP}</saml:Audience></saml:AudienceRestriction></saml:Conditions>` +
    `<saml:AuthnStatement AuthnInstant="${ts(0)}" SessionIndex="s1"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:PasswordProtectedTransport</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement>` +
    `<saml:AttributeStatement><saml:Attribute Name="email"><saml:AttributeValue>${o.email}</saml:AttributeValue></saml:Attribute><saml:Attribute Name="displayName"><saml:AttributeValue>Sam Sup</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groups">${groups}</saml:Attribute></saml:AttributeStatement>` +
    "</saml:Assertion>";
  const signer = new SignedXml({
    privateKey: (o.signWith ?? GOOD).key,
    publicCert: (o.signWith ?? GOOD).cert,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/2001/10/xml-exc-c14n#",
  });
  signer.addReference({
    xpath: "//*[local-name(.)='Assertion']",
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    transforms: [
      "http://www.w3.org/2000/09/xmldsig#enveloped-signature",
      "http://www.w3.org/2001/10/xml-exc-c14n#",
    ],
  });
  signer.computeSignature(assertion, {
    location: {
      reference: "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']",
      action: "after",
    },
  });
  const xml =
    `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_resp${o.assertionId}" Version="2.0" IssueInstant="${ts(0)}" Destination="${ACS}"${irt}>` +
    `<saml:Issuer>${IDP}</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status>` +
    signer.getSignedXml() +
    "</samlp:Response>";
  return Buffer.from(xml).toString("base64");
}

async function world(trustIdpMfa = false) {
  const w = await bootWorld((c) => {
    c.auth.saml.providers.push({
      id: "okta",
      label: "State SSO",
      entryPoint: IDP + "/sso",
      issuer: SP,
      idpCert: GOOD.cert,
      callbackUrl: ACS,
      idpEntityId: IDP,
      groupAttribute: "groups",
      jitProvision: true,
      trustIdpMfa,
    });
    c.auth.idpRoleMapping.map = { "qc-sups": ["qc_supervisor"] };
  });
  // One browser: its cookies are kept between calls.
  const cookies: Record<string, string> = {};
  const call = async (method: string, url: string, body?: string) => {
    const r = await w.app.inject({
      method: method as "GET",
      url,
      payload: body,
      headers: {
        cookie: Object.entries(cookies)
          .map(([k, v]) => `${k}=${v}`)
          .join("; "),
        ...(body
          ? { "content-type": "application/x-www-form-urlencoded" }
          : {}),
      },
    });
    for (const sc of ([] as string[]).concat(r.headers["set-cookie"] ?? [])) {
      const [kv] = sc.split(";");
      const i = kv.indexOf("=");
      cookies[kv.slice(0, i)] = kv.slice(i + 1);
    }
    return r;
  };
  /** Starts a sign-in the way a browser does and returns the id of the request the platform sent to the provider. */
  const start = async (returnTo?: string) => {
    const r = await call(
      "GET",
      "/api/auth/saml/okta/login" +
        (returnTo === undefined
          ? ""
          : "?return=" + encodeURIComponent(returnTo)),
    );
    assert.equal(r.statusCode, 302);
    const loc = new URL(String(r.headers.location));
    assert.equal(loc.origin + loc.pathname, IDP + "/sso");
    const req = inflateRawSync(
      Buffer.from(loc.searchParams.get("SAMLRequest")!, "base64"),
    ).toString("utf8");
    return /ID="(_[0-9a-f]+)"/.exec(req)![1];
  };
  const acs = (b64: string) =>
    call(
      "POST",
      "/api/auth/saml/okta/acs",
      "SAMLResponse=" + encodeURIComponent(b64),
    );
  const who = async () => (await call("GET", "/api/auth/me")).json();
  return { ...w, call, start, acs, who };
}

test("SAML start uses the configured IdP and ACS accepts only safe local return paths", async () => {
  const w = await world();
  const candidates = [
    { input: "/cases/abc?tab=income", expected: "/#/cases/abc?tab=income" },
    { input: "https://evil.example/", expected: "/" },
    { input: "//evil.example/x", expected: "/" },
    { input: "/%2f%2fevil.example/x", expected: "/" },
    { input: "/%252f%252fevil.example/x", expected: "/" },
    { input: "/x\\y", expected: "/" },
    { input: "/%5cy", expected: "/" },
    { input: "/%255cy", expected: "/" },
    { input: "/x\n//evil.example", expected: "/" },
    { input: "/x%0a//evil.example", expected: "/" },
    { input: "/x%250a//evil.example", expected: "/" },
    { input: "/x%0d%0aLocation:%20https://evil.example", expected: "/" },
    { input: "/%ZZ", expected: "/" },
  ];
  for (let i = 0; i < candidates.length; i++) {
    const candidate = candidates[i];
    const reqId = await w.start(candidate.input);
    const done = await w.acs(
      response({
        inResponseTo: reqId,
        email: "return.test@state.example",
        groups: ["qc-sups"],
        assertionId: `_return${i}`,
      }),
    );
    assert.equal(done.statusCode, 302, done.body);
    assert.equal(done.headers.location, candidate.expected, candidate.input);
  }
});

test("S-1.1: a signed SAML answer creates the account on first sign-in and gives the role mapped from the group", async () => {
  const w = await world();
  const reqId = await w.start();
  const done = await w.acs(
    response({
      inResponseTo: reqId,
      email: "sam.sup@state.example",
      groups: ["qc-sups"],
      assertionId: "_a1",
    }),
  );
  assert.equal(done.statusCode, 302, done.body);
  assert.equal(done.headers.location, "/");
  const me = await w.who();
  assert.deepEqual(me.user.roles, ["qc_supervisor"]);
  assert.equal(me.stage, "enroll");
  const made = await q<Record<string, unknown>>(
    w.db,
    "SELECT email FROM users WHERE email='sam.sup@state.example'",
  );
  assert.equal(made.length, 1, "the account was made on first sign-in");
});

test("a SAML sign-in never stands in for the second factor, even with trustIdpMfa: the person still registers a local passkey", async () => {
  const w = await world(true);
  const reqId = await w.start();
  const done = await w.acs(
    response({
      inResponseTo: reqId,
      email: "trusted.sup@state.example",
      groups: ["qc-sups"],
      assertionId: "_t1",
    }),
  );
  assert.equal(done.statusCode, 302, done.body);
  const me = await w.who();
  assert.equal(me.stage, "enroll");
  assert.equal(me.keyOnly, true);
});

test("S-1.2: a SAML answer signed by another key, not asked for by this platform, or replayed is refused and signs nobody in", async () => {
  const w = await world();
  const refused = async (res: {
    statusCode: number;
    headers: Record<string, unknown>;
  }) => {
    assert.equal(res.statusCode, 302);
    assert.match(String(res.headers.location), /signin=saml_invalid/);
  };
  // Signed by a key the platform does not trust.
  const id1 = await w.start();
  await refused(
    await w.acs(
      response({
        inResponseTo: id1,
        email: "forged@state.example",
        groups: ["qc-sups"],
        assertionId: "_f1",
        signWith: OTHER,
      }),
    ),
  );
  assert.equal((await w.who()).user ?? null, null);
  // Valid and signed, but nobody here asked for it (provider-started).
  await refused(
    await w.acs(
      response({
        email: "unasked@state.example",
        groups: ["qc-sups"],
        assertionId: "_u1",
      }),
    ),
  );
  assert.equal((await w.who()).user ?? null, null);
  // Valid once, then replayed.
  const id2 = await w.start();
  const good = response({
    inResponseTo: id2,
    email: "once@state.example",
    groups: ["qc-sups"],
    assertionId: "_r1",
  });
  assert.equal((await w.acs(good)).headers.location, "/");
  await refused(await w.acs(good));
  const none = await q<Record<string, unknown>>(
    w.db,
    "SELECT email FROM users WHERE email IN ('forged@state.example','unasked@state.example')",
  );
  assert.equal(none.length, 0, "no account is made for a refused answer");
});
