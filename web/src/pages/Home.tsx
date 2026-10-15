// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Landing page: the user's open, due-soon, late and awaiting-review counts, the next cases due.
 * @module pages/Home
 * @remarks
 * Data handled: The user's first name and household head names in the due-next list.
 * Access: Any signed-in user; the case widgets show only with a case read permission, and the review count only with case:clear.
 */
import { dueSoonDays, S, has, hasAny, fmtD, daysLeft, isOpen, isLate, isDueSoon, marks, type Case } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, DueChip, Empty, CaseRow } from "@/components/app/bits";
import { canCases } from "@/components/app/Shell";

export default function Home({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>(canCases() ? "/api/cases" : null);
  const canRules = hasAny("config:read", "param:propose");
  const changes = useApi<unknown[]>(canRules ? "/api/rule-changes?status=proposed" : null);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const open = (data ?? []).filter(isOpen);
  const next = [...open].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const late = open.filter(isLate).length;
  const soon = open.filter(isDueSoon).length;
  const waiting = open.filter((c) => c.stage === marks().clearance).length;
  const mine = open.filter((c) => c.reviewerId === S.me.user.id).sort((a, b) => a.due.localeCompare(b.due));
  const step = nextStep();
  function nextStep(): { text: string; why: string; label: string; to: string } | null {
    if (has("case:work:assigned") && mine[0]) {
      const d = daysLeft(mine[0].due);
      return { text: `Continue ${mine[0].head}`, why: `${mine[0].reviewNo} is at ${mine[0].stageName}. ${d < 0 ? `It is ${-d} days past the limit.` : `It is due in ${d} days.`}`, label: "Open the case", to: `/case/${mine[0].id}` };
    }
    if (has("case:clear") && waiting) return { text: `${waiting} ${waiting === 1 ? "case is" : "cases are"} waiting for your review`, why: "A second reviewer must clear each case before it can be released.", label: "Start second-party review", to: "/review" };
    if (late) return { text: `${late} ${late === 1 ? "case is" : "cases are"} past the ${S.ref.dispositionDays}-day limit`, why: "Late cases are counted against timeliness.", label: "See late cases", to: "/timeliness" };
    if (hasAny("sample:manage")) return { text: "Check the QA reviews", why: "QA reviews show which cases need a second look.", label: "Open QA reviews", to: "/qa-reviews" };
    if (canRules && changes.data?.length) return { text: `${changes.data.length} rule ${changes.data.length === 1 ? "change is" : "changes are"} waiting for a decision`, why: "Each change needs a reason and a source before it takes effect.", label: "Open rule changes", to: "/rules" };
    if (canCases() && soon) return { text: `${soon} ${soon === 1 ? "case is" : "cases are"} due in ${dueSoonDays()} days`, why: "Start with the earliest due date.", label: "See open cases", to: "/cases" };
    return null;
  }
  function shortcuts(): [string, string][] {
    const all: [boolean, string, string][] = [[hasAny("finding:read:own", "finding:read:team"), "Findings for my work", "/my-findings"], [has("preapproval:read"), "Extra checks before approval", "/pre-approval"], [hasAny("analytics:read:state", "analytics:read:office", "analytics:read:unit"), "Results", "/results"], [has("ca:read"), "Corrective actions", "/corrective-actions"], [true, "Training", "/training"], [true, "Rules and sources", "/rules"], [true, "Policy chat", "/chat"]];
    return all.filter((a) => a[0]).slice(0, 4).map((a) => [a[1], a[2]]);
  }
  return (
    <>
      <PageHead title={`Welcome, ${S.me.user.name.split(" ")[0]}`}  />
      <section aria-labelledby="next-step" className="usa-summary-box mb-6">
        <div className="usa-summary-box__body">
          <h2 id="next-step" className="usa-summary-box__heading">Your next step</h2>
          {step ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0"><p className="m-0 font-medium">{step.text}</p><p className="m-0 text-sm text-muted-foreground">{step.why}</p></div>
              <Button onClick={() => go(step.to)}>{step.label}</Button>
            </div>
          ) : <div><p className="m-0">Nothing needs you right now. New work appears here when it arrives.</p><p className="mb-0 mt-2 text-sm">Useful pages: {shortcuts().map(([l, t], i) => <span key={t}>{i ? ", " : ""}<a className="usa-link" href={`#${t}`} onClick={(e) => { e.preventDefault(); go(t); }}>{l}</a></span>)}.</p></div>}
        </div>
      </section>
      {canCases() && (
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <Stat label="Open cases" value={open.length} />
          <Stat label={`Due in ${dueSoonDays()} days`} value={soon} tone={soon ? "warn" : undefined} />
          <Stat label={`Past the ${S.ref.dispositionDays}-day limit`} value={late} tone={late ? "bad" : undefined} />
          {has("case:clear") && <Stat label="Awaiting your review" value={waiting} />}
        </div>
      )}
      <div className="grid gap-4">
        {canCases() && (
          <Panel title="Due next" hint={`Cases with the earliest due dates first. The limit for a final decision is ${S.ref.dispositionDays} days.`}>
            {next.length === 0 ? <Empty>No open cases right now. Cases appear here when they are open and due.</Empty> : (
              <ul className="divide-y">
                {next.map((c) => (
                  <li key={c.id}><CaseRow onOpen={() => go(`/case/${c.id}`)}>
                    <div className="min-w-0 flex-1"><div className="truncate font-medium">{c.head}</div><div className="mono text-xs text-muted-foreground">{c.reviewNo} · {c.office} · {c.stageName} · <span className="whitespace-nowrap">due {fmtD(c.due)}</span></div></div>
                    <DueChip due={c.due} stage={c.stage} />
                  </CaseRow></li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
