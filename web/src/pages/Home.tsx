// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Landing page: the user's open, due-soon, late and awaiting-review counts, the next cases due.
 * @module pages/Home
 * @remarks
 * Data handled: The user's first name and household head names in the due-next list.
 * Access: Any signed-in user; the case widgets show only with a case read permission, and the review count only with case:clear.
 */
import { S, has, fmtD, isOpen, isLate, isDueSoon, marks, type Case } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, DueChip, Empty } from "@/components/app/bits";
import { canCases } from "@/components/app/Shell";

export default function Home({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>(canCases() ? "/api/cases" : null);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const open = (data ?? []).filter(isOpen);
  const next = [...open].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const late = open.filter(isLate).length;
  const soon = open.filter(isDueSoon).length;
  const waiting = open.filter((c) => c.stage === marks().clearance).length;
  return (
    <>
      <PageHead title={`Welcome, ${S.me.user.name.split(" ")[0]}`} sub="Start with what is due." />
      {canCases() && (
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <Stat label="Open cases" value={open.length} />
          <Stat label="Due in 14 days" value={soon} tone={soon ? "warn" : undefined} />
          <Stat label={`Past the ${S.ref.dispositionDays}-day limit`} value={late} tone={late ? "bad" : undefined} />
          {has("case:clear") && <Stat label="Awaiting your review" value={waiting} />}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        {canCases() && (
          <Panel title="Due next" hint={`Cases with the earliest due dates first. The limit for a final decision is ${S.ref.dispositionDays} days.`}>
            {next.length === 0 ? <Empty>No open cases right now. Cases appear here when they are open and due.</Empty> : (
              <ul className="divide-y">
                {next.map((c) => (
                  <li key={c.id}><button onClick={() => go(`/case/${c.id}`)} className="flex w-full items-center gap-3 py-2.5 text-left hover:bg-accent/50">
                    <div className="min-w-0 flex-1"><div className="truncate font-medium">{c.head}</div><div className="mono text-xs text-muted-foreground">{c.reviewNo} · {c.office} · {c.stageName} · due {fmtD(c.due)}</div></div>
                    <DueChip due={c.due} stage={c.stage} />
                  </button></li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
