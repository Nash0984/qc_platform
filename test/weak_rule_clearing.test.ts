// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows that clearing a case is refused when it rests on a tier 2 or 3 rule with no named verifier, and passes once a person has checked the rules.
 * @module weak_rule_clearing.test
 * @remarks
 * Data handled: fabricated household facts in a disposable test database.
 * Access: signed-in fixture reviewer and supervisor.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { workCase } from "./case_work_fixture.js";
import { unsignedWeakRules } from "../server/domain/qc_rules.js";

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

test("clearing a case is refused when it rests on a weak rule no one has checked, and passes once the rules are checked", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 12 });
  const rev = await e.auth.principalOf(scenario.ids.reviewerOne, 2, new Date());
  const sup = await e.auth.principalOf(scenario.ids.supervisor, 2, new Date());
  const mine = (await e.svc.list(rev)).filter((c) => c.reviewerId === rev.id);
  await installEligibilityExample(e.db, [{ id: mine[0].id }]);
  const worked = await workCase(e.svc, rev, mine[0].id);
  const id = worked.summary.id;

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
});
