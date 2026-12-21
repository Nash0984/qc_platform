// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests linking tests and screens to manual pages from the sections their headers name (X-19.1), and that a memo-changed rule gives the old value for old months and the new value for new months while a frozen case result cannot be changed (X-19.3).
 * @module manual_links.test
 * @see X-19.1; X-19.3
 * @remarks
 * Data handled: an invented manual and test-created case; no real data.
 * Access: none - runs in an in-memory test database with test principals.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv, testParams } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { ManualService } from "../server/domain/manual.js";
import { AlertService } from "../server/domain/alerts.js";
import { citedSections } from "../server/manual/citations.js";
import { evaluate } from "../server/rules/evaluate.js";
import { RuleSet } from "../server/rules/ruleset.js";
import type { Principal } from "../server/policy/permissions.js";

test("sections are read from @see text", () => {
  assert.deepEqual(
    citedSections(
      "7 CFR 273.9(d)(6)(i); 7 CFR 273.10; Handbook 310 s.1120, 1140, 1150",
    ).sort(),
    ["1120", "1140", "1150", "273.10", "273.9"],
  );
  assert.deepEqual(citedSections("Handbook 310 ss.621.3, 622; docs/X.md"), [
    "621.3",
    "622",
  ]);
  assert.deepEqual(citedSections("docs/SECOND_LOOK_DESIGN.md; HG-10"), []);
});

test("links go only to a section with exactly one page; the rest are reported", async () => {
  const e = await apiEnv();
  const agency = e.cfg.agencyId;
  await e.db.query(
    "INSERT INTO users (id, agency_id, email, display_name, kind, status) VALUES ('adm-1',$1,'adm-1@example.test','adm','human','active')",
    [agency],
  );
  await e.db.query(
    "INSERT INTO user_roles (user_id, role_id) VALUES ('adm-1','policy_staff')",
  );
  const admin: Principal = {
    id: "adm-1",
    kind: "human",
    roles: ["policy_staff"],
    aal: 2,
    office: null,
    mfaAt: new Date(),
  };
  const svc = new ManualService(
    e.db,
    e.cfg,
    e.audit,
    new AlertService(e.db, e.cfg, e.audit),
  );
  const prof = await svc.saveProfile(admin, {
    name: "Numbered headings",
    profile: {
      mode: "heading",
      pattern: "^(?<section>\\d+(?:\\.\\d+)*)\\s+(?<title>.+)$",
    },
  });
  await svc.loadBook(admin, {
    family: "Test handbook",
    title: "Test handbook",
    edition: "2026",
    profileId: prof.id,
    text: "621.3 Error threshold\nThe threshold is set each year by the Department.\n1120 Standard deduction\nThe standard deduction depends on household size.\n",
  });
  const r = await svc.importLinks(admin, [
    {
      kind: "test",
      ref: "test/calc.test.ts",
      label: "calc.test",
      sections: ["1120", "9999"],
    },
    {
      kind: "screen",
      ref: "#/payment-error-rate",
      label: "PaymentRate",
      sections: ["621.3"],
    },
  ]);
  assert.equal(r.linked, 2);
  assert.deepEqual(r.unmatched, [
    { ref: "test/calc.test.ts", section: "9999", why: "no_page" },
  ]);
  const again = await svc.importLinks(admin, [
    {
      kind: "test",
      ref: "test/calc.test.ts",
      label: "calc.test",
      sections: ["1120"],
    },
  ]);
  assert.equal(again.linked, 1);
  const n = (
    await e.db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM manual_links",
    )
  ).rows[0].n;
  assert.equal(n, 2, "a repeat does not add a second link");
  await assert.rejects(
    () => svc.importLinks({ ...admin, roles: ["reviewer"] }, []),
    (x: { code?: string }) => x.code === "forbidden",
  );
});

test("a memo-changed rule gives the old value for old months and the new value for new months", () => {
  const ctx = testParams("2026-10");
  const id = "snap.param.gross_addl";
  const cur = ctx.rules.resolve(id, ctx.scope).rule;
  const changed = new RuleSet(ctx.rules.all(), ctx.rules.tree);
  changed.add({
    ...cur,
    value: (cur.value as number) + 500,
    effective: { from: "2026-12-01" },
    reason: "Memo changes the amount from December 2026",
  });
  const at = (m: string) =>
    evaluate(changed, {}, { rulesInForceOn: `${m}-01` }, [id]).values[id];
  assert.equal(at("2026-10"), cur.value);
  assert.equal(at("2026-11"), cur.value);
  assert.equal(at("2026-12"), (cur.value as number) + 500);
});

test("a frozen case result cannot be changed or removed after the rules change", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const c = (
    await e.db.query<{ id: string; agency_id: string }>(
      "SELECT id, agency_id FROM cases WHERE id=$1",
      [scenario.caseIds[0]],
    )
  ).rows[0];
  await e.db.query(
    "INSERT INTO case_results (case_id, round, agency_id, item8, allotment_cents, error_amount_cents, below_tier, input_hash, rule_trace, rule_set_hash, frozen_by) VALUES ($1, 9, $2, 1, 50000, 0, false, $3, '[]', $3, 'test')",
    [c.id, c.agency_id, "a".repeat(64)],
  );
  await assert.rejects(
    () =>
      e.db.query(
        "UPDATE case_results SET allotment_cents = 60000 WHERE case_id=$1 AND round=9",
        [c.id],
      ),
    /frozen case result/,
  );
  await assert.rejects(
    () =>
      e.db.query("DELETE FROM case_results WHERE case_id=$1 AND round=9", [
        c.id,
      ]),
    /frozen case result/,
  );
  assert.equal(
    Number(
      (
        await e.db.query<{ allotment_cents: unknown }>(
          "SELECT allotment_cents FROM case_results WHERE case_id=$1 AND round=9",
          [c.id],
        )
      ).rows[0].allotment_cents,
    ),
    50000,
  );
});
