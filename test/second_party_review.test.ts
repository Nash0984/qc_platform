// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Proves the optional second-party review (FNS Handbook 310 section 154.6): it is off by default and changes no flow; the draw uses only the case id and the agency seed, so a finding cannot reach it, and it meets its percent without following error status; a chosen case cannot go to supervisory review without its record; the reviewer must be someone other than the first reviewer and cannot clear the case; a change needs items and a reason, is written to the review record and the case history, and runs the Determination checks again; the report gives both error splits; access is enforced; every write is audited.
 * @module second_party_review.test
 * @see FNS Handbook 310 sections 154.6 and 623
 * @remarks
 * Data handled: synthetic test data only (invented households and reasons).
 * Access: enforced by the application under test; the tests sign in as director, supervisor and reviewer.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agencyDay, apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { workCase } from "./case_work_fixture.js";
import {
  AgencyConfigSchema,
  loadStateConfig,
  validateInvariants,
} from "../server/config.js";
import {
  secondPartyDecision,
  selectForSecondParty,
  type SelectionInput,
} from "../server/domain/second_party_selection.js";

const SEED = "test-seed-for-the-second-party-draw";

type Env = Awaited<ReturnType<typeof apiEnv>>;
type SecondParty = Env["cfg"]["workflow"]["secondPartyReview"];

/** What the routes send back. A refusal leaves most fields out, so the test reads only the ones it expects. */
interface Out {
  error?: string;
  message: string;
  detail: { ok: boolean; text: string }[];
  id?: string;
  caseVersion?: number;
  enabled?: boolean;
  decided?: boolean;
  selected?: boolean;
  required?: boolean;
  reviews: {
    reviewerName: string | null;
    outcome: string;
    reason: string | null;
    changes: { item: string; from: unknown; to: { earned?: number } }[];
    caseVersionBefore: number;
    caseVersionAfter: number;
  }[];
  cases?: number;
  selectedNotYetReviewed?: number;
  reviewsDone?: number;
  reviewsThatChangedAFinding?: number;
  coverage?: string;
  percent?: number | null;
  limit: string;
  errorSplit: {
    allCases: { percentInError: number | null };
    secondPartyReviewed: { notYetRated: number };
  };
}

async function world(
  setting: SecondParty | null = { enabled: true, coverage: "all" },
  caseCount = 4,
) {
  const env = await apiEnv((c) => {
    if (setting) c.workflow.secondPartyReview = setting;
  });
  const sc = await createCaseEligibilityScenario(env, {
    caseCount,
    includeStaffReferences: true,
    sampleMonth: "2025-10",
    localAgencyCode: "047",
    authorizedCents: 19_800,
  });
  const principal = (id: string) => env.auth.principalOf(id, 2, new Date());
  const reviewer = await principal(sc.ids.reviewerOne);
  const supervisor = await principal(sc.ids.supervisor);
  const director = await principal(sc.ids.director);
  const dirJar = await env.signin(sc.emails.director, sc.password);
  const supJar = await env.signin(sc.emails.supervisor, sc.password);
  const revJar = await env.signin(sc.emails.reviewerOne, sc.password);
  /** Works a case to the reporting stage, ready to leave it. With these figures the case is found in error (an underissuance of $100); `clean` sets a QC wage figure that leaves a variance under the tolerance. */
  const toReporting = async (caseId: string, clean = false) => {
    if (clean) {
      const g = await env.svc.get(reviewer, caseId);
      await env.svc.update(
        reviewer,
        caseId,
        { sq: { ...g.data.sq, earned: 60_000 } },
        g.summary.version,
      );
    }
    return workCase(env.svc, reviewer, caseId, false);
  };
  const call = async (
    jar: Parameters<Env["call"]>[0],
    method: string,
    path: string,
    body?: unknown,
  ) => {
    const r = await env.call(jar, method, path, body);
    return { status: r.status, json: (r.json ?? {}) as Out };
  };
  const url = (caseId: string) => `/api/cases/${caseId}/second-party-review`;
  const record = (caseId: string, body: unknown, jar = dirJar) =>
    call(jar, "POST", url(caseId), body);
  const stage = async (caseId: string) =>
    (await env.svc.get(reviewer, caseId)).summary.stageName;
  const advance = async (caseId: string) => {
    const g = await env.svc.get(reviewer, caseId);
    await env.svc.advance(reviewer, caseId, g.summary.version);
  };
  const audit = async (like: string) =>
    (
      await env.db.query<{ action: string; outcome: string; detail: string }>(
        "SELECT action, outcome, detail FROM audit_log WHERE action LIKE $1 ORDER BY seq",
        [like],
      )
    ).rows;
  return {
    env,
    call,
    sc,
    reviewer,
    supervisor,
    director,
    dirJar,
    supJar,
    revJar,
    toReporting,
    url,
    record,
    stage,
    advance,
    audit,
    cases: sc.caseIds.filter((_, i) => i % 2 === 0),
  };
}

