// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file States the required behavior of rows whose code is missing or differs (X-19.12, X-19.13, X-19.14, X-21.1, X-21.3). Each case is marked todo, so it reports as failing without breaking the run, and turns into a pass when the feature is built.
 * @module notYetBuilt.verify.test
 * @see X-19.12; X-19.13; X-19.14; X-21.1; X-21.3
 * @remarks
 * Data handled: synthetic test data only (a made-up question and a fake model).
 * Access: runs as the demo reviewer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { AgencyConfigSchema } from "../src/config.js";
import { PolicyChatService } from "../src/domain/policyChat/service.js";
import type { ModelProvider } from "../src/domain/policyChat/provider.js";

async function chatWith(compose: ModelProvider["compose"]) {
  const e = await apiEnv();
  const provider: ModelProvider = {
    id: "fake-model-1",
    configured: () => true,
    compose,
  };
  (e.cfg as any).policyChat = {
    ...(e.cfg as any).policyChat,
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
  const id = (
    await e.db.query<{ id: string }>(
      "SELECT id FROM users WHERE email='reviewer1@demo.example'",
    )
  ).rows[0].id;
  return { e, chat, p: await e.auth.principalOf(id, 2, new Date()) };
}

test(
  "X-19.12: a half-covered question names the part the rules do not cover",
  {
    todo: "not built: ask() never names an uncovered part",
  },
  async () => {
    const w = await chatWith(async (i) => ({
      text: "The standard deduction is in the cited passage.",
      cites: [i.passages[0].id],
    }));
    const r: any = await w.chat.ask(w.p, {
      question:
        "What is the standard deduction for a household, and what is the bus fare in Atlantis?",
    });
    assert.match(JSON.stringify(r.uncovered ?? ""), /bus fare/i);
  },
);

test(
  "X-19.12: when the model engine fails, the chat refuses and gives no weaker answer",
  {
    todo: "differs: a provider error falls back to retrieval_only with passages (service.ts:342)",
  },
  async () => {
    const w = await chatWith(async () => {
      throw new Error("engine down");
    });
    const r: any = await w.chat.ask(w.p, {
      question: "What is the standard deduction for a household?",
    });
    assert.equal(r.mode, "refused");
    assert.equal(r.passages.length, 0);
  },
);

test(
  "X-19.13: desk aids come from a generator that prints the rule edition and manual section",
  {
    todo: "not built: no desk aid or handout generator exists",
  },
  async () => {
    const m = await import("../src/domain/deskAids.js" as string);
    assert.equal(typeof m.generateDeskAid, "function");
  },
);

test(
  "X-19.14: filed chat exchanges carry a retention date and a legal hold",
  {
    todo: "not built: policy_chat_exchanges has no retention or hold column",
  },
  async () => {
    const e = await apiEnv();
    const cols = (
      await e.db.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_name='policy_chat_exchanges'",
      )
    ).rows.map((r) => r.column_name);
    assert.ok(cols.includes("retention_until"));
    assert.ok(cols.includes("legal_hold"));
  },
);

test(
  "X-21.1: the deployment file lists the outbound hosts the deployment may call",
  {
    todo: "not built: no outbound host list in the deployment file",
  },
  () => {
    assert.ok("outboundHosts" in AgencyConfigSchema.shape);
  },
);

test(
  "X-21.3: a release is a versioned package that lists the rule editions it carries",
  {
    todo: "not built: no release package format",
  },
  async () => {
    const m = await import("../src/domain/releasePackage.js" as string);
    assert.equal(typeof m.buildReleasePackage, "function");
  },
);
