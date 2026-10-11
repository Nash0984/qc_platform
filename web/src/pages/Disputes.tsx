import { useState } from "react";
import { api, has, fmtD } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

const clockChip = (d: any) => {
  if (d.status !== "Informal resolution") return <Chip tone="neutral">{d.status}</Chip>;
  if (!d.windowOpen) return <Chip tone="bad">No time left to request</Chip>;
  if (d.overdue) return <Chip tone="bad">{Math.abs(d.daysRemaining)} days past the last day</Chip>;
  return <Chip tone={d.daysRemaining <= 5 ? "warn" : "neutral"}>{d.daysRemaining} days left to request</Chip>;
};

function Detail({ id, close, reload }: { id: string; close: () => void; reload: () => void }) {
  const { data: d, error, loading, reload: again } = useApi<any>(`/api/disputes/${id}`);
  const stepUp = useStepUp();
  const [f, setF] = useState({ requestDate: "", basis: "email received", regionCopiedOn: "", reason: "", decision: "Regional finding upheld", decisionDate: "", note: "", letterReceived: "", finding: "", closeReason: "" });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const decide = has("dispute:decide");
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.success(ok); await again(); reload(); } catch (e) { toast.error((e as Error).message); } };
  const done = Object.values(d.packet).filter(Boolean).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">{clockChip(d)}<span className="text-sm text-muted-foreground">Last day to request: <b>{fmtD(d.lastDay)}</b>{d.extendedFrom && ` (moved from ${fmtD(d.extendedFrom)}, a weekend or holiday)`}</span></div>
      <p className="text-sm">Findings letter received <b>{fmtD(d.letterReceived)}</b>. Day 1 is the next day. Disposition was <b>{d.daysLateDisposition}</b> day{d.daysLateDisposition === 1 ? "" : "s"} late{d.daysLateDisposition ? `, so ${d.daysLateDisposition} day${d.daysLateDisposition === 1 ? "" : "s"} come off the 20.` : "."}</p>
      <Panel title="Regional findings"><ul className="space-y-1 text-sm">{d.letters.map((l: any, i: number) => <li key={i}><span className="mono text-xs">{fmtD(l.received)}</span> · {l.finding}</li>)}</ul></Panel>
      <Panel title="What to send with the request" hint="Handbook 310 section 1421">
        <ul className="space-y-2">{d.packetItems.map((t: string, i: number) => <li key={i} className="flex items-start gap-2 text-sm"><Checkbox id={`pk-${i}`} checked={!!d.packet[String(i)]} disabled={d.status !== "Informal resolution"} onCheckedChange={(v) => run(() => api("PUT", `/api/disputes/${id}/packet`, { ...d.packet, [String(i)]: !!v }), "Saved")} /><Label htmlFor={`pk-${i}`} className="font-normal leading-snug">{t}</Label></li>)}</ul>
        <p className="mt-2 text-xs text-muted-foreground">{done} of {d.packetItems.length} confirmed. Missing documents can lose the case, but more may be sent within the 20 days.</p>
      </Panel>
      {d.status === "Informal resolution" && <>
        <Panel title="Revised findings letter" hint="Starts a new 20 days"><div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label htmlFor="rl-d">Date received</Label><Input id="rl-d" type="date" value={f.letterReceived} onChange={set("letterReceived")} /></div>
          <div className="space-y-1.5"><Label htmlFor="rl-f">What the revised finding says</Label><Input id="rl-f" value={f.finding} onChange={set("finding")} /></div></div>
          <Button className="mt-3" variant="outline" onClick={() => run(() => api("POST", `/api/disputes/${id}/revised-letter`, { letterReceived: f.letterReceived, finding: f.finding }), "New period started")}>Record revised letter</Button></Panel>
        {decide && <Panel title="Request arbitration" hint="Requests go to the arbitrator by e-mail; this records it. Nothing is sent from here.">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5"><Label htmlFor="ar-d">Date of request</Label><Input id="ar-d" type="date" value={f.requestDate} onChange={set("requestDate")} /></div>
            <div className="space-y-1.5"><Label htmlFor="ar-b">That date is</Label><select id="ar-b" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={f.basis} onChange={set("basis")}><option value="email received">the day the e-mail reached the arbitrator</option><option value="postmark">the postmark</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="ar-c">Copy sent to regional office on</Label><Input id="ar-c" type="date" value={f.regionCopiedOn} onChange={set("regionCopiedOn")} /></div></div>
          <div className="mt-3 space-y-1.5"><Label htmlFor="ar-r">Why the State disagrees</Label><Textarea id="ar-r" value={f.reason} onChange={set("reason")} /></div>
          <Button className="mt-3" onClick={() => run(() => stepUp(() => api("POST", `/api/disputes/${id}/arbitration-request`, { requestDate: f.requestDate, basis: f.basis, regionCopiedOn: f.regionCopiedOn, reason: f.reason })), "Arbitration request recorded")}>Record arbitration request</Button></Panel>}
        {decide && <Panel title="Accept the regional finding"><div className="space-y-1.5"><Label htmlFor="cl-r">Reason</Label><Input id="cl-r" value={f.closeReason} onChange={set("closeReason")} /></div>
          <Button className="mt-3" variant="outline" onClick={() => run(() => stepUp(() => api("POST", `/api/disputes/${id}/close`, { reason: f.closeReason })), "Closed")}>Close without arbitration</Button></Panel>}
      </>}
      {d.status === "Arbitration requested" && <Panel title="Request sent"><p className="text-sm">Dated {fmtD(d.requestDate)} ({d.requestBasis}); regional office copied {fmtD(d.regionCopiedOn)}. {d.requestReason}</p>
        {decide && <div className="mt-3 space-y-3"><p className="text-sm font-medium">Record the arbitrator's decision (final)</p>
          <div className="grid gap-3 sm:grid-cols-2"><div className="space-y-1.5"><Label htmlFor="dc-d">Decision</Label><select id="dc-d" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={f.decision} onChange={set("decision")}><option>State finding upheld</option><option>Regional finding upheld</option><option>Alternate finding</option></select></div>
            <div className="space-y-1.5"><Label htmlFor="dc-t">Date of decision</Label><Input id="dc-t" type="date" value={f.decisionDate} onChange={set("decisionDate")} /></div></div>
          <div className="space-y-1.5"><Label htmlFor="dc-n">Arbitrator's reasoning, in short</Label><Textarea id="dc-n" value={f.note} onChange={set("note")} /></div>
          <Button onClick={() => run(() => stepUp(() => api("POST", `/api/disputes/${id}/decision`, { decision: f.decision, decisionDate: f.decisionDate, note: f.note })), "Decision recorded")}>Record decision</Button></div>}</Panel>}
      {d.status === "Decided" && <Panel title="Decision"><p className="text-sm"><b>{d.decision}</b> on {fmtD(d.decisionDate)}. {d.decisionNote}</p><p className="mt-1 text-xs text-muted-foreground">The arbitrator's decision is final. The regional office then changes the finding or disposition as needed (Handbook 310 section 1440).</p></Panel>}
      {d.status === "Closed" && <Panel title="Closed without arbitration"><p className="text-sm">{d.closedReason}</p></Panel>}
      <Button variant="outline" onClick={close}>Back to list</Button>
    </div>
  );
}

