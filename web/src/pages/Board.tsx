import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AreaField, PickField } from "@/components/app/form";
import { Chip, PageHead, Loading, ErrorBox, Empty } from "@/components/app/bits";

type BCase = { id: string; caseNumber?: string; reviewNo?: string; stage: number; hoursInStage?: number; daysLeft?: number; due?: string; reviewerId?: string | null; stageName?: string; version: number };

/** Live board: every open case in its stage. Refreshes when the server reports a change. */
export default function Board({ go }: { go: (to: string) => void }) {
  const { data, error, loading, reload } = useApi<{ stages: string[]; cases: BCase[] }>("/api/board", []);
  const [live, setLive] = useState(false);
  const [moving, setMoving] = useState<BCase | null>(null);
  useEffect(() => {
    const es = new EventSource("/api/board/stream");
    es.onopen = () => setLive(true); es.onerror = () => setLive(false); es.onmessage = () => reload();
    return () => es.close();
  }, [reload]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const stages = data?.stages ?? [];
  return (
    <>
      <PageHead title="Live board" sub="Every open case by stage. The board updates when work moves." actions={<Chip tone={live ? "ok" : "warn"}>{live ? "Live" : "Reconnecting. Showing the last update."}</Chip>} />
      <div className="grid gap-3 md:grid-cols-3 xl:grid-cols-5">
        {stages.map((name, i) => {
          const list = (data?.cases ?? []).filter((c) => c.stage === i);
          return (
            <section key={name} aria-labelledby={`st-${i}`} className="rounded border bg-secondary/40 p-2">
              <h2 id={`st-${i}`} className="px-1 pb-2 text-sm font-semibold">{name} <span className="font-normal text-muted-foreground">({list.length})</span></h2>
              {list.length === 0 && <Empty>No cases</Empty>}
              <ul className="space-y-2">
                {list.map((c) => (
                  <li key={c.id} className="rounded border bg-card p-3 text-sm">
                    <Button variant="link" className="h-auto p-0 font-bold" onClick={() => go(`/case/${c.id}`)}>{c.reviewNo ?? c.caseNumber ?? c.id.slice(0, 8)}</Button>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {typeof c.daysLeft === "number" && <Chip tone={c.daysLeft < 0 ? "bad" : c.daysLeft <= 14 ? "warn" : "neutral"}>{c.daysLeft < 0 ? `${-c.daysLeft} days over` : `${c.daysLeft} days left`}</Chip>}
                      {typeof c.hoursInStage === "number" && <Chip>{c.hoursInStage} h in stage</Chip>}
                    </div>
                    {has("case:move_stage") && <Button variant="ghost" size="sm" className="mt-1 -ml-3 h-9 text-primary" onClick={() => setMoving(c)}>Move…<span className="sr-only"> {c.reviewNo ?? c.caseNumber} to another stage</span></Button>}
                  </li>
                ))}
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
  const ok = to !== "" && reason.trim().length >= 5;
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
        <div className="space-y-4">
          <PickField label="Move to" placeholder="Choose a stage" value={to} onChange={setTo} options={stages.map((s, i) => ({ value: String(i), label: s })).filter((_, i) => i !== c.stage)} />
          <AreaField label="Reason" hint="Write at least 5 characters." rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button disabled={!ok || busy} onClick={submit}>Move case</Button>
          <Button variant="outline" onClick={() => onClose(false)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
