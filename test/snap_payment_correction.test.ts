// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Follows a generated SNAP test case from a cited frozen QC result to confirmed payment correction.
 * @module snap_payment_correction.test
 * @remarks
 * Data handled: generated agency test records and payment references only.
 * Access: existing application sign-in, review, hearing, dispute, and corrective action roles.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { agencyDay, apiEnv } from "./support.js";
import {
  authorizedCents,
  clearedSnapPaymentCase,
  expectedCents,
  reviewNo,
  sampleMonth,
} from "./snap_payment_case_fixture.js";
import { CorrectiveActionService } from "../server/domain/corrective_actions.js";
import type {
  SnapPaymentEvidence,
  SnapPaymentReview,
} from "../shared/snap_payment_evidence.js";
import type { RuleRecord } from "../server/rules/types.js";

const readJson = <T>(path: string) =>
  JSON.parse(readFileSync(path, "utf8")) as T;
interface Id {
  id: string;
}
type Plan = Id & {
  caseId: string;
  reviewNo: string;
  status: string;
  paymentReview: SnapPaymentReview | null;
  paymentEvidence: SnapPaymentEvidence | null;
};
type Hearing = Id & {
  caseId: string;
  noticeKind: string;
  compliedOn: string | null;
  complianceOverdue: boolean;
};

