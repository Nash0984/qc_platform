// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Timeliness screen: counts of open cases past due, due soon and on track, and of cases finished late, then each group as a list of linked cases (on track folded by default). A finished case shows the day it was cleared and how many days late.
 * @module pages/prevent
 * @remarks
 * Data handled: Household head names and review numbers.
 * Access: A case read permission (case:read:assigned, case:read:unit or case:read:all).
 */
import { useApi } from "@/lib/hooks";
import {
  S,
  daysLeft,
  fmtD,
  isOpen,
  isLate,
  isDueSoon,
  dueSoonDays,
  type Case,
} from "@/lib/api";
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Empty,
  Chip,
  Disclosure,
  Stat,
} from "@/components/app/bits";
import { daysText, plural } from "@/lib/terms";

export function Timeliness({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>("/api/cases");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const open = (data ?? [])
    .filter(isOpen)
    .sort((a, b) => a.due.localeCompare(b.due));
  const b = {
    late: open.filter(isLate),
    soon: open.filter(isDueSoon),
    ok: open.filter((c) => daysLeft(c.due) > dueSoonDays()),
    // Cleared after the due date: the case is no longer open, but it was late.
    finishedLate: (data ?? [])
      .filter((c) => !isOpen(c) && (c.clearedDaysLate ?? 0) > 0)
      .sort((a, b) => a.due.localeCompare(b.due)),
  };
  const rowsOf = (rows: Case[], tone: "bad" | "warn" | "ok") => {
    // The stage is shown only when the cases in a group are not all at the same stage.
    const mixed = new Set(rows.map((c) => c.stageName)).size > 1;
    return (
      <ul className="divide-y">
        {rows.map((c) => {
          const d = c.clearedAt ? -(c.clearedDaysLate ?? 0) : daysLeft(c.due);
          return (
            <li
              key={c.id}
              className="-mx-2 flex flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-md px-2 py-3 transition-colors hover:bg-accent/30"
            >
              <div className="min-w-0">
                <a
                  className="usa-link font-bold"
                  href={`#/case/${c.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    go(`/case/${c.id}`);
                  }}
                >
                  {c.head}
                </a>
                <div className="text-sm text-muted-foreground">
                  Review {c.reviewNo} · due {fmtD(c.due)}
                  {c.clearedAt ? ` · cleared ${fmtD(c.clearedAt)}` : ""}
                  {mixed ? ` · ${c.stageName}` : ""}
                </div>
              </div>
              <Chip tone={tone}>{daysText(d)}</Chip>
            </li>
          );
        })}
      </ul>
    );
  };
  const group = ({
    t,
    rows,
    tone,
    empty,
  }: {
    t: string;
    rows: Case[];
    tone: "bad" | "warn" | "ok";
    empty: string;
  }) => (
    <Panel title={`${t} (${rows.length})`} className="mb-4">
      {rows.length === 0 ? <Empty>{empty}</Empty> : rowsOf(rows, tone)}
    </Panel>
  );
  return (
    <>
      <PageHead
        title="Timeliness"
        sub={`Each case is due ${S.ref!.dispositionDays} calendar days after the end of its sample month. Late cases are listed first.`}
      />
      <div
        className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4"
        aria-label="Cases by due date"
      >
        <Stat
          label="Past due"
          value={b.late.length}
          tone={b.late.length > 0 ? "bad" : undefined}
        />
        <Stat
          label={`Due within ${plural(dueSoonDays(), "day")}`}
          value={b.soon.length}
          tone={b.soon.length > 0 ? "warn" : undefined}
        />
        <Stat label="On track" value={b.ok.length} />
        <Stat
          label="Finished late"
          value={b.finishedLate.length}
          tone={b.finishedLate.length > 0 ? "bad" : undefined}
        />
      </div>
      {group({
        t: "Past due",
        rows: b.late,
        tone: "bad",
        empty: "No open case is past due.",
      })}
      {group({
        t: `Due within ${plural(dueSoonDays(), "day")}`,
        rows: b.soon,
        tone: "warn",
        empty: `No open case is due in the next ${plural(dueSoonDays(), "day")}.`,
      })}
      {group({
        t: "Finished late",
        rows: b.finishedLate,
        tone: "bad",
        empty: "No case was cleared after its due date.",
      })}
      <Panel title={`On track (${b.ok.length})`} className="mb-4">
        {b.ok.length === 0 ? (
          <Empty>
            No open case has more than {plural(dueSoonDays(), "day")} left.
          </Empty>
        ) : (
          <Disclosure
            summary={`Show the ${plural(b.ok.length, "case")} with more than ${plural(dueSoonDays(), "day")} left`}
          >
            {rowsOf(b.ok, "ok")}
          </Disclosure>
        )}
      </Panel>
    </>
  );
}
