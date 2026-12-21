// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tests the policy engine: permissions, deny by default, which roles read every case, the next step a case refusal gives, human gates HG-1 to HG-6, separation of duties, role compatibility, that service accounts never hold decision permissions, and that the access rules header names the last gate and separation rule in settings/policy/base.json. Step-up window is auth.mfa.stepUpMinutes (5 minutes).
 * @module policy.test
 * @see HG-1 to HG-6; settings/policy/base.json; settings/agencies/demo
 * @remarks
 * Data handled: none (roles and permissions only).
 * Access: none - pure computation.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  Policy,
  type Principal,
  type CaseRef,
} from "../server/policy/permissions.js";
import {
  loadStateConfig,
  roleName,
  validateInvariants,
  type AgencyConfig,
} from "../server/config.js";

const cfg = loadStateConfig("demo");
const pol = new Policy(cfg);
const NOW = new Date("2026-10-07T12:00:00Z");
const fresh = new Date(NOW.getTime() - 60_000);
const h = (
  id: string,
  roles: string[],
  o: Partial<Principal> = {},
): Principal => ({
  id,
  kind: "human",
  roles,
  aal: 2,
  mfaAt: fresh,
  office: "O1",
  ...o,
});
const CASE = (o: Partial<CaseRef> = {}): CaseRef => ({
  id: "c1",
  reviewer_id: "rev1",
  office: "O1",
  stage: 3,
  ...o,
});
const rev = h("rev1", ["qc_reviewer"]),
  sup = h("sup1", ["qc_supervisor"]),
  dir = h("dir1", ["qc_director"]);

describe("permissions and deny by default", () => {
  test("permissionsOf is the union of the roles permissions", () => {
    const p = pol.permissionsOf(h("x", ["qc_reviewer", "qc_supervisor"]));
    assert.ok(
      p.has("case:work:assigned") &&
        p.has("case:clear") &&
        p.has("case:read:unit"),
    );
  });
  test("a principal with no roles has no permissions, cannot read, work or decide, and has analytics scope none", () => {
    const none = h("n", []);
    assert.equal(pol.permissionsOf(none).size, 0);
    assert.equal(pol.canReadCase(none, CASE()).allow, false);
    assert.equal(pol.canWorkCase(none, CASE()).allow, false);
    for (const g of cfg.humanGates)
      assert.equal(pol.canDecide(none, g.id, { now: NOW }).allow, false, g.id);
    assert.equal(pol.analyticsScope(none), "none");
  });
  test("unknown role names grant nothing", () => {
    assert.equal(pol.permissionsOf(h("x", ["no_such_role"])).size, 0);
    assert.equal(pol.has(h("x", ["no_such_role"]), "case:clear"), false);
  });
  test("has() is exact: a prefix of a permission is not the permission", () => {
    assert.equal(pol.has(rev, "case:work"), false);
    assert.equal(pol.has(rev, "case:work:assigned"), true);
  });
  test("unknown gate id is denied with a reason", () => {
    const d = pol.canDecide(dir, "HG-99", { now: NOW });
    assert.equal(d.allow, false);
    assert.equal(d.reason, "unknown gate HG-99");
  });
});

