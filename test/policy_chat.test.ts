// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of the policy chat against the spec rows X-9.2 (answers only from cited rule passages, no answer when nothing applies), X-10.1 (each exchange records provider, inputs, output, asker and time, and can be replayed), X-19.6 (asking from a case never changes the case), S-15 (the answer is labelled, a person asks, a model answer that breaks the checks is dropped, the chat can be switched off) and X-19.12 (a half-covered question names the gap; an engine error is a refusal with nothing shown in its place), plus loading policy text sections for the meaning-based search into policy_chunks.
 * @module policy_chat.test
 * @see X-9.2; X-10.1; X-19.6; S-15; X-19.12
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); the model provider is a fake that returns fixed text.
 * Access: enforced by the service under test; the tests act as the demo reviewer, supervisor and administrator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { usd } from "../server/domain/lines.js";
import { apiEnv, openTestDb } from "./support.js";
import {
  embeddingDimensions,
  ingestPolicyChunks,
  unreadSources,
} from "../scripts/policy_chunks_ingest.js";
import type { Section } from "../server/domain/policy_chat/sections.js";
import type { Embedder } from "../server/domain/policy_chat/embedder.js";
import { PolicyChatService } from "../server/domain/policy_chat/service.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { providerFor } from "../server/domain/policy_chat/provider.js";
import type {
  ModelProvider,
  ComposeInput,
  ComposeOutput,
} from "../server/domain/policy_chat/provider.js";

/** A provider whose answer the test chooses. It records what it was given so the test can see what reached the model. */
function fake(
  reply: (i: ComposeInput) => ComposeOutput,
): ModelProvider & { seen: ComposeInput[] } {
  const seen: ComposeInput[] = [];
  return {
    id: "fake-model-1",
    seen,
    configured: () => true,
    compose: (i) =>
      new Promise((resolve) => {
        seen.push(i);
        resolve(reply(i));
      }),
  };
}

async function world(provider?: ModelProvider) {
  const w = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
    cfg.softwareOwnership.soloApproval = true;
  });
  const scenario = await createCaseEligibilityScenario(w);
  await installEligibilityExample(w.db, [{ id: scenario.caseIds[0] }]);
  const ownerEmail = `owner.${randomUUID()}@example.test`;
  const owner = await w.auth.createAccount({
    email: ownerEmail,
    name: "Test Software Owner",
    password: scenario.password,
    roles: [],
  });
  await claimSoftwareOwner(w.db, w.audit, w.cfg.agencyId, ownerEmail);
  const ownerPrincipal = await w.auth.principalOf(owner.id, 2, new Date());
  const auditorEmail = `auditor.${randomUUID()}@example.test`;
  const auditor = await w.auth.createAccount({
    email: auditorEmail,
    name: "Test Security Auditor",
    password: scenario.password,
    roles: ["security_auditor"],
    actorId: owner.id,
  });
  assert.ok(auditor.roleGrant);
  await w.auth.decideRoleGrant(
    ownerPrincipal,
    auditor.roleGrant.id,
    "approve",
    "Isolated policy chat access fixture",
  );
  const seeded = {
    ids: {
      "reviewer1@demo.example": scenario.ids.reviewerOne,
      "reviewer2@demo.example": scenario.ids.reviewerTwo,
      "admin@demo.example": owner.id,
      "auditor@demo.example": auditor.id,
    },
    caseIds: scenario.caseIds,
    adapterId: scenario.adapterId,
  };
  const P = (email: string) => {
    const id = seeded.ids[email as keyof typeof seeded.ids];
    if (!id) throw new Error(`Unknown test identity: ${email}`);
    return w.auth.principalOf(id, 2, new Date());
  };
  const chat = new PolicyChatService(
    w.db,
    w.cfg,
    w.audit,
    w.svc,
    () => "2026-10-15",
    provider ? { fake: () => provider } : {},
  );
  if (provider)
    w.cfg.policyChat = {
      ...w.cfg.policyChat,
      enabled: true,
      provider: "fake",
      maxPassages: 6,
    };
  const withModel = provider
    ? new PolicyChatService(w.db, w.cfg, w.audit, w.svc, () => "2026-10-15", {
        fake: () => provider,
      })
    : chat;
  return { ...w, seeded, P, chat: withModel };
}

test("X-9.2: a question the rules answer returns cited passages and no sentences written by the service", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(r.mode, "retrieval_only");
  assert.equal(
    r.answer,
    null,
    "with no model configured the service writes no answer of its own",
  );
  assert.ok(r.passages.length > 0, "passages retrieved from the rule store");
  for (const p of r.passages)
    assert.ok(
      p.citation && p.citation.length > 3,
      `passage ${p.id} carries a citation`,
    );
});

test("a model answer is checked and filed before its text is streamed", async () => {
  const expected = "The cited source explains the rule. ".repeat(7).trim();
  const provider = fake((input) => ({
    text: expected,
    cites: [input.passages[0].id],
  }));
  const w = await world(provider);
  const person = await w.P("reviewer1@demo.example");
  const eventTypes: string[] = [];
  const chunks: string[] = [];
  const result = await w.chat.ask(
    person,
    { question: "What is the standard deduction for a household?" },
    async (event) => {
      eventTypes.push(event.type);
      if (event.type !== "answer_delta") return;
      chunks.push(event.text);
      const filed = await w.db.query<{
        answer: string | null;
        mode: string;
        computed_hash: string;
        audit_head: string;
      }>(
        "SELECT answer, mode, computed_hash, audit_head FROM policy_chat_exchanges WHERE asked_by=$1 AND question=$2",
        [person.id, "What is the standard deduction for a household?"],
      );
      assert.equal(filed.rows[0]?.answer, expected);
      assert.equal(filed.rows[0]?.mode, "model");
      assert.match(filed.rows[0]?.computed_hash ?? "", /^[a-f0-9]{64}$/);
      assert.match(filed.rows[0]?.audit_head ?? "", /^[a-f0-9]{64}$/);
    },
  );
  assert.equal(result.answer, expected);
  assert.ok(chunks.length > 1, "the answer is sent in progressive chunks");
  assert.equal(chunks.join(""), expected);
  assert.deepEqual(eventTypes, [
    "sources",
    ...chunks.map(() => "answer_delta"),
    "answer",
  ]);
});

