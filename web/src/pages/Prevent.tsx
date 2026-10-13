// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Timeliness screen: open cases grouped as past due, due within 14 days, and on track.
 * @module pages/Prevent
 * @remarks
 * Data handled: Household head names and review numbers.
 * Access: A case read permission (case:read:assigned, case:read:unit or case:read:all).
 */
import { useApi } from "@/lib/hooks";
import { S, daysLeft, fmtD, isOpen, isLate, isDueSoon, DUE_SOON_DAYS, type Case } from "@/lib/api";
import { PageHead, Panel, Loading, ErrorBox, Empty, Bar, Chip } from "@/components/app/bits";

export function Timeliness({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Case[]>("/api/cases");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const open = (data ?? []).filter(isOpen).sort((a, b) => a.due.localeCompare(b.due));
  const b = { late: open.filter(isLate), soon: open.filter(isDueSoon), ok: open.filter((c) => daysLeft(c.due) > DUE_SOON_DAYS) };
  const Group = ({ t, rows, tone }: { t: string; rows: Case[]; tone: "bad" | "warn" | "ok" }) => (
    <Panel title={`${t} (${rows.length})`} className="mb-4">
      {rows.length === 0 ? <Empty>No cases need attention right now.</Empty> : <ul className="divide-y">{rows.map((c) => (
        <li key={c.id}><button onClick={() => go(`/case/${c.id}`)} className="flex w-full items-center gap-3 py-2 text-left"><Chip tone={tone}>{daysLeft(c.due) < 0 ? `${Math.abs(daysLeft(c.due))}d over` : `${daysLeft(c.due)}d`}</Chip><span className="flex-1"><b>{c.head}</b> <span className="mono text-xs text-muted-foreground">{c.reviewNo} · {c.stageName}</span></span><span className="text-xs text-muted-foreground">due {fmtD(c.due)}</span></button></li>))}</ul>}
    </Panel>
  );
  const pct = open.length ? Math.round((100 * b.ok.length) / open.length) : 100;
  return (
    <>
      <PageHead title="Timeliness" sub={`Each case is due ${S.ref.dispositionDays} days after the end of its sample month. Late cases are listed first.`} />
      <Panel className="mb-4"><div className="mb-2 flex justify-between text-sm"><span>On track (more than 14 days left)</span><b>{pct}%</b></div><Bar pct={pct} tone={b.late.length ? "bad" : "primary"} /></Panel>
      <Group t="Past due" rows={b.late} tone="bad" /><Group t="Due within 14 days" rows={b.soon} tone="warn" /><Group t="On track" rows={b.ok} tone="ok" />
    </>
  );
}