describe("canReadCase", () => {
  test("reviewer reads only the case assigned to them", () => {
    assert.equal(pol.canReadCase(rev, CASE()).allow, true);
    assert.equal(pol.canReadCase(rev, CASE()).rule, "case:read:assigned");
    assert.equal(
      pol.canReadCase(rev, CASE({ reviewer_id: "someone-else" })).allow,
      false,
    );
    assert.equal(
      pol.canReadCase(rev, CASE({ reviewer_id: null })).allow,
      false,
    );
  });
  test("a supervisor reads cases of reviewers who report to them, and the unassigned pool, and nothing else", () => {
    assert.equal(
      pol.canReadCase(
        sup,
        CASE({ reviewer_id: "x", reviewer_supervisor_id: "sup1" }),
      ).rule,
      "case:read:unit",
    );
    assert.equal(
      pol.canReadCase(sup, CASE({ reviewer_id: null })).rule,
      "case:read:unit",
    );
    assert.equal(
      pol.canReadCase(
        sup,
        CASE({ reviewer_id: "x", reviewer_supervisor_id: "sup2" }),
      ).allow,
      false,
      "another supervisor reviewer",
    );
    assert.equal(
      pol.canReadCase(
        sup,
        CASE({ reviewer_id: "x", reviewer_supervisor_id: null }),
      ).allow,
      false,
      "reviewer with no supervisor",
    );
    assert.equal(
      pol.canReadCase(sup, CASE({ reviewer_id: "x" })).allow,
      false,
      "supervisor unknown fails closed",
    );
  });
});

describe("canReadCase: who reads every case, and who reads none", () => {
  test("the director reads every case (case:read:state)", () => {
    assert.equal(
      pol.canReadCase(
        dir,
        CASE({ reviewer_id: "x", reviewer_supervisor_id: "sup2" }),
      ).rule,
      "case:read:state",
    );
  });
  test("FNA reviewer reads all cases (case:read:all)", () =>
    assert.equal(
      pol.canReadCase(h("f", ["fna_reviewer"]), CASE({ reviewer_id: "x" }))
        .rule,
      "case:read:all",
    ));
  test("roles without case permissions never read cases: policy_staff, county_staff, system_admin, security_auditor", () => {
    for (const r of [
      "policy_staff",
      "county_staff",
      "system_admin",
      "security_auditor",
    ])
      assert.equal(
        pol.canReadCase(h("p", [r]), CASE({ reviewer_id: "p" })).allow,
        false,
        r,
      );
  });
  test("a service principal with the service_adapter role cannot read cases", () => {
    assert.equal(
      pol.canReadCase(
        { id: "s", kind: "service", roles: ["service_adapter"], aal: 2 },
        CASE({ reviewer_id: "s" }),
      ).allow,
      false,
    );
  });
});

describe("readsEveryCase", () => {
  test("readsEveryCase is true exactly for the people canReadCase lets read every case: outside any unit or assignment, before and after transmission, with one role or two (PR #89 third review, item 4)", () => {
    // An untransmitted case in another unit, an unassigned one, and a transmitted one in another office.
    const cases = [
      CASE({ reviewer_id: "x", reviewer_supervisor_id: "sup2" }),
      CASE({ reviewer_id: null }),
      CASE({
        reviewer_id: "x",
        reviewer_supervisor_id: "sup2",
        office: "O9",
        transmitted_at: NOW,
      }),
    ];
    // No demo role reads transmitted cases, so a copy of the settings gives one to a role that is not tied to an office.
    const late = structuredClone(cfg);
    const reader = Object.keys(late.roles).find(
      (r) => late.roles[r].postTransmissionOnly && !late.roles[r].officeScoped,
    )!;
    late.roles[reader].permissions.push("case:read:transmitted");
    const lp = new Policy(late);
    const roles = Object.keys(cfg.roles);
    const sets = roles.flatMap((a, i) => [
      [a],
      ...roles.slice(i + 1).map((b) => [a, b]),
    ]);
    for (const policy of [pol, lp])
      for (const set of sets) {
        const p = h("p", set);
        assert.equal(
          policy.readsEveryCase(p),
          cases.every((c) => policy.canReadCase(p, c).allow),
          set.join("+"),
        );
      }
    // The transmitted case counts: that role reads it, alone or with a unit role, and still does not read every case.
    const unit = roles.find((r) =>
      cfg.roles[r].permissions.includes("case:read:unit"),
    )!;
    for (const set of [[reader], [reader, unit]]) {
      assert.equal(lp.canReadCase(h("p", set), cases[2]).allow, true);
      assert.equal(lp.readsEveryCase(h("p", set)), false, set.join("+"));
    }
    assert.equal(pol.readsEveryCase(dir), true);
    assert.equal(pol.readsEveryCase(h("r", ["qc_reviewer"])), false);
  });
});