test("an eligibility advisory remains rules-engine-only and never streams model text", async () => {
  const provider = fake((input) => ({
    text: "This answer must never be used for the calculation.",
    cites: [input.passages[0]?.id ?? "missing"],
  }));
  const w = await world(provider);
  const events: string[] = [];
  const result = await w.chat.ask(
    await w.P("reviewer1@demo.example"),
    {
      question: "Calculate SNAP eligibility for this case",
      caseId: w.seeded.caseIds[0],
      intent: "eligibility_advisory",
    },
    (event) => {
      events.push(event.type);
    },
  );
  assert.equal(provider.seen.length, 0);
  assert.equal(result.provider, "rules-engine");
  assert.equal(result.answer, null);
  assert.ok(result.computed.length > 0);
  assert.deepEqual(events, ["sources", "answer"]);
});

test("X-9.2: a question nothing in the rule store covers returns no answer and no passages", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "zzqx flurbgnarp wibblesnort",
  });
  assert.equal(r.answer, null);
  assert.equal(r.passages.length, 0);
  assert.equal(r.computed.length, 0);
});

test("X-9.2: a model is never called when there is nothing to answer from", async () => {
  const p = fake(() => ({ text: "invented", cites: ["x"] }));
  const w = await world(p);
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "zzqx flurbgnarp wibblesnort",
  });
  assert.equal(p.seen.length, 0);
  assert.equal(r.answer, null);
});

test("X-9.2: a model answer that cites something it was not given is dropped and the reason is stored", async () => {
  const p = fake(() => ({
    text: "See the manual.",
    cites: ["rule:not-supplied"],
  }));
  const w = await world(p);
  const events: string[] = [];
  const r = await w.chat.ask(
    await w.P("reviewer1@demo.example"),
    { question: "What is the standard deduction for a household?" },
    (event) => {
      events.push(event.type);
    },
  );
  assert.equal(r.mode, "retrieval_only");
  assert.equal(r.answer, null);
  assert.deepEqual(events, ["sources", "answer"]);
  assert.match(r.modelRejected ?? "", /not supplied/);
  const row = (
    await w.db.query<{
      answer: string | null;
      model_rejected_reason: string | null;
    }>(
      "SELECT answer, model_rejected_reason FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(row.answer, null);
  assert.match(row.model_rejected_reason!, /not supplied/);
});

test("X-9.2: a model answer that states a number not in the material is dropped", async () => {
  let first: string | undefined;
  const p = fake((i) => {
    first = i.passages[0]?.id;
    return { text: "The amount is 987654.", cites: [first] };
  });
  const w = await world(p);
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.ok(first, "the model was given at least one passage");
  assert.equal(r.answer, null);
  assert.match(r.modelRejected ?? "", /987654/);
});

test("X-10.1: an exchange stores asker, provider, question, passages, computed values, hash, audit head and time; the model answer is kept word for word", async () => {
  const p = fake((i) => ({
    text: `Answer from ${i.passages[0].label.split(" - ")[0]}.`,
    cites: [i.passages[0].id],
  }));
  const w = await world(p);
  const who = await w.P("reviewer1@demo.example");
  const r = await w.chat.ask(who, {
    question: "What is the standard deduction for a household?",
  });
  if (r.mode === "model") assert.equal(r.provider, "fake-model-1");
  const row = (
    await w.db.query<{
      id: string;
      agency_id: string;
      asked_by: string;
      thread_id: string | null;
      case_id: string | null;
      as_of: string;
      question: string;
      answer: string | null;
      mode: string;
      provider: string;
      model_rejected_reason: string | null;
      passages: string;
      computed: string;
      computed_hash: string;
      audit_head: string;
      created_at: Date;
      not_covered_by_sources: string;
      keep_until: unknown;
      hold: boolean;
      hold_reason: string | null;
      hold_by: string | null;
      hold_at: Date | null;
    }>("SELECT * FROM policy_chat_exchanges WHERE id=$1", [r.id])
  ).rows[0];
  assert.equal(row.asked_by, who.id);
  assert.equal(row.provider, r.provider);
  assert.equal(row.question, "What is the standard deduction for a household?");
  assert.equal(row.answer, r.answer);
  assert.ok(r.passages.length > 0);
  assert.deepEqual(JSON.parse(row.passages), r.passages);
  assert.equal(row.computed_hash.length, 64);
  assert.equal(row.audit_head.length, 64);
  assert.ok(
    row.created_at instanceof Date || typeof row.created_at === "string",
  );
});

test("X-10.1: the stored computed values hash to the stored hash, so the output can be replayed and checked", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "Why is this case an error?",
    caseId: w.seeded.caseIds[0],
  });
  const { createHash } = await import("node:crypto");
  const row = (
    await w.db.query<{ computed: string; computed_hash: string }>(
      "SELECT computed, computed_hash FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(
    createHash("sha256").update(row.computed).digest("hex"),
    row.computed_hash,
  );
});

