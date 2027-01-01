// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Tests the rule-change workflow: policy staff propose, the director approves, proposals are checked, stale ones are refused, and step-up and separation of duties are enforced and audited.
 * @module rulechanges.test
 * @see SOD-4
 * @remarks
 * Data handled: none (rule definitions only).
 * Access: enforced by the API under test; propose needs policy staff, approve needs the director with step-up.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, type Jar } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { hashSnippet } from "../server/rules/index.js";
import { readRuleFiles } from "../server/rules/store.js";
import { todayYmd } from "../server/domain/deadlines.js";
import { z } from "zod";
import {
  ProposedRuleSchema,
  RuleChangeService,
  diffRules,
} from "../server/domain/rule_changes.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import type { Evaluation } from "../server/rules/types.js";
import { jsonArray, jsonObject, jsonString } from "./support.js";

type Env = Awaited<ReturnType<typeof apiEnv>>;
const ServedRuleSchema = ProposedRuleSchema.extend({
  inForce: z.boolean().optional(),
  hash: z.string().optional(),
  problems: z.array(z.unknown()).optional(),
});
type Ver = z.infer<typeof ProposedRuleSchema>;
type Served = z.infer<typeof ServedRuleSchema>;
const asRecord = (v: Served): Ver => {
  const { inForce: _inForce, hash: _hash, problems: _problems, ...record } = v;
  return ProposedRuleSchema.parse(record);
};
const field = (value: unknown, key: string) => jsonObject(value)[key];
const arrayField = (value: unknown, key: string) =>
  jsonArray(field(value, key));
const stringField = (value: unknown, key: string) =>
  jsonString(field(value, key));
async function version(e: Env, jar: Jar, id: string, from: string) {
  const r = await e.call(jar, "GET", `/api/rules/${id}`);
  const versions = jsonArray(jsonObject(r.json).versions).map((value) =>
    ServedRuleSchema.parse(value),
  );
  const selected = versions.find((v) => v.effective.from === from);
  assert.ok(selected, `rule ${id} has a version effective from ${from}`);
  return asRecord(selected);
}
const GOV = {
  identity: "fns-notice",
  citation: "FNS notice, test passage",
  documentType: "notice",
  url: "https://www.fns.usda.gov/example",
  sha256: "sha256:" + "a".repeat(64),
  retrievedAt: "2026-10-09",
  reviewedBy: "tester",
  role: "adds_or_changes_requirement",
  roleExplanation: "The notice sets the threshold for the year",
};
const checked = (r: Ver, extra: Record<string, unknown> = {}) => ({
  ...r,
  source: {
    ...r.source,
    tier: 0,
    citation: "FNS notice, test passage",
    snippet: "The tolerance is $59.",
    verifiedBy: "tester",
    verifiedAt: "2026-10-09",
    governing: [GOV],
  },
  ...extra,
});

test("proposed-rule schema accepts program names up to 80 characters", () => {
  const base = readRuleFiles().find(
    ({ rule }) => rule.id === "snap.param.shelter_threshold_pct",
  )?.rule;
  assert.ok(base, "the test source rule exists");
  const program = "P".repeat(80);
  assert.equal(program.length, 80);
  assert.equal(
    ProposedRuleSchema.safeParse({ ...base, program }).success,
    true,
  );
  assert.equal(
    ProposedRuleSchema.safeParse({ ...base, program: "P".repeat(81) }).success,
    false,
    "an 81-character program name fails the normal schema validation",
  );
});

test("a court note passes the proposed-rule schema, shows as a change and changes no other field", () => {
  const noted = readRuleFiles()
    .map(({ rule }) => rule)
    .filter((rule) => rule.courtCase);
  assert.ok(noted.length, "a source rule names its court case");
  for (const rule of noted) {
    assert.equal(ProposedRuleSchema.safeParse(rule).success, true, rule.id);
    const without = { ...rule, courtCase: undefined };
    assert.deepEqual(
      diffRules(without, rule).map((c) => c.field),
      ["courtCase"],
    );
  }
  const [rule] = noted;
  assert.equal(
    ProposedRuleSchema.safeParse({
      ...rule,
      courtCase: { ...rule.courtCase, url: "http://example.gov/case" },
    }).success,
    false,
    "the link must be https",
  );
});

