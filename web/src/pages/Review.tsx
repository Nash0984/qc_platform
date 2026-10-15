// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Second-party review queue listing completed cases waiting for a supervisor to clear.
 * @module pages/Review
 * @see QC Policy Memo 16-02
 * @remarks
 * Data handled: Review and case numbers, office, and the result amount; no household names.
 * Access: case:clear.
 */
import { useApi } from "@/lib/hooks";
import { money } from "@/lib/api";
import { PageHead, Panel, Loading, ErrorBox, Empty } from "@/components/app/bits";
import { Table, TableCaption, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";

const FIND = ["", "", "Overissuance", "Underissuance", "Ineligible"];
export default function Review({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<any[]>("/api/hitl");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const rv = (data ?? []).filter((t) => t.gate === "HG-3");
  return (
    <>
      <PageHead title="Second-party review" sub="A supervisor looks at every completed case, whether or not it has an error (QC Policy Memo 16-02). When you clear a case, the FNS-380 records you as the supervisor, with the date." />
      <Panel className="overflow-x-auto p-0">
        {rv.length === 0 ? <Empty>Nothing is waiting for your review. Completed cases appear here.</Empty> : (
          <Table aria-label="Cases waiting for second-party review">
            <TableCaption className="sr-only">Completed cases waiting for second-party review</TableCaption>
            <TableHeader><TableRow><TableHead>Review number</TableHead><TableHead>Case number</TableHead><TableHead>Office</TableHead><TableHead>Result</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader>
            <TableBody>{rv.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="mono">{t.reviewNo}</TableCell><TableCell className="mono">{t.caseNumber}</TableCell><TableCell>{t.office}</TableCell>
                <TableCell>{t.payload?.item8 > 1 ? `${FIND[t.payload.item8]} ${money(t.payload.amount)}` : "No error"}</TableCell>
                <TableCell className="text-right"><Button size="sm" onClick={() => go(`/case/${t.caseId}`)}>Review case</Button></TableCell>
              </TableRow>))}</TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}