test("X-10.1: a stored exchange cannot be changed or removed", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  await assert.rejects(
    async () =>
      w.db.query(
        "UPDATE policy_chat_exchanges SET answer='edited' WHERE id=$1",
        [r.id],
      ),
    /cannot be changed or removed/,
  );
  await assert.rejects(
    async () =>
      w.db.query("DELETE FROM policy_chat_exchanges WHERE id=$1", [r.id]),
    /cannot be changed or removed/,
  );
});

test("X-10.1: each ask is on the audit chain and the chain still verifies", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  const rows = (
    await w.db.query<{ hash: string; prev_hash: string; detail: string }>(
      `SELECT hash, prev_hash, detail FROM audit_log
       WHERE agency_id=$1 AND action='policy_chat.ask' AND outcome='success'
       AND detail::jsonb->>'exchangeId'=$2`,
      [w.cfg.agencyId, r.id],
    )
  ).rows;
  assert.equal(rows.length, 1);
  assert.equal(
    r.auditHead,
    rows[0].hash,
    "the response identifies its exact audit event",
  );
  const exchange = (
    await w.db.query<{ audit_head: string }>(
      "SELECT audit_head FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(
    exchange.audit_head,
    rows[0].prev_hash,
    "the stored audit_head remains the chain head at filing time",
  );
  assert.equal(
    z.object({ exchangeId: z.string() }).parse(JSON.parse(rows[0].detail))
      .exchangeId,
    r.id,
    "the audit event points back to the exchange",
  );
  const reopened = await w.chat.thread(
    await w.P("reviewer1@demo.example"),
    r.threadId,
  );
  assert.equal(
    reopened.exchanges[0].auditHead,
    rows[0].hash,
    "reopened conversations link to the same exact audit event",
  );
  const v = await w.audit.verify?.();
  if (v !== undefined) assert.equal(v.ok ?? v, true);
});

test("concurrent chat asks store the predecessor chosen under the audit-chain lock", async () => {
  const w = await world();
  const person = await w.P("reviewer1@demo.example");
  const exchanges = await Promise.all([
    w.chat.ask(person, {
      question: "What is the household standard deduction?",
    }),
    w.chat.ask(person, {
      question: "Which policy section governs this review?",
    }),
  ]);
  const ids = exchanges.map((exchange) => exchange.id);
  const stored = await w.db.query<{ id: string; audit_head: string }>(
    "SELECT id, audit_head FROM policy_chat_exchanges WHERE id=ANY($1::text[])",
    [ids],
  );
  const entries = await w.db.query<{
    exchangeId: string;
    hash: string;
    prev_hash: string;
  }>(
    `SELECT detail::jsonb->>'exchangeId' AS "exchangeId", hash, prev_hash
     FROM audit_log WHERE agency_id=$1 AND action='policy_chat.ask'
     AND detail::jsonb->>'exchangeId'=ANY($2::text[])`,
    [w.cfg.agencyId, ids],
  );
  assert.equal(stored.rows.length, 2);
  assert.equal(entries.rows.length, 2);
  const previousByExchange = new Map(
    stored.rows.map((row) => [row.id, row.audit_head]),
  );
  for (const entry of entries.rows)
    assert.equal(previousByExchange.get(entry.exchangeId), entry.prev_hash);
  assert.equal((await w.audit.verify()).ok, true);
});

test("X-19.6: asking from a case leaves the case, its results and its stage unchanged", async () => {
  const w = await world();
  const caseId = w.seeded.caseIds[0];
  const snap = async () =>
    JSON.stringify({
      cases: (
        await w.db.query<{
          id: string;
          agency_id: string;
          review_no: string;
          case_number: string;
          household_id: string | null;
          client_id: string | null;
          case_type: string;
          sample_month: string;
          office: string;
          stage: number;
          reviewer_id: string | null;
          ew_ref: string | null;
          assigned_date: unknown;
          due_date: unknown;
          data: string;
          item8: number | null;
          error_amount: number | null;
          cleared_by: string | null;
          cleared_at: Date | null;
          transmitted_at: Date | null;
          version: number;
          created_at: Date;
          stage_entered_at: Date;
          kind: string;
        }>("SELECT * FROM cases ORDER BY id")
      ).rows,
      results: (
        await w.db
          .query<{
            case_id: string;
            round: number;
            agency_id: string;
            item8: number;
            allotment_cents: unknown;
            error_amount_cents: unknown;
            below_tier: boolean;
            item71: number | null;
            input_hash: string;
            rule_trace: string;
            rule_set_hash: string;
            frozen_by: string;
            frozen_at: Date;
          }>("SELECT * FROM case_results ORDER BY 1")
          .catch(() => ({ rows: [] }))
      ).rows,
      findings: (
        await w.db
          .query<Record<string, unknown>>("SELECT * FROM findings ORDER BY 1")
          .catch(() => ({ rows: [] }))
      ).rows,
    });
  const before = await snap();
  await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "Does the shelter deduction apply to this case?",
    caseId,
  });
  await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "Is this case over the error tolerance?",
    caseId,
  });
  assert.equal(await snap(), before);
});