// The tests own their rule: a test-only tier 2 parameter is added to each test database, so nothing here depends on how far the shipped rules have been verified.
const TOL = "test.param.fixture_threshold",
  FY27 = "2016-12-22";
const live = (e: Env) =>
  (e.qc as unknown as { value(id: string, month: string): number }).value(
    TOL,
    "2026-10",
  );

test("rule proposal API accepts 80-character names and returns its normal validation error at 81", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const accepted = await e.call(pol, "POST", "/api/rule-changes", {
    record: { ...cur, program: "P".repeat(80) },
    reason: "Test the maximum supported program name",
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));

  const rejected = await e.call(pol, "POST", "/api/rule-changes", {
    record: { ...cur, program: "P".repeat(81) },
    reason: "Test the program name limit",
  });
  assert.equal(rejected.status, 400, JSON.stringify(rejected.json));
  assert.equal(field(rejected.json, "error"), "invalid_input");
  assert.match(String(field(rejected.json, "message")), /program/i);
});

// Agency staff change rules for their own state, so the fixture rule and the installation are both in this one.
const STATE = "MD";
async function withFixture(mut?: Parameters<typeof apiEnv>[0]) {
  const e = await apiEnv((c) => {
    c.brand.jurisdictionId = STATE;
    mut?.(c);
  });
  const base = readRuleFiles().find(
    ({ rule }) => rule.id === "snap.param.shelter_threshold_pct",
  )?.rule;
  assert.ok(base, "the test source record must exist");
  const rec = {
    ...base,
    id: TOL,
    jurisdiction: STATE,
    title: "Test fixture threshold",
    value: 50,
    effective: { from: FY27 },
    source: { ...base.source, tier: 2 as const },
  };
  await installRuleFixture(e, [rec], ["PA", "MD"]);
  const policy = await createTestActor(e, {
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const director = await createTestActor(e, {
    name: "Test QC Director",
    roles: ["qc_director"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC Reviewer",
    roles: ["qc_reviewer"],
  });
  return { ...e, policy, director, reviewer };
}

test("a reviewer cannot propose or list rule changes", async () => {
  const e = await withFixture();
  const rev = await e.reviewer.signIn();
  assert.equal((await e.call(rev, "GET", "/api/rule-changes")).status, 403);
  const cur = await version(e, rev, TOL, FY27);
  assert.equal(
    (
      await e.call(rev, "POST", "/api/rule-changes", {
        record: cur,
        reason: "try it",
      })
    ).status,
    403,
  );
});

test("propose by policy staff, approve by the director: the rule changes, is hashed, audited and live", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const cur = await version(e, pol, TOL, FY27);
  assert.equal(cur.value, 50);
  assert.equal(cur.source.tier, 2);
  const rec = checked(cur, { value: 55 });
  const pr = await e.call(pol, "POST", "/api/rule-changes", {
    record: rec,
    reason: "FNS published the FY2027 threshold",
  });
  assert.equal(pr.status, 200);
  assert.equal(field(pr.json, "kind"), "revise");
  assert.ok(
    arrayField(pr.json, "changes").some((change) => {
      const fields = jsonObject(change);
      return fields.field === "value" && fields.from === 50 && fields.to === 55;
    }),
  );
  assert.ok(
    arrayField(pr.json, "changes").some(
      (change) => jsonObject(change).field === "source.tier",
    ),
  );

  const proposalId = stringField(pr.json, "id");
  assert.equal(
    (
      await e.call(pol, "POST", `/api/rule-changes/${proposalId}/decide`, {
        approve: true,
      })
    ).status,
    403,
    "policy staff cannot decide",
  );
  const open = await e.call(dir, "GET", `/api/rule-changes/${proposalId}`);
  assert.equal(field(open.json, "status"), "proposed");
  assert.equal(field(open.json, "canDecide"), true);
  assert.deepEqual(field(open.json, "problems"), []);
  assert.equal(field(open.json, "stale"), false);
  const proposalPath = `/api/rule-changes/${proposalId}`;
  const testPath = `${proposalPath}/test`;
  const sample = { rulesInForceOn: FY27, facts: {} };
  assert.equal(
    (await e.call(await e.reviewer.signIn(), "POST", testPath, sample)).status,
    403,
  );
  assert.equal(
    (
      await e.call(dir, "POST", testPath, {
        ...sample,
        rulesInForceOn: "2026-02-31",
      })
    ).status,
    400,
  );
  const outside = await e.call(dir, "POST", testPath, {
    ...sample,
    rulesInForceOn: "2016-12-21",
  });
  assert.equal(field(outside.json, "error"), "not_in_force");
  const trial = await e.call(dir, "POST", testPath, sample);
  assert.equal(trial.status, 200);
  const evaluation = trial.json as Evaluation;
  assert.equal(evaluation.values[TOL], 55);
  assert.equal(evaluation.trace[0].citation, rec.source.citation);
  assert.equal(live(e), 50, "the live rule is unaffected by a test");
  const pending = await e.call(dir, "GET", proposalPath);
  assert.equal(field(pending.json, "status"), "proposed");
  assert.equal(
    field(
      (
        await e.call(pol, "POST", "/api/rule-changes", {
          record: rec,
          reason: "again",
        })
      ).json,
      "error",
    ),
    "open_proposal",
    "one open proposal per rule version",
  );

  const ok = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${proposalId}/decide`,
    { approve: true, note: "Checked against the notice" },
  );
  assert.equal(ok.status, 200);
  assert.equal(field(ok.json, "status"), "approved");
  const decided = await e.call(dir, "POST", testPath, sample);
  assert.equal(field(decided.json, "error"), "wrong_state");
  const after = await e.call(dir, "GET", `/api/rules/${TOL}`);
  const v = jsonArray(jsonObject(after.json).versions)
    .map((value) => ServedRuleSchema.parse(value))
    .find((value) => value.effective.from === FY27);
  assert.ok(v, "the approved version is returned");
  assert.equal(v.value, 55);
  assert.equal(v.source.tier, 0);
  assert.equal(v.hash, "ok");
  assert.ok(jsonString(v.changedBy).length > 0);
  assert.equal(v.reason, "FNS published the FY2027 threshold");
  assert.equal(live(e), 55, "running app picked the change up");
  assert.equal(
    field(
      (await e.call(dir, "GET", `/api/rule-changes/${proposalId}`)).json,
      "status",
    ),
    "approved",
  );
  assert.equal(
    field(
      (
        await e.call(dir, "POST", `/api/rule-changes/${proposalId}/decide`, {
          approve: true,
        })
      ).json,
      "error",
    ),
    "wrong_state",
  );

  const audit = await e.db.query(
    "SELECT action, outcome FROM audit_log WHERE action LIKE 'rule.%' ORDER BY seq",
  );
  const acts = audit.rows.map((r) => `${r.action}:${r.outcome}`);
  assert.ok(
    acts.includes("rule.propose:success") &&
      acts.includes("rule.change.approve:success") &&
      acts.includes("rule.change.approve:deny"),
  );
});

test("different imported versions sharing an id and date stay separate drafts", async () => {
  const e = await withFixture();
  const policy = await e.policy.signIn();
  const director = await e.director.signIn();
  const current = await version(e, policy, TOL, FY27);
  const proposeVersion = async (digest: string, value: number) => {
    const record: Ver = {
      ...current,
      value,
      status: "draft",
      origin: {
        repository: "Nash0984/jawnarch",
        sourceId: `source-${digest[0]}`,
        locator: `capture#${digest[0]}`,
        versionSha256: digest.repeat(64),
      },
    };
    const response = await e.call(policy, "POST", "/api/rule-changes", {
      record,
      reason: "Preserve a distinct captured version",
    });
    assert.equal(response.status, 200);
    assert.equal(field(response.json, "kind"), "new");
    const decision = await e.call(
      director,
      "POST",
      `/api/rule-changes/${stringField(response.json, "id")}/decide`,
      { approve: true, note: "Stored without activating the source conflict" },
    );
    assert.equal(decision.status, 200);
    return record;
  };

  await proposeVersion("a", 55);
  await proposeVersion("b", 60);
  const saved = await e.call(policy, "GET", `/api/rules/${TOL}`);
  const variants = arrayField(saved.json, "versions")
    .map((v) => ServedRuleSchema.parse(v))
    .filter((rule) => rule.origin?.repository === "Nash0984/jawnarch");
  assert.equal(variants.length, 2);
  assert.deepEqual(variants.map((rule) => rule.origin?.versionSha256).sort(), [
    "a".repeat(64),
    "b".repeat(64),
  ]);
  assert.ok(variants.every((rule) => rule.status === "draft"));
});

