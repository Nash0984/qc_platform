// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file States the required behavior of rows whose code is missing or differs (X-19.12, X-19.13, X-19.14, X-21.1, X-21.3). A case still marked todo reports as failing without breaking the run. X-21.1 (outbound host list, an entry with the default port matching an address without one, checked through a full review cycle, the outbound.blocked audit row for each refused call, written only by the app whose call it was, and an interpreter service that times out leaving the request unavailable) and X-21.3 (release package manifest) are built and run as plain tests.
 * @module not_yet_built.verify.test
 * @see X-19.12; X-19.13; X-19.14; X-21.1; X-21.3
 * @remarks
 * Data handled: synthetic test data only (a made-up question, a fake model, demo cases and the rule files).
 * Access: runs as the demo reviewer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, bootWorld } from "./support.js";
import { readFileSync, readdirSync } from "node:fs";
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from "../server/config.js";
import { checkOutbound, guardFetch, hostAllowed } from "../server/outbound.js";
import { DEFAULT_RESEND_API_URL } from "../server/domain/notify/resend_email.js";
import {
  bookInterpreter,
  registerInterpreterProvider,
} from "../server/domain/interpreter_vendor.js";
import { readRuleFiles } from "../server/rules/store.js";
import { workCase } from "./case_work_fixture.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { PolicyChatService } from "../server/domain/policy_chat/service.js";
import type { ModelProvider } from "../server/domain/policy_chat/provider.js";

async function chatWith(compose: ModelProvider["compose"]) {
  const e = await apiEnv();
  const provider: ModelProvider = {
    id: "fake-model-1",
    configured: () => true,
    compose,
  };
  e.cfg.policyChat = {
    ...e.cfg.policyChat,
    enabled: true,
    provider: "fake",
    maxPassages: 6,
  };
  const chat = new PolicyChatService(
    e.db,
    e.cfg,
    e.audit,
    e.svc,
    () => "2026-10-15",
    { fake: () => provider },
  );
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
  });
  return { e, chat, p: reviewer.principal };
}

test("X-19.12: a half-covered question names the part the rules do not cover", async () => {
  const w = await chatWith(async (i) => ({
    text: "The standard deduction is in the cited passage.",
    cites: [i.passages[0].id],
  }));
  const r = await w.chat.ask(w.p, {
    question:
      "What is the standard deduction for a household, and what is the bus fare in Atlantis?",
  });
  assert.match(JSON.stringify(r.notCoveredBySources ?? ""), /bus fare/i);
});