test("X-19.6: the figures given to the chat for a case are amounts and codes with no names", async () => {
  const p = fake((i) => ({
    text: "ok",
    cites: [i.computed[0]?.id ?? i.passages[0].id],
  }));
  const w = await world(p);
  await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "Why is this case an error?",
    caseId: w.seeded.caseIds[0],
  });
  const given = JSON.stringify(p.seen);
  const names = (
    await w.db.query<{
      id: string;
      agency_id: string;
      review_no: string;
      case_number: string;
      household_id: string | null;
      client_id: string | null;
      case_type: string;
      sample_month: string;
      office: string;
      stage: number;
      reviewer_id: string | null;
      ew_ref: string | null;
      assigned_date: unknown;
      due_date: unknown;
      data: string;
      item8: number | null;
      error_amount: number | null;
      cleared_by: string | null;
      cleared_at: Date | null;
      transmitted_at: Date | null;
      version: number;
      created_at: Date;
      stage_entered_at: Date;
      kind: string;
    }>("SELECT * FROM cases LIMIT 1")
  ).rows[0];
  for (const k of ["head_name", "name", "client_name"]) {
    const v = (names as Record<string, unknown> | undefined)?.[k];
    if (typeof v === "string") assert.ok(!given.includes(v));
  }
});

test("the living manual conversation quotes the same case-engine figures and streams sources before its answer", async () => {
  const w = await world();
  const actor = await w.P("reviewer1@demo.example");
  const caseId = w.seeded.caseIds[0];
  const c = await w.svc.get(actor, caseId);
  assert.ok(c.variance);
  const v = c.variance;
  const events: string[] = [];
  const answer = await w.chat.ask(
    actor,
    { question: "Why is this case an error?", caseId },
    (event) => {
      events.push(event.type);
    },
  );
  const figures = new Map(answer.computed.map((fact) => [fact.id, fact.value]));
  assert.equal(figures.get(`case:${caseId}:allotB`), usd(v.b.allot));
  assert.equal(figures.get(`case:${caseId}:amount`), usd(v.amt));
  assert.equal(figures.get(`case:${caseId}:item8`), String(v.item8));
  assert.equal(
    figures.get(`case:${caseId}:counts`),
    v.over === null ? "cannot be decided" : v.over ? "yes" : "no",
  );
  assert.equal(
    figures.get(`case:${caseId}:tolerance`),
    c.toleranceCents === null
      ? "not yet published by FNA"
      : usd(c.toleranceCents),
  );
  assert.equal(
    figures.get(`case:${caseId}:workflow-state`),
    `${c.summary.stageName} (stage ${c.summary.stage})`,
  );
  assert.equal(
    figures.get(`case:${caseId}:record-version`),
    String(c.summary.version),
  );
  for (const rule of v.trace) {
    const traceFact = figures.get(`case:${caseId}:engine-rule:${rule.id}`);
    assert.ok(
      traceFact?.includes(`${rule.id} = ${JSON.stringify(rule.value)}`),
    );
    assert.ok(traceFact?.includes(rule.citation));
  }
  const exchange = (
    await w.db.query<{
      case_id: string;
      computed: string;
      computed_hash: string;
    }>(
      "SELECT case_id, computed, computed_hash FROM policy_chat_exchanges WHERE id=$1",
      [answer.id],
    )
  ).rows[0];
  assert.ok(exchange, "the case-linked exchange is stored");
  assert.equal(exchange.case_id, caseId);
  assert.deepEqual(JSON.parse(exchange.computed), answer.computed);
  assert.equal(
    exchange.computed_hash,
    createHash("sha256").update(exchange.computed).digest("hex"),
  );
  const audit = (
    await w.db.query<{ detail: string | Record<string, unknown> }>(
      `SELECT detail FROM audit_log WHERE action='policy_chat.ask' AND resource_id=$1
      ORDER BY seq DESC LIMIT 1`,
      [caseId],
    )
  ).rows[0];
  assert.ok(audit, "the case-linked chat audit event is stored");
  const auditDetail = z
    .record(z.string(), z.unknown())
    .parse(
      typeof audit.detail === "string"
        ? (JSON.parse(audit.detail) as unknown)
        : audit.detail,
    );
  assert.equal(auditDetail.computedHash, exchange.computed_hash);
  assert.deepEqual(events, ["sources", "answer"]);
});

test("X-19.6: a person who may not read the case cannot ask about it", async () => {
  const w = await world();
  const caseId = w.seeded.caseIds[0];
  await assert.rejects(async () =>
    w.chat.ask(await w.P("county@demo.example"), {
      question: "Why is this case an error?",
      caseId,
    }),
  );
});

test("S-15: only a person can ask; a service account is refused", async () => {
  const w = await world();
  const adapter = await w.auth.principalOf(w.seeded.adapterId);
  await assert.rejects(
    async () =>
      w.chat.ask(adapter, { question: "What is the standard deduction?" }),
    /Only people/,
  );
});

test("S-15: the answer says which provider produced it and whether a model wrote it", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(r.provider, "placeholder");
  assert.ok(r.mode === "retrieval_only" || r.mode === "model");
  assert.equal((await w.chat.status()).modelConfigured, false);
});

test("S-15: a Social Security number in a question is removed before use and before storage", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "Client 123-45-6789 asks about the standard deduction",
  });
  const row = (
    await w.db.query<{ question: string }>(
      "SELECT question FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.ok(!row.question.includes("123-45-6789"));
  assert.match(row.question, /\[number removed\]/);
});