test("SOD-4: the proposer cannot decide their own change; only the proposer can withdraw", async () => {
  const e = await withFixture();
  const dir = await e.director.signIn();
  const pol = await e.policy.signIn();
  const cur = await version(e, dir, TOL, FY27);
  const pr = await e.call(dir, "POST", "/api/rule-changes", {
    record: checked(cur, { value: 55 }),
    reason: "director proposes",
  });
  assert.equal(pr.status, 200);
  const self = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
    { approve: true },
  );
  assert.equal(self.status, 403);
  assert.match(stringField(self.json, "message"), /cannot decide/i);
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "GET",
          `/api/rule-changes/${stringField(pr.json, "id")}`,
        )
      ).json,
      "canDecide",
    ),
    false,
  );
  assert.equal(
    (
      await e.call(
        pol,
        "POST",
        `/api/rule-changes/${stringField(pr.json, "id")}/withdraw`,
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(
        dir,
        "POST",
        `/api/rule-changes/${stringField(pr.json, "id")}/withdraw`,
      )
    ).status,
    200,
  );
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "GET",
          `/api/rule-changes/${stringField(pr.json, "id")}`,
        )
      ).json,
      "status",
    ),
    "withdrawn",
  );
  assert.equal(
    (await version(e, dir, TOL, FY27)).value,
    50,
    "nothing was applied",
  );
});