/** Looks for an agency seed under which the draw picks exactly the wanted cases at 50 percent. Case ids are new on each run, so the test asks the draw rather than guessing. */
function seedPicking(ids: string[], want: boolean[]): string {
  for (let i = 0; i < 20_000; i++) {
    const seed = `test-seed-picking-${i.toString().padStart(6, "0")}`;
    if (
      ids.every(
        (id, k) =>
          selectForSecondParty({
            caseId: id,
            coverage: "percent",
            percent: 50,
            seed,
          }).selected === want[k],
      )
    )
      return seed;
  }
  throw new Error("No seed picks these cases.");
}

/** A small seeded generator, so the sample below is the same on every run. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("the setting is off by default, and a case then goes to supervisory review as before", async () => {
  const fresh = loadStateConfig();
  assert.equal(fresh.workflow.secondPartyReview.enabled, false);
  assert.equal(fresh.workflow.secondPartyReview.coverage, "all");
  const w = await world(null, 2);
  const [a] = w.cases;
  await w.toReporting(a);
  await w.advance(a);
  assert.equal(await w.stage(a), "Supervisory review");
  const n = await w.env.db.query<{ n: number }>(
    "SELECT (SELECT count(*) FROM second_party_selections)::int + (SELECT count(*) FROM second_party_reviews)::int AS n",
  );
  assert.equal(n.rows[0].n, 0, "nothing is written while the setting is off");
  const read = await w.call(w.dirJar, "GET", w.url(a));
  assert.equal(read.status, 200);
  assert.equal(read.json.enabled, false);
  assert.equal(read.json.decided, false);
  assert.equal(read.json.selected, false);
  const rec = await w.record(a, { outcome: "agrees" });
  assert.equal(rec.status, 409);
  assert.equal(rec.json.error, "not_selected");
  assert.match(rec.json.message, /not turned on/);
});

test("the setting needs a percent and a seed for a percentage, and refuses values out of range", () => {
  const schema = AgencyConfigSchema.shape.workflow.shape.secondPartyReview;
  assert.equal(
    schema.safeParse({ enabled: true, coverage: "percent", percent: 0 })
      .success,
    false,
  );
  assert.equal(
    schema.safeParse({ enabled: true, coverage: "percent", percent: 101 })
      .success,
    false,
  );
  assert.equal(
    schema.safeParse({
      enabled: true,
      coverage: "percent",
      percent: 20,
      seed: "short",
    }).success,
    false,
  );
  assert.equal(
    schema.safeParse({ enabled: true, coverage: "sometimes" }).success,
    false,
  );
  const base = loadStateConfig();
  const problems = (sp: SecondParty) =>
    validateInvariants({
      ...base,
      workflow: { ...base.workflow, secondPartyReview: sp },
    }).filter((m) => m.includes("secondPartyReview"));
  assert.equal(problems({ enabled: true, coverage: "all" }).length, 0);
  assert.equal(
    problems({ enabled: true, coverage: "percent", seed: SEED }).length,
    1,
    "a percentage without a percent is refused",
  );
  assert.equal(
    problems({ enabled: true, coverage: "percent", percent: 25 }).length,
    1,
    "a percentage without a seed is refused",
  );
  assert.equal(
    problems({ enabled: true, coverage: "percent", percent: 25, seed: SEED })
      .length,
    0,
  );
  assert.equal(
    validateInvariants({
      ...base,
      workflow: {
        ...base.workflow,
        supervisoryReview: {
          ...base.workflow.supervisoryReview,
          enabled: false,
        },
        secondPartyReview: { enabled: true, coverage: "all" },
      },
    }).filter((m) => m.includes("secondPartyReview")).length,
    1,
    "a second-party review with no supervisory review after it is refused",
  );
});

test("the draw reads only the case id and the agency settings, so a finding cannot reach it", () => {
  const input: SelectionInput = {
    caseId: "case-1",
    coverage: "percent",
    percent: 40,
    seed: SEED,
  };
  const plain = selectForSecondParty(input);
  // Extra fields that carry a finding, a disposition or an error amount are ignored.
  const withFinding = selectForSecondParty({
    ...input,
    finding: 4,
    disposition: "1",
    errorAmount: 999_999,
    inError: true,
  } as SelectionInput);
  assert.deepEqual(withFinding, plain);
  assert.deepEqual(
    selectForSecondParty(input),
    plain,
    "same inputs, same draw",
  );
  assert.equal(
    selectForSecondParty.length,
    1,
    "one argument, the input object",
  );
  assert.deepEqual(
    selectForSecondParty({ caseId: "case-1", coverage: "all" }),
    {
      selected: true,
      slice: null,
    },
  );
  assert.throws(() =>
    selectForSecondParty({
      caseId: "case-1",
      coverage: "percent",
      percent: 40,
    }),
  );
  // The file imports nothing that reads a case, and the only table its SQL names is its own.
  const src = readFileSync(
    new URL("../server/domain/second_party_selection.ts", import.meta.url),
    "utf8",
  );
  const imports = [...src.matchAll(/^import .* from (["'])([^"']+)\1;$/gm)].map(
    (m) => m[2],
  );
  assert.deepEqual(imports.sort(), [
    "../config.js",
    "../db/client.js",
    "../db/client.js",
    "node:crypto",
  ]);
  const tables = new Set(
    [...src.matchAll(/(?:FROM|INTO)\s+(\w+)/g)].map((m) => m[1]),
  );
  assert.deepEqual([...tables], ["second_party_selections"]);
});

test("the share of cases chosen follows the percent and does not follow error status in a seeded sample", () => {
  const rand = mulberry32(20_261_130);
  const rows = Array.from({ length: 200 }, (_, i) => ({
    caseId: `case-${i + 1}`,
    inError: rand() < 0.35,
  }));
  const percent = 30;
  const chosen = rows.map((r) => ({
    ...r,
    selected: selectForSecondParty({
      caseId: r.caseId,
      coverage: "percent",
      percent,
      seed: SEED,
    }).selected,
  }));
  const rate = (xs: typeof chosen) =>
    xs.filter((x) => x.selected).length / xs.length;
  assert.ok(
    Math.abs(rate(chosen) - percent / 100) <= 0.09,
    `chosen ${rate(chosen)} of 200 for ${percent} percent`,
  );
  const err = chosen.filter((x) => x.inError);
  const ok = chosen.filter((x) => !x.inError);
  assert.ok(err.length > 40 && ok.length > 100);
  assert.ok(
    Math.abs(rate(err) - rate(ok)) <= 0.15,
    `error cases ${rate(err)}, other cases ${rate(ok)}`,
  );
  // A different seed picks a different set, and 100 percent picks every case.
  const other = rows.filter(
    (r) =>
      selectForSecondParty({
        caseId: r.caseId,
        coverage: "percent",
        percent,
        seed: `${SEED}-other`,
      }).selected !== chosen.find((c) => c.caseId === r.caseId)!.selected,
  );
  assert.ok(other.length > 20);
  assert.ok(
    rows.every(
      (r) =>
        selectForSecondParty({
          caseId: r.caseId,
          coverage: "percent",
          percent: 100,
          seed: SEED,
        }).selected,
    ),
  );
});

test("a stored decision equals the draw for the case id, for an error case and for another case alike", async () => {
  const setting = {
    enabled: true,
    coverage: "percent" as const,
    percent: 50,
    seed: SEED,
  };
  const w = await world(setting, 4);
  const [a, b] = w.cases;
  await w.toReporting(a);
  await w.toReporting(b, true);
  for (const id of [a, b]) {
    const stored = await secondPartyDecision(w.env.db, w.env.cfg, id);
    const draw = selectForSecondParty({
      caseId: id,
      coverage: "percent",
      percent: 50,
      seed: SEED,
    });
    assert.equal(stored!.selected, draw.selected);
    assert.equal(stored!.slice, draw.slice);
  }
  // The first decision stands: a later change to the setting never reselects a decided case.
  const before = (await secondPartyDecision(w.env.db, w.env.cfg, a))!.selected;
  w.env.cfg.workflow.secondPartyReview = {
    enabled: true,
    coverage: "percent",
    percent: before ? 1 : 100,
    seed: `${SEED}-changed`,
  };
  assert.equal(
    (await secondPartyDecision(w.env.db, w.env.cfg, a))!.selected,
    before,
  );
});

test("a chosen case cannot go to supervisory review until its second-party review is recorded", async () => {
  const w = await world();
  const [a] = w.cases;
  await w.toReporting(a);
  const status = await w.call(w.dirJar, "GET", w.url(a));
  assert.equal(status.json.selected, true);
  assert.equal(status.json.required, true);
  await assert.rejects(
    () => w.advance(a),
    (e: { code?: string }) => e.code === "second_party_review_needed",
  );
  assert.equal(await w.stage(a), "Reporting of review findings");
  const rec = await w.record(a, { outcome: "agrees" });
  assert.equal(rec.status, 200, JSON.stringify(rec.json));
  await w.advance(a);
  assert.equal(await w.stage(a), "Supervisory review");
  const done = await w.call(w.dirJar, "GET", w.url(a));
  assert.equal(done.json.required, false);
  assert.equal(done.json.reviews.length, 1);
  assert.equal(done.json.reviews[0].outcome, "agrees");
  assert.equal(done.json.reviews[0].reviewerName, "Test Director");
  const again = await w.record(a, { outcome: "agrees" });
  assert.equal(again.status, 409, "the case is past the reporting stage");
});

test("a case the draw did not choose goes on without a review, and a review of it is refused", async () => {
  const w = await world(null, 4);
  const [unchosen, chosen] = w.cases;
  const seed = seedPicking([unchosen, chosen], [false, true]);
  w.env.cfg.workflow.secondPartyReview = {
    enabled: true,
    coverage: "percent",
    percent: 50,
    seed,
  };
  await w.toReporting(unchosen);
  const rec = await w.record(unchosen, { outcome: "agrees" });
  assert.equal(rec.status, 409);
  assert.equal(rec.json.error, "not_selected");
  assert.match(rec.json.message, /not chosen/);
  await w.advance(unchosen);
  assert.equal(await w.stage(unchosen), "Supervisory review");
  const read = await w.call(w.dirJar, "GET", w.url(unchosen));
  assert.equal(read.json.selected, false);
  assert.equal(read.json.required, false);
  await w.toReporting(chosen);
  await assert.rejects(
    () => w.advance(chosen),
    (e: { code?: string }) => e.code === "second_party_review_needed",
  );
});

test("the second-party reviewer is not the first reviewer and does not clear the case", async () => {
  const w = await world();
  const [a, b] = w.cases;
  await w.toReporting(a);
  // The first reviewer of the case holds no permission for a second-party review.
  const byReviewer = await w.record(a, { outcome: "agrees" }, w.revJar);
  assert.equal(byReviewer.status, 403);
  // A person who holds the permission is still refused on a case they reviewed first.
  await w.env.db.query("UPDATE cases SET reviewer_id=$2 WHERE id=$1", [
    a,
    w.director.id,
  ]);
  const own = await w.record(a, { outcome: "agrees" });
  assert.equal(own.status, 403);
  assert.match(own.json.message, /someone other than the reviewer/);
  await w.env.db.query("UPDATE cases SET reviewer_id=$2 WHERE id=$1", [
    a,
    w.reviewer.id,
  ]);
  // The supervisor who records the review cannot then clear the case.
  await w.toReporting(b);
  const rec = await w.record(b, { outcome: "agrees" }, w.supJar);
  assert.equal(rec.status, 200, JSON.stringify(rec.json));
  await w.advance(b);
  await assert.rejects(
    () => w.env.svc.clearance(w.supervisor, b, { decision: "cleared" }),
    (e: { status?: number; message?: string }) =>
      e.status === 403 && (e.message ?? "").includes("another supervisor"),
  );
  const denied = (await w.audit("case.clearance")).filter(
    (r) => r.outcome === "deny" && r.detail.includes("second-party"),
  );
  assert.equal(denied.length, 1);
  assert.equal(await w.stage(b), "Supervisory review");
});

test("a review that changes the case needs items, a reason and the case version", async () => {
  const w = await world();
  const [a] = w.cases;
  const g = await w.toReporting(a);
  const some = [
    { item: "narrE", from: g.data.narrE, to: `${g.data.narrE} Added.` },
  ];
  const cases: [string, unknown, string][] = [
    ["an outcome", {}, "bad_request"],
    [
      "no items",
      {
        outcome: "changes",
        reason: "The wage record differs",
        version: g.summary.version,
      },
      "changes_needed",
    ],
    [
      "no reason",
      { outcome: "changes", changes: some, version: g.summary.version },
      "reason_needed",
    ],
    [
      "a short reason",
      {
        outcome: "changes",
        changes: some,
        reason: "no",
        version: g.summary.version,
      },
      "reason_needed",
    ],
    [
      "no version",
      { outcome: "changes", changes: some, reason: "The wage record differs" },
      "version_needed",
    ],
    [
      'items with "agrees"',
      { outcome: "agrees", changes: some },
      "changes_with_agrees",
    ],
    [
      "an item that is not allowed",
      {
        outcome: "changes",
        changes: [{ item: "tasks", from: [], to: [] }],
        reason: "The wage record differs",
        version: g.summary.version,
      },
      "bad_item",
    ],
    [
      "an old value that is not on the case",
      {
        outcome: "changes",
        changes: [{ item: "narrE", from: "not the narrative", to: "new text" }],
        reason: "The wage record differs",
        version: g.summary.version,
      },
      "stale_change",
    ],
  ];
  for (const [what, body, code] of cases) {
    const r = await w.record(a, body);
    assert.ok(r.status === 400 || r.status === 409, `${what}: ${r.status}`);
    if (code !== "bad_request")
      assert.equal(r.json.error, code, `${what}: ${JSON.stringify(r.json)}`);
  }
  const rows = await w.env.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM second_party_reviews",
  );
  assert.equal(rows.rows[0].n, 0, "none of these wrote a record");
  assert.equal(
    (await w.env.svc.get(w.reviewer, a)).summary.version,
    g.summary.version,
    "and none changed the case",
  );
});

test("a change is written to the review record and the case history, and the checks run again on the changed case", async () => {
  const w = await world();
  const [a] = w.cases;
  const g = await w.toReporting(a);
  assert.equal(g.variance!.over, true);
  const reason = "Earned income was found in the wage record";
  // A change that leaves a finding on a case that is no longer over the tolerance fails the Determination check, and nothing is saved.
  const half = await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason,
    changes: [
      { item: "sq", from: g.data.sq, to: { ...g.data.sq, earned: 60_000 } },
    ],
  });
  assert.equal(half.status, 409);
  assert.equal(half.json.error, "checks_failed");
  assert.ok(
    half.json.detail.some((i: { text: string }) =>
      i.text.includes("below the threshold"),
    ),
  );
  assert.equal(
    (await w.env.svc.get(w.reviewer, a)).summary.version,
    g.summary.version,
  );
  // The same change with the finding removed passes every check and is recorded.
  const ok = await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason,
    changes: [
      { item: "sq", from: g.data.sq, to: { ...g.data.sq, earned: 60_000 } },
      { item: "findings", from: g.data.findings, to: [] },
    ],
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const after = await w.env.svc.get(w.reviewer, a);
  assert.equal(after.summary.version, ok.json.caseVersion);
  assert.equal(after.data.sq.earned, 60_000);
  assert.deepEqual(after.data.findings, []);
  assert.equal(after.variance!.over, false);
  assert.ok(
    after.data.history.some((h) =>
      h.text.includes("Second-party review changed: QC figures, findings"),
    ),
  );
  // The record holds each item with its old and new value, the reason and both case versions.
  const read = await w.call(w.dirJar, "GET", w.url(a));
  const rv = read.json.reviews[0];
  assert.equal(rv.outcome, "changes");
  assert.equal(rv.reason, reason);
  assert.deepEqual(
    rv.changes.map((c: { item: string }) => c.item),
    ["sq", "findings"],
  );
  assert.deepEqual(rv.changes[0].from, g.data.sq);
  assert.equal(rv.changes[0].to.earned, 60_000);
  assert.equal(rv.caseVersionBefore, g.summary.version);
  assert.equal(rv.caseVersionAfter, ok.json.caseVersion);
  // The case history lists it.
  const events = await w.env.svc.events(w.director, a);
  const ev = events.find((e) => e.kind === "second_party_review")!;
  assert.equal(ev.to, "changes");
  assert.match(ev.reason!, /changed sq, findings: Earned income/);
  assert.equal(ev.byName, "Test Director");
  // The stored figures follow the changed case when it goes on to supervisory review.
  await w.advance(a);
  const next = await w.env.svc.get(w.reviewer, a);
  assert.equal(next.summary.stageName, "Supervisory review");
  assert.equal(next.summary.item8, 3);
  assert.equal(next.summary.errorAmount, 1800);
});

test("a second-party review changes a disposition or a narrative only through the same checks", async () => {
  const w = await world();
  const [a] = w.cases;
  const g = await w.toReporting(a);
  const bad = await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason: "The narrative is too thin to support the finding",
    changes: [{ item: "narrE", from: g.data.narrE, to: "" }],
  });
  assert.equal(bad.status, 409);
  assert.equal(bad.json.error, "checks_failed");
  const worse = await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason: "The disposition code is wrong",
    changes: [{ item: "disposition", from: "1", to: "99" }],
  });
  assert.equal(worse.status, 400);
  assert.equal(worse.json.error, "bad_disposition");
  const good = await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason: "The narrative now names the wage record",
    changes: [
      {
        item: "narrE",
        from: g.data.narrE,
        to: `${g.data.narrE} Wage record checked.`,
      },
    ],
  });
  assert.equal(good.status, 200, JSON.stringify(good.json));
  const failures = (await w.audit("second_party_review.record")).filter(
    (r) => r.outcome === "failure",
  );
  assert.equal(failures.length, 2);
  assert.ok(failures.every((r) => !r.detail.includes("Wage record checked")));
});

test("the report gives the error split of reviewed cases next to the split of all cases", async () => {
  // Six cases, two found in error. A seed is searched for so the draw picks one error case and one other case.
  const w = await world(null, 12);
  const ids = w.cases.slice(0, 6);
  const [e1, e2, n1, n2, n3, n4] = ids;
  const seed = seedPicking(ids, [true, false, true, false, false, false]);
  w.env.cfg.workflow.secondPartyReview = {
    enabled: true,
    coverage: "percent",
    percent: 50,
    seed,
  };
  for (const id of [e1, e2]) await w.toReporting(id);
  for (const id of [n1, n2, n3, n4]) await w.toReporting(id, true);
  assert.equal((await w.record(e1, { outcome: "agrees" })).status, 200);
  assert.equal((await w.record(n1, { outcome: "agrees" })).status, 200);
  for (const id of ids) await w.advance(id);
  const from = agencyDay(-1);
  const to = agencyDay(1);
  const q = `/api/reports/second-party-reviews?from=${from}&to=${to}`;
  for (const jar of [w.dirJar, w.supJar]) {
    const r = await w.call(jar, "GET", q);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.cases, 6);
    assert.equal(r.json.selected, 2);
    assert.equal(r.json.selectedNotYetReviewed, 0);
    assert.equal(r.json.reviewsDone, 2);
    assert.equal(r.json.reviewsThatChangedAFinding, 0);
    assert.equal(r.json.coverage, "percent");
    assert.equal(r.json.percent, 50);
    assert.deepEqual(r.json.errorSplit.allCases, {
      inError: 2,
      notInError: 4,
      notYetRated: 0,
      percentInError: 33.3,
    });
    assert.deepEqual(r.json.errorSplit.secondPartyReviewed, {
      inError: 1,
      notInError: 1,
      notYetRated: 0,
      percentInError: 50,
    });
    assert.match(r.json.limit, /Not for ranking/);
    assert.equal(
      JSON.stringify(r.json).includes("Test Director"),
      false,
      "the report names no reviewer",
    );
  }
  const empty = await w.call(
    w.dirJar,
    "GET",
    `/api/reports/second-party-reviews?from=${agencyDay(-30)}&to=${agencyDay(-20)}`,
  );
  assert.equal(empty.json.cases, 0);
  assert.equal(empty.json.errorSplit.allCases.percentInError, null);
  const bad = await w.call(
    w.dirJar,
    "GET",
    `/api/reports/second-party-reviews?from=${to}&to=${from}`,
  );
  assert.equal(bad.status, 400);
});

test("a change in a review counts in the report", async () => {
  const w = await world();
  const [a] = w.cases;
  const g = await w.toReporting(a);
  await w.record(a, {
    outcome: "changes",
    version: g.summary.version,
    reason: "The wage record names a different employer",
    changes: [
      {
        item: "narrF",
        from: g.data.narrF,
        to: `${g.data.narrF} Employer corrected.`,
      },
    ],
  });
  const r = await w.call(
    w.dirJar,
    "GET",
    `/api/reports/second-party-reviews?from=${agencyDay(-1)}&to=${agencyDay(1)}`,
  );
  assert.equal(r.json.reviewsDone, 1);
  assert.equal(r.json.reviewsThatChangedAFinding, 1);
  assert.equal(r.json.errorSplit.secondPartyReviewed.notYetRated, 1);
});

test("access is enforced and refusals are audited", async () => {
  const w = await world();
  const [a] = w.cases;
  await w.toReporting(a);
  const anon = {};
  assert.equal((await w.call(anon, "GET", w.url(a))).status, 401);
  assert.equal(
    (await w.call(anon, "POST", w.url(a), { outcome: "agrees" })).status,
    401,
  );
  assert.equal(
    (
      await w.call(
        anon,
        "GET",
        `/api/reports/second-party-reviews?from=${agencyDay(-1)}&to=${agencyDay(1)}`,
      )
    ).status,
    401,
  );
  const refused = await w.record(a, { outcome: "agrees" }, w.revJar);
  assert.equal(refused.status, 403);
  const report = await w.call(
    w.revJar,
    "GET",
    `/api/reports/second-party-reviews?from=${agencyDay(-1)}&to=${agencyDay(1)}`,
  );
  assert.equal(report.status, 403);
  // The second reviewer reads cases of another unit only if the person may read them.
  const other = await w.call(w.dirJar, "GET", w.url("no-such-case"));
  assert.equal(other.status, 404);
  const ok = await w.record(a, {
    outcome: "agrees",
    reason: "Findings match the wage record",
  });
  assert.equal(ok.status, 200);
  const rows = await w.audit("second_party_review.%");
  const kinds = rows.map((r) => `${r.action}:${r.outcome}`);
  assert.ok(kinds.includes("second_party_review.record:deny"));
  assert.ok(kinds.includes("second_party_review.report:deny"));
  assert.ok(kinds.includes("second_party_review.record:success"));
  const success = rows.find(
    (r) => r.action === "second_party_review.record" && r.outcome === "success",
  )!;
  const detail = JSON.parse(success.detail) as {
    outcome: string;
    coverage: string;
  };
  assert.equal(detail.outcome, "agrees");
  assert.equal(detail.coverage, "all");
  assert.equal(JSON.stringify(detail).includes(SEED), false);
  const ev = await w.env.db.query<{ to_value: string; reason: string }>(
    "SELECT to_value, reason FROM case_events WHERE case_id=$1 AND kind='second_party_review'",
    [a],
  );
  assert.equal(ev.rows.length, 1);
  assert.match(ev.rows[0].reason, /agrees with the findings. Findings match/);
});

test("a second-party review cannot change wages tied to evidence, or keep the acceptance of a computation it changed", async () => {
  const w = await world();
  const [a] = w.cases;
  const g = await w.toReporting(a);
  assert.ok(g.data.cmp2);
  const send = (changes: object[]) =>
    w.record(a, {
      outcome: "changes",
      version: g.summary.version,
      reason: "The wage record differs",
      changes,
    });
  const excluded = await send([
    {
      item: "findings",
      from: g.data.findings,
      to: g.data.findings.map((f) => ({
        ...f,
        exclusion: { rule: "qc.variance_excl.unverifiable_income", facts: {} },
      })),
    },
  ]);
  assert.match(
    JSON.stringify(excluded.json.detail),
    /Computation sheet reviewed/,
  );
  await w.env.db.query(
    "UPDATE cases SET data=jsonb_set(data::jsonb,'{wageEvidenceReviewId}','\"r\"')::text WHERE id=$1",
    [a],
  );
  const wage = await send([
    { item: "sq", from: g.data.sq, to: { ...g.data.sq, earned: 60_000 } },
  ]);
  assert.equal(wage.json.error, "evidence_attached");
});
