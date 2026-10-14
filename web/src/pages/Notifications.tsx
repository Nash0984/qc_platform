// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Builds the user's notification list from live cases and the decision queue, with read marks and filters.
 * @module pages/Notifications
 * @remarks
 * Data handled: Household head names and review numbers inside notice text. Read marks (ids only) are kept in browser local storage per user.
 * Access: Any signed-in user; notices are built only when the user has a case read permission, and second-party review notices need case:clear.
 */
import { useEffect, useMemo, useState } from "react";
import { S, api, has, hasAny, daysLeft, fmtD, isOpen, marks } from "@/lib/api";
import { PageHead, Panel, Stat, Loading, Chip, Empty, ErrorBox } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { AlertTriangle, ClipboardCheck, Clock, Check } from "lucide-react";

export type Note = { id: string; kind: "action" | "approval" | "alert"; title: string; body: string; when: string; to: string };
const key = () => `read:${S.me?.user?.id}`;
const readSet = (): Set<string> => { try { return new Set(JSON.parse(localStorage.getItem(key()) || "[]")); } catch { return new Set(); } };

/** Notifications are derived from live case and decision-queue state; nothing here is stored except the per-viewer read marks. */
export async function loadNotes(): Promise<Note[]> {
  const out: Note[] = [];
  if (!hasAny("case:read:assigned", "case:read:unit", "case:read:all")) return out;
  const cases: any[] = await api("GET", "/api/cases");
  const tasks: any[] = await api("GET", "/api/hitl").catch(() => []);
  for (const c of cases.filter(isOpen)) {
    const d = daysLeft(c.due);
    if (d < 0) out.push({ id: `late:${c.id}`, kind: "alert", title: `Past the ${S.ref.dispositionDays}-day limit`, body: `${c.head} (${c.reviewNo}) is ${Math.abs(d)} days over, at stage ${c.stageName}.`, when: c.due, to: `/case/${c.id}` });
    else if (d <= 14) out.push({ id: `soon:${c.id}`, kind: "alert", title: "Due within 14 days", body: `${c.head} (${c.reviewNo}) is due ${fmtD(c.due)}, at stage ${c.stageName}.`, when: c.due, to: `/case/${c.id}` });
    if (c.stage === marks().clearance && has("case:clear")) out.push({ id: `rev:${c.id}`, kind: "approval", title: "Waiting for second-party review", body: `${c.head} (${c.reviewNo}) was submitted for your review.`, when: c.due, to: `/case/${c.id}` });
  }
  for (const t of tasks.filter((x) => x.gate !== "HG-3")) out.push({ id: `task:${t.id}`, kind: "action", title: `Decision needed (${t.gate})`, body: `${t.reviewNo ?? "A case"} has a model suggestion waiting for a person to accept or reject it.`, when: t.createdAt, to: t.caseId ? `/case/${t.caseId}` : "/cases" });
  return out.sort((a, b) => (a.kind === "alert" ? 0 : 1) - (b.kind === "alert" ? 0 : 1) || a.when.localeCompare(b.when));
}
export const unreadCount = (n: Note[]) => { const r = readSet(); return n.filter((x) => !r.has(x.id)).length; };

export default function Notifications({ go }: { go: (t: string) => void }) {
  const [notes, setNotes] = useState<Note[] | null>(null); const [read, setRead] = useState(readSet()); const [f, setF] = useState("all");
  const [loadErr, setLoadErr] = useState<Error | null>(null);
  useEffect(() => { loadNotes().then(setNotes).catch((e) => setLoadErr(e)); }, []);
  const mark = (ids: string[]) => { const r = new Set(read); ids.forEach((i) => r.add(i)); setRead(r); try { localStorage.setItem(key(), JSON.stringify([...r])); } catch { /* ignore */ } window.dispatchEvent(new Event("qc:notes")); };
  const shown = useMemo(() => (notes ?? []).filter((n) => f === "all" || (f === "unread" && !read.has(n.id)) || (f === "action" && n.kind !== "alert")), [notes, f, read]);
  if (loadErr) return <ErrorBox e={loadErr} />;
  if (!notes) return <Loading />;
  const unread = notes.filter((n) => !read.has(n.id)).length; const Icon = { action: ClipboardCheck, approval: ClipboardCheck, alert: Clock };
  return (
    <>
      <PageHead title="Notifications" sub="Built from your current cases and the decisions waiting for you. Marking a notification read only changes it on this device." actions={<Button variant="outline" size="sm" onClick={() => mark(notes.map((n) => n.id))}><Check className="mr-1 h-4 w-4" />Mark all read</Button>} />
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3"><Stat label="Total" value={notes.length} /><Stat label="Unread" value={unread} tone={unread ? "info" : undefined} /><Stat label="Action needed" value={notes.filter((n) => n.kind === "action").length} tone="warn" /><Stat label="Approvals" value={notes.filter((n) => n.kind === "approval").length} /></div>
      <ToggleGroup type="single" value={f} onValueChange={(v) => v && setF(v)} variant="outline" className="mb-3 justify-start"><ToggleGroupItem value="all">All</ToggleGroupItem><ToggleGroupItem value="unread">Unread ({unread})</ToggleGroupItem><ToggleGroupItem value="action">Action needed</ToggleGroupItem></ToggleGroup>
      <Panel className="p-0">
        {shown.length === 0 ? <Empty>You have no notifications. New ones appear here when something needs you.</Empty> : <ul className="divide-y">{shown.map((n) => { const I = n.kind === "alert" && n.title.startsWith("Past") ? AlertTriangle : Icon[n.kind]; return (
          <li key={n.id} className="flex items-start gap-3 px-4 py-3">
            <I className={`mt-0.5 h-4 w-4 shrink-0 ${n.title.startsWith("Past") ? "text-bad" : "text-muted-foreground"}`} />
            <div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><b className={read.has(n.id) ? "font-normal" : ""}>{n.title}</b><Chip tone={n.kind === "alert" ? "warn" : n.kind === "approval" ? "info" : "neutral"}>{n.kind === "alert" ? "alert" : n.kind === "approval" ? "approval" : "action required"}</Chip></div><p className="text-sm text-muted-foreground">{n.body}</p></div>
            <Button size="sm" variant="outline" onClick={() => { mark([n.id]); go(n.to); }}>Open</Button>
          </li>); })}</ul>}
      </Panel>
    </>
  );
}