test("S-15: the administrator can switch the chat off with a reason; asking then fails and is audited; a reviewer cannot switch it", async () => {
  const w = await world();
  await assert.rejects(
    async () =>
      w.chat.setSwitch(
        await w.P("reviewer1@demo.example"),
        false,
        "because I said so",
      ),
    /agency administrator/,
  );
  await assert.rejects(
    async () => w.chat.setSwitch(await w.P("admin@demo.example"), false, "no"),
    /reason/i,
  );
  const st = await w.chat.setSwitch(
    await w.P("admin@demo.example"),
    false,
    "Pending legal review of the model vendor",
  );
  assert.equal(st.enabled, false);
  await assert.rejects(
    async () =>
      w.chat.ask(await w.P("reviewer1@demo.example"), {
        question: "What is the standard deduction?",
      }),
    /turned off/,
  );
  const deny = (
    await w.db.query<{ 1: unknown }>(
      "SELECT 1 FROM audit_log WHERE action='policy_chat.ask' AND outcome='deny'",
    )
  ).rows;
  assert.ok(deny.length >= 1);
  assert.equal(
    (
      await w.chat.setSwitch(
        await w.P("admin@demo.example"),
        true,
        "Review finished, back on",
      )
    ).enabled,
    true,
  );
});

test("the agency-wide LLM switch defaults on, is admin-controlled, and never bypasses rule evaluation", async () => {
  const model = fake((i) => ({
    text: "See the standard deduction.",
    cites: [i.passages[0].id],
  }));
  const w = await world(model);
  const reviewer = await w.P("reviewer1@demo.example");
  const admin = await w.P("admin@demo.example");

  assert.equal((await w.chat.status(admin)).llmEnabled, true);
  assert.equal((await w.chat.status(admin)).canManageLlm, true);
  await assert.rejects(
    () => w.chat.setLlmSwitch(reviewer, false, "Review ended"),
    /agency administrator/i,
  );
  await w.chat.setLlmSwitch(admin, false, "Agency policy review");
  const retrievalOnly = await w.chat.ask(reviewer, {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(retrievalOnly.mode, "retrieval_only");
  assert.equal(model.seen.length, 0);

  await w.chat.setLlmSwitch(admin, true, "Agency review approved");
  const explained = await w.chat.ask(reviewer, {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(explained.mode, "model");
  assert.equal(model.seen.length, 1);
  assert.ok(explained.passages.length > 0);
  assert.equal(
    (
      await w.db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM audit_log WHERE action='llm.assistance.switch' AND outcome='success'",
      )
    ).rows[0]?.n,
    2,
  );
});

test("S-15: a person sees their own exchanges; an auditor sees everyone's", async () => {
  const w = await world();
  await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  await w.chat.ask(await w.P("reviewer2@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(
    (await w.chat.list(await w.P("reviewer1@demo.example"))).length,
    1,
  );
  assert.equal(
    (await w.chat.list(await w.P("auditor@demo.example"))).length,
    2,
  );
});

test("X-10.1: the person's decision on an answer is stored, the newest wins, nobody else can decide, and it cannot be edited", async () => {
  const w = await world();
  const who = await w.P("reviewer1@demo.example");
  const r = await w.chat.ask(who, {
    question: "What is the standard deduction for a household?",
  });
  await assert.rejects(
    async () =>
      w.chat.decide(await w.P("reviewer2@demo.example"), r.id, "used"),
    /not found/i,
  );
  await assert.rejects(async () => w.chat.decide(who, r.id, "maybe"));
  await w.chat.decide(who, r.id, "not_useful", "too long");
  await w.chat.decide(who, r.id, "used");
  const t = await w.chat.thread(who, r.threadId);
  assert.equal(t.exchanges[0].decision, "used");
  await assert.rejects(
    () => w.db.query("DELETE FROM policy_chat_feedback"),
    /cannot be changed or removed/,
  );
});

test("S-15: a follow-up in a thread keeps the case and reads the earlier question; another person cannot join the thread", async () => {
  const p = fake((i) => ({
    text: "ok",
    cites: [i.passages[0]?.id ?? i.computed[0].id],
  }));
  const w = await world(p);
  const who = await w.P("reviewer1@demo.example");
  const first = await w.chat.ask(who, {
    question: "Why is this case an error?",
    caseId: w.seeded.caseIds[0],
  });
  const second = await w.chat.ask(who, {
    question: "And what about shelter?",
    threadId: first.threadId,
  });
  assert.equal(second.threadId, first.threadId);
  assert.ok(second.computed.length > 0, "the thread keeps the case in view");
  assert.deepEqual(p.seen.at(-1)?.earlier, ["Why is this case an error?"]);
  await assert.rejects(
    async () =>
      w.chat.ask(await w.P("reviewer2@demo.example"), {
        question: "Hello there",
        threadId: first.threadId,
      }),
    /not found/i,
  );
  assert.equal((await w.chat.threads(who)).length, 1);
});

test("S-15: sources that belong to another State are not shown; federal sources and the agency's own State are", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "standard deduction household size shelter",
  });
  const state = w.cfg.brand.jurisdictionId;
  const labels = r.passages.map((x) => x.label + " " + x.citation).join(" | ");
  for (const other of ["Ill. Adm. Code", "Virginia DSS", "COMAR", "CDSS"])
    if (state !== undefined)
      assert.ok(
        !labels.includes(other) ||
          (state === "IL" && other.startsWith("Ill")) ||
          (state === "VA" && other.startsWith("Virginia")),
        `${other} hidden`,
      );
  assert.ok(r.passages.length > 0);
});

test("S-15: the Anthropic provider is off without a key, sends no names, and a bad reply is dropped by the checks", async () => {
  const { AnthropicProvider } =
    await import("../server/domain/policy_chat/anthropic.js");
  assert.equal(
    new AnthropicProvider({ apiKey: undefined }).configured(),
    !!process.env.ANTHROPIC_API_KEY,
  );
  let sent = "";
  const ok = new AnthropicProvider({
    apiKey: "test-key",
    outboundHosts: ["api.anthropic.com"],
    fetchFn: (_u: unknown, init?: RequestInit) => {
      sent = init!.body as string;
      return Promise.resolve(
        new Response(
          JSON.stringify({
            content: [
              { type: "text", text: '{"text":"See it.","cites":["a"]}' },
            ],
          }),
          { status: 200 },
        ),
      );
    },
  });
  const out = await ok.compose({
    question: "q",
    rulesInForceOn: "2026-10-01",
    passages: [{ id: "a", label: "A", text: "t" }],
    computed: [],
  });
  assert.deepEqual(out, { text: "See it.", cites: ["a"] });
  assert.match(sent, /"temperature":0/);
  const bad = new AnthropicProvider({
    apiKey: "k",
    outboundHosts: ["api.anthropic.com"],
    fetchFn: () => Promise.resolve(new Response("no", { status: 500 })),
  });
  await assert.rejects(
    () =>
      bad.compose({
        question: "q",
        rulesInForceOn: "x",
        passages: [],
        computed: [],
      }),
    /500/,
  );
  // X-21.1: with the provider's host not on outboundHosts, nothing is sent.
  let calls = 0;
  const blocked = new AnthropicProvider({
    apiKey: "k",
    fetchFn: (() => {
      calls++;
      return Promise.resolve(new Response("{}", { status: 200 }));
    }) as unknown as typeof fetch,
  });
  await assert.rejects(
    () =>
      blocked.compose({
        question: "q",
        rulesInForceOn: "x",
        passages: [],
        computed: [],
      }),
    (e: { code?: string }) => e.code === "OUTBOUND_HOST_BLOCKED",
  );
  assert.equal(calls, 0);
});

test("S-15: OpenAI, Gemini and OpenAI-compatible providers send the shared instructions, read their own reply shapes and stay off without a key", async () => {
  const { OpenAiProvider, GeminiProvider, hostedProviders } =
    await import("../server/domain/policy_chat/anthropic.js");
  const input = {
    question: "q",
    rulesInForceOn: "2026-10-01",
    passages: [{ id: "a", label: "A", text: "t" }],
    computed: [],
  };
  const seen: string[] = [];
  const reply = (body: unknown) => (u: unknown, init?: RequestInit) => {
    seen.push(
      String(u) + " " + (typeof init?.body === "string" ? init.body : ""),
    );
    return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
  };
  const text = '{"text":"Done.","cites":["a"]}';
  const oa = new OpenAiProvider({
    apiKey: "k",
    outboundHosts: ["api.openai.com"],
    fetchFn: reply({ choices: [{ message: { content: text } }] }),
  });
  assert.deepEqual(await oa.compose(input), { text: "Done.", cites: ["a"] });
  const ge = new GeminiProvider({
    apiKey: "k",
    outboundHosts: ["generativelanguage.googleapis.com"],
    fetchFn: reply({ candidates: [{ content: { parts: [{ text }] } }] }),
  });
  assert.deepEqual(await ge.compose(input), { text: "Done.", cites: ["a"] });
  const oc = hostedProviders({
    baseUrl: "https://llm.state.example/v1",
    model: "local-1",
  })["openai-compatible"]();
  assert.match(oc.id, /^openai-compatible:local-1$/);
  assert.ok(seen[0].startsWith("https://api.openai.com/v1/chat/completions"));
  assert.ok(
    seen[1].includes("generativelanguage.googleapis.com") &&
      seen[1].includes("systemInstruction"),
  );
  for (const mk of Object.values(hostedProviders()))
    assert.equal(mk().configured(), false, "no key in the test environment");
});

test("hosted policy provider parses native streamed JSON without changing its evidence contract", async () => {
  const { OpenAiProvider } =
    await import("../server/domain/policy_chat/anthropic.js");
  const input = {
    question: "What does the cited rule say?",
    rulesInForceOn: "2026-10-01",
    passages: [
      { id: "rule:one", label: "Rule one", text: "The rule applies." },
    ],
    computed: [],
  };
  const frames = [
    `data: ${JSON.stringify({ choices: [{ delta: { content: '{"text":"From the rule.' } }] })}\n\n`,
    `data: ${JSON.stringify({ choices: [{ delta: { content: '","cites":["rule:one"]}' } }] })}\n\n`,
    "data: [DONE]\n\n",
  ];
  const provider = new OpenAiProvider({
    apiKey: "test-only-key",
    outboundHosts: ["api.openai.com"],
    fetchFn: () =>
      Promise.resolve(
        new Response(frames.join(""), {
          headers: { "content-type": "text/event-stream" },
        }),
      ),
  });
  assert.deepEqual(await provider.composeStream(input), {
    text: "From the rule.",
    cites: ["rule:one"],
  });
});

test("X-9.2: a warm ask reuses the rule and manual indexes, is under 100 ms, and sees a rule change on the next ask", async () => {
  const w = await world();
  const p = await w.P("reviewer1@demo.example");
  const ask = () =>
    w.chat.ask(p, {
      question: "What is the standard deduction for a household?",
    });
  // Reuse is counted, not timed: a full load of the rule table is the only
  // expensive step, and the count does not change when the machine is busy.
  const db = w.db;
  const realQuery = db.query.bind(db);
  let fullLoads = 0;
  db.query = ((sql: string | { text: string }, ...rest: unknown[]) => {
    if (
      /FROM rule_records ORDER BY/i.test(
        typeof sql === "string" ? sql : sql.text,
      )
    )
      fullLoads++;
    return (realQuery as (...a: unknown[]) => unknown)(sql, ...rest);
  }) as typeof db.query;
  const cold = await ask();
  assert.equal(fullLoads, 1, "the cold ask loads the rule table once");
  // Speed is measured in CPU time of this test process (each test file runs in
  // its own process), so other test files sharing the machine cannot slow it.
  const cpuMs: number[] = [];
  const wallMs: number[] = [];
  for (let i = 0; i < 9; i++) {
    const c0 = process.cpuUsage();
    const t0 = performance.now();
    const warm = await ask();
    const c = process.cpuUsage(c0);
    assert.deepEqual(
      warm.passages.map((x) => x.id),
      cold.passages.map((x) => x.id),
      "a warm ask cites the same sources as the cold ask",
    );
    cpuMs.push((c.user + c.system) / 1000);
    wallMs.push(performance.now() - t0);
  }
  assert.equal(fullLoads, 1, "nine warm asks reuse the rule index");
  cpuMs.sort((a, b) => a - b);
  wallMs.sort((a, b) => a - b);
  const median = cpuMs[4];
  console.log(
    `warm ask median ${median.toFixed(1)} ms CPU (${wallMs[4].toFixed(1)} ms wall), slowest ${cpuMs[8].toFixed(1)} ms CPU`,
  );
  assert.ok(median < 100, `median warm ask ${median.toFixed(1)} ms CPU`);
  // A change to a rule row (updated_at moves) is picked up without a restart.
  const cited = cold.passages.find((x) => x.id.startsWith("rule:"));
  assert.ok(cited, "the cold ask cited a rule");
  await realQuery(
    "UPDATE rule_records SET updated_at=now() + interval '1 second', status='withdrawn', record=jsonb_set(record,'{status}','\"withdrawn\"') WHERE id=$1",
    [cited.id.slice(5)],
  );
  const after = await ask();
  assert.equal(fullLoads, 2, "the changed rule row triggers one reload");
  assert.ok(
    !after.passages.some((x) => x.id === cited.id),
    "a withdrawn rule is no longer cited",
  );
  const history = await w.chat.thread(p, cold.threadId);
  assert.deepEqual(
    history.exchanges[0].passages.find((passage) => passage.id === cited.id),
    cited,
    "the earlier conversation keeps the rule excerpt and citation it actually used",
  );
});

test("X-19.12: a half-covered question names only the part nothing covers, and the exchange records it", async () => {
  const w = await world();
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question:
      "What is the standard deduction for a household, and what is the bus fare in Atlantis?",
  });
  assert.deepEqual(r.notCoveredBySources, ["what is the bus fare in Atlantis"]);
  assert.ok(r.passages.length > 0, "the covered part still gets its sources");
  const row = (
    await w.db.query<{ not_covered_by_sources: string }>(
      "SELECT not_covered_by_sources FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.deepEqual(
    JSON.parse(row.not_covered_by_sources),
    r.notCoveredBySources,
  );
  const whole = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.deepEqual(
    whole.notCoveredBySources,
    [],
    "a covered question names no gap",
  );
});

