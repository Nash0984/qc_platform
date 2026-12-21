// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Unit tests for grade reads (DQ-1): a Level II reviewer reads, and only reads, a Level I reviewer's cases in the same unit; the settings that would let peers, other roles or the administrator read by grade are refused.
 * @module grade_reads.test
 * @see DQ-1 (Delaware Q&A); server/policy/read_lower_grade_cases.ts
 * @remarks
 * Data handled: none (ids, grades and roles only).
 * Access: none - pure computation.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Policy, type Principal } from "../server/policy/permissions.js";
import {
  GRADE_READ,
  readsByGrade,
} from "../server/policy/read_lower_grade_cases.js";
import { checkLegalFloor } from "../server/policy/fixed_permission_limits.js";
import { loadStateConfig, validateInvariants } from "../server/config.js";

const cfg = loadStateConfig("demo");
const pol = new Policy(cfg);
const [L1, L2] = ["PCS I", "PCS II"];
const level2: Principal = {
  id: "r2",
  kind: "human",
  roles: ["qc_reviewer"],
  grade: L2,
  supervisorId: "s1",
  aal: 2,
};
const caseOf = (o: Record<string, unknown> = {}) => ({
  id: "c1",
  reviewer_id: "r1",
  reviewer_grade: L1,
  reviewer_supervisor_id: "s1",
  office: "O1",
  stage: 0,
  ...o,
});

test("DQ-1: the shared policy gives Level II (PCS II) reads of Level I (PCS I), and the reviewer role holds case:read:grade", () => {
  assert.deepEqual(cfg.gradeReads[L2], [L1]);
  assert.ok(cfg.roles.qc_reviewer.permissions.includes(GRADE_READ));
  assert.deepEqual(validateInvariants(cfg), []);
});

test("DQ-1: a Level II reviewer reads a Level I case in the same unit, only on a read, and never works or clears it", () => {
  const c = caseOf();
  assert.equal(pol.canReadCase(level2, c, { review: true }).rule, GRADE_READ);
  assert.equal(
    pol.canReadCase(level2, c).allow,
    false,
    "a caller that acts on the case does not get grade reads",
  );
  assert.equal(pol.canWorkCase(level2, c).allow, false);
  assert.equal(pol.canDecide(level2, "HG-3", { case: c }).allow, false);
});

test("DQ-1: no grade read across units, upward, between peers, on the pool, or without grades", () => {
  const no = (p: Principal, c: ReturnType<typeof caseOf>, why: string) =>
    assert.equal(pol.canReadCase(p, c, { review: true }).allow, false, why);
  no(level2, caseOf({ reviewer_supervisor_id: "s2" }), "another unit");
  no(level2, caseOf({ reviewer_grade: L2 }), "a peer of the same grade");
  no(level2, caseOf({ reviewer_id: null }), "the unassigned pool");
  no(level2, caseOf({ reviewer_grade: null }), "a reviewer with no grade");
  no({ ...level2, grade: L1 }, caseOf({ reviewer_grade: L2 }), "upward");
  no({ ...level2, grade: null }, caseOf(), "a reader with no grade");
  no({ ...level2, supervisorId: null }, caseOf(), "a reader with no unit");
  no(
    { ...level2, roles: ["policy_staff"] },
    caseOf(),
    "a role without case:read:grade",
  );
  assert.equal(
    readsByGrade({ gradeReads: {} }, level2, caseOf()),
    false,
    "the default setting reads nothing",
  );
});

test("DQ-1: settings that would widen grade reads are refused", () => {
  const c = structuredClone(cfg);
  c.gradeReads = { [L2]: [L2], Unknown: [L1] };
  c.roles.qc_supervisor.permissions.push(GRADE_READ);
  const errs = validateInvariants(c);
  assert.ok(errs.some((e) => e.includes(`${L2} cannot read its own grade`)));
  assert.ok(errs.some((e) => e.includes("Unknown is not one of")));
  assert.ok(
    errs.some((e) => e.includes("role qc_supervisor holds case:read:grade")),
  );
  const floor = checkLegalFloor(cfg, cfg.roles, [
    { role: "system_admin", add: [GRADE_READ], remove: [] },
  ]);
  assert.equal(floor.ok, false, "the administrator never reads cases");
});
