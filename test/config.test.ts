// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a jurisdiction is a deployment file plus a policy file extending the shared one, that Delaware starts from its own files with no code change, how configuration is merged and open decisions are listed, that the settings check keeps gate HG-14 for privileged role grants and keeps account power in privileged roles, that the early start of the 120-day variance exclusion is off by default and needs written notice first (7 CFR 275.12(d)(2)(vii)(A)), and the policy chat's meaning-based search settings.
 * @module config.test
 * @see X-1.1/X-1.2
 * @remarks
 * Data handled: none (configuration files only).
 * Access: none - pure computation.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  AgencyConfigSchema,
  loadStateConfig,
  mergeConfig,
  roleName,
  validateInvariants,
} from "../server/config.js";

test("synthetic deployments share document policy values without changing jurisdiction policy", () => {
  for (const state of ["demo", "training", "dev-keycloak"]) {
    const config = loadStateConfig(state);
    assert.equal(config.documents?.keepDays, 1096, state);
    assert.equal(config.documents?.maxUploadBytes, 2000000, state);
  }
  assert.equal(loadStateConfig("de").documents?.keepDays, undefined);
});

test("Delaware starts from its own files: its identity, the shared roles, and no invented choices", () => {
  const de = loadStateConfig("de"),
    demo = loadStateConfig("demo");
  assert.equal(de.brand.jurisdictionId, "DE");
  assert.equal(de.brand.jurisdictionFips, "10");
  assert.equal(de.agencyId, "delaware");
  assert.deepEqual(de.roles, demo.roles, "the shared starting roles");
  assert.equal(
    de.workflow.returnedReopensAt,
    undefined,
    "Delaware has not chosen where a Regional Office return reopens, so none is set",
  );
  assert.equal(
    de.documents?.keepDays,
    undefined,
    "no retention period until Delaware sets one, so nothing is ever scheduled for disposal",
  );
  assert.notEqual(de.brand.agency, demo.brand.agency);
});
test("a State holiday that is not a calendar date is refused when the settings load, not when a deadline is counted", () => {
  const base = loadStateConfig("demo");
  assert.ok(
    AgencyConfigSchema.safeParse({
      ...base,
      workflow: { ...base.workflow, stateHolidays: ["2026-07-04"] },
    }).success,
  );
  const bad = AgencyConfigSchema.safeParse({
    ...base,
    workflow: { ...base.workflow, stateHolidays: ["July 4"] },
  });
  assert.ok(!bad.success);
  assert.match(JSON.stringify(bad.error.issues), /Use a date like 2026-07-04/);
});

test("the sign-in lock counts 3 wrong attempts in 120 minutes (IRS Publication 1075 AC-7), and the proxy count defaults to none", () => {
  const base = loadStateConfig("demo");
  assert.deepEqual(base.auth.lockout, {
    maxFailures: 3,
    lockMinutes: 15,
    windowMinutes: 120,
  });
  assert.equal(base.network.proxyHops, 0);
  assert.equal(loadStateConfig("hosted-demonstration").network.proxyHops, 1);
  const withHops = (proxyHops: number) =>
    AgencyConfigSchema.safeParse({ ...base, network: { proxyHops } });
  assert.ok(withHops(2).success);
  for (const bad of [-1, 6, 1.5]) assert.ok(!withHops(bad).success);
  assert.ok(
    !AgencyConfigSchema.safeParse({
      ...base,
      auth: {
        ...base.auth,
        lockout: { ...base.auth.lockout, windowMinutes: 0 },
      },
    }).success,
  );
});

