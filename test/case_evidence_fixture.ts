// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Isolated SNAP case, pay image, and real policy and case-worker sessions for evidence review tests.
 * @module case_evidence_fixture
 * @remarks
 * Data handled: fabricated case records, pay documents, and isolated rule proposals.
 * Access: test helper only.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { apiEnv } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import type { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import type { CaseEvidenceService } from "../server/domain/documents/evidence_review.js";
import type { CaseService } from "../server/domain/cases.js";
import type { RuleRecord } from "../server/rules/types.js";
import type { DocumentService } from "../server/domain/documents/service.js";

export type EvidenceEnv = Awaited<ReturnType<typeof apiEnv>>;
export type CaseReply = Awaited<ReturnType<CaseService["get"]>>;
export type EvidenceSheet = Awaited<
  ReturnType<CaseEvidenceService["reviewSheet"]>
>;
export type ExtractReply = Awaited<ReturnType<CaseEvidenceService["extract"]>>;
export type UploadReply = Awaited<ReturnType<DocumentService["upload"]>>;
export type DecisionReply = Awaited<ReturnType<CaseEvidenceService["decide"]>>;
export type ApplyReply = Awaited<ReturnType<CaseService["applyWageEvidence"]>>;
export type EvidenceScenario = Awaited<
  ReturnType<typeof createCaseEligibilityScenario>
>;
export const errorCode = (r: Awaited<ReturnType<EvidenceEnv["call"]>>) =>
  (r.json as { error: string }).error;
const record = (
  JSON.parse(
    readFileSync(
      new URL(
        "../settings/policy/proposals/snap-qc-wage-evidence.json",
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { rules: RuleRecord[] }
).rules[0];

export async function caseEvidenceFixture(
  e: EvidenceEnv,
  scenario: EvidenceScenario,
  index = 1,
  month = "2026-10",
) {
  const reviewerKey = index === 2 ? "reviewerTwo" : "reviewerOne";
  const reviewerId = scenario.ids[reviewerKey];
  const reviewer = await e.signin(
    scenario.emails[reviewerKey],
    scenario.password,
  );
  const supervisor = await e.signin(
    scenario.emails.supervisor,
    scenario.password,
  );
  const adapter = await e.auth.principalOf(scenario.adapterId);
  const superPrincipal = await e.auth.principalOf(
    scenario.ids.supervisor,
    2,
    new Date(),
  );
  const ew = {
    hh: 2,
    ed: false,
    cat: false,
    earned: 84_000,
    unearned: 0,
    medical: 0,
    depcare: 0,
    child: 0,
    rent: 30_000,
    util: 0,
    homeless: false,
  };
  const caseId = await e.svc.intake(adapter, {
    reviewNo: `27010${index}`,
    caseNumber: `EVID-000${index}`,
    type: "Active",
    sampleMonth: month,
    office: "Riverside County",
    face: {
      head: `Evidence fixture household ${index}`,
      program: "SNAP",
      hh: 2,
      participation: "Participating",
    },
    ew,
    authorized: { cents: 30000 },
  });
  await e.svc.assign(superPrincipal, caseId, reviewerId);
  const path = `/api/cases/${caseId}/evidence-review`;
  const okay = async <T = unknown>(
    ...args: Parameters<EvidenceEnv["call"]>
  ): Promise<T> => {
    const r = await e.call(...args);
    assert.equal(
      r.status,
      200,
      `${args[1]} ${args[2]}: ${JSON.stringify(r.json)}`,
    );
    return r.json as T;
  };
  return { caseId, path, okay, reviewer, supervisor, reviewerId };
}

export async function proposeWageRule(
  e: EvidenceEnv,
  scenario: EvidenceScenario,
) {
  // The wage rule is federal, so only the software owner may propose and approve it.
  e.cfg.softwareOwnership.soloApproval = true;
  const account = await createTestActor(e, {
    name: "Test software owner",
    roles: ["policy_staff"],
  });
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, account.email);
  const owner = await account.signIn();
  const proposal = await e.call(owner, "POST", "/api/rule-changes", {
    record,
    reason:
      "Compare the October 2026 handbook evidence standard in an isolated case.",
  });
  assert.equal(proposal.status, 200, JSON.stringify(proposal.json));
  const { id } = proposal.json as { id: string };
  return async () => {
    const approved = await e.call(
      owner,
      "POST",
      `/api/rule-changes/${id}/decide`,
      { approve: true, note: "Approved for this isolated test case only." },
    );
    assert.equal(approved.status, 200, JSON.stringify(approved.json));
    assert.equal((approved.json as { status: string }).status, "approved");
  };
}

const PAY_IMAGE_FIXTURES = new Map<string, string>([
  [
    JSON.stringify(["Gross Pay: $240.00", "Pay Date: 10/16/2026"]),
    "wage-240-1016.png",
  ],
  [
    JSON.stringify(["Gross Pay: $238.00", "Pay Date: 10/02/2026"]),
    "wage-238-1002.png",
  ],
  [
    JSON.stringify([
      "Gross Pay: $240.00",
      "Pay Date: 10/16/2026",
      "Gross Pay: $250.00",
    ]),
    "wage-240-ambiguous.png",
  ],
  [
    JSON.stringify(["Gross Pay: $258.00", "Pay Date: 10/02/2026"]),
    "wage-258-1002.png",
  ],
  [
    JSON.stringify(["Gross Pay: $238.00", "Pay Date: 10/03/2026"]),
    "wage-238-1003.png",
  ],
  [
    JSON.stringify(["Gross Pay: $258.00", "Pay Date: 10/03/2026"]),
    "wage-258-1003.png",
  ],
]);

export function payImage(
  lines = ["Gross Pay: $240.00", "Pay Date: 10/16/2026"],
) {
  const fixture = PAY_IMAGE_FIXTURES.get(JSON.stringify(lines));
  assert.ok(fixture, "Test wage image has no checked-in PNG fixture.");
  return readFileSync(new URL(`./fixtures/${fixture}`, import.meta.url));
}
