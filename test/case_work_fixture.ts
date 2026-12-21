// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Takes a case through the review stages in tests: to Determination with every gate met (each QC figure confirmed, an active case is coded complete unless the test names another FNS-380-1 item 7 disposition), and on to supervisory review.
 * @module case_work_fixture
 * @remarks
 * Data handled: synthetic test data only.
 * Access: none - test helper.
 */
import type { CaseService } from "../server/domain/cases.js";
import type { Principal } from "../server/policy/permissions.js";
import { DISP_COMPLETE } from "../server/domain/codes.js";

/** Takes a case from Open to the Determination stage with every gate on it met (tasks done, open suggestions decided, comparison reviewed, findings entered when over tolerance, an active case's disposition recorded), ready to leave Determination. `disposition` null records none. */
export async function workCaseToDetermination(
  svc: CaseService,
  rev: Principal,
  caseId: string,
  disposition: string | null = DISP_COMPLETE,
) {
  let g = await svc.get(rev, caseId);
  // stage 0 -> 1
  await svc.advance(rev, caseId, g.summary.version);
  g = await svc.get(rev, caseId);
  await svc.update(
    rev,
    caseId,
    { tasks: g.data.tasks.map((t) => ({ ...t, st: "Done" as const })) },
    g.summary.version,
  );
  // decide open model suggestions
  for (const t of g.hitl.filter((x) => x.status === "open"))
    await svc.decideSuggestion(
      rev,
      t.id,
      false,
      "Reviewed; not needed for this case",
    );
  g = await svc.get(rev, caseId);
  await svc.advance(rev, caseId, g.summary.version);
  g = await svc.get(rev, caseId);
  let V = g.variance!;
  // Comparison II (Handbook 310 s.621.4): here the verified budget-month circumstances are the same as the sample month's.
  if (V.comparisonII === "required") {
    await svc.update(rev, caseId, { cmp2: g.data.sq }, g.summary.version);
    g = await svc.get(rev, caseId);
    V = g.variance!;
  }
  // The reviewer confirms each QC figure copied from the agency figure before accepting the computation.
  const patch: Record<string, unknown> = { sqCopied: [], compReviewed: true };
  if (disposition !== null && g.summary.type === "Active")
    patch.disposition = disposition;
  if (V.over)
    patch.findings = [
      {
        elem: 311,
        nature: 38,
        cause: 1,
        finding: V.item8,
        amount: V.amt,
        discovery: 4,
        verified: 4,
        occurrence: 2,
      },
    ];
  await svc.update(rev, caseId, patch, g.summary.version);
}

/** Takes a case from Open through field investigation to the point a supervisor can clear it: tasks done, open suggestions decided, findings entered when over tolerance, narratives written. Returns the case as the reviewer reads it. */
export async function workCase(
  svc: CaseService,
  rev: Principal,
  caseId: string,
  submit = true,
  disposition: string | null = DISP_COMPLETE,
) {
  await workCaseToDetermination(svc, rev, caseId, disposition);
  let g = await svc.get(rev, caseId);
  await svc.advance(rev, caseId, g.summary.version);
  g = await svc.get(rev, caseId);
  const words =
    "The reviewer completed the independent review of the household record and verified each element against collateral sources before coding the result of the review, and recorded each variance with its cause.";
  await svc.update(
    rev,
    caseId,
    {
      narrE: words,
      narrF: words,
      // Filed needs a document on the case; these tests add none, so each item is marked Requested.
      docs: g.data.docs.map((d) => ({ ...d, st: "Requested" as const })),
    },
    g.summary.version,
  );
  g = await svc.get(rev, caseId);
  if (submit) await svc.advance(rev, caseId, g.summary.version);
  return await svc.get(rev, caseId);
}