describe("caseRefusal", () => {
  test("a case refusal names a next step that is true for every role: who assigns cases for those who work them, the administrator for everyone else (PR #89 second review, item 4)", () => {
    const assigner = Object.keys(cfg.roles).find((r) =>
      cfg.roles[r].permissions.includes("case:assign"),
    )!;
    for (const r of Object.keys(cfg.roles)) {
      const m = pol.caseRefusal(h("p", [r]));
      if (cfg.roles[r].permissions.includes("case:work:assigned"))
        assert.equal(
          m,
          `Ask your ${roleName(cfg, assigner)} to assign this case to you, then try again.`,
          r,
        );
      else assert.match(m, /^Ask your agency's administrator for a role/, r);
    }
    for (const r of ["qc_supervisor", "qc_director"])
      assert.doesNotMatch(pol.caseRefusal(h("p", [r])), /supervisor/i, r);
  });
});

describe("canWorkCase", () => {
  test("assigned reviewer can work a case at stages 0-3", () => {
    for (const stage of [0, 1, 2, 3])
      assert.equal(
        pol.canWorkCase(rev, CASE({ stage })).allow,
        true,
        `stage ${stage}`,
      );
  });
  test("case locks at stage 4 (supervisory review) and later", () => {
    for (const stage of [4, 5, 6]) {
      const d = pol.canWorkCase(rev, CASE({ stage }));
      assert.equal(d.allow, false);
      assert.match(d.reason, /locked/);
    }
  });
  test("a reviewer cannot work a case assigned to someone else or to nobody", () => {
    assert.equal(
      pol.canWorkCase(rev, CASE({ reviewer_id: "other" })).allow,
      false,
    );
    assert.equal(
      pol.canWorkCase(rev, CASE({ reviewer_id: null })).allow,
      false,
    );
  });
  test("supervisor and director cannot work cases even when the reviewer_id equals their id", () => {
    assert.equal(
      pol.canWorkCase(sup, CASE({ reviewer_id: "sup1" })).allow,
      false,
    );
    assert.equal(
      pol.canWorkCase(dir, CASE({ reviewer_id: "dir1" })).allow,
      false,
    );
  });
});

describe("human gates: role, kind, assurance, step-up", () => {
  const required: Record<string, string> = {
    "HG-1": "qc_reviewer",
    "HG-2": "qc_reviewer",
    "HG-3": "qc_supervisor",
    "HG-4": "qc_reviewer",
    "HG-5": "qc_director",
    "HG-6": "qc_director",
    "HG-7": "qc_director",
    "HG-8": "qc_director",
    "HG-9": "security_manager",
    "HG-10": "qc_director",
    "HG-11": "qc_director",
    "HG-12": "qc_director",
    "HG-13": "security_manager",
    "HG-14": "security_manager",
  };
  const stepUp: Record<string, boolean> = {
    "HG-1": false,
    "HG-2": false,
    "HG-3": true,
    "HG-4": false,
    "HG-5": true,
    "HG-6": true,
    "HG-7": true,
    "HG-8": true,
    "HG-9": true,
    "HG-10": true,
    "HG-11": true,
    "HG-12": false,
    "HG-13": true,
    "HG-14": true,
  };
  test("gate table matches the design: required role and step-up per gate", () => {
    for (const g of cfg.humanGates) {
      assert.equal(g.requiredRole, required[g.id], g.id);
      assert.equal(g.stepUp, stepUp[g.id], g.id);
      assert.equal(g.systemMayDecide, false);
    }
    assert.equal(cfg.humanGates.length, Object.keys(required).length);
  });
  test("the right role with AAL2 and fresh MFA is allowed at every gate", () => {
    for (const [g, role] of Object.entries(required)) {
      const d = pol.canDecide(h("u-" + g, [role]), g, {
        now: NOW,
        case: g === "HG-3" ? CASE() : undefined,
      });
      assert.equal(d.allow, true, g);
      assert.equal(d.rule, g);
    }
  });
  test("the wrong role is denied at every gate with the required role named", () => {
    for (const [g, role] of Object.entries(required)) {
      for (const wrong of [
        "qc_reviewer",
        "qc_supervisor",
        "qc_director",
        "system_admin",
        "fna_reviewer",
        "policy_staff",
      ].filter((r) => r !== role)) {
        const d = pol.canDecide(h("w", [wrong]), g, { now: NOW });
        assert.equal(d.allow, false, `${g} by ${wrong}`);
        assert.equal(d.reason, `requires role ${role}`);
      }
    }
  });
  test("a service principal is denied at every gate, even if it is given the required human role", () => {
    for (const [g, role] of Object.entries(required)) {
      for (const roles of [["service_adapter"], [role]]) {
        const d = pol.canDecide(
          { id: "s", kind: "service", roles, aal: 2, mfaAt: fresh },
          g,
          { now: NOW },
        );
        assert.equal(d.allow, false, `${g} ${roles}`);
        assert.equal(d.reason, "only a human may make this decision");
      }
    }
  });
  test("AAL1 is denied at every gate", () => {
    for (const [g, role] of Object.entries(required)) {
      const d = pol.canDecide(h("a", [role], { aal: 1 }), g, { now: NOW });
      assert.equal(d.allow, false);
      assert.equal(d.reason, "multi-factor authentication required");
    }
    assert.equal(
      pol.canDecide(h("a", ["qc_reviewer"], { aal: 0 }), "HG-1", { now: NOW })
        .allow,
      false,
    );
  });
  test("step-up gates need a recent MFA: missing mfaAt is denied with needsStepUp", () => {
    for (const g of ["HG-3", "HG-5", "HG-6"]) {
      const d = pol.canDecide(h("m", [required[g]], { mfaAt: null }), g, {
        now: NOW,
      });
      assert.equal(d.allow, false);
      assert.equal(d.needsStepUp, true);
    }
  });
  test("step-up window is 5 minutes: exactly 5:00 old passes, 5:00.001 old is denied", () => {
    assert.equal(cfg.auth.mfa.stepUpMinutes, 5);
    const at = new Date(NOW.getTime() - 300_000),
      over = new Date(NOW.getTime() - 300_001);
    assert.equal(
      pol.canDecide(h("d", ["qc_director"], { mfaAt: at }), "HG-5", {
        now: NOW,
      }).allow,
      true,
    );
    const d = pol.canDecide(h("d", ["qc_director"], { mfaAt: over }), "HG-5", {
      now: NOW,
    });
    assert.equal(d.allow, false);
    assert.equal(d.needsStepUp, true);
  });
  test("non-step-up gates ignore MFA age (HG-1, HG-2, HG-4)", () => {
    const stale = new Date(NOW.getTime() - 3_600_000);
    for (const g of ["HG-1", "HG-2", "HG-4"])
      assert.equal(
        pol.canDecide(h("r", ["qc_reviewer"], { mfaAt: stale }), g, {
          now: NOW,
        }).allow,
        true,
        g,
      );
    assert.equal(
      pol.canDecide(h("r", ["qc_reviewer"], { mfaAt: null }), "HG-1", {
        now: NOW,
      }).allow,
      true,
    );
  });
  // Clock skew / tampered timestamp: an MFA time in the future makes the elapsed time negative.
  test("CHARACTERIZATION (unverified rule): an MFA timestamp in the future is accepted as fresh", () => {
    const future = new Date(NOW.getTime() + 3_600_000);
    assert.equal(
      pol.canDecide(h("d", ["qc_director"], { mfaAt: future }), "HG-5", {
        now: NOW,
      }).allow,
      true,
    );
  });
  test("check order: kind, then role, then AAL, then step-up", () => {
    assert.equal(
      pol.canDecide(
        { ...h("x", ["qc_reviewer"], { aal: 1 }), kind: "service" },
        "HG-3",
        { now: NOW },
      ).reason,
      "only a human may make this decision",
    );
    assert.equal(
      pol.canDecide(h("x", ["qc_reviewer"], { aal: 1 }), "HG-3", { now: NOW })
        .reason,
      "requires role qc_supervisor",
    );
    assert.equal(
      pol.canDecide(
        h("x", ["qc_supervisor"], { aal: 1, mfaAt: null }),
        "HG-3",
        {
          now: NOW,
        },
      ).reason,
      "multi-factor authentication required",
    );
  });
});

describe("separation of duties", () => {
  test("SOD-1: a supervisor cannot clear (HG-3) a case they reviewed", () => {
    const d = pol.canDecide(sup, "HG-3", {
      now: NOW,
      case: CASE({ reviewer_id: "sup1" }),
    });
    assert.equal(d.allow, false);
    assert.equal(d.rule, "SOD-1");
    assert.equal(d.reason, "A supervisor cannot clear a case they reviewed");
  });
  test("a supervisor can clear a case reviewed by someone else, or an unassigned case", () => {
    assert.equal(
      pol.canDecide(sup, "HG-3", { now: NOW, case: CASE() }).allow,
      true,
    );
    assert.equal(
      pol.canDecide(sup, "HG-3", {
        now: NOW,
        case: CASE({ reviewer_id: null }),
      }).allow,
      true,
    );
  });
  test("step-up failure is reported before the SOD conflict", () => {
    const d = pol.canDecide(
      h("sup1", ["qc_supervisor"], { mfaAt: null }),
      "HG-3",
      { now: NOW, case: CASE({ reviewer_id: "sup1" }) },
    );
    assert.equal(d.needsStepUp, true);
  });
  test("sod() for case:clear and case:amend blocks the case reviewer (SOD-1, SOD-2) and allows others", () => {
    assert.equal(
      pol.sod(sup, "case:clear", CASE({ reviewer_id: "sup1" })).rule,
      "SOD-1",
    );
    assert.equal(
      pol.sod(sup, "case:amend", CASE({ reviewer_id: "sup1" })).rule,
      "SOD-2",
    );
    assert.equal(pol.sod(sup, "case:clear", CASE()).allow, true);
    assert.equal(pol.sod(sup, "case:amend", CASE()).allow, true);
  });
  test("sod() with no case or an unconfigured action allows", () => {
    assert.equal(pol.sod(sup, "case:clear").allow, true);
    assert.equal(
      pol.sod(sup, "case:unknown", CASE({ reviewer_id: "sup1" })).allow,
      true,
    );
  });
  // SOD-3 (transmit:approve: approver did not clear any case in the batch) names rule 'actor-did-not-clear-any-case-in-batch', which
  // the engine does not evaluate; cases.ts enforces it against the database instead.
  test("CHARACTERIZATION (unverified rule): the policy engine itself does not evaluate SOD-3; sod() allows transmit:approve", () => {
    assert.equal(
      pol.sod(
        dir,
        "transmit:approve",
        CASE({ reviewer_id: "dir1", cleared_by: "dir1" }),
      ).allow,
      true,
    );
  });
  // Policy.canDecide only runs SOD for HG-3 when a case is given.
  test("CHARACTERIZATION (unverified rule): HG-3 without a case in context skips separation of duties", () => {
    assert.equal(pol.canDecide(sup, "HG-3", { now: NOW }).allow, true);
  });
  test("config defines SOD-1 to SOD-8 with the expected actions", () => {
    assert.deepEqual(
      cfg.separationOfDuties.map((s) => [s.id, s.action]),
      [
        ["SOD-1", "case:clear"],
        ["SOD-2", "case:amend"],
        ["SOD-3", "transmit:approve"],
        ["SOD-4", "param:decide"],
        ["SOD-5", "second_look:configure"],
        ["SOD-6", "iee:configure"],
        ["SOD-7", "help:propose"],
        ["SOD-8", "case:reopen"],
      ],
    );
  });
  test("the access rules header names the last gate and the last separation rule in settings/policy/base.json", () => {
    const header = readFileSync(
      new URL("../server/policy/permissions.ts", import.meta.url),
      "utf8",
    );
    const base = JSON.parse(
      readFileSync(
        new URL("../settings/policy/base.json", import.meta.url),
        "utf8",
      ),
    ) as { humanGates: { id: string }[]; separationOfDuties: { id: string }[] };
    const last = (rows: { id: string }[]) =>
      Math.max(...rows.map((r) => Number(r.id.split("-")[1])));
    assert.ok(
      header.includes(`gates HG-1 to HG-${last(base.humanGates)} `),
      "header names every human gate",
    );
    assert.ok(
      header.includes(`rules SOD-1 to SOD-${last(base.separationOfDuties)} `),
      "header names every separation-of-duties rule",
    );
  });
});

describe("service accounts never hold decision permissions", () => {
  const decision = [
    "case:clear",
    "case:return",
    "case:reopen",
    "case:assign",
    "case:amend:unit",
    "case:submit:assigned",
    "case:work:assigned",
    "suggestion:decide:assigned",
    "exception:decide:assigned",
    "transmit:approve",
    "transmit:create",
    "dispute:respond",
    "dispute:decide",
    "arbitration:request",
    "param:propose",
    "doc:write:assigned",
    "config:admin",
    "user:admin",
  ];
  test("every service-kind role holds only intake:* permissions", () => {
    const svc = Object.entries(cfg.roles).filter(
      ([, r]) => r.kind === "service",
    );
    assert.ok(svc.length >= 1);
    for (const [name, r] of svc) {
      assert.ok(r.permissions.length > 0, name);
      for (const p of r.permissions)
        assert.ok(p.startsWith("intake:"), `${name}: ${p}`);
    }
  });
  test("service_adapter has exactly the intake permissions (write, call for the call center, wage for the wage feed) and none of the decision permissions", () => {
    const s: Principal = {
      id: "s",
      kind: "service",
      roles: ["service_adapter"],
      aal: 2,
    };
    assert.deepEqual([...pol.permissionsOf(s)].sort(), [
      "intake:call",
      "intake:wage",
      "intake:write",
    ]);
    for (const p of decision) assert.equal(pol.has(s, p), false, p);
    assert.equal(pol.analyticsScope(s), "none");
  });
  test("no human gate names a service role as its required role", () => {
    for (const g of cfg.humanGates)
      assert.equal(cfg.roles[g.requiredRole].kind, "human", g.id);
  });
  test("human and service roles cannot be combined on one account", () => {
    assert.equal(
      pol.rolesAreCompatible(["qc_reviewer", "service_adapter"]),
      "One account cannot have both a role for people and a role for service accounts. Choose roles of one kind, then save again.",
    );
  });
  test("validateInvariants accepts the shipped config", () =>
    assert.deepEqual(validateInvariants(cfg), []));
  test("validateInvariants rejects a service role that holds a decision permission", () => {
    const c: AgencyConfig = structuredClone(cfg);
    c.roles.service_adapter.permissions.push("case:clear");
    assert.deepEqual(validateInvariants(c), [
      "service role service_adapter holds non-intake permissions: case:clear",
    ]);
  });
  test("validateInvariants rejects a gate that the system may decide, and a gate whose required role is a service role", () => {
    const a: AgencyConfig = structuredClone(cfg);
    a.humanGates[0].systemMayDecide = true;
    assert.ok(
      validateInvariants(a).includes("HG-1: systemMayDecide must be false"),
    );
    const b: AgencyConfig = structuredClone(cfg);
    b.humanGates[1].requiredRole = "service_adapter";
    assert.ok(
      validateInvariants(b).includes(
        "HG-2: required role service_adapter must be a human role",
      ),
    );
  });
  test("validateInvariants rejects post-transmission-only roles that hold case permissions", () => {
    const c: AgencyConfig = structuredClone(cfg);
    c.roles.policy_staff.permissions.push("case:read:unit");
    assert.ok(
      validateInvariants(c).some(
        (e) =>
          e.includes("policy_staff") && e.includes("post-transmission-only"),
      ),
    );
  });
  test("read-only roles (fna_reviewer) hold no write, decide or admin permissions", () => {
    for (const [name, r] of Object.entries(cfg.roles).filter(
      ([, r]) => r.readOnly,
    ))
      for (const p of r.permissions)
        assert.ok(/:read(:|$)/.test(p), `${name}: ${p}`);
  });
  test("only qc_supervisor holds case:clear and only qc_director holds transmit:approve", () => {
    const holders = (perm: string) =>
      Object.entries(cfg.roles)
        .filter(([, r]) => r.permissions.includes(perm))
        .map(([n]) => n);
    assert.deepEqual(holders("case:clear"), ["qc_supervisor"]);
    assert.deepEqual(holders("transmit:approve"), ["qc_director"]);
    assert.deepEqual(holders("case:work:assigned"), ["qc_reviewer"]);
  });
});

describe("analytics scope and post-transmission-only roles", () => {
  test("scope per role", () => {
    const exp: Record<string, string> = {
      qc_reviewer: "self",
      qc_supervisor: "unit",
      qc_director: "state",
      policy_staff: "state",
      county_staff: "office",
      fna_reviewer: "state",
      system_admin: "none",
      security_auditor: "none",
      service_adapter: "none",
    };
    for (const [r, s] of Object.entries(exp))
      assert.equal(pol.analyticsScope(h("x", [r])), s, r);
  });
  test("the widest scope wins across roles: state > unit > office > self", () => {
    assert.equal(
      pol.analyticsScope(h("x", ["qc_reviewer", "qc_supervisor"])),
      "unit",
    );
    assert.equal(
      pol.analyticsScope(h("x", ["qc_reviewer", "county_staff"])),
      "office",
    );
    assert.equal(
      pol.analyticsScope(h("x", ["qc_supervisor", "qc_director"])),
      "state",
    );
  });
  test("postTransmissionOnly is true only when every role is flagged and there is at least one role", () => {
    assert.equal(pol.postTransmissionOnly(h("x", [])), false);
    assert.equal(pol.postTransmissionOnly(h("x", ["policy_staff"])), true);
    assert.equal(
      pol.postTransmissionOnly(h("x", ["county_staff", "policy_staff"])),
      true,
    );
    assert.equal(
      pol.postTransmissionOnly(h("x", ["policy_staff", "qc_reviewer"])),
      false,
    );
    assert.equal(pol.postTransmissionOnly(h("x", ["unknown"])), false);
    assert.equal(pol.postTransmissionOnly(h("x", ["qc_director"])), false);
  });
});

describe("rolesAreCompatible", () => {
  test("every configured exclusion pair is rejected in either order, with the config order in the message", () => {
    for (const [a, b] of cfg.roleExclusions) {
      assert.equal(
        pol.rolesAreCompatible([a, b]),
        `One person cannot hold both ${roleName(cfg, a)} and ${roleName(cfg, b)}. Choose one of the two roles, then save again.`,
      );
      assert.equal(
        pol.rolesAreCompatible([b, a]),
        `One person cannot hold both ${roleName(cfg, a)} and ${roleName(cfg, b)}. Choose one of the two roles, then save again.`,
      );
    }
    assert.equal(
      cfg.roleExclusions.length,
      59,
      "11 QC and security pairs, 24 for the eligibility staff roles and the trainer, 6 for the QA vendor, 6 for the QA contractor and 12 for call center staff",
    );
    // Call center staff see the extra checks on cases waiting for approval, so they are never also QC staff, policy staff, oversight, administrators or eligibility staff.
    for (const r of [
      "qc_reviewer",
      "qc_supervisor",
      "qc_director",
      "policy_staff",
      "county_staff",
      "fna_reviewer",
      "security_auditor",
      "security_manager",
      "system_admin",
      "trainer",
      "iee_worker",
      "iee_supervisor",
    ])
      assert.notEqual(
        pol.rolesAreCompatible(["call_center_staff", r]),
        null,
        `call_center_staff and ${r} must be excluded`,
      );
    // Eligibility staff are the people whose work QC checks, so they never also hold a QC, policy, oversight or administrator role, and are never both worker and supervisor.
    for (const staff of ["iee_worker", "iee_supervisor"])
      for (const r of [
        "qc_reviewer",
        "qc_supervisor",
        "qc_director",
        "policy_staff",
        "county_staff",
        "fna_reviewer",
        "security_auditor",
        "security_manager",
        "system_admin",
        "trainer",
      ])
        assert.notEqual(
          pol.rolesAreCompatible([staff, r]),
          null,
          `${staff} and ${r} must be excluded`,
        );
    assert.notEqual(
      pol.rolesAreCompatible(["iee_worker", "iee_supervisor"]),
      null,
    );
    for (const r of ["security_auditor", "security_manager", "system_admin"])
      assert.notEqual(
        pol.rolesAreCompatible(["trainer", r]),
        null,
        `trainer and ${r} must be excluded`,
      );
    for (const r of [
      "system_admin",
      "qc_director",
      "qc_reviewer",
      "qc_supervisor",
      "security_auditor",
    ])
      assert.ok(
        cfg.roleExclusions.some(
          ([a, b]) => a === "security_manager" && b === r,
        ),
        `the security manager cannot also be ${r}`,
      );
  });
  test("allowed combinations return null: single roles, reviewer+supervisor, empty list", () => {
    for (const r of Object.keys(cfg.roles))
      assert.equal(pol.rolesAreCompatible([r]), null, r);
    assert.equal(pol.rolesAreCompatible([]), null);
    assert.equal(
      pol.rolesAreCompatible(["qc_reviewer", "qc_supervisor"]),
      null,
    );
  });
  test("an unknown role is rejected by name", () =>
    assert.equal(
      pol.rolesAreCompatible(["bogus"]),
      "Bogus is not a role in this agency. Choose a role from the list, then save again.",
    ));
  test("CHARACTERIZATION (unverified rule): an unknown role next to a known one is reported as a human/service mix", () =>
    assert.equal(
      pol.rolesAreCompatible(["bogus", "qc_reviewer"]),
      "One account cannot have both a role for people and a role for service accounts. Choose roles of one kind, then save again.",
    ));
  // Not listed in roleExclusions in the shipped config: security_auditor with qc_director, and qc_reviewer with qc_supervisor.
  test("CHARACTERIZATION (unverified rule): security_auditor + qc_director and qc_reviewer + qc_supervisor are permitted combinations", () => {
    assert.equal(
      pol.rolesAreCompatible(["security_auditor", "qc_director"]),
      null,
    );
    assert.equal(
      pol.rolesAreCompatible(["qc_reviewer", "qc_supervisor", "qc_director"]),
      null,
    );
  });
  // A single account with reviewer+supervisor may clear cases it did not review (SOD-1 is per case), and one with supervisor+director
  // holds both case:clear and transmit:approve; only SOD-3 in cases.ts stops the latter approving its own batch.
  test("CHARACTERIZATION (unverified rule): one account holding supervisor and director roles passes HG-3 and HG-5 in the engine", () => {
    const both = h("both", ["qc_supervisor", "qc_director"]);
    assert.equal(
      pol.canDecide(both, "HG-3", { now: NOW, case: CASE() }).allow,
      true,
    );
    assert.equal(pol.canDecide(both, "HG-5", { now: NOW }).allow, true);
  });
});