test("merging: objects change one value, arrays are replaced whole; a loop, a missing folder or both brand modes are refused", () => {
  assert.deepEqual(
    mergeConfig({ a: { x: 1, y: 2 }, l: [1, 2] }, { a: { y: 3 }, l: [9] }),
    { a: { x: 1, y: 3 }, l: [9] },
  );
  assert.throws(
    () => loadStateConfig("nowhere"),
    /Cannot load the configuration/,
  );
  assert.throws(
    () => loadStateConfig("../etc"),
    /not a jurisdiction folder name|Cannot load/,
  );
  const d = mkdtempSync(join(tmpdir(), "st-"));
  after(() => rmSync(d, { recursive: true, force: true }));
  writeFileSync(
    join(d, "policy.json"),
    JSON.stringify({ extends: "./policy.json" }),
  );
  writeFileSync(join(d, "deployment.json"), "{}");
  assert.throws(() => loadStateConfig(d), /loop/);
  const e = mkdtempSync(join(tmpdir(), "st-"));
  after(() => rmSync(e, { recursive: true, force: true }));
  writeFileSync(
    join(e, "policy.json"),
    JSON.stringify({
      extends: join(process.cwd(), "settings/policy/base.json"),
    }),
  );
  writeFileSync(
    join(e, "deployment.json"),
    JSON.stringify({
      agencyId: "x",
      environment: "test",
      brand: {
        product: "p",
        agency: "a",
        jurisdictionFips: "10",
        jurisdictionName: "S",
        jurisdictionId: "DE",
        federalOnly: true,
        accent: "#1b1b1b",
      },
    }),
  );
  assert.throws(() => loadStateConfig(e), /federalOnly/);
});

import { openDecisions } from "../server/domain/deployment.js";
test("open decisions are read from the configuration: Delaware lists what it has not chosen, and a decided value drops off the list", () => {
  const de = loadStateConfig("de");
  const keys = openDecisions(de).map((d) => d.key);
  for (const k of [
    "identity_provider",
    "break_glass",
    "returned_reopens_at",
    "retention",
    "holidays",
    "notification_provider",
    "return_address",
    "environment",
  ])
    assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes("state_code"));
  de.workflow.returnedReopensAt = "determination";
  assert.ok(!openDecisions(de).some((d) => d.key === "returned_reopens_at"));
  assert.ok(
    openDecisions(de).find((d) => d.key === "identity_provider")!.blocksGoLive,
  );
  // Emergency access names the roles from the settings and links once, to the Emergency access page (walkthrough F14).
  const bg = openDecisions(de).find((d) => d.key === "break_glass")!;
  const holders = (perm: string) =>
    Object.entries(de.roles)
      .filter(([, r]) => r.permissions.includes(perm))
      .map(([id]) => roleName(de, id));
  for (const n of holders("breakglass:approve"))
    assert.ok(bg.who.includes(n), n);
  for (const n of holders("user:admin")) assert.ok(bg.how.includes(n), n);
  assert.equal(bg.page, "emergency");
  assert.doesNotMatch(bg.how, /configuration/i);
});

test("the API contract is public by default, a State can turn it off, and a non-yes-or-no value is refused", () => {
  assert.equal(loadStateConfig("demo").apiDocs.public, true);
  assert.equal(
    AgencyConfigSchema.shape.apiDocs.parse({ public: false }).public,
    false,
  );
  assert.throws(() =>
    AgencyConfigSchema.shape.apiDocs.parse({ public: "yes" }),
  );
});

test("the agency time zone must be a zone name; an offset such as +05:00 is refused because JavaScript and Postgres read its sign differently", () => {
  const c = loadStateConfig("demo");
  const bad = (tz: string) => {
    c.accountManagement.workHours.timeZone = tz;
    return validateInvariants(c).some((m) =>
      m.includes(
        "accountManagement.workHours.timeZone must be a time zone name",
      ),
    );
  };
  assert.equal(bad("+05:00"), true);
  assert.equal(bad("UTC+5"), true);
  assert.equal(bad("Not/AZone"), true);
  assert.equal(bad("America/New_York"), false);
  assert.equal(bad("America/Argentina/Buenos_Aires"), false);
  assert.equal(bad("UTC"), false);
});

test("agency group mappings cannot grant the reserved software-owner role", () => {
  const c = loadStateConfig("demo");
  c.auth.idpRoleMapping.map.owner = ["software_owner"];
  assert.ok(
    validateInvariants(c).some((message) =>
      message.includes("cannot grant the reserved software_owner role"),
    ),
  );
});

test("identity-provider ids cannot collide across configured sign-in providers", () => {
  const c = loadStateConfig("demo");
  const provider = {
    id: "agency",
    label: "Agency sign-in",
    issuer: "https://identity.example.test",
    clientId: "qc",
  };
  c.auth.oidc.providers = [provider, { ...provider }];
  assert.ok(
    validateInvariants(c).includes(
      "auth provider ids must be unique across OIDC and SAML",
    ),
  );
});

