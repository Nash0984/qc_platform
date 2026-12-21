// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies protocol authorization, three-person separation, blinded QC-only attestation, matching analysis input, agency scoping, and aggregate-only persistence through the signed-in API.
 * @module pilot_impact_routes.test
 * @remarks Data handled: fabricated study records with opaque keys in an isolated test database; no agency data.
 * Access: drives the API with separate administrator, QC director, attester, and analyst test principals.
 */
import { createHash } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

interface ImpactBody {
  id: string;
  recordCount: number;
  protocolSha256: string;
  error: string;
  message: string;
  result: {
    status: string;
    allocationAttested: boolean;
    comparison: { exactRandomizationPValue: number; riskDifference: number };
  };
}
const body = (response: { json: unknown }) => response.json as ImpactBody;
const reports = (response: { json: unknown }) =>
  response.json as { status: string; latestRun: { id: string } }[];

const hash = (text: string) => createHash("sha256").update(text).digest("hex");

const protocol = {
  title: "Advisory workflow impact trial",
  workflow: "Compare advisory availability with normal policy checking.",
  eligiblePopulation:
    "Closed eligible SNAP cases in the approved trial months.",
  originalInputSnapshotReference: "SNAP-INPUT-2026-01",
  comparison: "advisory_available_vs_usual_practice",
  analysisMethod: "fisher_exact_complete_case_randomization",
  assignmentUnit: "case",
  randomizationMethod: "randomized",
  spilloverPlan:
    "Monitor staff overlap and record any sharing across assignments.",
  primaryOutcome: "independent_counted_qc_error",
  outcomeDefinition: "Any independent counted error found in closed random QC.",
  blindedQcAssessment: true,
  baseline: { start: "2026-01", end: "2026-02" },
  followup: { start: "2026-03", end: "2026-04" },
  power: {
    baselineErrorRate: 0.1,
    minimumDetectableReduction: 0.02,
    alpha: 0.05,
    targetPower: 0.8,
    plannedOutcomeCountPerArm: 2,
    minimumClustersPerArm: 2,
    method: "Pre-registered two-proportion calculation",
  },
  reviewCapacity: {
    plannedCasesPerWeek: 40,
    plannedReviewerHoursPerWeek: 8,
  },
  measures: {
    burdenDefinition: "Additional staff review time per eligible case.",
    burdenUnit: "minutes per case",
    processingDelayDefinition:
      "Calendar days from intake to final disposition.",
    reviewTimeDefinition: "Minutes of additional advisory review.",
    missingOutcomePlan:
      "Keep all assigned cases in the denominator and report bounds.",
  },
  subgroupPlans: [],
  preserveFederalQcSample: true,
  preserveRequiredAssistance: true,
};