test("the frozen SNAP underpayment is reconciled and confirmed without changing the official review", async () => {
  const captured = readJson<{ records: { record: RuleRecord }[] }>(
    "research/rules-mining/recovered-jawnarch/qc-platform/rules-001.json",
  ).records[0].record;
  const seed = readJson<{ rules: RuleRecord[] }>(
    "settings/rules/snap.json",
  ).rules.find((r) => r.id === "qc.amount")!;
  assert.ok(seed, "snap.json holds qc.amount");
  for (const key of [
    "id",
    "jurisdiction",
    "program",
    "kind",
    "effective",
    "unit",
    "expr",
    "inputs",
  ] as const)
    assert.deepEqual(captured[key], seed[key], key);
  for (const key of ["citation", "snippetHash"] as const)
    assert.equal(captured.source[key], seed.source[key], key);

  const env = await apiEnv();
  const {
    caseId,
    reviewer,
    sup,
    dir,
    rev,
    author,
    authorPrincipal,
    authorId,
    okay,
    release,
  } = await clearedSnapPaymentCase(env);
  const frozen = async () =>
    (
      await env.db.query<{
        round: number;
        input_hash: string;
        rule_set_hash: string;
        allotment_cents: number;
        error_amount_cents: number;
        rule_trace: string;
      }>("SELECT * FROM case_results WHERE case_id=$1 ORDER BY round", [caseId])
    ).rows;
  const initial = await frozen();
  assert.equal(initial.length, 1);
  assert.equal(initial[0].round, 1);
  assert.equal(Number(initial[0].allotment_cents), authorizedCents);
  assert.equal(Number(initial[0].error_amount_cents), 10_000);
  assert.match(initial[0].input_hash, /^[0-9a-f]{64}$/);
  assert.match(initial[0].rule_set_hash, /^[0-9a-f]{64}$/);
  const trace = JSON.parse(initial[0].rule_trace) as {
    id: string;
    value: unknown;
    citation: string;
    effectiveFrom: string;
  }[];
  const amount = trace.find((r) => r.id === seed.id);
  assert.equal(amount?.value, 10_000);
  assert.equal(amount?.citation, seed.source.citation);
  assert.equal(amount?.effectiveFrom, seed.effective.from);
  assert.equal(
    trace.find((r) => r.id === "qc.chosen_allot")?.value,
    expectedCents,
  );

  assert.equal(
    (
      await env.call(author, "POST", "/api/corrective-actions", {
        title: "Not released yet",
        reviewNo,
        trackSnapPayment: true,
      })
    ).status,
    409,
  );
  const official = await release();
  const sample = () =>
    Promise.all(
      [
        "SELECT * FROM cases ORDER BY id",
        "SELECT * FROM sample_frames ORDER BY agency_id, sample_month, case_type",
        "SELECT * FROM sample_plans ORDER BY agency_id, fiscal_year, case_type",
        "SELECT * FROM sample_list ORDER BY agency_id, review_no",
      ].map(async (sql) => (await env.db.query(sql)).rows),
    );
  const officialSample = await sample();
  assert.deepEqual(
    officialSample.slice(1).map((rows) => rows.length),
    [1, 1, 1],
  );

  const notice = await okay<Id>(sup, "POST", "/api/notices", {
    caseId: reviewNo,
    kind: "adverse_action",
    noticeDate: agencyDay(-30),
    effectiveDate: agencyDay(-18),
    priorBenefitCents: 29850,
  });
  const hearing = await okay<
    Id & { aidPending: string; frozenBenefitCents: number }
  >(sup, "POST", "/api/hearings", {
    anchorId: notice.id,
    requestedOn: agencyDay(-26),
  });
  assert.equal(hearing.aidPending, "active");
  assert.equal(Number(hearing.frozenBenefitCents), 29850);
  const hearingPath = `/api/hearings/${hearing.id}`;
  await okay(sup, "POST", `${hearingPath}/schedule`, {
    date: agencyDay(-10),
    officer: "Test hearing officer",
  });
  await okay(sup, "POST", `${hearingPath}/held`, {
    recordRef: "FIX-HEARING-9990",
  });
  await okay(sup, "POST", `${hearingPath}/decision`, {
    outcome: "reversed",
    findings: "The agency authorized and issued $198 for the sampled month.",
    conclusions: "The independent QC review found $298 for that month.",
    order: "Restore the $100 underpayment for the sampled month.",
  });
  assert.equal(
    (
      await env.call(sup, "POST", `${hearingPath}/decision/approve`, {
        decidedOn: agencyDay(-7),
      })
    ).status,
    403,
  );
  const approval = await okay<{ complianceDue: string }>(
    dir,
    "POST",
    `${hearingPath}/decision/approve`,
    {
      decidedOn: agencyDay(-7),
    },
  );
  assert.equal(approval.complianceDue, agencyDay(3));

  const dispute = await okay<Id>(sup, "POST", `/api/cases/${caseId}/disputes`, {
    letterReceived: agencyDay(),
    // Historical state disposition reported with the fixture Regional letter,
    // not today's timestamp for entering the historical review into the fixture.
    disposedOn: "2025-12-01",
    finding:
      "Region asks for proof of the original issuance and agrees with the cited variance once supplied.",
  });
  const disputePath = `/api/disputes/${dispute.id}`;
  const openDispute = await okay<{ caseId: string; canStillRequest: boolean }>(
    dir,
    "GET",
    disputePath,
  );
  assert.equal(openDispute.caseId, caseId);
  assert.equal(openDispute.canStillRequest, true);
  await okay(dir, "POST", `${disputePath}/close`, {
    reason:
      "Regional finding resolved informally after comparing the QC result and fixture ledger.",
  });
  assert.equal(
    (await okay<{ status: string }>(dir, "GET", disputePath)).status,
    "Closed",
  );

  const plan = await okay<Id>(author, "POST", "/api/corrective-actions", {
    title: "Verify SNAP underpayment correction",
    reviewNo,
    office: reviewer.office,
    due: agencyDay(3),
    owner: "Test correction owner",
    trackSnapPayment: true,
  });
  const move = `/api/corrective-actions/${plan.id}/move`;
  const anotherAgency = new CorrectiveActionService(
    env.db,
    { ...env.cfg, agencyId: "fixture-other-agency" },
    env.audit,
  );
  const operator = authorPrincipal;
  assert.deepEqual(await anotherAgency.list(operator), []);
  await assert.rejects(
    anotherAgency.create(operator, {
      title: "Payment correction in another agency",
      reviewNo,
      trackSnapPayment: true,
    }),
    { code: "bad_review" },
  );
  await assert.rejects(anotherAgency.move(operator, plan.id, "submitted"), {
    code: "not_found",
  });
  const listedPlan = async () => {
    const result = (
      await okay<Plan[]>(author, "GET", "/api/corrective-actions")
    ).find((row) => row.id === plan.id);
    assert.ok(result);
    return result;
  };
  const linked = await listedPlan();
  assert.equal(linked.caseId, caseId);
  assert.equal(linked.reviewNo, reviewNo);
  assert.deepEqual(linked.paymentReview, {
    kind: "underpayment",
    round: 1,
    sampleMonth,
    authorizedCents,
    expectedCents,
    citation: seed.source.citation,
  });
  await okay(author, "POST", move, { to: "submitted" });
  assert.equal(
    (await env.call(author, "POST", move, { to: "approved" })).status,
    403,
  );
  await okay(dir, "POST", move, { to: "approved" });
  await okay(author, "POST", move, { to: "in_progress" });

  const paymentEvidence = {
    originalIssuedCents: authorizedCents,
    supplementalIssuedCents: 10_000,
    reference: "FIX-ISSUANCE-9990",
  };
  for (const body of [
    { to: "closed" },
    {
      to: "closed",
      paymentEvidence: { ...paymentEvidence, originalIssuedCents: 18_800 },
    },
    {
      to: "closed",
      paymentEvidence: { ...paymentEvidence, supplementalIssuedCents: 9_999 },
    },
  ])
    assert.equal((await env.call(author, "POST", move, body)).status, 409);
  assert.equal(
    (await env.call(rev, "POST", move, { to: "closed", paymentEvidence }))
      .status,
    403,
  );
  assert.equal((await listedPlan()).status, "in_progress");
  assert.equal((await listedPlan()).paymentEvidence, null);
  await okay(author, "POST", move, { to: "closed", paymentEvidence });
  const resolved = await listedPlan();
  assert.equal(resolved.status, "closed");
  assert.deepEqual(resolved.paymentEvidence, paymentEvidence);
  const history = await okay<{ to: string; by: string; at: string }[]>(
    author,
    "GET",
    `/api/corrective-actions/${plan.id}/history`,
  );
  assert.deepEqual(
    history.map((event) => event.to),
    ["draft", "submitted", "approved", "in_progress", "closed"],
  );
  assert.equal(history.at(-1)?.by, authorId);
  assert.ok(history.at(-1)?.at);

  const listedHearing = async () => {
    const result = (await okay<Hearing[]>(dir, "GET", "/api/hearings")).find(
      (row) => row.id === hearing.id,
    );
    assert.ok(result);
    return result;
  };
  const pending = await listedHearing();
  assert.equal(pending.caseId, caseId);
  assert.equal(pending.noticeKind, "adverse_action");
  assert.equal(
    pending.compliedOn,
    null,
    "closing the plan does not mark the hearing order carried out",
  );
  await okay(dir, "POST", `${hearingPath}/compliance`, { on: agencyDay() });
  const complied = await listedHearing();
  assert.equal(complied.compliedOn?.slice(0, 10), agencyDay());
  assert.equal(complied.complianceOverdue, false);
  assert.deepEqual(await frozen(), initial);
  assert.deepEqual(await sample(), officialSample);
  assert.deepEqual(
    await okay(dir, "GET", `/api/transmittals/${official.id}`),
    official,
  );
});
