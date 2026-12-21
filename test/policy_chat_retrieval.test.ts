// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of how the policy chat finds passages: section references stay whole, passages are cut at sentence ends and never run past the limit, a set of real questions each find the regulation, handbook page or rule that answers them, and, for the meaning-based search, how passages group into sections and how the embedding client batches, orders and checks answers.
 * @module policy_chat_retrieval.test
 * @see server/domain/policy_chat/retrieval.ts
 * @remarks
 * Data handled: none - questions about published policy, run against the stored rules and source documents.
 * Access: none - pure computation; no user or case is involved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AgencyConfigSchema } from "../server/config.js";
import { currentJurisdictions } from "../server/rules/jurisdictions.js";
import { loadRuleFiles } from "../server/rules/load.js";
import {
  documentText,
  loadSourceManifest,
  normalizeText,
} from "../server/rules/sources.js";
import {
  CHUNK_LIMIT,
  OVERLAP_LIMIT,
  retrieve,
  sourceChunks,
  tokens,
} from "../server/domain/policy_chat/retrieval.js";
import {
  joinWithoutOverlap,
  SECTION_MAX_CHARS,
  sectionsOf,
} from "../server/domain/policy_chat/sections.js";
import { unreadSources } from "../scripts/policy_chunks_ingest.js";
import {
  EmbeddingError,
  httpEmbedder,
} from "../server/domain/policy_chat/embedder.js";

const rules = loadRuleFiles();
/** The sample month the questions below are asked about. */
const ASKED_ON = "2026-05-01";
/** How many passages the chat shows: the agency setting's own default. */
const SHOWN = AgencyConfigSchema.shape.policyChat
  .unwrap()
  .parse({}).maxPassages;

test("a retrieved rule excerpt carries the citation for the version in force on the question date", () => {
  const template = rules.find((r) => r.kind === "parameter");
  assert.ok(template?.kind === "parameter");
  const keyword = "glacierorchardtest";
  const title = `Test rule: ${keyword}`;
  const first = {
    ...template,
    id: "test.dated_allowance",
    title,
    jurisdiction: currentJurisdictions().roots()[0],
    status: "active" as const,
    value: 123,
    effective: { from: "2025-01-01", to: "2025-12-31" },
    source: {
      ...template.source,
      citation: "Test 2025 rule",
      url: "https://example.test/2025",
    },
  };
  const second = {
    ...first,
    value: 456,
    effective: { from: "2026-01-01", to: "2026-12-31" },
    source: {
      ...first.source,
      citation: "Test 2026 rule",
      url: "https://example.test/2026",
    },
  };
  for (const [date, expected] of [
    ["2025-05-01", first],
    ["2026-05-01", second],
  ] as const) {
    const quote = retrieve(
      keyword,
      [first, second],
      date,
      undefined,
      SHOWN,
    ).find((x) => x.id === `rule:${first.id}`);
    assert.ok(quote);
    assert.ok(quote.text.includes(`value ${expected.value}`));
    assert.equal(quote.citation, expected.source.citation);
    assert.equal(quote.url, expected.source.url);
  }
});

test("chat evidence uses the same rule precedence as evaluation, including overlapping dates", () => {
  const template = rules.find((r) => r.kind === "parameter");
  assert.ok(template?.kind === "parameter");
  const root = currentJurisdictions().roots()[0];
  const federal = {
    ...template,
    id: "test.overlapping_allowance",
    title: "Glacierorchardprecedence",
    jurisdiction: root,
    status: "active" as const,
    value: 123,
    effective: { from: "2025-01-01" },
    source: { ...template.source, citation: "Synthetic federal rule" },
  };
  const first = {
    ...federal,
    jurisdiction: "AL",
    value: 456,
    effective: { from: "2026-01-01" },
    source: { ...template.source, citation: "Synthetic Alabama rule" },
  };
  const next = {
    ...first,
    value: 789,
    effective: { from: "2026-07-01" },
    source: { ...template.source, citation: "Revised synthetic Alabama rule" },
  };
  const versions = [next, first, federal];
  for (const [date, jurisdiction, expected] of [
    ["2025-12-31", "AL", federal],
    ["2026-06-30", "AL", first],
    ["2026-07-01", "AL", next],
    ["2026-07-01", "MN", federal],
  ] as const) {
    const result = retrieve(
      federal.title,
      versions,
      date,
      jurisdiction,
      SHOWN,
    ).filter((p) => p.id === `rule:${federal.id}`);
    assert.equal(result.length, 1);
    assert.equal(result[0].citation, expected.source.citation);
    assert.match(result[0].text, new RegExp(`value ${expected.value}`));
    assert.equal(result[0].authority?.effectiveFrom, expected.effective.from);
  }
});