test("the signed-in workflow separates authorization, blinded labels, and analysis; only aggregates persist", async () => {
  const e = await apiEnv();
  const actor = async (name: string, roles: string[]) =>
    createTestActor(e, { name, roles });
  const preparer = await actor("Impact preparer", ["system_admin"]);
  const director = await actor("Impact approver", ["qc_director"]);
  const allocationVerifier = await actor("Assignment verifier", [
    "system_admin",
  ]);
  const attester = await actor("QC label attester", ["system_admin"]);
  const analyst = await actor("Impact analyst", ["system_admin"]);
  const [
    preparerSession,
    directorSession,
    allocationSession,
    attesterSession,
    analystSession,
  ] = await Promise.all([
    preparer.signIn(),
    director.signIn(),
    allocationVerifier.signIn(),
    attester.signIn(),
    analyst.signIn(),
  ]);

  const create = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    protocol,
  );
  assert.equal(create.status, 200, JSON.stringify(create.json));
  assert.match(body(create).protocolSha256, /^[0-9a-f]{64}$/);
  const id = body(create).id;

  assert.equal(
    (
      await e.call(
        preparerSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/submit`,
        {},
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await e.call(
        preparerSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/decision`,
        {
          approve: true,
          authorizationReference: "DATA-USE-APPROVAL-1",
          note: "Agency authorization recorded by a separate approver.",
        },
      )
    ).status,
    403,
    "the preparer cannot authorize their own study",
  );
  assert.equal(
    (
      await e.call(
        directorSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/decision`,
        {
          approve: true,
          authorizationReference: "DATA-USE-APPROVAL-1",
          note: "Agency authorization recorded by a separate approver.",
        },
      )
    ).status,
    200,
  );

  const records = ["t1", "t2", "t3", "c1", "c2", "c3"].map((value, index) => ({
    caseKey: hash(value),
    assignmentUnitKey: hash(value),
    arm: index < 3 ? "advisory_available" : "usual_practice",
    period: "followup",
    caseMonth: "2026-03",
    qcError: index >= 3,
    advisoryFlag: index % 2 ? "flagged" : "not_flagged",
    reviewMinutes: 5 + index,
    processingDelayDays: index,
    burdenValue: index / 2,
    requiredAssistanceAvailable: true,
    subgroupValues: {},
  }));
  const blindedLabels = records.map(({ caseKey, caseMonth, qcError }) => ({
    caseKey,
    caseMonth,
    qcError,
  }));
  const assignments = records.map(({ caseKey, assignmentUnitKey, arm }) => ({
    caseKey,
    assignmentUnitKey,
    arm,
  }));

  const allocation = await e.call(
    allocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest-allocation`,
    {
      sourceReference: "RANDOMIZATION-LOG-1",
      randomizationVerified: true,
      records: assignments,
    },
  );
  assert.equal(allocation.status, 200, JSON.stringify(allocation.json));
  assert.equal(body(allocation).recordCount, 6);

  const badAttestation = await e.call(
    attesterSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest`,
    {
      sourceReference: "QC-EXPORT-1",
      blindedClosedQc: true,
      records,
    },
  );
  assert.equal(
    badAttestation.status,
    400,
    "the blinded QC file cannot contain assignments or operational details",
  );
  assert.equal(
    (
      await e.call(
        allocationSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/attest`,
        {
          sourceReference: "QC-EXPORT-1",
          blindedClosedQc: true,
          records: blindedLabels,
        },
      )
    ).status,
    403,
    "the assignment reviewer cannot attest QC outcomes",
  );

  const attested = await e.call(
    attesterSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest`,
    {
      sourceReference: "QC-EXPORT-1",
      blindedClosedQc: true,
      records: blindedLabels,
    },
  );
  assert.equal(attested.status, 200, JSON.stringify(attested.json));
  assert.equal(body(attested).recordCount, 6);

  const sameAttester = await e.call(
    attesterSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/analyze`,
    {
      attestationId: body(attested).id,
      allocationAttestationId: body(allocation).id,
      records,
    },
  );
  assert.equal(sameAttester.status, 403);

  const reassigned = records.map((row, i) =>
    i === 0 ? { ...row, arm: "usual_practice" } : row,
  );
  const allocationMismatch = await e.call(
    analystSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/analyze`,
    {
      attestationId: body(attested).id,
      allocationAttestationId: body(allocation).id,
      records: reassigned,
    },
  );
  assert.equal(allocationMismatch.status, 409);

  const altered = records.map((row, i) =>
    i === 0 ? { ...row, qcError: true } : row,
  );
  const mismatched = await e.call(
    analystSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/analyze`,
    {
      attestationId: body(attested).id,
      allocationAttestationId: body(allocation).id,
      records: altered,
    },
  );
  assert.equal(mismatched.status, 409);

  const sampleCountBefore = await e.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM sample_list",
  );
  const analyzed = await e.call(
    analystSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/analyze`,
    {
      attestationId: body(attested).id,
      allocationAttestationId: body(allocation).id,
      records,
    },
  );
  assert.equal(analyzed.status, 200, JSON.stringify(analyzed.json));
  assert.equal(body(analyzed).result.status, "inconclusive");
  assert.ok(
    Math.abs(body(analyzed).result.comparison.exactRandomizationPValue - 0.1) <
      1e-10,
  );
  assert.equal(body(analyzed).result.allocationAttested, true);
  assert.equal(body(analyzed).result.comparison.riskDifference, -1);
  const sampleCountAfter = await e.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM sample_list",
  );
  assert.equal(
    sampleCountAfter.rows[0].n,
    sampleCountBefore.rows[0].n,
    "running an impact analysis must leave the federal QC sample unchanged",
  );

  const report = await e.call(
    analystSession,
    "GET",
    "/api/second-look/pilot-impact/studies",
  );
  assert.equal(report.status, 200);
  assert.equal(reports(report)[0].status, "authorized");
  assert.equal(reports(report)[0].latestRun.id, body(analyzed).id);

  const saved = await e.db.query<{
    aggregate_result: string | object;
    allocation_attestation_id: string;
  }>(
    "SELECT aggregate_result,allocation_attestation_id FROM pilot_impact_runs WHERE study_id=$1",
    [id],
  );
  assert.equal(saved.rows.length, 1);
  assert.equal(saved.rows[0].allocation_attestation_id, body(allocation).id);
  const storedAggregate =
    typeof saved.rows[0].aggregate_result === "string"
      ? saved.rows[0].aggregate_result
      : JSON.stringify(saved.rows[0].aggregate_result);
  assert.equal(storedAggregate.includes(hash("t1")), false);
  await assert.rejects(
    () =>
      e.db.query(
        "UPDATE pilot_impact_assignment_attestations SET source_reference=source_reference WHERE id=$1",
        [body(allocation).id],
      ),
    /append-only/,
  );
  const rls = await e.db.query<{ relrowsecurity: boolean }>(
    "SELECT relrowsecurity FROM pg_class WHERE relname='pilot_impact_assignment_attestations'",
  );
  assert.equal(rls.rows[0].relrowsecurity, true);

  const reviewer = await actor("Impact unauthorized reader", ["qc_reviewer"]);
  const denied = await e.call(
    await reviewer.signIn(),
    "GET",
    "/api/second-look/pilot-impact/studies",
  );
  assert.equal(denied.status, 403);
});

test("expired approval verification returns the step-up contract without authorizing the study", async () => {
  const e = await apiEnv((c) => {
    c.auth.mfa.stepUpMinutes = 0;
  });
  const preparer = await createTestActor(e, {
    name: "Study preparer",
    roles: ["system_admin"],
  });
  const director = await createTestActor(e, {
    name: "Study approver",
    roles: ["qc_director"],
  });
  const prepSession = await preparer.signIn();
  const directorSession = await director.signIn();
  const created = await e.call(
    prepSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    protocol,
  );
  assert.equal(created.status, 200);
  const id = body(created).id;
  assert.equal(
    (
      await e.call(
        prepSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/submit`,
        {},
      )
    ).status,
    200,
  );
  await new Promise((resolve) => setTimeout(resolve, 20));
  const decision = await e.call(
    directorSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/decision`,
    {
      approve: true,
      authorizationReference: "DATA-USE-APPROVAL-MFA",
      note: "Separate agency approval requires fresh verification.",
    },
  );
  assert.equal(decision.status, 401);
  assert.equal(body(decision).error, "step_up_required");
  const stored = await e.db.query<{ status: string }>(
    "SELECT status FROM pilot_impact_studies WHERE id=$1",
    [id],
  );
  assert.equal(stored.rows[0].status, "submitted");
});

test("refuses to run the registered impact analysis before the approved follow-up period closes", async () => {
  const e = await apiEnv();
  const actor = async (name: string, roles: string[]) =>
    createTestActor(e, { name, roles });
  const preparer = await actor("Open followup preparer", ["system_admin"]);
  const director = await actor("Open followup approver", ["qc_director"]);
  const allocationVerifier = await actor("Open followup verifier", [
    "system_admin",
  ]);
  const attester = await actor("Open followup attester", ["system_admin"]);
  const analyst = await actor("Open followup analyst", ["system_admin"]);
  const [
    preparerSession,
    directorSession,
    allocationSession,
    attesterSession,
    analystSession,
  ] = await Promise.all([
    preparer.signIn(),
    director.signIn(),
    allocationVerifier.signIn(),
    attester.signIn(),
    analyst.signIn(),
  ]);

  const now = new Date();
  const futureYear = now.getUTCFullYear() + 1;
  const openProtocol = {
    ...protocol,
    baseline: { start: `${futureYear}-01`, end: `${futureYear}-02` },
    followup: { start: `${futureYear}-03`, end: `${futureYear}-04` },
  };
  const create = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    openProtocol,
  );
  assert.equal(create.status, 200, JSON.stringify(create.json));
  const id = body(create).id;
  assert.equal(
    (
      await e.call(
        preparerSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/submit`,
        {},
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await e.call(
        directorSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/decision`,
        {
          approve: true,
          authorizationReference: "DATA-USE-APPROVAL-OPEN",
          note: "Authorized study whose follow-up period has not yet closed.",
        },
      )
    ).status,
    200,
  );
  const records = ["ot1", "ot2", "oc1", "oc2"].map((value, index) => ({
    caseKey: hash(value),
    assignmentUnitKey: hash(value),
    arm: index < 2 ? "advisory_available" : "usual_practice",
    period: "followup",
    caseMonth: `${futureYear}-03`,
    qcError: index >= 2,
    advisoryFlag: "flagged",
    reviewMinutes: 10,
    processingDelayDays: 2,
    burdenValue: 1,
    requiredAssistanceAvailable: true,
    subgroupValues: {},
  }));
  const allocation = await e.call(
    allocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest-allocation`,
    {
      sourceReference: "OPEN-ALLOCATION-1",
      randomizationVerified: true,
      records: records.map(({ caseKey, assignmentUnitKey, arm }) => ({
        caseKey,
        assignmentUnitKey,
        arm,
      })),
    },
  );
  assert.equal(allocation.status, 200, JSON.stringify(allocation.json));
  const attested = await e.call(
    attesterSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest`,
    {
      sourceReference: "OPEN-QC-1",
      blindedClosedQc: true,
      records: records.map(({ caseKey, caseMonth, qcError }) => ({
        caseKey,
        caseMonth,
        qcError,
      })),
    },
  );
  assert.equal(attested.status, 200, JSON.stringify(attested.json));
  const early = await e.call(
    analystSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/analyze`,
    {
      attestationId: body(attested).id,
      allocationAttestationId: body(allocation).id,
      records,
    },
  );
  assert.equal(early.status, 409);
  assert.equal(body(early).error, "followup_not_closed");
});

