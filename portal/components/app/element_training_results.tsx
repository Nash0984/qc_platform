// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows candidate evidence and explicit no-results for every QC element.
 * @module components/app/element_training_results
 * @remarks Data handled: aggregate counts and model references only.
 * Access: shown to authorized model trainers; settings routes enforce decisions.
 */
import type { ElementTrainingResult } from "@/lib/predictive_contracts";
import { Button } from "@/components/ui/button";

export interface CandidateReview {
  id: string;
  candidateFile: string;
  evidenceId: string;
  elementCode?: string;
}

export function ElementTrainingResults({
  id,
  results,
  onReview,
}: {
  id: string;
  results: ElementTrainingResult[];
  onReview: (candidate: CandidateReview) => void;
}) {
  return (
    <details className="mt-3 rounded border p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        Element outcomes ({results.length})
      </summary>
      <p className="text-sm">
        Each target is that element’s counted QC error, not any error. Counts in
        training and validation are positive labels. Element dollars are not
        attributed from whole-case amounts.
      </p>
      <ul className="divide-y">
        {results.map((r) => (
          <li key={r.code} className="py-3 space-y-2 text-sm">
            <h3 className="font-semibold">
              {r.code} · {r.name}
            </h3>
            <p>
              {r.status === "no_result"
                ? "No candidate"
                : r.status === "evidence_failed"
                  ? "Candidate verification failed; not active"
                  : "Candidate; not active"}
              : {r.reason}
            </p>
            <p>
              Training errors: {r.nTrain}. Validation errors: {r.nValidation}.
              Untouched evaluation: {r.nEvaluationErrors} errors /{" "}
              {r.nEvaluation} reviews.
            </p>
            <p>
              Reviews excluded from element labels because their error element
              was not established: {r.nUnknownLabels}.
            </p>
            {r.evaluation && (
              <p>
                Evaluation: {r.evaluation.confusion.truePositive} true flags,{" "}
                {r.evaluation.confusion.falsePositive} false flags,{" "}
                {r.evaluation.confusion.falseNegative} missed errors,{" "}
                {r.evaluation.nUnavailable} unscorable reviews.
              </p>
            )}
            {r.candidateSha256 && (
              <p className="break-all font-mono text-xs">
                SHA-256: {r.candidateSha256}
              </p>
            )}
            {r.candidateFile && r.evidenceId && (
              <Button
                variant="outline"
                onClick={() =>
                  onReview({
                    id: `${id}:${r.code}`,
                    candidateFile: r.candidateFile!,
                    evidenceId: r.evidenceId!,
                    elementCode: r.code,
                  })
                }
              >
                Review element {r.code} in settings
              </Button>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}