test("retrieval: a section reference stays whole and also matches its shorter forms", () => {
  const t = tokens("See 7 CFR 273.9(d)(6)(iii) for the rule.");
  for (const form of ["273.9(d)(6)(iii)", "273.9(d)(6)", "273.9(d)", "273.9"])
    assert.ok(t.includes(form), `missing ${form}`);
  assert.deepEqual(tokens("The households pay shelter costs"), [
    "household",
    "pay",
    "shelter",
    "cost",
  ]);
});

test("retrieval: no passage is longer than the limit, and every passage id is different", () => {
  const chunks = sourceChunks();
  assert.ok(chunks.length > 1000);
  assert.deepEqual(
    chunks.filter((c) => c.text.length > CHUNK_LIMIT).map((c) => c.id),
    [],
  );
  assert.equal(new Set(chunks.map((c) => c.id)).size, chunks.length);
});

test("retrieval: the end of every stored document is in one of its passages", () => {
  const lastPassage = new Map<string, string>();
  for (const c of sourceChunks())
    lastPassage.set(c.id.slice("src:".length, c.id.lastIndexOf("#")), c.text);
  const lost: string[] = [];
  for (const d of loadSourceManifest()) {
    const end = documentText(d).slice(-20);
    if (!lastPassage.get(d.id)?.endsWith(end)) lost.push(d.id);
  }
  assert.deepEqual(lost, []);
});

test("retrieval: a passage of regulation or handbook text does not stop after an abbreviation", () => {
  // The annual report tables have no sentences, so a passage there is cut at the limit and is left out.
  const stops = sourceChunks().filter(
    (c) =>
      (c.id.startsWith("src:ecfr-") || c.id.startsWith("src:fna-handbook-")) &&
      /(?:\bu\.s|\bpub|\bno|\bsec|\bstat|\binc|\bdept|\bfed)\.$/.test(c.text),
  );
  assert.deepEqual(
    stops.map((c) => c.id),
    [],
  );
});

test("retrieval: the next passage starts with the last sentence of the one before, so an answer on a boundary is whole in one of them", () => {
  const chunks = sourceChunks().filter((c) =>
    c.id.startsWith("src:ecfr-7cfr-275#"),
  );
  let pairs = 0;
  let carried = 0;
  for (let i = 1; i < chunks.length; i++) {
    pairs++;
    const start = chunks[i].text.slice(0, 30);
    if (chunks[i - 1].text.slice(-(OVERLAP_LIMIT + 1)).includes(start))
      carried++;
  }
  assert.ok(pairs > 50);
  assert.ok(carried / pairs > 0.5, `only ${carried} of ${pairs} carried`);
});

/** Questions with the words of the regulation or handbook that answers each. A passage counts when it holds those words. */
const FROM_SOURCES: [question: string, answer: string][] = [
  [
    "How many days does the agency have to dispose of and report a QC case after the sample month?",
    "at least 115 days from the end of the sample month",
  ],
  [
    "Which households must verify shelter expenses to qualify for the homeless shelter deduction?",
    "verification of their shelter expenses to qualify for the homeless shelter deduction",
  ],
  [
    "How is 30 percent of net income used to find the maximum allotment reduction?",
    "30 percent of the household's net SNAP income",
  ],
  [
    "What does the regulation require about legally obligated child support a household member pays?",
    "legally obligated child support a household member pays to a nonhousehold member",
  ],
  [
    "What does 273.2(j)(4)(i) say about categorical eligibility?",
    "273.2(j)(4)(i)",
  ],
  ["What is the timeframe in 275.21(b)(2)?", "275.21(b)(2)"],
  [
    "Where is the shelter deduction effective date set under 273.9(d)(6)?",
    "273.9(d)(6)",
  ],
  [
    "Which month are most budgeting circumstances for Comparison II based on?",
    "most budgeting circumstances for Comparison II are based",
  ],
];

for (const [question, answer] of FROM_SOURCES)
  test(`retrieval: "${question}" finds the passage that says "${answer}"`, () => {
    const found = retrieve(question, rules, ASKED_ON, undefined, SHOWN);
    assert.ok(
      found.some((p) => p.text.includes(normalizeText(answer))),
      `top ${SHOWN}: ${found.map((p) => p.id).join(", ")}`,
    );
  });