test("cluster-randomized worker_team and office studies validate analysisMethod and run assignment-unit permutation inference", async () => {
  const e = await apiEnv();
  const actor = async (name: string, roles: string[]) =>
    createTestActor(e, { name, roles });
  const preparer = await actor("Cluster preparer", ["system_admin"]);
  const director = await actor("Cluster approver", ["qc_director"]);
  const allocationVerifier = await actor("Cluster allocation verifier", [
    "system_admin",
  ]);
  const attester = await actor("Cluster QC attester", ["system_admin"]);
  const analyst = await actor("Cluster analyst", ["system_admin"]);
  const [
    preparerSession,
    directorSession,
    allocationSession,
    attesterSession,
    analystSession,
  ] = await Promise.all([
    preparer.signIn(),
    director.signIn(),
    allocationVerifier.signIn(),
    attester.signIn(),
    analyst.signIn(),
  ]);

  const mismatchedMethod = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    {
      ...protocol,
      assignmentUnit: "worker_team",
      analysisMethod: "fisher_exact_complete_case_randomization",
    },
  );
  assert.equal(
    mismatchedMethod.status,
    400,
    "cluster-level studies must reject case-level analysisMethod",
  );

  const runClusterStudy = async (
    assignmentUnit: "worker_team" | "office",
    clustersPerArm: number,
  ) => {
    const clusterProtocol = {
      ...protocol,
      title: `${assignmentUnit} cluster impact trial (${clustersPerArm})`,
      assignmentUnit,
      analysisMethod: "cluster_permutation_complete_randomization",
      power: {
        ...protocol.power,
        plannedOutcomeCountPerArm: clustersPerArm * 2,
        minimumClustersPerArm: clustersPerArm,
      },
    };
    const created = await e.call(
      preparerSession,
      "POST",
      "/api/second-look/pilot-impact/studies",
      clusterProtocol,
    );
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const studyId = body(created).id;
    assert.equal(
      (
        await e.call(
          preparerSession,
          "POST",
          `/api/second-look/pilot-impact/studies/${studyId}/submit`,
          {},
        )
      ).status,
      200,
    );
    assert.equal(
      (
        await e.call(
          directorSession,
          "POST",
          `/api/second-look/pilot-impact/studies/${studyId}/decision`,
          {
            approve: true,
            authorizationReference: `CLUSTER-AUTH-${assignmentUnit}-${clustersPerArm}`,
            note: "Authorized cluster-randomized impact study.",
          },
        )
      ).status,
      200,
    );
    const records = [];
    for (const arm of ["advisory_available", "usual_practice"] as const) {
      for (let u = 0; u < clustersPerArm; u++) {
        const unitKey = hash(`${assignmentUnit}-${clustersPerArm}-${arm}-${u}`);
        for (let c = 0; c < 3; c++) {
          records.push({
            caseKey: hash(
              `${assignmentUnit}-${clustersPerArm}-${arm}-${u}-case-${c}`,
            ),
            assignmentUnitKey: unitKey,
            arm,
            period: "followup",
            caseMonth: "2026-03",
            qcError: arm === "usual_practice",
            advisoryFlag: c % 2 ? "flagged" : "not_flagged",
            reviewMinutes: 8 + c,
            processingDelayDays: 1,
            burdenValue: 1,
            requiredAssistanceAvailable: true,
            subgroupValues: {},
          });
        }
      }
    }
    const allocation = await e.call(
      allocationSession,
      "POST",
      `/api/second-look/pilot-impact/studies/${studyId}/attest-allocation`,
      {
        sourceReference: `CLUSTER-ALLOC-${assignmentUnit}-${clustersPerArm}`,
        randomizationVerified: true,
        records: records.map(({ caseKey, assignmentUnitKey, arm }) => ({
          caseKey,
          assignmentUnitKey,
          arm,
        })),
      },
    );
    assert.equal(allocation.status, 200, JSON.stringify(allocation.json));
    const attested = await e.call(
      attesterSession,
      "POST",
      `/api/second-look/pilot-impact/studies/${studyId}/attest`,
      {
        sourceReference: `CLUSTER-QC-${assignmentUnit}-${clustersPerArm}`,
        blindedClosedQc: true,
        records: records.map(({ caseKey, caseMonth, qcError }) => ({
          caseKey,
          caseMonth,
          qcError,
        })),
      },
    );
    assert.equal(attested.status, 200, JSON.stringify(attested.json));
    const analyzed = await e.call(
      analystSession,
      "POST",
      `/api/second-look/pilot-impact/studies/${studyId}/analyze`,
      {
        attestationId: body(attested).id,
        allocationAttestationId: body(allocation).id,
        records,
      },
    );
    assert.equal(analyzed.status, 200, JSON.stringify(analyzed.json));
    return body(analyzed).result;
  };

  const supportedTeam = await runClusterStudy("worker_team", 4);
  assert.equal(supportedTeam.status, "reduction_supported");
  assert.ok(
    Math.abs(supportedTeam.comparison.exactRandomizationPValue - 2 / 70) <
      1e-10,
  );
  assert.equal(supportedTeam.comparison.riskDifference, -1);

  const smallOffice = await runClusterStudy("office", 3);
  assert.equal(smallOffice.status, "inconclusive");
  assert.ok(
    Math.abs(smallOffice.comparison.exactRandomizationPValue - 2 / 20) < 1e-10,
  );
  assert.equal(smallOffice.comparison.riskDifference, -1);
});

