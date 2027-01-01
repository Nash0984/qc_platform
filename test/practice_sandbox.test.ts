// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file End-to-end verification of the whole-system practice sandbox: per-visitor RLS isolation, simulated role switching, on-demand seeding/reset, and external side-effect blocking.
 * @module practice_sandbox.test
 * @remarks Data handled: invented test users and example SNAP QC cases in a disposable database.
 * Access: none - test-only harness.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { randomPassword } from "./actor_fixture.js";
import { checkOutbound } from "../server/outbound.js";
import {
  practiceAgencyIdFor,
  runInPracticeSandbox,
} from "../server/practice/sandbox_context.js";
import { configureMigrationAgency } from "../server/db/agency.js";

test(
  "practice sandbox isolates cases across visitors and agency via PostgreSQL RLS, supports role switching and reset, and blocks external side effects",
  { timeout: 120_000 },
  async () => {
    const messages: { email: string; code: string }[] = [];
    const e = await apiEnv(
      (cfg) => {
        cfg.auth.practiceRegistration = true;
        cfg.auth.localSignIn = "demo";
      },
      undefined,
      undefined,
      {
        send: (email, code) => {
          messages.push({ email, code });
          return Promise.resolve();
        },
      },
    );
    try {
      const agency = await createCaseEligibilityScenario(e);
      const enroll = async (email: string) => {
        const password = randomPassword(email);
        const start = messages.length;
        const r = await e.call({}, "POST", "/api/auth/practice/request", {
          email,
        });
        assert.equal(r.status, 200);
        const code = messages[start].code;
        const v = await e.call({}, "POST", "/api/auth/practice/verify", {
          token: code,
          password,
        });
        assert.equal(v.status, 200);
        const jar = await e.signin(email, password);
        const me = (await e.call(jar, "GET", "/api/auth/me")).json as {
          practice: boolean;
          practiceRole: string;
          practiceSandboxSeeded: boolean;
          user: { id: string };
          permissions: string[];
          pages: { key: string }[];
          softwareOwner: { enabled: boolean };
        };
        return { jar, id: me.user.id, me };
      };

      const a = await enroll("sandbox-a@example.test");
      const b = await enroll("sandbox-b@example.test");

      // On-demand seeding on first /api/auth/me: visitor A lands directly in the real QC Platform
      // with 6 pre-populated isolated cases across stages (Active, Negative, Supervisory, Cleared) and no toy practice page.
      assert.equal(a.me.practice, true);
      assert.equal(a.me.practiceRole, "qc_reviewer");
      assert.equal(a.me.practiceSandboxSeeded, true);
      assert.equal(
        a.me.pages.some((p) => p.key === "practice"),
        false,
      );
      const aCasesRes = await e.call(a.jar, "GET", "/api/cases");
      assert.equal(aCasesRes.status, 200);
      const aCases = aCasesRes.json as {
        id: string;
        reviewNo: string;
        caseType: string;
        stage: number;
        stageName: string;
        head: string;
        clearedBy: string | null;
      }[];
      assert.equal(aCases.length, 6);
      assert.ok(aCases.some((c) => c.reviewNo === "PRAC-2601"));
      assert.ok(aCases.some((c) => c.reviewNo === "PRAC-2605"));
      assert.ok(aCases.some((c) => c.reviewNo === "PRAC-2606"));
      const clearedCase = aCases.find((c) => c.reviewNo === "PRAC-2606");
      assert.ok(clearedCase);
      assert.equal(
        clearedCase.stage,
        e.cfg.workflow.stages.indexOf(e.cfg.workflow.stageKinds.cleared),
      );
      assert.equal(clearedCase.stageName, e.cfg.workflow.stageKinds.cleared);
      assert.ok(clearedCase.clearedBy);
      assert.match(clearedCase.head, /Cleared/);
      assert.equal(
        aCases.some((c) => agency.caseIds.includes(c.id)),
        false,
      );

      // Visitor B sees only their own 6 cases, never visitor A's cases (strict per-visitor isolation).
      const bCasesRes = await e.call(b.jar, "GET", "/api/cases");
      assert.equal(bCasesRes.status, 200);
      const bCases = bCasesRes.json as { id: string }[];
      assert.equal(bCases.length, 6);
      assert.equal(
        bCases.some((c) => aCases.some((ac) => ac.id === c.id)),
        false,
      );
      assert.equal(
        (await e.call(b.jar, "GET", `/api/cases/${aCases[0].id}`)).status,
        404,
      );

      // Full-platform screens (rules, manual, case detail, disputes, corrective actions) work inside the sandbox.
      const detailRes = await e.call(
        a.jar,
        "GET",
        `/api/cases/${aCases[0].id}`,
      );
      assert.equal(detailRes.status, 200, JSON.stringify(detailRes.json));
      assert.equal((await e.call(a.jar, "GET", "/api/rules")).status, 200);
      assert.equal(
        (await e.call(a.jar, "GET", "/api/manual/books")).status,
        200,
      );

      // Live board SSE stream isolation: a qc_director practice subscriber never receives real agency case updates.
      const receivedByPractice: string[] = [];
      const unsub = runInPracticeSandbox(
        {
          userId: a.id,
          sandboxAgencyId: practiceAgencyIdFor(a.id, 1),
          activeRole: "qc_director",
        },
        () =>
          e.svc.subscribe(
            {
              id: a.id,
              practice: true,
              practiceRole: "qc_director",
              practiceEpoch: 1,
              kind: "human",
              roles: ["practice_visitor"],
              aal: 2,
            },
            (ev) => receivedByPractice.push(ev.caseId),
          ),
      );
      try {
        await e.svc.notify(agency.caseIds[0]);
        assert.deepEqual(receivedByPractice, []);
      } finally {
        unsub();
      }

      // Simulated role switching updates permissions & pages without mutating user_roles or granting software_owner.
      const sw = await e.call(a.jar, "PUT", "/api/practice/role", {
        role: "qc_supervisor",
      });
      assert.equal(sw.status, 200);
      const supMe = (await e.call(a.jar, "GET", "/api/auth/me")).json as {
        practiceRole: string;
        permissions: string[];
        softwareOwner: { enabled: boolean };
      };
      assert.equal(supMe.practiceRole, "qc_supervisor");
      assert.ok(supMe.permissions.includes("case:clear"));
      assert.equal(supMe.softwareOwner.enabled, false);
      const realRoles = await e.db.query<{ role_id: string }>(
        "SELECT role_id FROM user_roles WHERE user_id=$1",
        [a.id],
      );
      assert.deepEqual(
        realRoles.rows.map((r) => r.role_id),
        ["practice_visitor"],
      );

      // Simulated rule authors cannot open a proposal for the real agency's rules.
      for (const role of ["qc_director", "policy_staff"]) {
        const switched = await e.call(a.jar, "PUT", "/api/practice/role", {
          role,
        });
        assert.equal(switched.status, 200);
        const refused = await e.call(a.jar, "POST", "/api/rule-changes", {
          record: {},
          reason: "practice attempt",
        });
        assert.equal(refused.status, 403, `${role} must be refused`);
        assert.match(JSON.stringify(refused.json), /practice sandbox/);
      }

      // Switch to agency administrator perspective: still blocked from live admin/config/operator/disk/external mutations.
      assert.equal(
        (
          await e.call(a.jar, "PUT", "/api/practice/role", {
            role: "system_admin",
          })
        ).status,
        200,
      );
      for (const [method, path] of [
        ["GET", "/api/admin/config"],
        ["GET", "/api/admin/users"],
        ["POST", "/api/admin/users"],
        ["GET", "/api/config/white-label"],
        ["PUT", "/api/config/design-systems"],
        ["GET", "/api/security/notices"],
        ["GET", "/api/access-reviews"],
        ["GET", "/api/ops/status"],
        ["POST", "/api/transmittals/test/approve"],
        ["POST", "/api/letter-batches"],
        ["POST", "/api/letters/test/certified-mail"],
        ["POST", "/api/notifications"],
        ["POST", "/api/break-glass/provision"],
        ["GET", "/api/second-look/lists"],
        ["POST", "/api/second-look/training"],
        ["POST", "/api/language-access/public-glossary/versions"],
      ] as const) {
        const res = await e.call(
          a.jar,
          method,
          path,
          method === "GET" ? undefined : {},
        );
        assert.equal(res.status, 403, `${method} ${path} should be 403`);
      }

      // Outbound HTTP guard blocks all outbound calls inside a practice sandbox context.
      assert.throws(
        () =>
          runInPracticeSandbox(
            {
              userId: a.id,
              sandboxAgencyId: practiceAgencyIdFor(a.id),
              activeRole: "qc_reviewer",
            },
            () =>
              checkOutbound("https://api.resend.com/emails", [
                "api.resend.com",
              ]),
          ),
        /blocked inside the practice sandbox/i,
      );

      // Even after recording a child row referencing cases(id) (contacts), reset succeeds cleanly via epoch advance without FK/DELETE errors.
      await e.db.query(
        `INSERT INTO contacts (id, agency_id, case_id, kind, outcome, by_user)
         VALUES ('00000000-0000-4000-8000-00000000c001',$1,$2,'Phone call','Attempted call',$3)`,
        [practiceAgencyIdFor(a.id, 1), aCases[0].id, a.id],
      );
      const beforeResetId = aCases[0].id;
      const resetRes = await e.call(a.jar, "POST", "/api/practice/reset", {});
      assert.equal(resetRes.status, 200);
      // In system_admin perspective, case-read permissions are absent (separation of duties).
      assert.equal(
        ((await e.call(a.jar, "GET", "/api/cases")).json as unknown[]).length,
        0,
      );
      // Switching back to qc_reviewer reveals the 3 freshly reset sandbox cases in epoch 2 with new IDs.
      assert.equal(
        (
          await e.call(a.jar, "PUT", "/api/practice/role", {
            role: "qc_reviewer",
          })
        ).status,
        200,
      );
      const afterReset = (await e.call(a.jar, "GET", "/api/cases")).json as {
        id: string;
        reviewNo: string;
      }[];
      assert.equal(afterReset.length, 6);
      assert.equal(
        afterReset.some((c) => c.id === beforeResetId),
        false,
      );

      // Real PostgreSQL RLS verification under non-superuser qcp_app role:
      const migrationLogin = (
        await e.db.query<{ u: string }>("SELECT session_user AS u")
      ).rows[0].u;
      await configureMigrationAgency(e.db, e.cfg.agencyId);
      await e.db.exec(`
        CREATE ROLE practice_rls_app;
        GRANT qcp_app TO practice_rls_app;
        INSERT INTO db_login_agency (role_name, agency_id, purpose)
        VALUES ('practice_rls_app', '${e.cfg.agencyId}', 'app')
        ON CONFLICT (role_name) DO UPDATE SET agency_id = EXCLUDED.agency_id;
      `);
      try {
        await e.db.exec("SET SESSION AUTHORIZATION practice_rls_app");
        // Base agency login sees only agency cases, never practice:* cases.
        const agencyVisible = (
          await e.db.query<{ agency_id: string }>("SELECT agency_id FROM cases")
        ).rows;
        assert.ok(agencyVisible.length > 0);
        assert.ok(agencyVisible.every((r) => r.agency_id === e.cfg.agencyId));

        // Scoped to visitor A's active epoch-2 practice tenant: RLS returns ONLY practice:<a.id>:v2 rows!
        const activeEpochAgency = practiceAgencyIdFor(a.id, 2);
        const aVisible = await runInPracticeSandbox(
          {
            userId: a.id,
            sandboxAgencyId: activeEpochAgency,
            activeRole: "qc_reviewer",
          },
          async () =>
            (
              await e.db.query<{ agency_id: string }>(
                "SELECT agency_id FROM cases",
              )
            ).rows,
        );
        assert.equal(aVisible.length, 6);
        assert.ok(aVisible.every((r) => r.agency_id === activeEpochAgency));
      } finally {
        await e.db.exec(
          `RESET ROLE; SET SESSION AUTHORIZATION ${migrationLogin}`,
        );
      }
    } finally {
      await e.app.close();
      await e.db.close();
    }
  },
);