/** Questions answered by a rule record. The rule ids are the ones in settings/rules. */
const FROM_RULES: [question: string, ruleId: string][] = [
  [
    "What is the maximum excess shelter deduction for a household with no elderly or disabled member?",
    "rule:snap.param.shelter_cap",
  ],
  [
    "What is the minimum SNAP benefit for a household of one or two people?",
    "rule:snap.param.min_benefit_pct",
  ],
];

for (const [question, ruleId] of FROM_RULES)
  test(`retrieval: "${question}" finds ${ruleId}`, () => {
    const found = retrieve(question, rules, ASKED_ON, undefined, SHOWN);
    assert.ok(
      found.some((p) => p.id === ruleId),
      `top ${SHOWN}: ${found.map((p) => p.id).join(", ")}`,
    );
  });

for (const [question, definition] of [
  [
    "What counts as an active case in the QC sample?",
    "active case means a household which was certified prior to, or during, the sample month and issued snap benefits for the sample month",
  ],
  [
    "About section 1220 Quality control: Sampling: What counts as an active case in the QC sample?",
    "active case means a household which was certified prior to, or during, the sample month and issued snap benefits for the sample month",
  ],
  [
    "What does negative case mean in SNAP?",
    "negative case means any action taken to deny, suspend, or terminate a case",
  ],
] as const)
  test(`retrieval: "${question}" prioritizes the exact 7 CFR 271 definition`, () => {
    const found = retrieve(question, rules, ASKED_ON, undefined, SHOWN);
    assert.ok(
      found
        .slice(0, 2)
        .some(
          (p) => p.citation === "7 CFR Part 271" && p.text.includes(definition),
        ),
    );
    assert.equal(found.length, new Set(found.map((p) => p.id)).size);
  });

test("meaning search: every passage of every source sits in exactly one section, in order, and no section crosses documents", () => {
  const passages = sourceChunks();
  const secs = sectionsOf(passages);
  assert.deepEqual(
    secs.flatMap((s) => s.passageIds),
    passages.map((p) => p.id),
    "the sections cover the passages once each, in document order",
  );
  for (const s of secs) {
    assert.ok(
      s.passageIds.every((id) => id.startsWith(`src:${s.sourceId}#`)),
      `${s.id} holds passages of one document only`,
    );
    assert.ok(
      s.passageIds.length === 1 || s.text.length <= SECTION_MAX_CHARS,
      `${s.id} is no longer than the limit unless it is one passage`,
    );
  }
  assert.equal(new Set(secs.map((s) => s.id)).size, secs.length);
  assert.deepEqual(
    unreadSources(loadSourceManifest(), secs),
    [],
    "every stored source document gives at least one section, so npm run chunks:ingest runs on this checkout",
  );
});

test("meaning search: a section starts at a regulation heading and carries it", () => {
  const part275 = sectionsOf(sourceChunks()).filter(
    (s) => s.sourceId === "ecfr-7cfr-275",
  );
  // 7 CFR 275.1 is titled "General scope and purpose" (ecfr.gov, title 7 part 275).
  assert.equal(part275[0].heading, "§ 275.1 general scope and purpose");
  assert.ok(
    part275.every(
      (s) => !s.heading?.match(/§ \d+\.\d+ (and|or|through|to|of|in)\b/),
    ),
    'a cross-reference such as "§ 275.11 and 275.12" is never taken for a heading',
  );
  const one = (text: string) => [
    {
      id: "src:doc#0",
      kind: "source" as const,
      label: "doc",
      text,
      citation: "7 CFR 273",
    },
  ];
  assert.equal(
    sectionsOf(
      one("households as defined in § 271.2 for purposes of this part apply."),
    )[0].heading,
    undefined,
    "a cross-reference inside a sentence is not a heading",
  );
  assert.equal(
    sectionsOf(
      one("[61 fr 54317, oct. 17, 1996] § 273.7 work provisions. (a) text."),
    )[0].heading,
    "§ 273.7 work provisions",
    "a heading after the Federal Register history of the section before is found",
  );
});

