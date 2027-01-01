// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file One case in a start-page list, shared by the reviewer and manager start pages: head name, review number, what the case needs next or its stage and due date, a "Returned" chip, the due chip and the supervisor's comment. It opens the case.
 * @module components/app/start/case_row
 * @remarks
 * Data handled: household head name, review number, due date and a supervisor's return comment for one case, as already sent to the signed-in person.
 * Access: none - it shows a case the caller already read; the server checked that read.
 */
import { fmtD, type Case } from "@/lib/api";
import { Chip, CaseRow, DueChip } from "@/components/app/bits";
import { caseLine, isReturned } from "@/lib/reviewer_start";

export function StartCaseRow({
  c,
  need,
  go,
}: {
  c: Case;
  /** What the case needs next. It replaces the stage and the due date, because the chip gives the days left. */
  need?: string | null;
  go: (to: string) => void;
}) {
  return (
    <CaseRow onOpen={() => go(`/case/${c.id}?from=workspace`)}>
      <div className="min-w-0 flex-1">
        <div className="truncate font-medium">{c.head}</div>
        <div className="mono text-xs text-muted-foreground">
          {need ? c.reviewNo : caseLine(c, fmtD)}
        </div>
        {need && <div className="mt-1 text-sm">{need}</div>}
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {isReturned(c) && <Chip tone="warn">Returned</Chip>}
          <DueChip due={c.due} stage={c.stage} />
        </div>
        {isReturned(c) && (
          <div className="mt-1 text-sm">
            Supervisor comment: {c.returnComment}
          </div>
        )}
      </div>
    </CaseRow>
  );
}