test("a privileged role always needs a second person: the settings check refuses a policy without gate HG-14, or with HG-14 and no fresh second factor", () => {
  const ok = loadStateConfig();
  assert.deepEqual(
    validateInvariants(ok).filter((x) => x.includes("HG-14")),
    [],
  );
  const none = loadStateConfig();
  none.humanGates = none.humanGates.filter((g) => g.id !== "HG-14");
  assert.ok(
    validateInvariants(none).some((x) => x.startsWith("gate HG-14 is missing")),
  );
  const noStepUp = loadStateConfig();
  noStepUp.humanGates.find((g) => g.id === "HG-14")!.stepUp = false;
  assert.ok(
    validateInvariants(noStepUp).some((x) => x.startsWith("HG-14: stepUp")),
  );
});

test("the settings check keeps account power privileged: user:admin holders and the HG-13 and HG-14 deciders must be privileged roles, and the HG-14 decider must not hold user:admin", () => {
  const ok = loadStateConfig();
  const admins = Object.entries(ok.roles)
    .filter(([, def]) => def.permissions.includes("user:admin"))
    .map(([id]) => id);
  const decider = ok.humanGates.find((g) => g.id === "HG-14")!.requiredRole;
  const dropAdmin = loadStateConfig();
  dropAdmin.accountManagement.privilegedRoles =
    dropAdmin.accountManagement.privilegedRoles.filter((r) => r !== admins[0]);
  assert.ok(
    validateInvariants(dropAdmin).some((x) =>
      x.includes(`must list ${admins[0]}, which holds user:admin`),
    ),
  );
  const dropDecider = loadStateConfig();
  dropDecider.accountManagement.privilegedRoles =
    dropDecider.accountManagement.privilegedRoles.filter((r) => r !== decider);
  assert.ok(
    validateInvariants(dropDecider).some((x) =>
      x.includes(`must list ${decider}, which decides HG-14`),
    ),
  );
  const both = loadStateConfig();
  new Map(Object.entries(both.roles))
    .get(decider)!
    .permissions.push("user:admin");
  assert.ok(
    validateInvariants(both).some((x) =>
      x.startsWith(`HG-14: required role ${decider} must not hold user:admin`),
    ),
  );
});

test("REV-10: no early start for the 120-day variance exclusion by default; a State may list one with its earlier written notice, and a notice on or after the start is refused", () => {
  assert.deepEqual(loadStateConfig("demo").qcVarianceExclusion, {
    earlyImplementation: [],
  });
  const block = AgencyConfigSchema.shape.qcVarianceExclusion;
  const entry = {
    provision: "89 FR 12345",
    date: "2025-06-01",
    noticeDate: "2025-05-15",
  };
  assert.deepEqual(block.parse({ earlyImplementation: [entry] }), {
    earlyImplementation: [entry],
  });
  // 7 CFR 275.12(d)(2)(vii)(A): States "must notify the appropriate FNS Regional Office, in writing, prior to implementation".
  for (const noticeDate of ["2025-06-01", "2025-06-02"])
    assert.equal(
      block.safeParse({ earlyImplementation: [{ ...entry, noticeDate }] })
        .success,
      false,
      noticeDate,
    );
  assert.equal(
    block.safeParse({ earlyImplementation: [{ ...entry, date: "06/01/2025" }] })
      .success,
    false,
  );
});

