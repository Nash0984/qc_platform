// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Prepares SNAP payment test cases using the regular QC review and local release workflow.
 * @module snap_payment_case_fixture
 * @remarks Data handled: generated case fixture and test accounts only.
 * Access: existing intake, reviewer, supervisor and director roles.
 */
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";

export const reviewNo = "269990";
export const sampleMonth = "2025-10";
// FY 2026, one eligible person with no income. QC computes $298; the
// authorization and fixture issuance record both start at $198.
export const authorizedCents = 19_800;
export const expectedCents = 29_800;
export const overpaymentScenario = {
  reviewNo: "269991",
  caseNumber: "FIX-9991",
  authorizedCents: 39_800,
  item8: 2,
};

const DEFAULT_SCENARIO = {
  reviewNo,
  caseNumber: "FIX-9990",
  authorizedCents,
  item8: 3,
};

export async function clearedSnapPaymentCase(
  env: Awaited<ReturnType<typeof apiEnv>>,
  scenario = DEFAULT_SCENARIO,
) {
  const staff = await createCaseEligibilityScenario(env, {
    caseCount: 0,
    sampleMonth,
    localAgencyCode: "001",
    authorizedCents: scenario.authorizedCents,
    includeStaffReferences: true,
  });
  const authorActor = await createTestActor(env, {
    email: "payment-policy-staff@example.test",
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const who = (role: keyof typeof staff.ids) =>
    env.auth.principalOf(staff.ids[role], 2, new Date());
  const reviewer = await who("reviewerOne");
  const supervisor = await who("supervisor");
  const adapter = await env.auth.principalOf(staff.adapterId, 0);
  const sup = await env.signin(staff.emails.supervisor, staff.password);
  const dir = await env.signin(staff.emails.director, staff.password);
  const rev = await env.signin(staff.emails.reviewerOne, staff.password);
  const author = await authorActor.signIn();
  const noticeSettings = await env.call(sup, "PUT", "/api/notice-settings", {
    appealWindowDays: 90,
    aidPendingDays: 10,
    advanceNoticeDays: 10,
    finalActionDays: 60,
    complianceDays: 10,
    maxContinuances: 3,
  });
  assert.equal(
    noticeSettings.status,
    200,
    `notice settings: ${JSON.stringify(noticeSettings.json)}`,
  );
  const okay = async <T = unknown>(
    ...args: Parameters<typeof env.call>
  ): Promise<T> => {
    const result = await env.call(...args);
    assert.equal(
      result.status,
      200,
      `${args[2]}: ${JSON.stringify(result.json)}`,
    );
    return result.json as T;
  };

  const { reviewNo, caseNumber, authorizedCents, item8 } = scenario;
  await okay(dir, "PUT", "/api/sample/frames", {
    sampleMonth,
    caseType: "Active",
    universeSize: 40_000,
  });
  await okay(dir, "PUT", "/api/sample/plan", {
    fiscalYear: 2026,
    caseType: "Active",
    avgMonthlyCaseload: 40_000,
  });
  assert.deepEqual(
    await okay(dir, "POST", "/api/sample/list", {
      sampleMonth,
      caseType: "Active",
      records: [{ reviewNo, caseNumber }],
    }),
    { added: 1, skipped: 0 },
  );
  const caseId = await env.svc.intake(adapter, {
    reviewNo,
    caseNumber,
    type: "Active",
    sampleMonth,
    office: reviewer.office!,
    localAgencyCode: "001",
    face: {
      head: "SNAP test household",
      hh: 1,
      program: "SNAP",
      participation: "Active",
    },
    ew: {
      hh: 1,
      ed: false,
      cat: false,
      earned: 0,
      unearned: 0,
      medical: 0,
      depcare: 0,
      child: 0,
      rent: 0,
      util: 0,
      homeless: false,
    },
    authorized: { cents: authorizedCents },
  });
  await env.svc.assign(supervisor, caseId, reviewer.id);
  const submitted = await workCase(env.svc, reviewer, caseId);
  assert.equal(
    submitted.variance?.amt,
    Math.abs(expectedCents - authorizedCents),
  );
  assert.equal(submitted.variance?.item8, item8);
  await okay(sup, "POST", `/api/cases/${caseId}/clearance`, {
    decision: "cleared",
  });

  const release = async () => {
    const draft = await okay<{ id: string; count: number }>(
      dir,
      "POST",
      "/api/transmittals",
      { fiscalYear: 2026 },
    );
    assert.equal(draft.count, 1);
    assert.equal(await env.stepUp(staff.emails.director, dir), 200);
    await okay(dir, "POST", `/api/transmittals/${draft.id}/approve`, {});
    await okay(dir, "POST", `/api/transmittals/${draft.id}/record-sent`, {
      confirmed: true,
    });
    const official = await okay<{
      id: string;
      status: string;
      hash: string;
      file: string;
    }>(dir, "GET", `/api/transmittals/${draft.id}`);
    assert.equal(official.status, "released");
    return official;
  };
  return {
    caseId,
    reviewer,
    sup,
    dir,
    rev,
    author,
    authorPrincipal: authorActor.principal,
    authorId: authorActor.id,
    okay,
    release,
  };
}
