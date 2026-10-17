// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Second-party review queue listing completed cases waiting for a supervisor to clear.
 * @module pages/Review
 * @see QC Policy Memo 16-02
 * @remarks
 * Data handled: Review and case numbers, office, and the result amount; no household names. Counts cases one stage before review from the case list.
 * Access: case:clear. The count of cases close to review needs a case read permission.
 */
import { useApi } from "@/lib/hooks";
import { S, money, marks, type Case } from "@/lib/api";
import { canCases } from "@/components/app/Shell";
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Disclosure,
} from "@/components/app/bits";
import {
  Table,
  TableCaption,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";

const FIND = ["", "", "Overissuance", "Underissuance", "Ineligible"];
export default function Review({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<any[]>("/api/hitl");
  const cs = useApi<Case[]>(canCases() ? "/api/cases" : null);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const rv = (data ?? []).filter((t) => t.gate === "HG-3");
  const near = cs.data
    ? cs.data.filter((c) => c.stage === marks().clearance - 1).length
    : null;
  return (
    <>
      <PageHead
        title="Second-party review"
        sub="Check each completed case before it is cleared, whether or not it has an error."
      />
      <Disclosure summary="Rule and record for this review" className="mb-4">
        <p className="text-base">
          QC Policy Memo 16-02 asks a supervisor to look at every completed
          case. When you clear a case, the FNS-380 records you as the
          supervisor, with the date.
        </p>
      </Disclosure>
      {rv.length === 0 ? (
        <div className="usa-alert usa-alert--info usa-alert--slim">
          <div className="usa-alert__body">
            <p className="usa-alert__text">
              Nothing is waiting for your review. A case appears here when its
              reviewer submits it.
              {near != null && (
                <>
                  {" "}
                  {near} {near === 1 ? "case is" : "cases are"} at{" "}
                  {S.ref.stages[marks().clearance - 1]} now.
                </>
              )}{" "}
              <a
                className="usa-link"
                href="#/cases"
                onClick={(e) => {
                  e.preventDefault();
                  go("/cases");
                }}
              >
                See all cases
              </a>
            </p>
          </div>
        </div>
      ) : (
        <Panel className="overflow-x-auto p-0">
          <Table aria-label="Cases waiting for second-party review">
            <TableCaption className="sr-only">
              Completed cases waiting for second-party review
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Review number</TableHead>
                <TableHead>Case number</TableHead>
                <TableHead>Office</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rv.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="mono">{t.reviewNo}</TableCell>
                  <TableCell className="mono">{t.caseNumber}</TableCell>
                  <TableCell>{t.office}</TableCell>
                  <TableCell>
                    {t.payload?.item8 > 1
                      ? `${FIND[t.payload.item8]} ${money(t.payload.amount)}`
                      : "No error"}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" onClick={() => go(`/case/${t.caseId}`)}>
                      Review case
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </>
  );
}
