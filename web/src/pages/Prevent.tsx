import { useApi } from "@/lib/hooks";
import { daysLeft, fmtD, isOpen, isLate, isDueSoon, DUE_SOON_DAYS, type Case } from "@/lib/api";
import { PageHead, Panel, Stat, Loading, ErrorBox, DueChip, RiskChip, Empty, Bar, Chip } from "@/components/app/bits";

const rank: Record<string, number> = { high: 0, medium: 1, low: 2 };

export function Risk({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>("/api/cases");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const open = (data ?? []).filter(isOpen).sort((a, b) => rank[a.riskBand] - rank[b.riskBand] || a.due.localeCompare(b.due));
  const by = (b: string) => open.filter((c) => c.riskBand === b).length;
  return (
    <>
      <PageHead title="Risk queue" sub="Open cases ordered by priority. The score is a hand-weighted prioritiser that only orders work. It cannot set a finding; the reviewer accepts or rejects each suggestion on the case." />
      <div className="mb-4 grid grid-cols-3 gap-3"><Stat label="High" value={by("high")} tone="bad" /><Stat label="Medium" value={by("medium")} tone="warn" /><Stat label="Low" value={by("low")} tone="ok" /></div>
      <Panel className="p-0">
        {open.length === 0 ? <Empty>No open cases.</Empty> : <ul className="divide-y">{open.map((c) => (
          <li key={c.id}><button onClick={() => go(`/case/${c.id}`)} className="flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-accent/50">
            <RiskChip band={c.riskBand} /><div className="min-w-0 flex-1"><b>{c.head}</b><div className="mono text-xs text-muted-foreground">{c.reviewNo} · {c.office} · {c.stageName}</div></div><DueChip due={c.due} stage={c.stage} />
          </button></li>))}</ul>}
      </Panel>
    </>
  );
}

export function Timeliness({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>("/api/cases");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const open = (data ?? []).filter(isOpen).sort((a, b) => a.due.localeCompare(b.due));
  const b = { late: open.filter(isLate), soon: open.filter(isDueSoon), ok: open.filter((c) => daysLeft(c.due) > DUE_SOON_DAYS) };
  const Group = ({ t, rows, tone }: { t: string; rows: Case[]; tone: "bad" | "warn" | "ok" }) => (
    <Panel title={`${t} (${rows.length})`} className="mb-4">
      {rows.length === 0 ? <Empty>None.</Empty> : <ul className="divide-y">{rows.map((c) => (
        <li key={c.id}><button onClick={() => go(`/case/${c.id}`)} className="flex w-full items-center gap-3 py-2 text-left"><Chip tone={tone}>{daysLeft(c.due) < 0 ? `${Math.abs(daysLeft(c.due))}d over` : `${daysLeft(c.due)}d`}</Chip><span className="flex-1"><b>{c.head}</b> <span className="mono text-xs text-muted-foreground">{c.reviewNo} · {c.stageName}</span></span><span className="text-xs text-muted-foreground">due {fmtD(c.due)}</span></button></li>))}</ul>}
    </Panel>
  );
  const pct = open.length ? Math.round((100 * b.ok.length) / open.length) : 100;
  return (
    <>
      <PageHead title="Timeliness" sub="Each case is due 115 days after the end of its sample month. Late cases are listed first." />
      <Panel className="mb-4"><div className="mb-2 flex justify-between text-sm"><span>On track (more than 14 days left)</span><b>{pct}%</b></div><Bar pct={pct} tone={b.late.length ? "bad" : "primary"} /></Panel>
      <Group t="Past due" rows={b.late} tone="bad" /><Group t="Due within 14 days" rows={b.soon} tone="warn" /><Group t="On track" rows={b.ok} tone="ok" />
    </>
  );
}