test("creating a study with duplicate subgroup dimensions returns 400 without saving a study", async () => {
  const e = await apiEnv();
  const preparer = await createTestActor(e, {
    name: "Duplicate subgroup preparer",
    roles: ["system_admin"],
  });
  const preparerSession = await preparer.signIn();

  const duplicateSubgroupProtocol = {
    ...protocol,
    subgroupPlans: [
      {
        dimension: "household_size",
        allowedValues: ["1", "2+"],
        minimumCases: 10,
        lawfulBasisReference: "SUBGROUP-BASIS-1",
      },
      {
        dimension: "household_size",
        allowedValues: ["small", "large"],
        minimumCases: 10,
        lawfulBasisReference: "SUBGROUP-BASIS-2",
      },
    ],
  };

  const created = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    duplicateSubgroupProtocol,
  );
  assert.equal(created.status, 400, JSON.stringify(created.json));
  assert.equal(body(created).error, "invalid_input");
  assert.match(
    body(created).message,
    /subgroupPlans\.1\.dimension: A subgroup dimension can be planned only once/,
  );

  const stored = await e.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pilot_impact_studies",
  );
  assert.equal(stored.rows[0].n, 0);
});

test("a prior allocation attester gets an audited 403 when trying to attest QC outcomes after a second allocation attestation is added", async () => {
  const e = await apiEnv();
  const actor = async (name: string, roles: string[]) =>
    createTestActor(e, { name, roles });
  const preparer = await actor("Prior attester preparer", ["system_admin"]);
  const director = await actor("Prior attester approver", ["qc_director"]);
  const firstAllocationVerifier = await actor("First allocation verifier", [
    "system_admin",
  ]);
  const secondAllocationVerifier = await actor("Second allocation verifier", [
    "system_admin",
  ]);
  const [
    preparerSession,
    directorSession,
    firstAllocationSession,
    secondAllocationSession,
  ] = await Promise.all([
    preparer.signIn(),
    director.signIn(),
    firstAllocationVerifier.signIn(),
    secondAllocationVerifier.signIn(),
  ]);

  const created = await e.call(
    preparerSession,
    "POST",
    "/api/second-look/pilot-impact/studies",
    protocol,
  );
  assert.equal(created.status, 200, JSON.stringify(created.json));
  const id = body(created).id;

  assert.equal(
    (
      await e.call(
        preparerSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/submit`,
        {},
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await e.call(
        directorSession,
        "POST",
        `/api/second-look/pilot-impact/studies/${id}/decision`,
        {
          approve: true,
          authorizationReference: "DATA-USE-APPROVAL-PRIOR",
          note: "Authorized study to verify prior allocation attester separation.",
        },
      )
    ).status,
    200,
  );

  const firstAssignments = ["pa1", "pa2", "pc1", "pc2"].map((value, index) => ({
    caseKey: hash(value),
    assignmentUnitKey: hash(value),
    arm: index < 2 ? "advisory_available" : "usual_practice",
  }));
  const secondAssignments = ["pa1", "pa2", "pc1", "pc3"].map(
    (value, index) => ({
      caseKey: hash(value),
      assignmentUnitKey: hash(value),
      arm: index < 2 ? "advisory_available" : "usual_practice",
    }),
  );

  const firstAttestation = await e.call(
    firstAllocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest-allocation`,
    {
      sourceReference: "ALLOCATION-LOG-FIRST",
      randomizationVerified: true,
      records: firstAssignments,
    },
  );
  assert.equal(
    firstAttestation.status,
    200,
    JSON.stringify(firstAttestation.json),
  );

  const secondAttestation = await e.call(
    secondAllocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest-allocation`,
    {
      sourceReference: "ALLOCATION-LOG-SECOND",
      randomizationVerified: true,
      records: secondAssignments,
    },
  );
  assert.equal(
    secondAttestation.status,
    200,
    JSON.stringify(secondAttestation.json),
  );

  const allocationCount = await e.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pilot_impact_assignment_attestations WHERE study_id=$1",
    [id],
  );
  assert.equal(allocationCount.rows[0].n, 2);

  const blindedLabels = secondAssignments.map(({ caseKey }, index) => ({
    caseKey,
    caseMonth: "2026-03",
    qcError: index >= 2,
  }));
  const deniedQcAttestation = await e.call(
    firstAllocationSession,
    "POST",
    `/api/second-look/pilot-impact/studies/${id}/attest`,
    {
      sourceReference: "QC-EXPORT-CONFLICT",
      blindedClosedQc: true,
      records: blindedLabels,
    },
  );
  assert.equal(
    deniedQcAttestation.status,
    403,
    JSON.stringify(deniedQcAttestation.json),
  );
  assert.equal(body(deniedQcAttestation).error, "forbidden");
  assert.equal(
    body(deniedQcAttestation).message,
    "the allocation reviewer cannot attest the QC outcome file",
  );

  const qcAttestationCount = await e.db.query<{ n: number }>(
    "SELECT count(*)::int AS n FROM pilot_impact_attestations WHERE study_id=$1",
    [id],
  );
  assert.equal(qcAttestationCount.rows[0].n, 0);

  const auditRows = await e.db.query<{
    resource_type: string;
    outcome: string;
    detail: { reason?: string } | string;
  }>(
    "SELECT resource_type, outcome, detail FROM audit_log WHERE action='second_look.impact.attest' AND resource_id=$1 AND actor_id=$2 ORDER BY seq",
    [id, firstAllocationVerifier.id],
  );
  assert.equal(auditRows.rows.length, 1);
  assert.equal(auditRows.rows[0].resource_type, "pilot_impact_study");
  assert.equal(auditRows.rows[0].outcome, "deny");
  const detail =
    typeof auditRows.rows[0].detail === "string"
      ? (JSON.parse(auditRows.rows[0].detail) as { reason?: string })
      : auditRows.rows[0].detail;
  assert.equal(
    detail.reason,
    "the allocation reviewer cannot attest the QC outcome file",
  );
});
