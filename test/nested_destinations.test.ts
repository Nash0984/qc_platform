// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks nested search destinations against each role's server-issued page and permission grants.
 * @module nested_destinations.test
 * @remarks Data handled: role names and permission keys only.
 * Access: pure configuration test; no user records or external services.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  NESTED_DESTINATIONS,
  filterNestedDestinations,
  type NestedDestination,
} from "../portal/lib/nested_destinations.js";
import { loadStateConfig } from "../server/config.js";
import { PAGES, pagesFor } from "../server/domain/page_registry.js";
import { Policy } from "../server/policy/permissions.js";

const cfg = loadStateConfig("demo");
const policy = new Policy(cfg);

function visibleFor(roleId: string): NestedDestination[] {
  const permissions = [
    ...policy.permissionsOf({
      id: `nested-destination-${roleId}`,
      kind: cfg.roles[roleId].kind,
      roles: [roleId],
      aal: 2,
    }),
  ];
  return filterNestedDestinations(
    pagesFor(permissions, { callCenter: true }),
    permissions,
  );
}

test("nested destination registry has unique names and registered parent pages", () => {
  const keys = NESTED_DESTINATIONS.map((destination) => destination.key);
  assert.equal(new Set(keys).size, keys.length);
  const pageKeys = new Set(PAGES.map((page) => page.key));
  for (const destination of NESTED_DESTINATIONS)
    assert.ok(
      pageKeys.has(destination.page),
      `${destination.key} parent exists`,
    );
});

test("training search respects team-progress and assignment separation", () => {
  const teamManager = visibleFor("iee_supervisor").map((item) => item.key);
  assert.ok(teamManager.includes("training-team"));
  assert.ok(teamManager.includes("training-patterns"));
  assert.ok(!teamManager.includes("training-trends"));
  assert.ok(!teamManager.includes("training-authoring"));

  const reviewer = visibleFor("qc_reviewer").map((item) => item.key);
  assert.ok(!reviewer.includes("training-team"));
  assert.ok(reviewer.includes("training-mine"));
});

test("policy documents and the staff inventory remain inside policy permissions", () => {
  const policyStaff = visibleFor("policy_staff").map((item) => item.key);
  assert.ok(policyStaff.includes("policy-documents"));
  assert.ok(policyStaff.includes("source-inventory"));
  assert.ok(policyStaff.includes("rule-changes"));

  const reviewer = visibleFor("qc_reviewer").map((item) => item.key);
  assert.ok(!reviewer.includes("policy-documents"));
  assert.ok(!reviewer.includes("source-inventory"));
  assert.ok(!reviewer.includes("rule-changes"));
});
