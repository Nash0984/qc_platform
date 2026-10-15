// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QC summary: counts of in-progress, awaiting-review, late and cleared cases, flagged cases, error concentration by element, team workload, and the FNA error element list.
 * @module pages/QcDashboard
 * @see QC Policy Memo 16-02
 * @see FNS-380-1 item 12
 * @remarks
 * Data handled: Household head names and review numbers; aggregate error dollars; reviewer workload counts only.
 * Access: A case read permission to open it. The error section needs analytics:read:state, :office or :unit, and team workload needs coaching:read:unit.
 */
import { S, has, hasAny, money, fmtD, isOpen, isLate, marks, type Case } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, DueChip, Empty, Banner } from "@/components/app/bits";

/** QC summary: every number is counted from the cases and results the API returns. */
export default function QcDashboard({ go }: { go: (t: string) => void }) {
  const cs = useApi<Case[]>("/api/cases");
  const an = useApi<any>(hasAny("analytics:read:state", "analytics:read:office", "analytics:read:unit") ? "/api/analytics" : null);
  const co = useApi<any[]>(has("coaching:read:unit") ? "/api/coaching" : null);
  if (cs.loading) return <Loading />; if (cs.error) return <ErrorBox e={cs.error} />;
  const all = cs.data ?? [], open = all.filter(isOpen);
  const late = open.filter(isLate);
  const pending = open.filter((c) => c.stage === marks().clearance), done = all.filter((c) => c.stage >= marks().cleared);
  const flagged = [...new Map([...late].map((c) => [c.id, c])).values()].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 8);
  const elems = an.data ? Object.entries<any>(an.data.byElem).sort((x, y) => y[1].dollars - x[1].dollars) : [];
  return (
    <>
      <PageHead title="QC summary" sub="Payment accuracy work in one place: what needs attention now, where errors concentrate, and how the unit is loaded." />
      <div className="mb-5 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="In progress" value={open.length - pending.length} />
        <Stat label="Awaiting review" value={pending.length} tone={pending.length ? "info" : undefined} /><Stat label={`Past ${S.ref.dispositionDays} days`} value={late.length} tone={late.length ? "bad" : undefined} /><Stat label="Cleared or sent" value={done.length} tone="ok" />
      </div>
      {late.length === 0 && <Banner tone="ok">No open case is past its limit.</Banner>}
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Flagged cases" hint="Past the limit, soonest due first.">
          {flagged.length === 0 ? <Empty>No cases are flagged. Nothing needs an extra check right now.</Empty> : <ul className="divide-y">{flagged.map((c) => <li key={c.id}><button onClick={() => go(`/case/${c.id}`)} className="flex w-full items-center gap-3 py-2 text-left"><span className="min-w-0 flex-1"><b>{c.head}</b><span className="mono block text-xs text-muted-foreground">{c.reviewNo} · {c.stageName} · due {fmtD(c.due)}</span></span><DueChip due={c.due} stage={c.stage} /></button></li>)}</ul>}
        </Panel>
        <Panel title="Where errors concentrate" hint={an.data?.postTransmissionOnly ? "Transmitted reviews only. Dollars are the error amount found." : "Dollars are the error amount found."}>
          {!an.data ? <Empty>Your role does not include results.</Empty> : elems.length === 0 ? <Empty>No results have been sent to the Federal office yet.</Empty> : <ul className="space-y-2">{elems.slice(0, 6).map(([e, v]) => <li key={e} className="flex justify-between text-sm"><span>{e} {S.ref.ELNAME[e] ?? ""}</span><span className="text-muted-foreground">{v.n} · {money(v.dollars)}</span></li>)}</ul>}
        </Panel>
        {co.data && <Panel title="Team workload" hint="Assigned, submitted and returned for rework. No reviewer error counts (QC Policy Memo 16-02).">
          <ul className="divide-y">{co.data.map((r) => <li key={r.id} className="grid grid-cols-[1fr_auto_auto_auto] gap-4 py-2 text-sm"><span>{r.name}</span><span>{r.cases} assigned</span><span>{r.submitted} submitted</span><span className={r.returned ? "text-warn" : ""}>{r.returned} returned</span></li>)}</ul>
        </Panel>}
        <Panel title="FNA error elements" hint="The element codes reviewers use on FNS-380-1 item 12."><div tabIndex={0} role="region" aria-label="Error elements" className="grid max-h-72 grid-cols-1 gap-x-4 gap-y-1 overflow-y-auto text-sm sm:grid-cols-2">{S.ref.ELEMS.flatMap((g: any) => g[1]).map((e: any) => <div key={e[0]}><span className="mono mr-2 text-muted-foreground">{e[0]}</span>{e[1]}</div>)}</div></Panel>
      </div>
    </>
  );
}