test("X-19.12: when the model engine fails, the chat refuses and gives no weaker answer", async () => {
  const w = await chatWith(async () => {
    throw new Error("engine down");
  });
  const r = await w.chat.ask(w.p, {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(r.mode, "no_answer");
  assert.equal(r.passages.length, 0);
});

test("X-19.13: desk aids come from a generator that prints the rule edition and manual section", async () => {
  const m = await import("../server/domain/desk_aids.js");
  assert.equal(typeof m.generateDeskAid, "function");
});

test("X-19.14: filed chat exchanges carry a retention date and a hold", async () => {
  const e = await apiEnv();
  const cols = (
    await e.db.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name='policy_chat_exchanges'",
    )
  ).rows.map((r) => r.column_name);
  assert.ok(cols.includes("keep_until"));
  assert.ok(cols.includes("hold"));
});

test("X-21.1: the deployment file lists the outbound hosts the deployment may call", async () => {
  assert.ok("outboundHosts" in AgencyConfigSchema.shape);
  // The demo permits only the services it is set up to call: its local
  // document scanner, and the mail service when it has a sender address.
  // Every other host stays off the list, and even a loopback scanner is on it.
  const demo = loadStateConfig("demo");
  const scanner = demo.documents.virusScan;
  const needed = [
    ...(scanner ? [scanner.url] : []),
    ...(demo.brand.emailSender ? [DEFAULT_RESEND_API_URL] : []),
  ];
  for (const url of needed)
    assert.ok(hostAllowed(url, demo.outboundHosts), `${url} is not listed`);
  assert.equal(
    demo.outboundHosts.length,
    needed.length,
    `outboundHosts holds a host the demo does not call: ${demo.outboundHosts.join(", ")}`,
  );
  if (scanner)
    assert.ok(
      validateInvariants({ ...demo, outboundHosts: [] }).some((m) =>
        m.includes("documents.virusScan"),
      ),
    );
  for (const bad of [
    "https://api.state.example",
    "*.state.example",
    "api.state.example/v1",
  ])
    assert.equal(
      AgencyConfigSchema.shape.outboundHosts.safeParse([bad]).success,
      false,
      bad,
    );
  // Start-up check: a named AI provider whose host is not listed is refused.
  const c = loadStateConfig("demo");
  c.policyChat = { ...c.policyChat!, enabled: true, provider: "anthropic" };
  assert.ok(validateInvariants(c).some((m) => m.includes("api.anthropic.com")));
  c.outboundHosts.push("api.anthropic.com");
  assert.ok(!validateInvariants(c).some((m) => m.includes("outboundHosts")));
  // An entry with the scheme's default port matches an address that leaves the port out, and only on that scheme.
  assert.ok(
    hostAllowed("https://api.state.example/v1", ["api.state.example:443"]),
  );
  assert.ok(
    hostAllowed("http://api.state.example/v1", ["api.state.example:80"]),
  );
  assert.ok(
    !hostAllowed("http://api.state.example/v1", ["api.state.example:443"]),
  );
  assert.ok(
    !hostAllowed("https://api.state.example:8443/", ["api.state.example:443"]),
  );
  assert.ok(
    hostAllowed("https://api.state.example:8443/", ["api.state.example:8443"]),
  );
  assert.ok(
    hostAllowed("https://api.state.example:8443/", ["api.state.example"]),
  );
  // The interpreter service gets a fetch that refuses an unlisted host, so nothing is sent and the request stays open.
  let vendorCalls = 0;
  registerInterpreterProvider({
    name: "x21-vendor",
    async book(_req, ctx) {
      await ctx.fetch("https://interpreters.vendor.example/book");
      vendorCalls++;
      return { result: "booked", reference: "R1", scheduledFor: null };
    },
  });
  const req = {
    language: "es",
    serviceType: "phone",
    context: "interview",
    neededOn: null,
  };
  assert.equal(
    (
      await bookInterpreter(req, {
        provider: "x21-vendor",
        production: false,
        outboundHosts: ["llm.state.example"],
      })
    ).result,
    "unavailable",
  );
  assert.equal(vendorCalls, 0);
  // With every host blocked except the State's list, a case runs a full review cycle through release.
  const listed = "llm.state.example";
  const sent: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = guardFetch([listed], async (u: unknown) => {
    sent.push(String(u));
    return new Response("{}");
  });
  try {
    const e = await apiEnv((cfg) => {
      cfg.outboundHosts = [listed];
    });
    const scenario = await createCaseEligibilityScenario(e, {
      caseCount: 1,
      sampleMonth: "2026-08",
      localAgencyCode: "001",
      authorizedCents: 29800,
      includeStaffReferences: true,
    });
    const rev = await e.auth.principalOf(
      scenario.ids.reviewerOne,
      2,
      new Date(),
    );
    const sup = await e.auth.principalOf(
      scenario.ids.supervisor,
      2,
      new Date(),
    );
    const dir = await e.auth.principalOf(scenario.ids.director, 2, new Date());
    const [caseId] = scenario.caseIds;
    assert.ok(caseId);
    await workCase(e.svc, rev, caseId);
    await e.svc.clearance(sup, caseId, { decision: "cleared" });
    const t = await e.svc.draftTransmittal(dir, 2026);
    await e.svc.approveTransmittal(dir, t.id);
    await e.svc.recordTransmittalSent(dir, t.id);
    const row = (
      await e.db.query<{ transmitted_at: unknown }>(
        "SELECT transmitted_at FROM cases WHERE id=$1",
        [caseId],
      )
    ).rows[0];
    assert.ok(row.transmitted_at, "the case is released");
    assert.deepEqual(sent, [], "the review cycle called no outside host");
    await assert.rejects(
      globalThis.fetch("https://vendor.example/collect"),
      (err: { code?: string }) => err.code === "OUTBOUND_HOST_BLOCKED",
    );
    await globalThis.fetch(`https://${listed}/v1/messages`);
    assert.deepEqual(sent, [`https://${listed}/v1/messages`]);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("X-21.1: an interpreter service that does not answer within timeoutMs leaves the request unavailable", async () => {
  registerInterpreterProvider({
    name: "x21-silent-vendor",
    book: () => new Promise(() => undefined),
  });
  const started = Date.now();
  const r = await bookInterpreter(
    {
      language: "es",
      serviceType: "phone",
      context: "interview",
      neededOn: null,
    },
    {
      provider: "x21-silent-vendor",
      production: false,
      outboundHosts: [],
      timeoutMs: 20,
    },
  );
  assert.deepEqual(r, { result: "unavailable", provider: "x21-silent-vendor" });
  assert.ok(Date.now() - started < 5_000, "the timeout ends the wait");
});

test("X-21.1: every refused outbound call writes an outbound.blocked audit row naming the host, in the app whose call it was (NIST AU-2, AU-12)", async () => {
  const mine = await bootWorld();
  // A second app in the same process, with its own settings and database: it must not audit the first app's refusals.
  const other = await bootWorld();
  try {
    assert.throws(
      () =>
        checkOutbound("https://not-listed.example/x", mine.cfg.outboundHosts),
      /may not call not-listed\.example/,
    );
    // A call checked against a list no app built is refused and audited by no app.
    assert.throws(() => checkOutbound("https://not-listed.example/y", []));
    const blocked = (db: typeof mine.db) =>
      db
        .query<{ outcome: string; resource_id: string }>(
          "SELECT outcome, resource_id FROM audit_log WHERE action = 'outbound.blocked'",
        )
        .then((r) => r.rows);
    // The audit append runs after the refusal; wait for the row.
    let rows: { outcome: string; resource_id: string }[] = [];
    for (let i = 0; i < 50 && !rows.length; i++) {
      rows = await blocked(mine.db);
      if (!rows.length) await new Promise((r) => setTimeout(r, 20));
    }
    assert.deepEqual(rows, [
      { outcome: "deny", resource_id: "not-listed.example" },
    ]);
    assert.deepEqual(await blocked(other.db), []);
  } finally {
    await mine.app.close();
    await other.app.close();
  }
});

test("X-21.3: a release is a versioned package that lists the rule editions it carries", async () => {
  const { buildReleasePackage } =
    await import("../server/domain/release_package.js");
  const rulesDir = new URL("../settings/rules/", import.meta.url);
  const version = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  ).version;
  const input = {
    version,
    commit: "0123456789abcdef0123456789abcdef01234567",
    ruleFiles: readdirSync(rulesDir)
      .filter((f) => f.endsWith(".json"))
      .map((file) => ({
        file,
        text: readFileSync(new URL(file, rulesDir), "utf8"),
      })),
    changeNotes: {
      file: "docs/CHANGELOG.md",
      text: "## 2026-10-17 Release\n\n- A change.\n",
    },
    rulesJawnLock: {
      file: "settings/rules-jawn/release-lock.json",
      text: readFileSync(
        new URL("../settings/rules-jawn/release-lock.json", import.meta.url),
        "utf8",
      ),
    },
  };
  const m = buildReleasePackage(input);
  // The figures added from rules jawn are fixed by the lock's commit and hash, not by a settings/rules file.
  // A full git commit id: 40 lowercase hex digits. Matches "9d2c97c9ad64707c34118a30e370bbc53bca4bbf"; rejects "9d2c97c9".
  assert.match(m.rulesJawn?.commit ?? "", /^[0-9a-f]{40}$/);
  assert.equal(m.version, version);
  assert.equal(m.commit, input.commit);
  assert.equal(m.changeNotes.latest, "2026-10-17 Release");
  // Every rule edition in settings/rules, once, with its effective dates and source hash.
  const rules = readRuleFiles().filter(
    ({ rule }) => !rule.notes?.startsWith("From rules jawn"),
  );
  assert.equal(m.editions.length, rules.length);
  for (const { file, rule } of rules) {
    const ed = m.editions.filter(
      (x) =>
        x.id === rule.id &&
        x.jurisdiction === rule.jurisdiction &&
        x.effectiveFrom === rule.effective.from,
    );
    assert.equal(ed.length, 1, `${rule.id} ${rule.effective.from}`);
    assert.equal(ed[0].file, file);
    assert.equal(ed[0].effectiveTo, rule.effective.to ?? null);
    if (rule.source?.snippetHash)
      assert.equal(ed[0].sourceHash, rule.source.snippetHash);
  }
  assert.equal(m.ruleFiles.length, input.ruleFiles.length);
  // The same input gives the same package; a changed rule file changes its hashes.
  assert.deepEqual(buildReleasePackage(input), m);
  const first = input.ruleFiles[0];
  const j = JSON.parse(first.text);
  j.rules[0].effective.to = "2099-12-31";
  const changed = buildReleasePackage({
    ...input,
    ruleFiles: [
      { file: first.file, text: JSON.stringify(j) },
      ...input.ruleFiles.slice(1),
    ],
  });
  assert.notEqual(
    changed.ruleFiles.find((f) => f.file === first.file)!.sha256,
    m.ruleFiles.find((f) => f.file === first.file)!.sha256,
  );
  assert.equal(
    changed.editions.filter((x) => x.effectiveTo === "2099-12-31").length,
    1,
  );
  // A package without a version or a full commit id is refused.
  assert.throws(() => buildReleasePackage({ ...input, version: "latest" }));
  assert.throws(() => buildReleasePackage({ ...input, commit: "abc123" }));
});
