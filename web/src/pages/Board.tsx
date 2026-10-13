// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Live board of open cases by stage, refreshed through a server event stream, with a dialog to move a case to another stage with a recorded reason.
 * @module pages/Board
 * @remarks
 * Data handled: Review and case numbers and stage timing; no household names or other personal data.
 * Access: Viewing needs a case read permission (case:read:assigned, case:read:unit or case:read:all); the Move action needs case:move_stage. The server enforces both.
 */
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, has, marks, DUE_SOON_DAYS } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AreaField, ErrorSummary, PickField, useCheck } from "@/components/app/form";
import { Chip, PageHead, Stat, Loading, ErrorBox, Empty } from "@/components/app/bits";

type BCase = { id: string; caseNumber?: string; reviewNo?: string; stage: number; hoursInStage?: number; daysLeft?: number; due?: string; reviewerId?: string | null; stageName?: string; version: number };

/** Live board: every open case in its stage. Refreshes when the server reports a change. */
export default function Board({ go }: { go: (to: string) => void }) {
  const { data, error, loading, reload } = useApi<{ stages: string[]; cases: BCase[] }>("/api/board", []);
  const [live, setLive] = useState(false);
  const [moving, setMoving] = useState<BCase | null>(null);
  const [show, setShow] = useState("");
  useEffect(() => {
    const es = new EventSource("/api/board/stream");
    es.onopen = () => setLive(true); es.onerror = () => setLive(false); es.onmessage = () => reload();
    return () => es.close();
  }, [reload]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const stages = data?.stages ?? [];
  const all = data?.cases ?? [];
  const pastDue = all.filter((c) => typeof c.daysLeft === "number" && c.daysLeft < 0 && c.stage < marks().cleared).length;
  const soon = all.filter((c) => typeof c.daysLeft === "number" && c.daysLeft >= 0 && c.daysLeft <= DUE_SOON_DAYS && c.stage < marks().cleared).length;
  const shown = stages.map((name, i) => ({ name, i })).filter((s) => show === "" || show === String(s.i));
  return (
    <>
      <PageHead title="Live board" sub="Every open case by stage. Move a case when its work is done." actions={<Chip tone={live ? "ok" : "warn"}>{live ? "Live" : "Reconnecting. Showing the last update."}</Chip>} />
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Stat label="Open cases" value={all.filter((c) => c.stage < marks().cleared).length} />
        <Stat label="Past due" value={pastDue} tone={pastDue ? "bad" : "ok"} note={pastDue ? "Past the 115-day limit" : "None past the limit"} />
        <Stat label={`Due in ${DUE_SOON_DAYS} days or less`} value={soon} tone={soon ? "warn" : "ok"} />
      </div>
      <div className="mb-4 md:hidden">
        <PickField label="Show stage" placeholder="All stages" value={show} onChange={setShow} options={stages.map((s, i) => ({ value: String(i), label: `${s} (${all.filter((c) => c.stage === i).length})` }))} />
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
        {shown.map(({ name, i }) => {
          const list = all.filter((c) => c.stage === i);
          return (
            <section key={name} aria-labelledby={`st-${i}`} className="min-w-0 border-2 border-border bg-secondary p-3">
              <h2 id={`st-${i}`} className="pb-2 text-lg font-bold">{name} <span className="font-normal">({list.length})</span></h2>
              {list.length === 0 && <Empty>No cases in this stage.</Empty>}
              <ul className="grid gap-2">
                {list.map((c) => {
                  const done = c.stage >= marks().cleared;
                  const edge = done ? "border-l-ok" : typeof c.daysLeft !== "number" ? "border-l-primary" : c.daysLeft < 0 ? "border-l-bad" : c.daysLeft <= DUE_SOON_DAYS ? "border-l-warn" : "border-l-primary";
                  const num = c.reviewNo ?? c.caseNumber ?? c.id.slice(0, 8);
                  return (
                    <li key={c.id} className={`border-2 border-l-8 border-border bg-card p-3 ${edge}`}>
                      <a href={`#/case/${c.id}`} className="usa-link mono inline-block py-0.5 font-bold" onClick={(e) => { e.preventDefault(); go(`/case/${c.id}`); }}>{num}</a>
                      <div className="mt-2 flex flex-wrap gap-1">
                        {done ? <Chip tone="ok">Done</Chip> : typeof c.daysLeft === "number" && <Chip tone={c.daysLeft < 0 ? "bad" : c.daysLeft <= DUE_SOON_DAYS ? "warn" : "neutral"}>{c.daysLeft < 0 ? `${-c.daysLeft} days over` : `${c.daysLeft} days left`}</Chip>}
                        {typeof c.hoursInStage === "number" && <Chip>{c.hoursInStage < 1 ? "Here less than an hour" : c.hoursInStage < 48 ? `Here ${Math.round(c.hoursInStage)} hours` : `Here ${Math.round(c.hoursInStage / 24)} days`}</Chip>}
                      </div>
                      {has("case:move_stage") && <Button variant="outline" size="sm" className="mt-2" onClick={() => setMoving(c)}>Move…<span className="sr-only"> {num} to another stage</span></Button>}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
      {moving && <MoveStage c={moving} stages={stages} onClose={(done) => { setMoving(null); if (done) reload(); }} />}
    </>
  );
}

export function MoveStage({ c, stages, onClose }: { c: BCase; stages: string[]; onClose: (done: boolean) => void }) {
  const [to, setTo] = useState(""); const [reason, setReason] = useState(""); const [busy, setBusy] = useState(false);
  const chk = useCheck([["to", to !== "", "Choose a stage"], ["why", reason.trim().length >= 5, "Write at least 5 characters"]]);
  const submit = async () => {
    setBusy(true);
    try { await api("POST", `/api/cases/${c.id}/move-stage`, { toStage: Number(to), reason: reason.trim(), version: c.version }); toast.success("Case moved"); onClose(true); }
    catch (e) { toast.error((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move case to another stage</DialogTitle>
          <DialogDescription>This is recorded in the case history with your reason. Cases cannot be moved into or out of clearance this way.</DialogDescription>
        </DialogHeader>
        <ErrorSummary errors={chk.errors} />
        <div className="grid gap-6">
          <PickField label="Move to" id={chk.id("to")} error={chk.err("to")} placeholder="Choose a stage" value={to} onChange={setTo} options={stages.map((s, i) => ({ value: String(i), label: s })).filter((_, i) => i !== c.stage)} />
          <AreaField label="Reason" id={chk.id("why")} error={chk.err("why")} hint="Write at least 5 characters." rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button disabled={busy} onClick={chk.submit(submit)}>Move case</Button>
          <Button variant="outline" onClick={() => onClose(false)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
