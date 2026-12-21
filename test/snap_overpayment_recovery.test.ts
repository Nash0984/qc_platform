// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies a posted agency SNAP recovery against a frozen overissuance without changing the sample or decisions.
 * @module snap_overpayment_recovery.test
 * @remarks Data handled: generated case, hearing, dispute and agency recovery records.
 * Access: existing signed-in staff roles, with independent review and plan approval.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { agencyDay, apiEnv } from "./support.js";
import {
  clearedSnapPaymentCase,
  expectedCents,
  overpaymentScenario as scenario,
  sampleMonth,
} from "./snap_payment_case_fixture.js";
import { paymentReviewFromFrozen } from "../server/domain/snap_payment_correction.js";

const recoveredCents = 10_000;

test("an unreadable or inconsistent frozen finding cannot be a recovery baseline", () => {
  const row = {
    round: 1,
    case_number: scenario.caseNumber,
    sample_month: sampleMonth,
    item8: 2,
    allotment_cents: scenario.authorizedCents,
    error_amount_cents: recoveredCents,
    rule_trace: JSON.stringify([
      { id: "qc.chosen_allot", value: expectedCents, citation: "FNS-380-1" },
      {
        id: "qc.amount",
        value: recoveredCents,
        citation: "FNS-380-1, Item 10",
      },
    ]),
  };
  assert.equal(paymentReviewFromFrozen(row)?.kind, "overpayment");
  assert.equal(paymentReviewFromFrozen({ ...row, rule_trace: "{" }), null);
  assert.equal(
    paymentReviewFromFrozen({ ...row, error_amount_cents: 9999 }),
    null,
  );
  assert.equal(paymentReviewFromFrozen({ ...row, item8: 4 }), null);
});