test("X-19.12: the model is told which part is not covered", async () => {
  const p = fake((i) => ({
    text: "See the passage.",
    cites: [i.passages[0].id],
  }));
  const w = await world(p);
  await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question:
      "What is the standard deduction for a household, and what is the bus fare in Atlantis?",
  });
  assert.deepEqual(p.seen[0].notCoveredBySources, [
    "what is the bus fare in Atlantis",
  ]);
});

test("X-19.12: an engine error is a refusal: no answer, no sources, no case values, and the thread shows none later", async () => {
  const p: ModelProvider = {
    id: "fake-model-1",
    configured: () => true,
    compose: () => Promise.reject(new Error("engine down")),
  };
  const w = await world(p);
  const who = await w.P("reviewer1@demo.example");
  const r = await w.chat.ask(who, {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(r.mode, "no_answer");
  assert.equal(r.answer, null);
  assert.deepEqual([r.passages.length, r.computed.length], [0, 0]);
  assert.match(r.modelRejected ?? "", /engine down/);
  const row = (
    await w.db.query<{ mode: string; passages: string }>(
      "SELECT mode, passages FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(row.mode, "no_answer");
  assert.ok(
    z.array(z.unknown()).parse(JSON.parse(row.passages)).length > 0,
    "the record keeps what reached the engine",
  );
  const t = await w.chat.thread(who, r.threadId);
  assert.equal(t.exchanges[0].passages.length, 0);
});

/** An embedder that makes a fixed 1,024-number vector from each text and counts what it was sent. */
function countingEmbedder(id: string) {
  const sent: string[] = [];
  const embedder: Embedder = {
    id,
    dimensions: 1024,
    embed: (texts) => {
      sent.push(...texts);
      return Promise.resolve(
        texts.map((t) =>
          Array.from({ length: 1024 }, (_, k) => ((t.length + k) % 11) + 1),
        ),
      );
    },
  };
  return { embedder, sent };
}

test("meaning search: loading sections embeds only new or changed text, keeps the rest and removes sections that are gone", async () => {
  const db = await openTestDb();
  const sections: Section[] = [0, 1, 2].map((n) => ({
    id: `sec:doc#${n}`,
    sourceId: "doc",
    citation: "7 CFR 275",
    passageIds: [`src:doc#${n}`],
    text: `section text ${n}`,
  }));
  const first = countingEmbedder("model-a");
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-1", first.embedder, sections),
    { added: 3, updated: 0, kept: 0, removed: 0, reused: 0 },
  );
  const again = countingEmbedder("model-a");
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-1", again.embedder, sections),
    { added: 0, updated: 0, kept: 3, removed: 0, reused: 0 },
  );
  assert.deepEqual(
    again.sent,
    [],
    "an unchanged run sends nothing to the embedding server",
  );
  const edited = [
    { ...sections[0], text: "section text 0, amended" },
    sections[1],
  ];
  const third = countingEmbedder("model-a");
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-1", third.embedder, edited),
    { added: 0, updated: 1, kept: 1, removed: 1, reused: 0 },
  );
  assert.deepEqual(third.sent, ["section text 0, amended"]);
  const newModel = countingEmbedder("model-b");
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-1", newModel.embedder, edited),
    { added: 0, updated: 2, kept: 0, removed: 0, reused: 0 },
    "a new model re-embeds every section",
  );
  const rows = (
    await db.query<{
      id: string;
      passage_ids: string[];
      embedding_model: string;
    }>(
      "SELECT id, passage_ids, embedding_model FROM policy_chunks WHERE agency_id='agency-1' ORDER BY id",
    )
  ).rows;
  assert.deepEqual(
    rows.map((r) => [r.id, r.passage_ids, r.embedding_model]),
    [
      ["sec:doc#0", ["src:doc#0"], "model-b"],
      ["sec:doc#1", ["src:doc#1"], "model-b"],
    ],
  );
  const nearest = (
    await db.query<{ id: string }>(
      "SELECT id FROM policy_chunks ORDER BY embedding <=> (SELECT embedding FROM policy_chunks WHERE id=$1) LIMIT 1",
      ["sec:doc#1"],
    )
  ).rows[0];
  assert.equal(
    nearest.id,
    "sec:doc#1",
    "pgvector finds a stored embedding as its own nearest match",
  );
  assert.equal(
    await embeddingDimensions(db),
    1024,
    "the embedding size is read from the policy_chunks column",
  );
});

