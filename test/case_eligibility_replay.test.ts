// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises saved SNAP eligibility advice, case-scoped replay, and the separate human QC decision through the signed-in routes.
 * @module case_eligibility_replay.test
 * @remarks
 * Data handled: fabricated household facts in a disposable test database.
 * Access: signed-in fixture users, including the supervisor's real step-up flow.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { apiEnv } from "./support.js";
import { workCase } from "./case_work_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import {
  expectedAllotment,
  installEligibilityExample,
} from "./case_eligibility_fixture.js";
import type { CaseService } from "../server/domain/cases.js";
import type { ChatAnswer } from "../server/domain/policy_chat/service.js";
import {
  eligibilityDigest,
  replayEligibility,
} from "../server/domain/case_eligibility.js";

type EligibilityRecords = Awaited<
  ReturnType<CaseService["eligibilityRecords"]>
>;
type Replay = Awaited<ReturnType<CaseService["eligibilityReplay"]>>;

const question = {
  question: "Calculate SNAP eligibility for this case",
  intent: "eligibility_advisory",
};

test("verified SNAP inputs replay from the archived rules and link only to an authorized human QC clearance", async () => {
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e);
  const [owner, outsider, sup] = await Promise.all(
    [
      scenario.emails.reviewerOne,
      scenario.emails.reviewerTwo,
      scenario.emails.supervisor,
    ].map((email) => e.signin(email, scenario.password)),
  );
  const actor = await e.auth.principalOf(
    scenario.ids.reviewerOne,
    2,
    new Date(),
  );
  const id = scenario.caseIds[0];
  const otherId = scenario.caseIds[1];
  const missingId = scenario.caseIds[2];
  const url = `/api/cases/${id}`;
  const inputs = await installEligibilityExample(e.db, [
    { id },
    { id: otherId },
    { id: missingId, missingResidency: true },
  ]);
  const ok = <T = unknown>(r: { status: number; json: unknown }) => {
    assert.equal(r.status, 200, JSON.stringify(r.json));
    return r.json as T;
  };
  const ask = (caseId = id) =>
    e.call(owner, "POST", "/api/policy-chat/ask", { ...question, caseId });
  const answer = async (caseId = id) => ok<ChatAnswer>(await ask(caseId));
  const readRow = async () =>
    (
      await e.db.query(
        "SELECT version, stage, disposition, data FROM cases WHERE id=$1",
        [id],
      )
    ).rows[0];
  const before = await readRow();
  const list = () => e.call(owner, "GET", `${url}/eligibility-replay`);
  const version = ok<EligibilityRecords>(await list()).version;
  const verify = {
    version,
    evidenceReference: "Reviewed the October budget and household evidence.",
  };
  assert.equal(
    (await e.call(outsider, "POST", `${url}/eligibility-verification`, verify))
      .status,
    403,
  );
  assert.equal(
    (await e.call(sup, "POST", `${url}/eligibility-verification`, verify))
      .status,
    403,
  );
  assert.equal(
    (
      await e.call(owner, "POST", `${url}/eligibility-verification`, {
        ...verify,
        version: version - 1,
      })
    ).status,
    409,
  );
  const unverified = await answer();
  assert.match(unverified.computed[0].value, /must verify/);
  assert.equal(
    (await e.call(owner, "GET", `${url}/eligibility-replay/${unverified.id}`))
      .status,
    404,
  );
  ok(await e.call(owner, "POST", `${url}/eligibility-verification`, verify));
  const missingUrl = `/api/cases/${missingId}`;
  const missingVersion = ok<EligibilityRecords>(
    await e.call(owner, "GET", `${missingUrl}/eligibility-replay`),
  ).version;
  ok(
    await e.call(owner, "POST", `${missingUrl}/eligibility-verification`, {
      ...verify,
      version: missingVersion,
    }),
  );
  const missing = await answer(missingId);
  assert.equal(missing.computed[0].label, "No eligibility result");
  assert.match(missing.computed[0].value, /hh\.lives_in_state/);
  assert.deepEqual(missing.passages, []);

  const saved = await answer();
  assert.equal(saved.provider, "rules-engine");
  assert.equal(saved.answer, null);
  assert.equal(saved.rulesInForceOn, "2026-10-01");
  assert.equal(
    saved.computed.find((f: { id: string }) =>
      f.id.endsWith(":eligibility-allotment"),
    )?.value,
    "$157",
  );
  assert.equal(
    saved.computed.find((f: { id: string }) =>
      f.id.endsWith(":eligibility-resources"),
    )?.value,
    "$200",
  );
  assert.ok(saved.passages.some((p) => p.citation.includes("273.")));
  const endpoint = `${url}/eligibility-replay/${saved.id}`;
  const fetchReplay = async (jar = sup) =>
    ok<Replay>(await e.call(jar, "GET", endpoint));
  const replay = await fetchReplay();
  assert.equal(replay.matched, true, JSON.stringify(replay.problem));
  assert.deepEqual(replay.advice.calculation.inputs, inputs);
  const archived = (
    await e.db.query<{
      eligibility_advice: string | Record<string, unknown> | null;
      audit_head: string;
    }>(
      "SELECT eligibility_advice, audit_head FROM policy_chat_exchanges WHERE id=$1",
      [saved.id],
    )
  ).rows[0];
  assert.ok(archived?.eligibility_advice);
  assert.deepEqual(
    typeof archived.eligibility_advice === "string"
      ? JSON.parse(archived.eligibility_advice)
      : archived.eligibility_advice,
    replay.advice,
    "the immutable exchange stores the calculation needed for replay",
  );
  const auditEntry = (
    await e.db.query<{ hash: string; prev_hash: string; detail: string }>(
      `SELECT hash, prev_hash, detail FROM audit_log
       WHERE agency_id=$1 AND action='policy_chat.ask'
       AND detail::jsonb->>'exchangeId'=$2`,
      [e.cfg.agencyId, saved.id],
    )
  ).rows[0];
  assert.equal(archived.audit_head, auditEntry.prev_hash);
  assert.equal(saved.auditHead, auditEntry.hash);
  const auditDetail = JSON.parse(auditEntry.detail) as Record<string, unknown>;
  assert.equal(
    auditDetail.eligibilityCalculationHash,
    replay.advice.calculationHash,
  );
  assert.equal(auditDetail.caseVersion, replay.advice.caseVersion);
  assert.equal(auditDetail.verificationId, replay.advice.verification.id);
  assert.equal((await e.audit.verify()).ok, true);
  assert.equal(replay.advice.verification.verifiedBy, scenario.ids.reviewerOne);
  assert.notEqual(replay.advice.calculation.kind, "program_rules");
  if (replay.advice.calculation.kind === "program_rules")
    throw new Error("This scenario must replay the SNAP worksheet.");
  assert.equal(replay.advice.calculation.result.L[32], 30_600);
  assert.equal(replay.advice.calculation.result.L[34], expectedAllotment);
  assert.deepEqual(replay.advice.calculation.result.sourceAxioms, []);
  const legacyAdvice = structuredClone(replay.advice);
  if (legacyAdvice.calculation.kind === "program_rules")
    throw new Error("The legacy archive fixture must be a SNAP worksheet.");
  delete legacyAdvice.calculation.result.sourceAxioms;
  legacyAdvice.calculationHash = eligibilityDigest(legacyAdvice.calculation);
  const legacyBytes = JSON.stringify(legacyAdvice);
  assert.equal(
    await replayEligibility(legacyAdvice, 2_000),
    true,
    "a pre-source-check format-1 archive replays with its original result shape",
  );
  assert.equal(
    JSON.stringify(legacyAdvice),
    legacyBytes,
    "replay does not rewrite the historical archive or its hash",
  );
  legacyAdvice.calculation.result.L[34]++;
  await assert.rejects(
    () => replayEligibility(legacyAdvice, 2_000),
    { code: "eligibility_replay_invalid" },
    "legacy replay still rejects an altered archive with the original hash",
  );
  legacyAdvice.calculationHash = eligibilityDigest(legacyAdvice.calculation);
  assert.equal(
    await replayEligibility(legacyAdvice, 2_000),
    false,
    "a recomputed hash cannot disguise a result that differs from execution",
  );
  assert.ok(
    replay.advice.calculation.evaluations.some((r: { targets: string[] }) =>
      r.targets.includes("snap.proration.allotment"),
    ),
  );
  assert.ok(
    replay.advice.calculation.rules.every(
      (r: { source: { citation: string } }) => r.source.citation,
    ),
  );
  assert.deepEqual(replay.decisions, []);
  assert.equal((await e.call(outsider, "GET", endpoint)).status, 403);
  assert.equal(
    (
      await e.call(
        sup,
        "GET",
        `/api/cases/${otherId}/eligibility-replay/${saved.id}`,
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await e.call(outsider, "POST", "/api/policy-chat/ask", {
        ...question,
        caseId: id,
      })
    ).status,
    403,
  );
  assert.equal(
    (
      await e.call(owner, "POST", "/api/policy-chat/ask", {
        ...question,
        threadId: saved.threadId,
        caseId: otherId,
      })
    ).status,
    409,
  );
  assert.equal(
    (
      await e.call(owner, "POST", "/api/policy-chat/ask", {
        ...question,
        caseId: id,
        decision: "cleared",
      })
    ).status,
    400,
  );
  ok(
    await e.call(
      owner,
      "POST",
      `/api/policy-chat/exchanges/${saved.id}/decision`,
      { decision: "used" },
    ),
  );
  assert.deepEqual(
    await readRow(),
    before,
    "confirmation, chat, replay and feedback never change the case",
  );

  const pending = ok<{ id: string }>(
    await e.call(owner, "POST", "/api/chat-facts", {
      caseId: id,
      exchangeId: saved.id,
      kind: "household",
      factKey: "hh.lives_in_state",
      value: false,
      statement: "Residency still needs to be checked.",
    }),
  );
  assert.ok(pending.id);
  assert.equal(
    (
      await e.call(outsider, "POST", `/api/chat-facts/${pending.id}/decide`, {
        accept: false,
      })
    ).status,
    403,
  );
  assert.equal(
    (await answer()).computed[0].value,
    "Meets the evaluated requirements",
  );
  ok(
    await e.call(owner, "POST", `/api/chat-facts/${pending.id}/decide`, {
      accept: false,
    }),
  );
  const otherUrl = `/api/cases/${otherId}`;
  const otherVersion = ok<EligibilityRecords>(
    await e.call(outsider, "GET", `${otherUrl}/eligibility-replay`),
  ).version;
  ok(
    await e.call(outsider, "POST", `${otherUrl}/eligibility-verification`, {
      ...verify,
      version: otherVersion,
    }),
  );
  const changedFact = ok<{ id: string }>(
    await e.call(outsider, "POST", "/api/chat-facts", {
      caseId: otherId,
      kind: "household",
      factKey: "hh.lives_in_state",
      value: false,
      statement: "The reviewer checked the current residency record.",
    }),
  );
  ok(
    await e.call(outsider, "POST", `/api/chat-facts/${changedFact.id}/decide`, {
      accept: true,
    }),
  );
  const changed = ok<ChatAnswer>(
    await e.call(outsider, "POST", "/api/policy-chat/ask", {
      ...question,
      caseId: otherId,
    }),
  );
  assert.match(
    changed.computed[0].value,
    /must verify/,
    "a confirmed edit requires its own verification",
  );

  // Remove the current policy in this isolated database; the archived edition must still replay.
  const changeRule = async (status: "retired" | "active") => {
    await e.db.query(
      `UPDATE rule_records SET status=$1, record=jsonb_set(record,'{status}',to_jsonb($1::text))
      WHERE id='snap.param.tfp' AND jurisdiction='US' AND effective_from='2026-10-01'`,
      [status],
    );
    await e.svc.qc.reload(e.db);
  };
  const worked = await workCase(e.svc, actor, id);
  const decision = {
    decision: "cleared",
    eligibilityExchangeId: saved.id,
    eligibilityReviewedVersion: worked.summary.version,
  };
  assert.equal(
    (await e.call(owner, "POST", `${url}/clearance`, decision)).status,
    403,
  );
  assert.equal(
    (
      await e.call(sup, "POST", `${url}/clearance`, {
        ...decision,
        eligibilityReviewedVersion: worked.summary.version - 1,
      })
    ).status,
    409,
  );
  await changeRule("retired");
  const policyMissing = await answer();
  assert.equal(policyMissing.computed[0].label, "No eligibility result");
  assert.match(
    policyMissing.computed[0].value,
    /No rule "snap.param.tfp" is in force/,
  );
  assert.equal((await fetchReplay(owner)).matched, true);
  const stale = await e.call(sup, "POST", `${url}/clearance`, decision);
  assert.equal(stale.status, 409);
  assert.equal(
    (stale.json as { error: string }).error,
    "eligibility_advice_stale",
  );
  assert.deepEqual((await fetchReplay()).decisions, []);
  await changeRule("active");
  await e.db.query(
    "UPDATE sessions SET mfa_at = now() - interval '1 hour' WHERE user_id=$1",
    [scenario.ids.supervisor],
  );
  assert.equal(
    (await e.call(sup, "POST", `${url}/clearance`, decision)).status,
    401,
  );
  assert.equal(await e.stepUp(scenario.emails.supervisor, sup), 200);
  ok(await e.call(sup, "POST", `${url}/clearance`, decision));
  const afterDecision = await fetchReplay();
  assert.equal(afterDecision.matched, true);
  assert.equal(afterDecision.decisions[0].decision, "cleared");
  assert.equal(afterDecision.decisions[0].decidedBy, scenario.ids.supervisor);
  assert.equal(
    afterDecision.decisions[0].reviewedCaseVersion,
    worked.summary.version,
  );
  assert.equal(
    afterDecision.advice.calculationHash,
    replay.advice.calculationHash,
  );
  assert.equal(
    (await e.db.query("SELECT 1 FROM case_results WHERE case_id=$1", [id])).rows
      .length,
    1,
  );
  const original = ok<EligibilityRecords>(await list()).records.find(
    (r) => r.id === saved.id,
  );
  assert.ok(original);
  await e.db.query("UPDATE cases SET transmitted_at=now() WHERE id=$1", [id]);
  await e.db.query(
    "UPDATE policy_chat_exchanges SET keep_until=DATE '2020-01-01' WHERE id=$1",
    [saved.id],
  );
  const director = await e.signin(scenario.emails.director, scenario.password);
  ok(await e.call(director, "POST", "/api/policy-chat/records/delete-expired"));
  assert.equal(
    (
      await e.db.query("SELECT id FROM policy_chat_exchanges WHERE id=$1", [
        saved.id,
      ])
    ).rows.length,
    0,
  );
  assert.deepEqual(await fetchReplay(), afterDecision);
  assert.deepEqual(
    ok<EligibilityRecords>(await list()).records.find((r) => r.id === saved.id),
    original,
  );
});
