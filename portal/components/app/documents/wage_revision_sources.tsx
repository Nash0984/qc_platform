// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Separates reusable wage evidence from prior sources that need attention.
 * @module components/app/documents/wage_revision_sources
 * @remarks
 * Data handled: Employer names, pay dates, gross pay and monthly income amounts from reviewed wage evidence. It shows them on screen only, sends nothing, and stores nothing. The server controls who can open the case evidence.
 * Access: none checked in this file. The parent page and the server decide who can see case evidence.
 */
import { money } from "@/lib/api";
import { Button } from "@/components/ui/button";
import type {
  EvidenceReview,
  EvidenceRevisionSource,
  EvidenceSource,
} from "../../../../contracts/case_evidence";

export function wageSourceLabel(source: EvidenceSource) {
  return source.kind === "document"
    ? `${source.title} · Version ${source.version}${source.page ? ` · Page ${source.page}` : ""}`
    : `${source.employerName ?? "Employer"} · ${source.reference} · ${source.observedOn}`;
}

export function WageRevisionSources({
  latest,
  statuses,
  carried,
  pendingContacts,
  reviewing,
  carry,
  omit,
  correct,
}: {
  latest: EvidenceReview;
  statuses: EvidenceRevisionSource[];
  carried: number[];
  pendingContacts: number[];
  reviewing: number[];
  carry: (sourceIndex: number) => void;
  omit: (sourceIndex: number) => void;
  correct: (sourceIndex: number) => void;
}) {
  const remaining = statuses.flatMap((_, i) =>
    carried.includes(i) ? [] : [i],
  );
  return (
    <>
      <section aria-label="Carried-forward evidence" className="space-y-2">
        <h4 className="font-medium">Carried-forward evidence</h4>
        {!carried.length && (
          <p className="text-sm">No sources carried forward.</p>
        )}
        <ul className="space-y-2">
          {carried.map((i) => {
            const source = latest.sources[i];
            const observation = source.observation;
            return (
              <li
                key={i}
                className="space-y-1 break-words rounded border p-3 text-sm"
              >
                <p>{wageSourceLabel(source)}</p>
                {observation?.unit === "cents/payment" && (
                  <p>
                    Reviewed payment: {money(observation.grossPayCents)} on{" "}
                    {observation.paidOn}.
                  </p>
                )}
                {observation?.unit === "cents/month" && (
                  <p>
                    Reviewed source amount: {money(observation.amountCents)}{" "}
                    from {observation.periodStart} to {observation.periodEnd}.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => omit(i)}
                  >
                    Leave out of this revision
                  </Button>
                  {source.kind === "employer" && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => correct(i)}
                    >
                      Review corrected contact
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
      {!!remaining.length && (
        <section aria-label="Sources not carried forward" className="space-y-2">
          <h4 className="font-medium">Sources not carried forward</h4>
          <ul className="space-y-2">
            {remaining.map((i) => {
              const status = statuses[i];
              const pending = pendingContacts.includes(i);
              const active = reviewing.includes(i);
              return (
                <li
                  key={i}
                  className="space-y-1 break-words rounded border p-3 text-sm"
                >
                  <p>{wageSourceLabel(latest.sources[i])}</p>
                  <p>
                    {status.status === "replaced"
                      ? `Replaced by version ${status.version}. ${active ? "Inspect the replacement below." : "Not included in this revision."}`
                      : status.status === "unavailable"
                        ? "The prior document is no longer available for verification. Add other evidence if needed."
                        : status.status === "review_again"
                          ? "This source cannot be reused under the current standard and independent review requirements."
                          : active
                            ? "Inspect and enter the corrected contact below."
                            : pending
                              ? "Check whether the earlier contact is still accurate before carrying it forward."
                              : "Not included in this revision."}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {!active &&
                      ["unchanged", "check_contact"].includes(
                        status.status,
                      ) && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => carry(i)}
                        >
                          {status.status === "check_contact"
                            ? "Carry forward unchanged contact"
                            : "Carry forward unchanged document"}
                        </Button>
                      )}
                    {!active && status.status === "check_contact" && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => correct(i)}
                      >
                        Review corrected contact
                      </Button>
                    )}
                    {pending && (
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => omit(i)}
                      >
                        Leave out of this revision
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}