export default function Disputes() {
  const { data, error, loading, reload } = useApi<any[]>("/api/disputes");
  const cases = useApi<any[]>("/api/cases");
  const [open, setOpen] = useState<string | null>(null);
  const [f, setF] = useState({ caseId: "", letterReceived: "", finding: "", disposedOn: "" });
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const eligible = (cases.data ?? []).filter((c: any) => c.stage >= 5);
  return (
    <>
      <PageHead title="Disputes and arbitration" sub="Disagreements with regional findings. The State has 20 calendar days from the day after it receives the findings letter to ask for arbitration. Talking to the region does not stop that clock." />
      <Panel title="Record a regional findings letter that disagrees with the State" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5"><Label htmlFor="dp-c">Review</Label><select id="dp-c" className="h-9 w-full rounded-md border bg-background px-2 text-sm" value={f.caseId} onChange={(e) => setF({ ...f, caseId: e.target.value })}><option value="">Choose a cleared review</option>{eligible.map((c: any) => <option key={c.id} value={c.id}>{c.reviewNo} · {c.head}</option>)}</select></div>
          <div className="space-y-1.5"><Label htmlFor="dp-d">Letter received</Label><Input id="dp-d" type="date" value={f.letterReceived} onChange={(e) => setF({ ...f, letterReceived: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="dp-x">State disposed of the review on (if no clearance date)</Label><Input id="dp-x" type="date" value={f.disposedOn} onChange={(e) => setF({ ...f, disposedOn: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="dp-f">What the region disagrees with</Label><Input id="dp-f" value={f.finding} onChange={(e) => setF({ ...f, finding: e.target.value })} /></div></div>
        <Button className="mt-3" onClick={async () => { try { const b: any = { letterReceived: f.letterReceived, finding: f.finding }; if (f.disposedOn) b.disposedOn = f.disposedOn; const r: any = await api("POST", `/api/cases/${f.caseId}/disputes`, b); setF({ caseId: "", letterReceived: "", finding: "", disposedOn: "" }); await reload(); setOpen(r.id); } catch (e) { toast.error((e as Error).message); } }}>Start the clock</Button>
      </Panel>
      <Panel className="overflow-x-auto p-0">
        <Table><TableHeader><TableRow>{["Review", "Office", "Letter received", "Last day to request", "Status", ""].map((h) => <TableHead key={h}>{h || <span className="sr-only">Actions</span>}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{(data ?? []).map((d) => <TableRow key={d.id}><TableCell className="mono">{d.reviewNo}</TableCell><TableCell>{d.office}</TableCell><TableCell>{fmtD(d.letterReceived)}</TableCell><TableCell>{fmtD(d.lastDay)}</TableCell><TableCell>{clockChip(d)}</TableCell><TableCell><Button size="sm" variant="outline" onClick={() => setOpen(d.id)}>Open</Button></TableCell></TableRow>)}
            {!data?.length && <TableRow><TableCell colSpan={6}><Empty>No disputes recorded.</Empty></TableCell></TableRow>}</TableBody></Table>
      </Panel>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Dispute</DialogTitle><DialogDescription>Records the State's side. The regional office and the arbitrator are outside parties.</DialogDescription></DialogHeader>
        {open && <Detail id={open} close={() => setOpen(null)} reload={reload} />}</DialogContent></Dialog>
    </>
  );
}