test("policyChat.search: off by default; an agency can turn it on; a wrong size, missing server details or a host off outboundHosts are refused", () => {
  const base = loadStateConfig("demo");
  assert.equal(
    base.policyChat?.search?.enabled ?? false,
    false,
    "meaning-based search is off until an agency turns it on",
  );
  const on = {
    enabled: true,
    baseUrl: "https://embed.agency.example/v1",
    model: "agency-embedding-model",
    minSimilarity: 0.4,
  };
  const withSearch = (search: object, hosts = ["embed.agency.example"]) =>
    AgencyConfigSchema.parse({
      ...base,
      outboundHosts: [...base.outboundHosts, ...hosts],
      policyChat: { ...base.policyChat, search },
    });
  const ok = withSearch(on);
  assert.deepEqual(validateInvariants(ok), []);
  assert.match(
    validateInvariants(withSearch({ enabled: true })).join(" "),
    /set baseUrl, model and minSimilarity/,
  );
  assert.match(
    validateInvariants(withSearch(on, [])).join(" "),
    /add the host of https:\/\/embed\.agency\.example\/v1 to outboundHosts/,
  );
  // The key goes to this server, so plain http and an address carrying a user or password are refused; a server on the same machine may use http.
  for (const baseUrl of [
    "http://embed.agency.example/v1",
    "https://user:pw@embed.agency.example/v1",
  ])
    assert.throws(() => withSearch({ ...on, baseUrl }), /plain https address/);
  assert.equal(
    withSearch({ ...on, baseUrl: "http://localhost:8080/v1" }, ["localhost"])
      .policyChat?.search?.baseUrl,
    "http://localhost:8080/v1",
  );
});

test("referenceDataStorage: reads the repository copy by default; an agency can read the bucket copy; a bucket without a name or cache folder, or a bad bucket name, is refused", () => {
  const base = loadStateConfig("demo");
  assert.equal(
    base.referenceDataStorage.source,
    "repo",
    "the files stay where they are until a deployment chooses the bucket",
  );
  const withStorage = (referenceDataStorage: object) =>
    AgencyConfigSchema.parse({ ...base, referenceDataStorage });
  assert.equal(base.referenceDataStorage.timeoutSeconds, 600);
  const bucket = withStorage({
    source: "bucket",
    bucket: "qc-reference-data",
    cacheDir: "/var/cache/qc-platform/reference-data",
  });
  assert.equal(bucket.referenceDataStorage.source, "bucket");
  assert.throws(
    () => withStorage({ source: "repo", timeoutSeconds: 0 }),
    /too small|>=1|at least 1/i,
  );
  assert.throws(
    () => withStorage({ source: "bucket", bucket: "qc-reference-data" }),
    /Set bucket and cacheDir when source is bucket/,
  );
  assert.throws(
    () => withStorage({ source: "bucket", cacheDir: "/var/cache/qc" }),
    /Set bucket and cacheDir when source is bucket/,
  );
  assert.throws(
    () =>
      withStorage({ source: "bucket", bucket: "Bad Bucket", cacheDir: "/x" }),
    /Use 3 to 63 lower case letters, digits, dots or hyphens/,
  );
  assert.throws(() => withStorage({ source: "ftp" }));
});

test("only the practice settings name the record-only message sender; a hosted install has none until it sets one", () => {
  assert.equal(
    loadStateConfig("hosted-demonstration").messageProvider,
    undefined,
  );
  assert.equal(loadStateConfig("training").messageProvider, "console");
});

test("production rejects plain http policyChat and embedding URLs (SEC-115)", () => {
  const cfg = loadStateConfig();
  cfg.environment = "production";
  cfg.outboundHosts = ["llm.example.test", "embed.example.test"];
  const policyChat: NonNullable<typeof cfg.policyChat> = {
    enabled: true,
    provider: "openai-compatible",
    model: "test-model",
    baseUrl: "http://llm.example.test/v1",
    maxPassages: 6,
    search: {
      enabled: true,
      baseUrl: "http://embed.example.test/v1",
      model: "embed-model",
      candidates: 20,
      rrfK: 50,
      minSimilarity: 0.5,
    },
  };
  cfg.policyChat = policyChat;
  const errs = validateInvariants(cfg);
  assert.ok(errs.some((e) => e.includes("policyChat.baseUrl")));
  assert.ok(errs.some((e) => e.includes("policyChat.search.baseUrl")));

  policyChat.baseUrl = "https://llm.example.test/v1";
  policyChat.search!.baseUrl = "https://embed.example.test/v1";
  const errsHttps = validateInvariants(cfg);
  assert.ok(!errsHttps.some((e) => e.includes("policyChat.baseUrl")));
  assert.ok(!errsHttps.some((e) => e.includes("policyChat.search.baseUrl")));
});