test("meaning search: a section holds the sentence two passages share only once", () => {
  const p = (n: number, text: string) => ({
    id: `src:doc#${n}`,
    kind: "source" as const,
    label: "doc",
    text,
    citation: "7 CFR 273",
  });
  assert.equal(
    joinWithoutOverlap([
      p(0, "first one. shared sentence."),
      p(1, "shared sentence. next one."),
    ]),
    "first one. shared sentence. next one.",
  );
  assert.equal(
    joinWithoutOverlap([
      p(0, "first one. ends here."),
      p(1, "here. starts new."),
    ]),
    "first one. ends here. here. starts new.",
    "only a whole piece counts as the repeat, not the end of a word or sentence",
  );
  const passages = sourceChunks();
  const secs = sectionsOf(passages);
  const joined = secs.reduce((n, s) => n + s.text.length, 0);
  const raw = passages.reduce((n, c) => n + c.text.length + 1, 0);
  assert.ok(
    joined < raw,
    "the stored sources repeat sentences that the sections drop",
  );
});

/** A stand-in for an embedding server that speaks the OpenAI embeddings API and records each request. */
function fakeServer(
  dims: number,
  opts: { status?: number; shuffle?: boolean } = {},
) {
  const calls: { url: string; inputs: string[]; auth?: string }[] = [];
  const fetchImpl: typeof fetch = (url, init) => {
    // The client always sends a JSON string body and a string address.
    const body = JSON.parse(init?.body as string) as { input: string[] };
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({
      url: url as string,
      inputs: body.input,
      auth: headers.authorization,
    });
    const data = body.input.map((t, index) => ({
      index,
      embedding: Array.from({ length: dims }, (_, k) => (t.length + k) % 7),
    }));
    if (opts.shuffle) data.reverse();
    return Promise.resolve(
      new Response(JSON.stringify({ data }), { status: opts.status ?? 200 }),
    );
  };
  return { calls, fetchImpl };
}

test("meaning search: the embedding client sends batches of 32 to {baseUrl}/embeddings and keeps the order of the answers", async () => {
  const s = fakeServer(4, { shuffle: true });
  const e = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1/",
    model: "test-model",
    dimensions: 4,
    outboundHosts: ["embed.agency.example"],
    apiKey: "k",
    fetchImpl: s.fetchImpl,
  });
  const texts = Array.from({ length: 70 }, (_, i) => "x".repeat(i + 1));
  const out = await e.embed(texts);
  assert.deepEqual(
    s.calls.map((c) => c.inputs.length),
    [32, 32, 6],
  );
  assert.equal(s.calls[0].url, "https://embed.agency.example/v1/embeddings");
  assert.equal(s.calls[0].auth, "Bearer k");
  assert.deepEqual(
    out.map((v) => v[0]),
    texts.map((t) => t.length % 7),
    "each text gets its own embedding even when the server answers out of order",
  );
});

test("meaning search: a refusal, a wrong size or an unknown answer from the embedding server stops with a plain reason", async () => {
  const wrongSize = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1",
    model: "small-model",
    dimensions: 1024,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: fakeServer(384).fetchImpl,
  });
  await assert.rejects(wrongSize.embed(["a"]), (e: Error) => {
    assert.ok(e instanceof EmbeddingError);
    assert.match(e.message, /384 numbers.*1024/);
    return true;
  });
  const refused = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1",
    model: "m",
    dimensions: 4,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: fakeServer(4, { status: 401 }).fetchImpl,
  });
  await assert.rejects(refused.embed(["a"]), /answered 401/);
  const shapeless = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1",
    model: "m",
    dimensions: 4,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: () => Promise.resolve(new Response('{"result":[]}')),
  });
  await assert.rejects(shapeless.embed(["a"]), /unknown shape/);
  const notJson = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1",
    model: "m",
    dimensions: 4,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: () => Promise.resolve(new Response("<html>sign in</html>")),
  });
  await assert.rejects(notJson.embed(["a"]), /unknown shape/);
  const repeated = httpEmbedder({
    baseUrl: "https://embed.agency.example/v1",
    model: "m",
    dimensions: 1,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: () =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            data: [0, 0, 2].map((index) => ({ index, embedding: [index] })),
          }),
        ),
      ),
  });
  await assert.rejects(
    repeated.embed(["a", "b", "c"]),
    /unknown shape/,
    "a repeated or missing index would attach an embedding to the wrong text",
  );
  let sent = 0;
  const offList = httpEmbedder({
    baseUrl: "https://other.example/v1",
    model: "m",
    dimensions: 4,
    outboundHosts: ["embed.agency.example"],
    fetchImpl: () => {
      sent++;
      return Promise.resolve(new Response("{}"));
    },
  });
  await assert.rejects(offList.embed(["a"]), /may not call other\.example/);
  assert.equal(sent, 0, "a host off outboundHosts is never called");
});