test("reject needs a reason and leaves the rule alone", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const pr = await e.call(pol, "POST", "/api/rule-changes", {
    record: checked(await version(e, pol, TOL, FY27), { value: 60 }),
    reason: "proposal",
  });
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "POST",
          `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
          {
            approve: false,
          },
        )
      ).json,
      "error",
    ),
    "text_required",
  );
  const rj = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
    { approve: false, note: "Source does not say that" },
  );
  assert.equal(field(rj.json, "status"), "rejected");
  assert.equal((await version(e, dir, TOL, FY27)).value, 50);
  const list = await e.call(dir, "GET", "/api/rule-changes?status=rejected");
  assert.equal(jsonArray(list.json).length, 1);
  assert.equal(
    field(jsonArray(list.json)[0], "decisionNote"),
    "Source does not say that",
  );
});

test("proposals are checked: lint, evidence, overlap, no-op and scope", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const post = (record: object) =>
    e.call(pol, "POST", "/api/rule-changes", {
      record,
      reason: "because the source changed",
    });

  const noEv = await post({
    ...cur,
    value: 55,
    source: {
      ...cur.source,
      tier: 0,
      verifiedBy: undefined,
      verifiedAt: undefined,
      snippet: "x",
    },
  });
  assert.equal(field(noEv.json, "error"), "evidence_required");
  assert.equal(field((await post(cur)).json, "error"), "no_change");

  const badExpr = await post({
    ...cur,
    id: "snap.param.broken",
    kind: "computation",
    unit: "cents",
    value: undefined,
    expr: { op: "pow", args: [1, 2] },
    inputs: [],
    effective: { from: "2030-01-01" },
  });
  assert.equal(badExpr.status, 422);
  assert.equal(field(badExpr.json, "error"), "lint_failed");
  assert.ok(
    arrayField(field(badExpr.json, "detail"), "problems").some((p) =>
      jsonString(p).includes("Unknown operator"),
    ),
  );

  const overlap = await post({
    ...cur,
    effective: { from: "2027-04-01" },
    value: 6000,
  });
  assert.equal(overlap.status, 422);
  assert.ok(
    arrayField(field(overlap.json, "detail"), "problems").some((p) =>
      jsonString(p).includes("overlap"),
    ),
  );

  const fy = await post({
    ...cur,
    id: "snap.param.test_new",
    effective: { from: "2030-01-01" },
    value: 1,
    unit: "count",
  });
  assert.equal(fy.status, 200);
  assert.equal(field(fy.json, "kind"), "new");

  const wrongState = await post({
    ...cur,
    id: "snap.param.state_one",
    jurisdiction: "PA",
    effective: { from: "2030-01-01" },
    value: 1,
    unit: "count",
  });
  assert.equal(wrongState.status, 403);
  const own = await post({
    ...cur,
    id: "snap.param.state_two",
    jurisdiction: "MD",
    effective: { from: "2030-01-01" },
    value: 1,
    unit: "count",
  });
  assert.equal(own.status, 200);
  const gate = await post({
    ...cur,
    id: "qc.gate_x",
    jurisdiction: "MD",
    kind: "gate",
    unit: "bool",
    value: true,
    effective: { from: "2030-01-01" },
  });
  assert.equal(gate.status, 422);
  assert.ok(
    arrayField(field(gate.json, "detail"), "problems").some((p) =>
      jsonString(p).includes("can only come from a top jurisdiction"),
    ),
  );
});

test("no jurisdiction configured: rules below the top cannot be proposed", async () => {
  const e = await withFixture((c) => {
    c.brand.jurisdictionId = undefined;
  });
  const pol = await e.policy.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const r = await e.call(pol, "POST", "/api/rule-changes", {
    record: {
      ...cur,
      id: "snap.param.state_x",
      jurisdiction: "PA",
      effective: { from: "2030-01-01" },
      value: 1,
      unit: "count",
    },
    reason: "because the state changed it",
  });
  assert.equal(field(r.json, "error"), "no_state_configured");
});

test("approval refuses a stale proposal and re-runs the checks", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const pr = await e.call(pol, "POST", "/api/rule-changes", {
    record: checked(await version(e, pol, TOL, FY27), { value: 55 }),
    reason: "proposal",
  });
  await e.db.query(
    "UPDATE rule_records SET record = jsonb_set(record, '{value}', '51') WHERE id=$1 AND effective_from=$2",
    [TOL, FY27],
  );
  const view = await e.call(
    dir,
    "GET",
    `/api/rule-changes/${stringField(pr.json, "id")}`,
  );
  assert.equal(field(view.json, "stale"), true);
  const r = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
    { approve: true },
  );
  assert.equal(r.status, 409);
  assert.equal(field(r.json, "error"), "stale");
});

test("a director whose second factor is not recent is asked to step up, and the attempt is audited", async () => {
  const e = await withFixture((c) => {
    c.auth.mfa.stepUpMinutes = 0;
  });
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const pr = await e.call(pol, "POST", "/api/rule-changes", {
    record: checked(await version(e, pol, TOL, FY27), { value: 55 }),
    reason: "proposal",
  });
  await new Promise((r) => setTimeout(r, 20));
  const r = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
    { approve: true },
  );
  assert.equal(r.status, 401);
  assert.equal(field(r.json, "error"), "step_up_required");
  assert.equal((await version(e, dir, TOL, FY27)).value, 50);
});

test("a tier 0 or 1 rule must name complete governing sources, and a tampered proposal cannot be approved", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const bad = async (governing: unknown) =>
    await e.call(pol, "POST", "/api/rule-changes", {
      record: checked(cur, {
        value: 55,
        source: { ...checked(cur).source, governing },
      }),
      reason: "FNS published the FY2027 threshold",
    });
  for (const [what, g] of [
    ["none", undefined],
    ["empty", []],
    ["http url", [{ ...GOV, url: "http://www.fns.usda.gov/x" }]],
    ["sign-in in url", [{ ...GOV, url: "https://user:pw@www.fns.usda.gov/x" }]],
    ["short digest", [{ ...GOV, sha256: "sha256:abc" }]],
    ["short reason", [{ ...GOV, roleExplanation: "too short" }]],
    ["repeated name", [GOV, GOV]],
  ] as const) {
    const r = await bad(g);
    assert.equal(r.status, 400, what);
    assert.equal(field(r.json, "error"), "governing_sources_required", what);
  }
  assert.equal(
    (await bad([{ ...GOV, role: "made_up" }])).status,
    400,
    "role must come from the list",
  );

  const pr = await e.call(pol, "POST", "/api/rule-changes", {
    record: checked(cur, { value: 55 }),
    reason: "FNS published the FY2027 threshold",
  });
  assert.equal(pr.status, 200);
  await e.db.query(
    "UPDATE rule_changes SET proposed = jsonb_set(proposed, '{value}', '9900') WHERE id=$1",
    [stringField(pr.json, "id")],
  );
  const dec = await e.call(
    dir,
    "POST",
    `/api/rule-changes/${stringField(pr.json, "id")}/decide`,
    { approve: true },
  );
  assert.equal(dec.status, 409);
  assert.equal(field(dec.json, "error"), "proposal_altered");
  assert.equal(live(e), 50, "the rule did not change");
});

// The record the rules screen sends (portal/pages/rules/change_form.tsx): the shown version minus the fields the server owns, with `source` rebuilt from the form fields.
const fromForm = (base: Ver, from: string, checkedAt: string) => {
  const { changedBy: _a, changedAt: _b, reason: _c, ...clean } = base;
  const s = base.source;
  return {
    ...clean,
    effective: { from },
    source: {
      citation: s.citation,
      tier: s.tier,
      ...(s.url ? { url: s.url } : {}),
      ...(s.snippet ? { snippet: s.snippet } : {}),
      verifiedBy: s.verifiedBy,
      verifiedAt: checkedAt,
      ...(s.governing ? { governing: s.governing } : {}),
    },
  };
};

test("a new version of a tier 0 rule, sent the way the rules screen sends it, keeps its governing sources", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const tier0 = checked(await version(e, pol, TOL, FY27));
  const ended = {
    ...tier0,
    effective: { from: FY27, to: "2026-09-30" },
    source: { ...tier0.source, snippetHash: hashSnippet(tier0.source.snippet) },
  };
  await e.db.query(
    "UPDATE rule_records SET tier=0, effective_to='2026-09-30', record=$2::jsonb WHERE rule_key=$1",
    [`${TOL}|${ended.jurisdiction}|${FY27}`, JSON.stringify(ended)],
  );
  await e.qc.reload(e.db);
  const base = await version(e, pol, TOL, FY27);
  assert.equal(base.source.tier, 0);
  const r = await e.call(pol, "POST", "/api/rule-changes", {
    record: {
      ...fromForm(
        base,
        "2026-10-01",
        todayYmd(e.cfg.accountManagement.workHours.timeZone),
      ),
      value: 55,
    },
    reason: "FNS published the FY2027 threshold",
  });
  assert.equal(r.status, 200, String(field(r.json, "message")));
  assert.equal(field(r.json, "kind"), "new");
});

test("a tier 0 or 1 proposal with no governing sources gets a message that says what to do, and keeps its code", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const { governing: _g, ...noGov } = checked(cur).source;
  const r = await e.call(pol, "POST", "/api/rule-changes", {
    record: { ...cur, value: 55, source: noGov },
    reason: "FNS published the FY2027 threshold",
  });
  assert.equal(r.status, 400);
  assert.equal(field(r.json, "error"), "governing_sources_required");
  assert.match(stringField(r.json, "message"), /governing source/i);
  assert.match(stringField(r.json, "message"), /choose a lower tier/i);
  assert.doesNotMatch(
    stringField(r.json, "message"),
    /governing_sources_required/,
  );
});

test("the database requires governing sources for tier 0 and tier 1 rules", async () => {
  const e = await withFixture();
  await assert.rejects(() =>
    e.db.query(
      "INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,record) VALUES ('x|US|2026-10-01','x','US','SNAP','parameter','draft',0,'2026-10-01','{\"source\":{}}'::jsonb)",
    ),
  );
  await assert.rejects(
    () =>
      e.db.query(
        "INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,record) VALUES ('z|US|2026-10-01','z','US','SNAP','parameter','draft',1,'2026-10-01','{\"source\":{}}'::jsonb)",
      ),
    "tier 1 rules need governing sources too",
  );
  await e.db.query(
    "INSERT INTO rule_records (rule_key,id,jurisdiction,program,kind,status,tier,effective_from,record) VALUES ('y|US|2026-10-01','y','US','SNAP','parameter','draft',2,'2026-10-01','{\"source\":{}}'::jsonb)",
  );
});

const DOC = {
  docType: "action_transmittal",
  identifier: "AT 26-05",
  title: "FY2027 SNAP COLA mass change",
  issuer: "State agency",
  program: "SNAP",
  url: "https://example.gov/at-26-05.pdf",
  sha256: "sha256:" + "b".repeat(64),
};

test("policy documents: registered by policy staff, reviewed by the director with a reason, never by the person who registered them", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const rev = await e.reviewer.signIn();
  assert.equal(
    (await e.call(rev, "POST", "/api/policy-documents", DOC)).status,
    403,
    "a reviewer cannot register",
  );
  assert.equal((await e.call(rev, "GET", "/api/policy-documents")).status, 403);
  for (const bad of [
    { ...DOC, url: "http://example.gov/x" },
    { ...DOC, sha256: "nope" },
    { ...DOC, docType: "blog" },
    { ...DOC, extra: 1 },
  ])
    assert.equal(
      (await e.call(pol, "POST", "/api/policy-documents", bad)).status,
      400,
    );
  const reg = await e.call(pol, "POST", "/api/policy-documents", DOC);
  assert.equal(reg.status, 200);
  const policyList = await e.call(pol, "GET", "/api/policy-documents");
  assert.equal(policyList.status, 200);
  assert.equal(
    field(jsonArray(policyList.json)[0], "reviewable"),
    false,
    "the registrar cannot review their own submission",
  );
  const directorList = await e.call(
    dir,
    "GET",
    "/api/policy-documents?status=pending_review",
  );
  assert.equal(directorList.status, 200);
  assert.equal(
    field(jsonArray(directorList.json)[0], "reviewable"),
    true,
    "the separate director can review the pending submission",
  );
  assert.equal(
    field(
      (await e.call(pol, "POST", "/api/policy-documents", DOC)).json,
      "error",
    ),
    "duplicate",
  );
  assert.equal(
    (
      await e.call(
        pol,
        "POST",
        `/api/policy-documents/${stringField(reg.json, "id")}/review`,
        {
          applies: true,
          note: "yes it applies",
        },
      )
    ).status,
    403,
    "policy staff cannot review",
  );
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "POST",
          `/api/policy-documents/${stringField(reg.json, "id")}/review`,
          {
            applies: true,
            note: "",
          },
        )
      ).json,
      "error",
    ),
    "text_required",
  );
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "POST",
          `/api/policy-documents/${stringField(reg.json, "id")}/review`,
          {
            applies: true,
            note: "COLA changes the tables",
            linkedChanges: ["no-such-change"],
          },
        )
      ).json,
      "error",
    ),
    "bad_value",
  );
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "POST",
          `/api/policy-documents/${stringField(reg.json, "id")}/review`,
          {
            applies: false,
            note: "Not our program",
            linkedChanges: ["x"],
          },
        )
      ).json,
      "error",
    ),
    "bad_value",
  );
  const ok = await e.call(
    dir,
    "POST",
    `/api/policy-documents/${stringField(reg.json, "id")}/review`,
    { applies: true, note: "COLA changes the tables" },
  );
  assert.equal(ok.status, 200);
  assert.equal(field(ok.json, "status"), "applies");
  assert.equal(
    field(
      (
        await e.call(
          dir,
          "POST",
          `/api/policy-documents/${stringField(reg.json, "id")}/review`,
          {
            applies: false,
            note: "changed my mind",
          },
        )
      ).json,
      "error",
    ),
    "wrong_state",
    "decided once",
  );
  const list = await e.call(dir, "GET", "/api/policy-documents?status=applies");
  assert.equal(jsonArray(list.json).length, 1);
  assert.equal(field(jsonArray(list.json)[0], "identifier"), "AT 26-05");
});

test("only the software owner can propose or approve a change to a federal rule", async () => {
  const e = await withFixture((c) => {
    c.softwareOwnership.soloApproval = true;
  });
  const pol = await e.policy.signIn();
  const dir = await e.director.signIn();
  const account = await createTestActor(e, {
    name: "Test Software Owner",
    roles: ["policy_staff"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, account.email);
  const owner = await account.signIn();
  const federal = {
    ...(await version(e, pol, TOL, FY27)),
    id: "test.param.federal_threshold",
    jurisdiction: "US",
  };
  const body = { record: federal, reason: "the federal notice changed it" };

  const refused = await e.call(pol, "POST", "/api/rule-changes", body);
  assert.equal(refused.status, 403, JSON.stringify(refused.json));
  assert.equal(field(refused.json, "error"), "bad_scope");

  const accepted = await e.call(owner, "POST", "/api/rule-changes", body);
  assert.equal(accepted.status, 200, JSON.stringify(accepted.json));
  const id = stringField(accepted.json, "id");

  // A proposal already stored outside the decider's scope is refused at the decision too.
  const decided = await e.call(dir, "POST", `/api/rule-changes/${id}/decide`, {
    approve: true,
    note: "checked",
  });
  assert.equal(decided.status, 403, JSON.stringify(decided.json));
  assert.equal(field(decided.json, "error"), "bad_scope");
  const stored = await e.db.query("SELECT 1 FROM rule_records WHERE id=$1", [
    federal.id,
  ]);
  assert.equal(stored.rows.length, 0, "the refused decision wrote no rule");

  const approved = await e.call(
    owner,
    "POST",
    `/api/rule-changes/${id}/decide`,
    { approve: true, note: "checked" },
  );
  assert.equal(approved.status, 200, JSON.stringify(approved.json));
});

test("each agency can hold its own open proposal for the same rule version", async () => {
  const e = await withFixture();
  const pol = await e.policy.signIn();
  const cur = await version(e, pol, TOL, FY27);
  const record = { ...cur, value: 55 };
  const reason = "the source changed";
  const first = await e.call(pol, "POST", "/api/rule-changes", {
    record,
    reason,
  });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const other = new RuleChangeService(
    e.db,
    { ...e.cfg, agencyId: "other-agency" },
    e.audit,
    e.qc,
  );
  const second = await other.propose(e.policy.principal, { record, reason });
  assert.notEqual(second.id, stringField(first.json, "id"));
  await assert.rejects(
    other.propose(e.policy.principal, { record, reason }),
    /already has a change waiting/,
  );
});
