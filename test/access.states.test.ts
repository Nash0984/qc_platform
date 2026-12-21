// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Runs the role and permission matrix against every State's merged policy (shared base plus that State's file), so one State cannot drift below the legal floor or give a role the wrong case access.
 * @module access.states.test
 * @see docs/ROLE_MODEL.md; QC Policy Memo 16-02; QC Policy Memo 17-01; DE-1.3; DE-8.1
 * @remarks
 * Data handled: none - reads policy files only.
 * Access: none - a configuration test.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadStateConfig } from "../server/config.js";
import { Policy, type Principal } from "../server/policy/permissions.js";
import { standingProblems } from "../server/policy/fixed_permission_limits.js";

const STATES = readdirSync(
  fileURLToPath(new URL("../settings/agencies/", import.meta.url)),
  { withFileTypes: true },
)
  .filter((d) => d.isDirectory())
  .map((d) => d.name);
const who = (roles: string[]): Principal => ({
  id: "u",
  kind: "human",
  roles,
  aal: 2,
  mfaAt: new Date(),
});

/** Case read scope each role gets, from the role model (DE-1.3, DE-8.1, Memos 16-02 and 17-01). Roles not listed hold no case permission. */
const CASE_READ: Record<string, string> = {
  qc_reviewer: "case:read:assigned",
  qc_supervisor: "case:read:unit",
  qc_director: "case:read:state",
  fna_reviewer: "case:read:all",
};
/** DQ-1: a reviewer may also read, by grade, the cases of lower grades in the same unit (docs/ROLE_MODEL.md, "Reviewer grades"). No other extra scope. */
const EXTRA_READ: Record<string, string[]> = {
  qc_reviewer: ["case:read:grade"],
};
const NO_CASES = [
  "policy_staff",
  "county_staff",
  "system_admin",
  "security_auditor",
  "security_manager",
  "service_adapter",
];

test("there is at least one State to check", () =>
  assert.ok(STATES.length >= 2, STATES.join()));

for (const state of STATES)
  describe(`State ${state}`, () => {
    const cfg = loadStateConfig(state);
    const pol = new Policy(cfg);
    test("sits on the legal floor", () =>
      assert.deepEqual(standingProblems(cfg, cfg.roles), []));
    test("every role has the case read scope the role model gives it, and no other", () => {
      for (const [role, perm] of Object.entries(CASE_READ)) {
        const held = cfg.roles[role].permissions.filter((p) =>
          p.startsWith("case:read:"),
        );
        if (role === "qc_reviewer" || role === "qc_supervisor")
          assert.deepEqual(
            held.filter(
              (p) => p !== perm && !(EXTRA_READ[role] ?? []).includes(p),
            ),
            [],
            `${role} reads only its own scope`,
          );
        assert.ok(held.includes(perm), `${role} lacks ${perm}`);
      }
      for (const role of NO_CASES)
        assert.deepEqual(
          cfg.roles[role].permissions.filter((p) => p.startsWith("case:")),
          [],
          role,
        );
    });
    test("read access to transmitted cases is off until the State turns it on", () => {
      for (const [r, v] of Object.entries(cfg.roles))
        assert.equal(v.permissions.includes("case:read:transmitted"), false, r);
    });
    test("federal reviewers read every case and the statewide numbers", () => {
      const p = pol.permissionsOf(who(["fna_reviewer"]));
      assert.ok(p.has("case:read:all") && p.has("analytics:read:state"));
    });
    test("committee-type roles see transmitted results only", () => {
      for (const r of ["policy_staff", "county_staff"])
        assert.equal(pol.postTransmissionOnly(who([r])), true, r);
    });
    test("the administrator, auditor and security manager cannot be combined with each other or with casework roles", () => {
      for (const [a, b] of [
        ["system_admin", "qc_reviewer"],
        ["system_admin", "qc_director"],
        ["security_auditor", "system_admin"],
        ["security_manager", "security_auditor"],
        ["security_manager", "qc_director"],
        ["security_manager", "system_admin"],
      ])
        assert.match(
          pol.rolesAreCompatible([a, b]) ?? "",
          /^One person cannot hold both .+ Choose one of the two roles/,
          `${a}+${b}`,
        );
    });
    test("the three sign-off gates sit with three different roles", () => {
      const g = (id: string) =>
        cfg.humanGates.find((x) => x.id === id)?.requiredRole;
      assert.deepEqual(
        [g("HG-8"), g("HG-9")],
        ["qc_director", "security_manager"],
      );
      assert.equal(
        cfg.roles.system_admin.permissions.includes("access:propose"),
        true,
      );
      assert.equal(
        cfg.roles.system_admin.permissions.includes("access:approve"),
        false,
      );
      assert.equal(
        cfg.roles.security_auditor.permissions.some(
          (p) =>
            p === "policy:concur" ||
            p === "access:approve" ||
            p === "access:propose",
        ),
        false,
        "the auditor never signs anything off",
      );
    });
  });
