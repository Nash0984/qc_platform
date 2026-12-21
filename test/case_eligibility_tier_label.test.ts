// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows that a SNAP eligibility calculation still runs when its rules carry a low evidence tier, and that the tier stays on the saved rule records.
 * @module case_eligibility_tier_label.test
 * @remarks
 * Data handled: fabricated household facts in a disposable test database.
 * Access: signed-in fixture reviewer.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import type { CaseService } from "../server/domain/cases.js";
import type { ChatAnswer } from "../server/domain/policy_chat/service.js";

type EligibilityRecords = Awaited<
  ReturnType<CaseService["eligibilityRecords"]>
>;

test("a SNAP calculation runs on rules below tier 0 and the rule records keep their tier", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const owner = await e.signin(scenario.emails.reviewerOne, scenario.password);
  const id = scenario.caseIds[0];
  const url = `/api/cases/${id}`;
  await installEligibilityExample(e.db, [{ id }]);
  await e.db.query(
    `UPDATE rule_records
        SET tier = 2, record = jsonb_set(record, '{source,tier}', '2')
      WHERE program = 'SNAP'`,
  );
  await e.qc.reload(e.db);
  const list = await e.call(owner, "GET", `${url}/eligibility-replay`);
  assert.equal(list.status, 200, JSON.stringify(list.json));
  const verified = await e.call(
    owner,
    "POST",
    `${url}/eligibility-verification`,
    {
      version: (list.json as EligibilityRecords).version,
      evidenceReference: "Reviewed the October budget and household evidence.",
    },
  );
  assert.equal(verified.status, 200, JSON.stringify(verified.json));
  const asked = await e.call(owner, "POST", "/api/policy-chat/ask", {
    question: "Calculate SNAP eligibility for this case",
    intent: "eligibility_advisory",
    caseId: id,
  });
  assert.equal(asked.status, 200, JSON.stringify(asked.json));
  const answer = asked.json as ChatAnswer;
  assert.equal(
    answer.computed.find((f: { id: string }) =>
      f.id.endsWith(":eligibility-allotment"),
    )?.value,
    "$157",
    "the calculation is not stopped by a rule below tier 0",
  );
  const tiers = await e.db.query<{ tier: number }>(
    "SELECT DISTINCT tier FROM rule_records WHERE program = 'SNAP'",
  );
  assert.deepEqual(
    tiers.rows.map((r) => r.tier),
    [2],
    "the tier stays on each record as a label",
  );
});