test("only an authorized, matching posted SNAP recovery closes the plan without changing QC or human decisions", async () => {
  const env = await apiEnv();
  const { caseId, sup, dir, rev, author, authorId, okay, release } =
    await clearedSnapPaymentCase(env, scenario);
  const frozen = (
    await env.db.query<{
      item8: number;
      round: number;
      allotment_cents: string;
      error_amount_cents: string;
      rule_trace: string;
    }>("SELECT * FROM case_results WHERE case_id=$1", [caseId])
  ).rows;
  assert.equal(frozen.length, 1);
  assert.equal(frozen[0].item8, 2);
  assert.equal(frozen[0].round, 1);
  assert.equal(Number(frozen[0].allotment_cents), scenario.authorizedCents);
  assert.equal(Number(frozen[0].error_amount_cents), recoveredCents);
  const trace = JSON.parse(frozen[0].rule_trace) as {
    id: string;
    value: number;
    citation: string;
  }[];
  assert.equal(
    trace.find((r) => r.id === "qc.chosen_allot")?.value,
    expectedCents,
  );
  const amount = trace.find((r) => r.id === "qc.amount");
  assert.equal(amount?.value, recoveredCents);
  assert.match(amount.citation, /FNS-380-1.*Item 10/);

  const create = {
    title: "Verify posted SNAP recovery",
    reviewNo: scenario.reviewNo,
    owner: "Test recovery owner",
    due: agencyDay(5),
    trackSnapPayment: true,
  };
  assert.equal(
    (await env.call(author, "POST", "/api/corrective-actions", create)).status,
    409,
  );
  const official = await release();
  const notice = await okay<{ id: string }>(sup, "POST", "/api/notices", {
    caseId: scenario.reviewNo,
    kind: "adverse_action",
    noticeDate: agencyDay(-30),
    effectiveDate: agencyDay(-18),
    priorBenefitCents: 39850,
  });
  const hearing = await okay<{ id: string }>(sup, "POST", "/api/hearings", {
    anchorId: notice.id,
    requestedOn: agencyDay(-26),
  });
  const hearingPath = `/api/hearings/${hearing.id}`;
  await okay(sup, "POST", `${hearingPath}/schedule`, {
    date: agencyDay(-10),
    officer: "Test hearing officer",
  });
  await okay(sup, "POST", `${hearingPath}/held`, { recordRef: "HEARING-9991" });
  await okay(sup, "POST", `${hearingPath}/decision`, {
    outcome: "remanded",
    findings: "The agency record shows $398 issued for the sampled month.",
    conclusions: "The agency must separately document its claim calculation.",
    order: "Provide the household a written explanation of the claim.",
  });
  await okay(dir, "POST", `${hearingPath}/decision/approve`, {
    decidedOn: agencyDay(-7),
  });
  const hearingDecision = (
    await okay<
      {
        id: string;
        status: string;
        outcome: string;
        complianceDue: string;
        compliedOn: string | null;
      }[]
    >(dir, "GET", "/api/hearings")
  ).find((row) => row.id === hearing.id);
  assert.ok(hearingDecision);
  assert.equal(hearingDecision.status, "decided");
  assert.equal(hearingDecision.outcome, "remanded");
  assert.ok(hearingDecision.complianceDue);
  assert.equal(hearingDecision.compliedOn, null);
  const dispute = await okay<{ id: string }>(
    sup,
    "POST",
    `/api/cases/${caseId}/disputes`,
    {
      letterReceived: agencyDay(),
      disposedOn: "2025-12-01",
      finding: "Regional Office requests support for the frozen overissuance.",
    },
  );
  const disputePath = `/api/disputes/${dispute.id}`;
  await okay(dir, "POST", `${disputePath}/close`, {
    reason: "Closed informally after review of the sampled-month QC evidence.",
  });
  assert.equal(
    (await okay<{ status: string }>(dir, "GET", disputePath)).status,
    "Closed",
  );

  const officialRecords = async () => ({
    tables: await Promise.all(
      [
        "SELECT * FROM cases ORDER BY id",
        "SELECT * FROM case_results ORDER BY case_id, round",
        "SELECT * FROM sample_frames ORDER BY agency_id, sample_month, case_type",
        "SELECT * FROM sample_plans ORDER BY agency_id, fiscal_year, case_type",
        "SELECT * FROM sample_list ORDER BY agency_id, review_no",
        "SELECT * FROM notice_anchors ORDER BY id",
        "SELECT * FROM hearings ORDER BY id",
        "SELECT * FROM disputes ORDER BY id",
      ].map(async (sql) => (await env.db.query(sql)).rows),
    ),
    release: await okay(dir, "GET", `/api/transmittals/${official.id}`),
  });
  const initialRecords = await officialRecords();
  assert.deepEqual(initialRecords.release, official);
  assert.deepEqual(
    initialRecords.tables.slice(2).map((rows) => rows.length),
    [1, 1, 1, 1, 1, 1],
  );
  assert.deepEqual(initialRecords.tables[1], frozen);
  const plan = await okay<{ id: string }>(
    author,
    "POST",
    "/api/corrective-actions",
    create,
  );
  const move = `/api/corrective-actions/${plan.id}/move`;
  const listedPlan = async () => {
    const row = (
      await okay<
        {
          id: string;
          caseId: string;
          status: string;
          closedAt: string | null;
          paymentReview: unknown;
          paymentEvidence: unknown;
        }[]
      >(author, "GET", "/api/corrective-actions")
    ).find((p) => p.id === plan.id);
    assert.ok(row);
    return row;
  };
  const history = () =>
    okay<{ to: string; by: string; at: string }[]>(
      author,
      "GET",
      `/api/corrective-actions/${plan.id}/history`,
    );
  const linked = await listedPlan();
  assert.equal(linked.caseId, caseId);
  assert.deepEqual(linked.paymentReview, {
    kind: "overpayment",
    round: 1,
    sampleMonth,
    caseNumber: scenario.caseNumber,
    authorizedCents: scenario.authorizedCents,
    expectedCents,
    citation: amount.citation,
  });
  await okay(author, "POST", move, { to: "submitted" });
  assert.equal(
    (await env.call(author, "POST", move, { to: "approved" })).status,
    403,
  );
  await okay(dir, "POST", move, { to: "approved" });
  await okay(author, "POST", move, { to: "in_progress" });
  const before = await history();
  assert.deepEqual(
    before.map((e) => e.to),
    ["draft", "submitted", "approved", "in_progress"],
  );

  const paymentEvidence = {
    method: "collection",
    postingStatus: "posted",
    caseNumber: scenario.caseNumber,
    sampleMonth,
    originalIssuedCents: scenario.authorizedCents,
    recoveredCents,
    claimReference: "CLAIM-9991",
    reference: "POSTED-COLLECTION-9991",
  };
  const reject = async (
    status: number,
    evidence?: unknown,
    code?: string,
    actor = author,
  ) => {
    const result = await env.call(actor, "POST", move, {
      to: "closed",
      ...(evidence === undefined ? {} : { paymentEvidence: evidence }),
    });
    assert.equal(result.status, status, JSON.stringify(result.json));
    if (code)
      assert.equal((result.json as { error?: string } | null)?.error, code);
    const current = await listedPlan();
    assert.equal(current.status, "in_progress");
    assert.equal(current.closedAt, null);
    assert.equal(current.paymentEvidence, null);
    assert.deepEqual(await history(), before);
  };
  await reject(409, undefined, "payment_evidence_required");
  await reject(400, { ...paymentEvidence, claimReference: "" });
  await reject(400, { ...paymentEvidence, reference: "" });
  await reject(400, { ...paymentEvidence, postingStatus: "pending" });
  await reject(
    409,
    { ...paymentEvidence, caseNumber: "FIX-OTHER" },
    "recovery_case_mismatch",
  );
  await reject(
    409,
    { ...paymentEvidence, sampleMonth: "2025-11" },
    "recovery_case_mismatch",
  );
  await reject(
    409,
    { ...paymentEvidence, originalIssuedCents: 40_800, recoveredCents: 11_000 },
    "original_issuance_mismatch",
  );
  await reject(
    409,
    { ...paymentEvidence, recoveredCents: recoveredCents - 1 },
    "recovered_amount_mismatch",
  );
  await reject(
    409,
    { ...paymentEvidence, recoveredCents: recoveredCents + 1 },
    "recovered_amount_mismatch",
  );
  await reject(
    409,
    {
      originalIssuedCents: scenario.authorizedCents,
      supplementalIssuedCents: recoveredCents,
      reference: "SUPPLEMENT-9991",
    },
    "recovery_evidence_required",
  );
  await reject(403, paymentEvidence, "forbidden", rev);
  assert.deepEqual(await officialRecords(), initialRecords);

  await okay(author, "POST", move, { to: "closed", paymentEvidence });
  const closed = await listedPlan();
  assert.equal(closed.status, "closed");
  assert.ok(closed.closedAt);
  assert.deepEqual(closed.paymentEvidence, paymentEvidence);
  const after = await history();
  assert.deepEqual(after.slice(0, -1), before);
  assert.equal(after.at(-1)?.to, "closed");
  assert.equal(after.at(-1)?.by, authorId);
  assert.ok(after.at(-1)?.at);
  assert.deepEqual(await officialRecords(), initialRecords);
});
