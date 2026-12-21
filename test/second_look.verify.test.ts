// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests that a stored extra-check score names its model and inputs and can be rerun to the same result (X-3.2), and that a score only advises: it changes no case by itself and an open suggestion holds the case until a person decides (X-3.3).
 * @module second_look.verify.test
 * @see X-3.2; X-3.3
 * @remarks
 * Data handled: case figures created by this test; no real household data.
 * Access: the tests run as the case's assigned reviewer and as a job name through the services under test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apiEnv } from "./support.js";
import { workCaseToDetermination } from "./case_work_fixture.js";
import {
  SecondLookService,
  loadSecondLookModel,
  MODEL_ID,
  SECOND_LOOK_DIR,
  type SecondLookModel,
} from "../server/domain/second_look_service.js";
import {
  indexRules,
  loadRuleList,
  secondLookIndexed,
} from "../server/domain/second_look_rules.js";
import {
  FEATURE_NAMES,
  type CertFacts,
  type FeatureSet,
} from "../server/domain/second_look_features.js";
import type { Db } from "../server/db/client.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

const LIST = "blended_delivery_Delaware_2022_2024_budget05.csv";
const HEAD =
  "rank,role,rule,hh,pool,precision_train,precision_train_lcb,dollars_per_flag_train,n_flagged_state";
/** A list that flags every household. */
function everyoneModel(): SecondLookModel {
  const text =
    [
      HEAD,
      ...(["1", "2-3", "4+"] as const).map(
        (s, i) => `${i + 1},core,"HH_size_n >= 1",${s},national,0.6,0.5,100,10`,
      ),
    ].join("\n") + "\n";
  const f = join(mkdtempSync(join(tmpdir(), "ss-")), "all.csv");
  writeFileSync(f, text);
  return {
    id: MODEL_ID,
    version: "test",
    listFile: "all_budget05.csv",
    budget: "05",
    roles: ["core"],
    list: loadRuleList(f, createHash("sha256").update(text).digest("hex")),
  };
}
/** Case-record facts held fixed, so every rule on the real list can be checked and the same case always gives the same inputs. */
class FullFacts extends SecondLookService {
  protected override certFacts(): CertFacts {
    return {
      monthsSinceCert: 5,
      expedited: false,
      memberAbawd: undefined,
      married: false,
      children: true,
      bbce: true,
      suaAnchorCents: 40000,
      reportedAmountsCents: [],
    };
  }
}

async function world() {
  const e = await apiEnv();
  await createCaseEligibilityScenario(e, {
    caseCount: 4,
    sampleMonth: "2026-10",
    authorizedCents: 30600,
  });
  const svc = new FullFacts(e.db, e.cfg, e.audit, e.qc);
  const cases = (
    await e.db.query<{ id: string; reviewer_id: string | null }>(
      "SELECT id, reviewer_id FROM cases WHERE reviewer_id IS NOT NULL ORDER BY case_number",
    )
  ).rows;
  return { e, svc, cases };
}
const stored = async (e: { db: Db }, caseId: string) =>
  (
    await e.db.query<{
      result: string;
      model_id: string;
      model_version: string;
      list_file: string;
      list_sha256: string;
      fired_ranks: string;
      features: string;
    }>(
      "SELECT result, model_id, model_version, list_file, list_sha256, fired_ranks, features FROM second_look_predictions WHERE case_id=$1 ORDER BY created_at, id",
      [caseId],
    )
  ).rows.map((r) => ({
    ...r,
    fired_ranks: JSON.parse(r.fired_ranks) as number[],
    features: JSON.parse(r.features) as Record<string, number>,
  }));

test("X-3.2: a stored score names the model, version, list digest and all 19 inputs", async () => {
  const { e, svc, cases } = await world();
  const model = loadSecondLookModel(LIST);
  await svc.scoreSampledCase(cases[0].id, model, "job:second_look");
  const [row] = await stored(e, cases[0].id);
  assert.equal(row.model_id, "snap_qc_rule_list");
  assert.equal(row.model_version, "giannella-v2.7.0");
  assert.equal(row.list_file, LIST);
  assert.equal(
    row.list_sha256,
    createHash("sha256")
      .update(readFileSync(join(SECOND_LOOK_DIR, "lists", LIST)))
      .digest("hex"),
  );
  assert.deepEqual(Object.keys(row.features), [...FEATURE_NAMES]);
  assert.equal(Object.keys(row.features).length, 19);
  assert.equal(row.features.HH_size_n >= 1, true);
});

