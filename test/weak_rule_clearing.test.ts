// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows that clearing a case (active or negative) and making a Federal upload file are refused when they rest on a tier 2 or 3 rule with no named verifier, and pass once a person has checked the rules.
 * @module weak_rule_clearing.test
 * @remarks
 * Data handled: fabricated household facts in a disposable test database.
 * Access: signed-in fixture reviewer, supervisor and QC director.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { workCase, workCaseToDetermination } from "./case_work_fixture.js";
import { createTestActor } from "./actor_fixture.js";
import { completeFns245, fns245Identification } from "./fns245_fixture.js";
import { unsignedWeakRules } from "../server/domain/qc_rules.js";
import { DISP_COMPLETE, DISP_INCOMPLETE } from "../server/domain/codes.js";
import { fiscalYearOf } from "../server/domain/sampling.js";

type Trace = Parameters<typeof unsignedWeakRules>[0];
const entry = (id: string, tier: number, verifiedBy?: string) =>
  ({ id, tier, verifiedBy }) as Trace[number];

test("unsignedWeakRules lists tier 2 and 3 rules with no named verifier, once each", () => {
  const trace = [
    entry("a", 0),
    entry("b", 1),
    entry("c", 2, "Rules owner"),
    entry("d", 2),
    entry("d", 2),
    entry("e", 3, "   "),
  ];
  assert.deepEqual(unsignedWeakRules(trace), ["d", "e"]);
});

test("clearing an active case and drafting its upload file refuse unsigned weak rules, and pass once checked", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 12 });
  const rev = await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const dir = await createTestActor(e, {
    email: "director-weak@example.test",
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const mine = (await e.svc.list(rev)).filter((c) => c.reviewerId === rev.id);
  await installEligibilityExample(e.db, [{ id: mine[0].id }]);
  const worked = await workCase(e.svc, rev, mine[0].id);
  const id = worked.summary.id;
  const fy = fiscalYearOf(worked.summary.sampleMonth);

  await e.db.query("UPDATE users SET staff_ref='101' WHERE id=$1", [rev.id]);
  await e.db.query("UPDATE users SET staff_ref='202' WHERE id=$1", [sup.id]);
  await e.db.query("UPDATE cases SET local_agency_code='001' WHERE id=$1", [
    id,
  ]);

  await e.db.query(
    `UPDATE rule_records
        SET tier = 2,
            record = jsonb_set(jsonb_set(record, '{source,tier}', '2'), '{source,verifiedBy}', '""')
      WHERE program = 'SNAP'`,
  );
  await e.qc.reload(e.db);
  await assert.rejects(
    () => e.svc.clearance(sup, id, { decision: "cleared" }),
    (err: { code?: string; status?: number }) =>
      err.code === "weak_evidence_rules" && err.status === 409,
  );
  const frozen = await e.db.query(
    "SELECT 1 FROM case_results WHERE case_id=$1",
    [id],
  );
  assert.equal(
    frozen.rows.length,
    0,
    "nothing is frozen when clearing is refused",
  );

  await e.db.query(
    `UPDATE rule_records
        SET record = jsonb_set(record, '{source,verifiedBy}', '"Rules owner"')
      WHERE program = 'SNAP'`,
  );
  await e.qc.reload(e.db);
  await e.svc.clearance(sup, id, { decision: "cleared" });
  const after = await e.db.query(
    "SELECT 1 FROM case_results WHERE case_id=$1",
    [id],
  );
  assert.equal(after.rows.length, 1);

  // If the rules lose their verifier after clearance, drafting the upload file is refused too.
  await e.db.query(
    `UPDATE rule_records
        SET record = jsonb_set(record, '{source,verifiedBy}', '""')
      WHERE program = 'SNAP'`,
  );
  await e.qc.reload(e.db);
  await assert.rejects(
    () => e.svc.draftTransmittal(dir.principal, fy, "Active"),
    (err: { code?: string; status?: number }) =>
      err.code === "weak_evidence_rules" && err.status === 409,
  );

  await e.db.query(
    `UPDATE rule_records
        SET record = jsonb_set(record, '{source,verifiedBy}', '"Rules owner"')
      WHERE program = 'SNAP'`,
  );
  await e.qc.reload(e.db);
  const draft = await e.svc.draftTransmittal(dir.principal, fy, "Active");
  assert.equal(draft.count, 1);
});

