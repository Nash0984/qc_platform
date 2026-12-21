// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the independent QA contractor view: the role reads configuration, rule editions, test results and change history, cannot write or read cases, other roles are refused, and every read and refusal is in the audit log.
 * @module assurance.test
 * @see X-21.4
 * @remarks
 * Data handled: invented users and configuration; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AssuranceService } from "../server/domain/assurance.js";
import type { PageView } from "../server/domain/page_registry.js";
import { agencyDay, apiEnv, failingDb } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { installRuleFixture } from "./rule_fixture.js";

async function withContractor() {
  const e = await apiEnv();
  const rule = readRuleFiles().find(
    (entry) => entry.rule.id === "snap.param.shelter_threshold_pct",
  )?.rule;
  assert.ok(rule, "the assurance view needs one actual rule edition");
  await installRuleFixture(e, [rule]);
  const contractor = await createTestActor(e, {
    name: "Independent QA",
    roles: ["qa_contractor"],
    office: "QA Contractor",
  });
  return { e, contractor };
}

test("the contractor reads all four sections", async () => {
  const { e, contractor } = await withContractor();
  const jar = await contractor.signIn();
  const me = (await e.call(jar, "GET", "/api/auth/me")).json as {
    pages: PageView[];
  };
  assert.equal(
    me.pages.some((p) => p.key === "assurance"),
    true,
  );
  assert.equal(
    me.pages.some((p) => p.key === "cases"),
    false,
  );
  const cfg = (await e.call(jar, "GET", "/api/assurance/configuration"))
    .json as {
    roles: Record<string, { readOnly: boolean }>;
    brand: object;
  };
  assert.ok(cfg.roles.qa_contractor.readOnly);
  assert.equal("emailSender" in cfg.brand, false);
  const rules = (await e.call(jar, "GET", "/api/assurance/rules")).json as {
    health: { total: number };
    editions: unknown[];
  };
  assert.ok(
    rules.health.total > 0 && rules.editions.length === rules.health.total,
  );
  assert.ok(
    Array.isArray((await e.call(jar, "GET", "/api/assurance/tests")).json),
  );
  assert.deepEqual(
    Object.keys(
      (await e.call(jar, "GET", "/api/assurance/changes")).json,
    ).sort(),
    ["policyDocuments", "releases", "ruleChanges"],
  );
  assert.equal((await e.call(jar, "GET", "/api/assurance/cases")).status, 400);
});

test("the contractor cannot read cases or write anything", async () => {
  const { e, contractor } = await withContractor();
  const jar = await contractor.signIn();
  assert.deepEqual(
    (await e.call(jar, "GET", "/api/cases")).json,
    [],
    "the case list is empty for this role",
  );
  assert.equal(
    (await e.call(jar, "POST", "/api/ops/evidence", { kind: "pen_test" }))
      .status,
    403,
  );
  assert.equal(
    (
      await e.call(jar, "POST", "/api/rule-changes", {
        record: {},
        reason: "x",
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(jar, "POST", "/api/model-sources", {
        basis: "own_work",
        name: "Mine",
      })
    ).status,
    403,
  );
});

test("other roles are refused, and every read and refusal is logged", async () => {
  const { e, contractor } = await withContractor();
  const supervisor = await createTestActor(e, {
    name: "Test QC supervisor",
    roles: ["qc_supervisor"],
  });
  const reviewer = await createTestActor(e, {
    name: "Test QC reviewer",
    roles: ["qc_reviewer"],
    supervisorId: supervisor.id,
  });
  const rev = await reviewer.signIn();
  const jar = await contractor.signIn();
  const me = (await e.call(rev, "GET", "/api/auth/me")).json as {
    pages: PageView[];
  };
  assert.equal(
    me.pages.some((p) => p.key === "assurance"),
    false,
  );
  assert.equal((await e.call(rev, "GET", "/api/assurance/rules")).status, 403);
  await e.call(jar, "GET", "/api/assurance/tests");
  const rows = (
    await e.db.query<{ outcome: string; resource_id: string | null }>(
      "SELECT outcome, resource_id FROM audit_log WHERE action='assurance.read' ORDER BY seq",
    )
  ).rows;
  assert.deepEqual(
    rows.map((r) => `${r.outcome}:${r.resource_id}`),
    ["deny:rules", "success:tests"],
  );
});

test("a failed read of the feature switches stops the configuration section; it never shows no switches", async () => {
  const { e, contractor } = await withContractor();
  const svc = new AssuranceService(
    // Only the switch read fails; every other query runs.
    failingDb(e.db, "FROM feature_switches"),
    e.cfg,
    e.audit,
    () => agencyDay(),
  );
  await assert.rejects(
    svc.read(contractor.principal, "configuration"),
    /database unavailable/,
  );
});
