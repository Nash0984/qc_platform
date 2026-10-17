// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Takes a case through the review stages in tests: to Determination with every gate met, and on to second-party review.
 * @module caseWorkFixture
 * @remarks
 * Data handled: synthetic test data only.
 * Access: none - test helper.
 */
import type { CaseService } from "../src/domain/cases.js";
import type { Principal } from "../src/policy/permissions.js";

/** Takes a case from Open to the Determination stage with every gate on it met (tasks done, open suggestions decided, comparison reviewed, findings entered when over tolerance), ready to leave Determination. */
export async function workCaseToDetermination(
  svc: CaseService,
  rev: Principal,
  caseId: string,
) {
  let g = await svc.get(rev, caseId);
  // stage 0 -> 1
  await svc.advance(rev, caseId, g.summary.version);
  g = await svc.get(rev, caseId);
  await svc.update(
    rev,
    caseId,
    { tasks: g.data.tasks.map((t: any) => ({ ...t, st: "Done" as const })) },
    g.summary.version,
  );
  // decide open model suggestions
  for (const t of g.hitl.filter((x: any) => x.status === "open"))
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
  const patch: any = { compReviewed: true };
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

/** Takes a case from Open through field work to the point a second party can clear it: tasks done, open suggestions decided, findings entered when over tolerance, narratives written. Returns the case as the reviewer reads it. */
export async function workCase(
  svc: CaseService,
  rev: Principal,
  caseId: string,
  submit = true,
) {
  await workCaseToDetermination(svc, rev, caseId);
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
      docs: g.data.docs.map((d: any) => ({ ...d, st: "Filed" as const })),
    },
    g.summary.version,
  );
  g = await svc.get(rev, caseId);
  if (submit) await svc.advance(rev, caseId, g.summary.version);
  return await svc.get(rev, caseId);
}