test("clearing a negative case and drafting its upload file refuse unsigned weak rules", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 4 });
  const rev = await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const dir = await createTestActor(e, {
    email: "director-neg-weak@example.test",
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const list = await e.svc.list(rev);
  const first = list.find((c) => c.reviewerId === rev.id)!;
  const second = list.find(
    (c) => c.reviewerId === rev.id && c.id !== first.id,
  )!;
  const fy = fiscalYearOf(first.sampleMonth);

  await e.db.query("UPDATE users SET staff_ref='101' WHERE id=$1", [rev.id]);
  await e.db.query("UPDATE users SET staff_ref='202' WHERE id=$1", [sup.id]);

  const prepNegative = async (
    cid: string,
    disposition: string,
    negativeReview: Record<string, unknown>,
  ) => {
    await workCaseToDetermination(e.svc, rev, cid, null);
    await e.db.query(
      "UPDATE cases SET case_type='Negative', local_agency_code='001' WHERE id=$1",
      [cid],
    );
    let g = await e.svc.get(rev, cid);
    await e.svc.update(
      rev,
      cid,
      {
        findings: [],
        disposition,
        fns245:
          disposition === DISP_COMPLETE ? completeFns245 : fns245Identification,
        negativeReview,
      },
      g.summary.version,
    );
    g = await e.svc.get(rev, cid);
    await e.svc.advance(rev, cid, g.summary.version);
    g = await e.svc.get(rev, cid);
    const words =
      "The reviewer read the negative case record and recorded the result on Form FNS-245 with the facts the regulation asks for.";
    await e.svc.update(
      rev,
      cid,
      {
        narrE: words,
        narrF: words,
        docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
      },
      g.summary.version,
    );
    g = await e.svc.get(rev, cid);
    await e.svc.advance(rev, cid, g.summary.version);
  };

  // First negative case: SAVE exclusion (qc.negative.save_variance_excluded).
  await prepNegative(first.id, DISP_COMPLETE, {
    actionType: "1",
    notice: "1",
    reason: "11",
    reasonValid: "2",
    expanded: "3",
    otherReason: "00",
    variances: [{ element: "111", nature: "1" }],
    saveExclusion: {
      "v.neg_action_based_on_erroneous_save": true,
      "v.save_properly_used": true,
      "v.alien_name_provided": true,
      "v.alien_status_provided": true,
      "v.asvi_or_g845_provided": true,
    },
  });

  // Second negative case: incomplete reason (qc.negative.not_completed_no_late_reason).
  await prepNegative(second.id, DISP_INCOMPLETE, {
    notCompleteReason: "record_not_found",
  });

  const setNegRuleTier = async (tier: number, verifiedBy: string) => {
    await e.db.query(
      `UPDATE rule_records
          SET tier = $1,
              record = jsonb_set(jsonb_set(record, '{source,tier}', to_jsonb($1::int)), '{source,verifiedBy}', to_jsonb($2::text))
        WHERE id IN ('qc.negative.save_variance_excluded', 'qc.negative.not_completed_no_late_reason')`,
      [tier, verifiedBy],
    );
    await e.qc.reload(e.db);
  };

  await setNegRuleTier(2, "");
  for (const cid of [first.id, second.id]) {
    await assert.rejects(
      () => e.svc.clearance(sup, cid, { decision: "cleared" }),
      (err: { code?: string; status?: number }) =>
        err.code === "weak_evidence_rules" && err.status === 409,
    );
  }
  const noneFrozen = await e.db.query(
    "SELECT 1 FROM negative_case_results WHERE case_id = ANY($1)",
    [[first.id, second.id]],
  );
  assert.equal(noneFrozen.rows.length, 0);

  await setNegRuleTier(2, "Rules owner");
  await e.svc.clearance(sup, first.id, { decision: "cleared" });
  await e.svc.clearance(sup, second.id, { decision: "cleared" });
  const twoFrozen = await e.db.query(
    "SELECT 1 FROM negative_case_results WHERE case_id = ANY($1)",
    [[first.id, second.id]],
  );
  assert.equal(twoFrozen.rows.length, 2);

  await setNegRuleTier(2, "");
  await assert.rejects(
    () => e.svc.draftTransmittal(dir.principal, fy, "Negative"),
    (err: { code?: string; status?: number }) =>
      err.code === "weak_evidence_rules" && err.status === 409,
  );
});