test("X-3.2: rerunning a stored score on its stored model, and on its stored inputs alone, gives the same result and rules", async () => {
  const { e, svc, cases } = await world();
  const seen = new Set<string>();
  for (const c of cases.slice(0, 4)) {
    await svc.scoreSampledCase(c.id, loadSecondLookModel(LIST), "job:one");
    const [first] = await stored(e, c.id);
    seen.add(first.result);

    // Rerun 1: load the model named in the stored row and score the case again.
    const again = await svc.scoreSampledCase(
      c.id,
      loadSecondLookModel(first.list_file),
      "job:two",
    );
    assert.equal(again.result, first.result);
    assert.deepEqual(again.firedRanks, first.fired_ranks);
    assert.deepEqual(again.features, first.features);
    assert.equal(again.listSha256, first.list_sha256);
    assert.equal(again.modelVersion, first.model_version);

    // Rerun 2: no case at all. Only the stored inputs and the stored list digest.
    const model = loadSecondLookModel(first.list_file);
    assert.equal(model.list.fileSha256, first.list_sha256);
    const fs = Object.fromEntries(
      FEATURE_NAMES.map((n) => [
        n,
        first.features[n] === null
          ? { ok: false, needs: [] }
          : { ok: true, value: first.features[n] },
      ]),
    ) as FeatureSet;
    const re = secondLookIndexed(indexRules(model.list, model.roles), fs);
    assert.equal(re.status, first.result);
    if (re.status === "flagged")
      assert.deepEqual(re.firedRanks, first.fired_ranks);
  }
  assert.ok(seen.size >= 1);
});

test("X-3.3: a score changes no case, finding, assignment or outcome by itself", async () => {
  const { e, svc, cases } = await world();
  const snap = async () =>
    JSON.stringify((await e.db.query("SELECT * FROM cases ORDER BY id")).rows) +
    JSON.stringify(
      (await e.db.query("SELECT * FROM case_events ORDER BY id")).rows,
    );
  const before = await snap();
  for (const c of cases) {
    await svc.scoreSampledCase(c.id, everyoneModel(), "job:second_look");
    await svc.scoreSampledCase(
      c.id,
      loadSecondLookModel(LIST),
      "job:second_look",
    );
  }
  assert.equal(await snap(), before);
  // What it did write: predictions and open HG-2 suggestions, each still waiting for a person.
  const n = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int n FROM hitl_tasks WHERE kind='second-look' AND status='open' AND gate_id='HG-2'",
    )
  ).rows[0].n;
  assert.equal(n, cases.length);
});

test("X-3.3: an open suggestion holds the case at Determination until the assigned reviewer decides it", async () => {
  const { e, svc, cases } = await world();
  const c = cases[0];
  const rev = await e.auth.principalOf(c.reviewer_id!, 2, new Date());
  await workCaseToDetermination(e.svc, rev, c.id);
  assert.equal((await e.svc.get(rev, c.id)).summary.stageName, "Determination");
  await svc.scoreSampledCase(c.id, everyoneModel(), "job:second_look");

  const g = await e.svc.get(rev, c.id);
  assert.deepEqual(
    g.gate.items.filter((item) => !item.ok).map((item) => item.text),
    [],
    "the case must be otherwise ready before the suggestion gate is exercised",
  );
  await assert.rejects(
    () => e.svc.advance(rev, c.id, g.summary.version),
    (x: { status?: number; code?: string; message?: string }) =>
      x.code === "suggestions_open" && x.status === 409,
  );
  assert.equal((await e.svc.get(rev, c.id)).summary.stageName, "Determination");

  // A decision needs a reason; with one, the case moves on and the score itself is untouched.
  const task = (await e.svc.get(rev, c.id)).hitl.find(
    (t) => t.status === "open",
  )!;
  await assert.rejects(
    () => e.svc.decideSuggestion(rev, task.id, false, " "),
    (x: { code?: string }) => x.code === "reason_required",
  );
  await e.svc.decideSuggestion(
    rev,
    task.id,
    false,
    "Checked the file; no issue",
  );
  const g2 = await e.svc.get(rev, c.id);
  await e.svc.advance(rev, c.id, g2.summary.version);
  assert.equal(
    (await e.svc.get(rev, c.id)).summary.stageName,
    "Reporting of review findings",
  );
  assert.equal((await stored(e, c.id))[0].result, "flagged");
});
