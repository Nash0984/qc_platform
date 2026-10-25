// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests of how the policy chat finds passages: section references stay whole, passages are cut at sentence ends and never run past the limit, and a set of real questions each find the regulation, handbook page or rule that answers them.
 * @module policy_chat_retrieval.test
 * @see server/domain/policy_chat/retrieval.ts
 * @remarks
 * Data handled: none - questions about published policy, run against the stored rules and source documents.
 * Access: none - pure computation; no user or case is involved.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {AgencyConfigSchema} from '../server/config.js';
import {loadRuleFiles} from '../server/rules/load.js';
import {
  documentText,
  loadSourceManifest,
  normalizeText,
} from '../server/rules/sources.js';
import {
  CHUNK_LIMIT,
  OVERLAP_LIMIT,
  retrieve,
  sourceChunks,
  tokens,
} from '../server/domain/policy_chat/retrieval.js';

const rules = loadRuleFiles();
/** The sample month the questions below are asked about. */
const ASKED_ON = '2026-05-01';
/** How many passages the chat shows: the agency setting's own default. */
const SHOWN = AgencyConfigSchema.shape.policyChat
  .unwrap()
  .parse({}).maxPassages;

test('retrieval: a section reference stays whole and also matches its shorter forms', () => {
  const t = tokens('See 7 CFR 273.9(d)(6)(iii) for the rule.');
  for (const form of ['273.9(d)(6)(iii)', '273.9(d)(6)', '273.9(d)', '273.9'])
    assert.ok(t.includes(form), `missing ${form}`);
  assert.deepEqual(tokens('The households pay shelter costs'), [
    'household',
    'pay',
    'shelter',
    'cost',
  ]);
});

test('retrieval: no passage is longer than the limit, and every passage id is different', () => {
  const chunks = sourceChunks();
  assert.ok(chunks.length > 1000);
  assert.deepEqual(
    chunks.filter(c => c.text.length > CHUNK_LIMIT).map(c => c.id),
    [],
  );
  assert.equal(new Set(chunks.map(c => c.id)).size, chunks.length);
});

test('retrieval: the end of every stored document is in one of its passages', () => {
  const lastPassage = new Map<string, string>();
  for (const c of sourceChunks())
    lastPassage.set(c.id.slice('src:'.length, c.id.lastIndexOf('#')), c.text);
  const lost: string[] = [];
  for (const d of loadSourceManifest()) {
    const end = documentText(d).slice(-20);
    if (!lastPassage.get(d.id)?.endsWith(end)) lost.push(d.id);
  }
  assert.deepEqual(lost, []);
});

test('retrieval: a passage of regulation or handbook text does not stop after an abbreviation', () => {
  // The annual report tables have no sentences, so a passage there is cut at the limit and is left out.
  const stops = sourceChunks().filter(
    c =>
      (c.id.startsWith('src:ecfr-') || c.id.startsWith('src:fna-handbook-')) &&
      /(?:\bu\.s|\bpub|\bno|\bsec|\bstat|\binc|\bdept|\bfed)\.$/.test(c.text),
  );
  assert.deepEqual(
    stops.map(c => c.id),
    [],
  );
});

test('retrieval: the next passage starts with the last sentence of the one before, so an answer on a boundary is whole in one of them', () => {
  const chunks = sourceChunks().filter(c =>
    c.id.startsWith('src:ecfr-7cfr-275#'),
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
    'How many days does the agency have to dispose of and report a QC case after the sample month?',
    'at least 115 days from the end of the sample month',
  ],
  [
    'Which households must verify shelter expenses to qualify for the homeless shelter deduction?',
    'verification of their shelter expenses to qualify for the homeless shelter deduction',
  ],
  [
    'How is 30 percent of net income used to find the maximum allotment reduction?',
    "30 percent of the household's net SNAP income",
  ],
  [
    'What does the regulation require about legally obligated child support a household member pays?',
    'legally obligated child support a household member pays to a nonhousehold member',
  ],
  [
    'What does 273.2(j)(4)(i) say about categorical eligibility?',
    '273.2(j)(4)(i)',
  ],
  ['What is the timeframe in 275.21(b)(2)?', '275.21(b)(2)'],
  [
    'Where is the shelter deduction effective date set under 273.9(d)(6)?',
    '273.9(d)(6)',
  ],
  [
    'Which month are most budgeting circumstances for Comparison II based on?',
    'most budgeting circumstances for Comparison II are based',
  ],
];

for (const [question, answer] of FROM_SOURCES)
  test(`retrieval: "${question}" finds the passage that says "${answer}"`, () => {
    const found = retrieve(question, rules, ASKED_ON, undefined, SHOWN);
    assert.ok(
      found.some(p => p.text.includes(normalizeText(answer))),
      `top ${SHOWN}: ${found.map(p => p.id).join(', ')}`,
    );
  });

/** Questions answered by a rule record. The rule ids are the ones in settings/rules. */
const FROM_RULES: [question: string, ruleId: string][] = [
  [
    'What is the maximum excess shelter deduction for a household with no elderly or disabled member?',
    'rule:snap.param.shelter_cap',
  ],
  [
    'What is the minimum SNAP benefit for a household of one or two people?',
    'rule:snap.param.min_benefit_pct',
  ],
];

for (const [question, ruleId] of FROM_RULES)
  test(`retrieval: "${question}" finds ${ruleId}`, () => {
    const found = retrieve(question, rules, ASKED_ON, undefined, SHOWN);
    assert.ok(
      found.some(p => p.id === ruleId),
      `top ${SHOWN}: ${found.map(p => p.id).join(', ')}`,
    );
  });

test(
  'retrieval: "What counts as an active case in the QC sample?" finds the definition in 7 CFR 271',
  {
    todo: 'Keyword ranking puts a handbook passage and a rule ahead of the definition, which says "means" where the question says "counts as".',
  },
  () => {
    const found = retrieve(
      'What counts as an active case in the QC sample?',
      rules,
      ASKED_ON,
      undefined,
      SHOWN,
    );
    assert.ok(
      found.some(p =>
        p.text.includes(
          'active case means a household which was certified prior to, or during, the sample month',
        ),
      ),
    );
  },
);
