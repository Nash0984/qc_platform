// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of the policy chat against the spec rows X-9.2 (answers only from cited rule passages, no answer when nothing applies), X-10.1 (each exchange records provider, inputs, output, asker and time, and can be replayed), X-19.6 (asking from a case never changes the case) and S-15 (the answer is labelled, a person asks, a model answer that breaks the checks is dropped, the chat can be switched off).
 * @module policyChat.test
 * @see X-9.2; X-10.1; X-19.6; S-15
 * @remarks
 * Data handled: synthetic test data only (demo users, fabricated households); the model provider is a fake that returns fixed text.
 * Access: enforced by the service under test; the tests act as the demo reviewer, supervisor and administrator.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bootWorld } from "./support.js";
import { seedDemo } from "../tools/demo/seed.js";
import { PolicyChatService } from "../src/domain/policyChat/service.js";
import type {
  ModelProvider,
  ComposeInput,
  ComposeOutput,
} from "../src/domain/policyChat/provider.js";

/** A provider whose answer the test chooses. It records what it was given so the test can see what reached the model. */
function fake(
  reply: (i: ComposeInput) => ComposeOutput,
): ModelProvider & { seen: ComposeInput[] } {
  const seen: ComposeInput[] = [];
  return {
    id: "fake-model-1",
    seen,
    configured: () => true,
    async compose(i) {
      seen.push(i);
      return reply(i);
    },
  };
}

async function world(provider?: ModelProvider) {
  const w = await bootWorld();
  const seeded = await seedDemo(w.db, w.cfg, w.auth, w.svc, 4);
  const P = (email: string) =>
    w.auth.principalOf(seeded.ids[email], 2, new Date());
  const chat = new PolicyChatService(
    w.db,
    w.cfg,
    w.audit,
    w.svc,
    () => "2026-10-15",
    provider ? { fake: () => provider } : {},
  );
  if (provider)
    (w.cfg as any).policyChat = {
      ...(w.cfg as any).policyChat,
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
  const r = await w.chat.ask(await w.P("reviewer1@demo.example"), {
    question: "What is the standard deduction for a household?",
  });
  assert.equal(r.mode, "retrieval_only");
  assert.equal(r.answer, null);
  assert.match(r.modelRejected ?? "", /not supplied/);
  const row = (
    await w.db.query<any>(
      "SELECT answer, model_rejected_reason FROM policy_chat_exchanges WHERE id=$1",
      [r.id],
    )
  ).rows[0];
  assert.equal(row.answer, null);
  assert.match(row.model_rejected_reason, /not supplied/);
});

test("X-9.2: a model answer that states a number not in the material is dropped", async () => {
  let first: string | undefined;
  const p = fake((i) => {
    first = i.passages[0]?.id;
    return { text: "The amount is 987654.", cites: [first!] };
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
    await w.db.query<any>("SELECT * FROM policy_chat_exchanges WHERE id=$1", [
      r.id,
    ])
  ).rows[0];
  assert.equal(row.asked_by, who.id);
  assert.equal(row.provider, r.provider);
  assert.equal(row.question, "What is the standard deduction for a household?");
  assert.equal(row.answer, r.answer);
  assert.ok(JSON.parse(row.passages).length > 0);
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
    await w.db.query<any>(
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
    await w.db.query<any>(
      "SELECT detail FROM audit_log WHERE action='policy_chat.ask' AND outcome='success'",
    )
  ).rows;
  assert.ok(
    rows.some(
      (x) =>
        (typeof x.detail === "string" ? JSON.parse(x.detail) : x.detail)
          .exchangeId === r.id,
    ),
  );
  const v = await (w.audit as any).verify?.();
  if (v !== undefined) assert.equal(v.ok ?? v, true);
});

test("X-19.6: asking from a case leaves the case, its results and its stage unchanged", async () => {
  const w = await world();
  const caseId = w.seeded.caseIds[0];
  const snap = async () =>
    JSON.stringify({
      cases: (await w.db.query<any>("SELECT * FROM cases ORDER BY id")).rows,
      results: (
        await w.db
          .query<any>("SELECT * FROM case_results ORDER BY 1")
          .catch(() => ({ rows: [] }))
      ).rows,
      findings: (
        await w.db
          .query<any>("SELECT * FROM findings ORDER BY 1")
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
  const names = (await w.db.query<any>("SELECT * FROM cases LIMIT 1")).rows[0];
  for (const k of ["head_name", "name", "client_name"])
    if (typeof names?.[k] === "string") assert.ok(!given.includes(names[k]));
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
    await w.db.query<any>(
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
    /system administrator/,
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
    await w.db.query<any>(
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