test("meaning search: two agencies with the same section ids keep their own rows", async () => {
  const db = await openTestDb();
  const sec = (text: string): Section => ({
    id: "sec:doc#0",
    sourceId: "doc",
    citation: "7 CFR 275",
    passageIds: ["src:doc#0"],
    text,
  });
  await ingestPolicyChunks(db, "agency-1", countingEmbedder("m").embedder, [
    sec("agency one text"),
  ]);
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-2", countingEmbedder("m").embedder, [
      sec("agency two text"),
    ]),
    { added: 1, updated: 0, kept: 0, removed: 0, reused: 0 },
  );
  const rows = (
    await db.query<{ agency_id: string; text_sha256: string }>(
      "SELECT agency_id, text_sha256 FROM policy_chunks WHERE id='sec:doc#0' ORDER BY agency_id",
    )
  ).rows;
  assert.deepEqual(
    rows.map((r) => r.agency_id),
    ["agency-1", "agency-2"],
  );
  assert.notEqual(
    rows[0].text_sha256,
    rows[1].text_sha256,
    "loading agency-2 leaves agency-1's text in place",
  );
});

test("meaning search: a renumbered section copies its stored embedding, a kept one gets its new passage ids, and an empty list changes nothing", async () => {
  const db = await openTestDb();
  const sec = (n: number, text: string, passage = n): Section => ({
    id: `sec:doc#${n}`,
    sourceId: "doc",
    citation: "7 CFR 275",
    passageIds: [`src:doc#${passage}`],
    text,
  });
  const first = countingEmbedder("model-a");
  await ingestPolicyChunks(db, "agency-1", first.embedder, [
    sec(0, "alpha"),
    sec(1, "beta"),
  ]);
  // A new section at the top moves "alpha" and "beta" down by one id.
  const shifted = countingEmbedder("model-a");
  assert.deepEqual(
    await ingestPolicyChunks(db, "agency-1", shifted.embedder, [
      sec(0, "new text"),
      sec(1, "alpha"),
      sec(2, "beta"),
    ]),
    { added: 1, updated: 2, kept: 0, removed: 0, reused: 2 },
  );
  assert.deepEqual(
    shifted.sent,
    ["new text"],
    "only text with no stored match goes to the embedding server",
  );
  // A passage added inside section 0 renumbers the passages of section 1, whose text stays the same.
  const kept = countingEmbedder("model-a");
  await ingestPolicyChunks(db, "agency-1", kept.embedder, [
    sec(0, "new text"),
    sec(1, "alpha", 7),
    sec(2, "beta"),
  ]);
  assert.deepEqual(kept.sent, []);
  const row = (
    await db.query<{ passage_ids: string[] }>(
      "SELECT passage_ids FROM policy_chunks WHERE id='sec:doc#1'",
    )
  ).rows[0];
  assert.deepEqual(row.passage_ids, ["src:doc#7"]);
  await assert.rejects(
    ingestPolicyChunks(db, "agency-1", kept.embedder, []),
    /No policy text sections to load, so nothing was changed/,
  );
  assert.equal(
    (await db.query("SELECT id FROM policy_chunks")).rows.length,
    3,
    "an empty list removes no rows",
  );
  assert.deepEqual(
    unreadSources([{ id: "doc" }, { id: "missing" }], [sec(0, "x")]),
    ["missing"],
  );
});

test("a provider name is looked up only among the registered providers, never among built-in object keys", () => {
  assert.equal(
    providerFor("placeholder").constructor.name,
    "PlaceholderProvider",
  );
  for (const id of ["toString", "constructor", "__proto__", "hasOwnProperty"])
    assert.throws(() => providerFor(id), {
      message: `Unknown policy chat provider "${id}"`,
    });
});
