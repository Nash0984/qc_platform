// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the data dictionary for case identifiers: a State sets the format, a sample list that breaks it is refused whole, and household and client identifiers are kept exactly as supplied, leading zeros included.
 * @module data_dictionary.test
 * @see X-20.7; X-20.1
 * @remarks
 * Data handled: invented identifiers; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createTestActor } from "./actor_fixture.js";
import { apiEnv } from "./support.js";
import { checkIdentifier } from "../server/domain/data_dictionary.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";

const HH = {
  identifier: "household_id",
  charset: "digits",
  minLength: 8,
  maxLength: 8,
  stateField: "HH_ID in the eligibility system",
};

test("the format check names the rule that is broken", () => {
  assert.equal(
    checkIdentifier(
      { charset: "digits", minLength: 8, maxLength: 8, prefix: null },
      "00123456",
    ),
    null,
  );
  assert.match(
    checkIdentifier(
      { charset: "digits", minLength: 8, maxLength: 8, prefix: null },
      "0012345A",
    ) ?? "",
    /digits only/,
  );
  assert.match(
    checkIdentifier(
      { charset: "digits", minLength: 8, maxLength: 8, prefix: null },
      "123",
    ) ?? "",
    /8 characters/,
  );
  assert.match(
    checkIdentifier(
      { charset: "letters_digits", minLength: 4, maxLength: 9, prefix: "DE" },
      "XX1234",
    ) ?? "",
    /start with DE/,
  );
});

test("a reviewer cannot read or set the dictionary; a policy user can", async () => {
  const e = await apiEnv();
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewerActor = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const policyActor = await createTestActor(e, {
    name: "Test policy staff member",
    roles: ["policy_staff"],
  });
  const rev = await reviewerActor.signIn();
  const pol = await policyActor.signIn();
  assert.equal((await e.call(rev, "GET", "/api/data-dictionary")).status, 403);
  assert.equal(
    (await e.call(rev, "PUT", "/api/data-dictionary", HH)).status,
    403,
  );
  assert.equal(
    (await e.call(pol, "PUT", "/api/data-dictionary", HH)).status,
    200,
  );
  const rows = (await e.call(pol, "GET", "/api/data-dictionary")).json;
  assert.equal(
    rows.find((r: { identifier: string }) => r.identifier === "household_id")
      .stateField,
    "HH_ID in the eligibility system",
  );
  assert.equal(
    rows.find((r: { identifier: string }) => r.identifier === "client_id").set,
    false,
  );
  assert.equal(
    (
      await e.call(pol, "PUT", "/api/data-dictionary", {
        ...HH,
        minLength: 9,
        maxLength: 3,
      })
    ).status,
    400,
  );
});

test("a sample list that breaks the dictionary is refused whole; a good one keeps identifiers exactly as supplied", async () => {
  const e = await apiEnv();
  const substitutionRule = readRuleFiles().find(
    (item) => item.rule.id === "qc.sample.substitution_allowed",
  )?.rule;
  assert.ok(substitutionRule, "the sample list rule fixture exists");
  await installRuleFixture(e, [substitutionRule]);
  const policyActor = await createTestActor(e, {
    name: "Test policy staff member",
    roles: ["policy_staff"],
  });
  const directorActor = await createTestActor(e, {
    name: "Test QC director",
    roles: ["qc_director"],
  });
  const pol = await policyActor.signIn();
  const dir = await directorActor.signIn();
  await e.call(pol, "PUT", "/api/data-dictionary", HH);
  const rec = (n: string, hh: string) => ({
    reviewNo: n,
    caseNumber: `DD-${n}`,
    householdId: hh,
    clientId: "c-007",
  });
  const bad = await e.call(dir, "POST", "/api/sample/list", {
    sampleMonth: "2026-09",
    caseType: "Active",
    records: [rec("910001", "00123456"), rec("910002", "12AB")],
  });
  assert.equal(bad.status, 422);
  assert.match(
    JSON.stringify(bad.json),
    /Row 2.*Household identifier must use digits only/,
  );
  assert.equal(
    Number(
      (
        await e.db.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM sample_list WHERE review_no LIKE '9100%'",
        )
      ).rows[0].n,
    ),
    0,
    "nothing was loaded",
  );
  const ok = await e.call(dir, "POST", "/api/sample/list", {
    sampleMonth: "2026-09",
    caseType: "Active",
    records: [rec("910001", "00123456")],
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.json));
  const row = (
    await e.db.query<{ household_id: string | null; client_id: string | null }>(
      "SELECT household_id, client_id FROM sample_list WHERE review_no='910001'",
    )
  ).rows[0];
  assert.deepEqual([row.household_id, row.client_id], ["00123456", "c-007"]);
});
