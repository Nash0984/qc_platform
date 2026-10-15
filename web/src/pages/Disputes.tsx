// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Tracks disagreements with Regional Office findings: the 20-day arbitration clock, the document packet, revised letters, arbitration request, accepting the finding, and the arbitrator's decision.
 * @module pages/Disputes
 * @see Handbook 310 section 1421
 * @see Handbook 310 section 1440
 * @remarks
 * Data handled: Review numbers, office, dates and free-text findings and reasons; no household identifiers.
 * Access: dispute:respond or dispute:decide to open the page. Starting and recording the clock follows the server; requesting arbitration, closing and recording the decision need dispute:decide with step-up.
 */
import { useState } from "react";
import { api, has, fmtD, marks, cite } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { AreaField, PickField, TextField } from "@/components/app/form";
import { Table, TableCaption, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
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
      <Panel title="What to send with the request" hint={cite("dispute_request")}>
        <ul className="space-y-2">{d.packetItems.map((t: string, i: number) => <li key={i} className="flex items-start gap-2 text-sm"><Checkbox id={`pk-${i}`} checked={!!d.packet[String(i)]} disabled={d.status !== "Informal resolution"} onCheckedChange={(v) => run(() => api("PUT", `/api/disputes/${id}/packet`, { ...d.packet, [String(i)]: !!v }), "Saved")} /><Label htmlFor={`pk-${i}`} className="font-normal leading-snug">{t}</Label></li>)}</ul>
        <p className="mt-2 text-xs text-muted-foreground">{done} of {d.packetItems.length} confirmed. Missing documents can lose the case, but more may be sent within the 20 days.</p>
      </Panel>
      {d.status === "Informal resolution" && <>
        <Panel title="Revised findings letter" hint="Starts a new 20 days"><div className="grid gap-3 sm:grid-cols-2">
          <TextField label="Date received" type="date" value={f.letterReceived} onChange={set("letterReceived")} />
          <TextField label="What the revised finding says" value={f.finding} onChange={set("finding")} /></div>
          <Button className="mt-3" variant="outline" onClick={() => run(() => api("POST", `/api/disputes/${id}/revised-letter`, { letterReceived: f.letterReceived, finding: f.finding }), "New period started")}>Record revised letter</Button></Panel>
        {decide && <Panel title="Request arbitration" hint="Requests go to the arbitrator by email; this records it. Nothing is sent from here.">
          <div className="grid gap-3 sm:grid-cols-3">
            <TextField label="Date of request" type="date" value={f.requestDate} onChange={set("requestDate")} />
            <PickField label="That date is" value={f.basis} onChange={(v) => setF({ ...f, basis: v || "email received" })} options={[{ value: "email received", label: "The day the email reached the arbitrator" }, { value: "postmark", label: "The postmark" }]} />
            <TextField label="Copy sent to regional office on" type="date" value={f.regionCopiedOn} onChange={set("regionCopiedOn")} /></div>
          <AreaField className="mt-3" label="Why the State disagrees" value={f.reason} onChange={set("reason")} />
          <Button className="mt-3" onClick={() => run(() => stepUp(() => api("POST", `/api/disputes/${id}/arbitration-request`, { requestDate: f.requestDate, basis: f.basis, regionCopiedOn: f.regionCopiedOn, reason: f.reason })), "Arbitration request recorded")}>Record arbitration request</Button></Panel>}
        {decide && <Panel title="Accept the regional finding"><TextField label="Reason" value={f.closeReason} onChange={set("closeReason")} />
          <Button className="mt-3" variant="outline" onClick={() => run(() => stepUp(() => api("POST", `/api/disputes/${id}/close`, { reason: f.closeReason })), "Closed")}>Close without arbitration</Button></Panel>}
      </>}
      {d.status === "Arbitration requested" && <Panel title="Request sent"><p className="text-sm">Dated {fmtD(d.requestDate)} ({d.requestBasis}); regional office copied {fmtD(d.regionCopiedOn)}. {d.requestReason}</p>
        {decide && <div className="mt-3 space-y-3"><p className="text-sm font-medium">Record the arbitrator's decision (final)</p>
          <div className="grid gap-3 sm:grid-cols-2"><PickField label="Decision" value={f.decision} onChange={(v) => setF({ ...f, decision: v || "State finding upheld" })} options={["State finding upheld", "Regional finding upheld", "Alternate finding"].map((x) => ({ value: x, label: x }))} />
            <TextField label="Date of decision" type="date" value={f.decisionDate} onChange={set("decisionDate")} /></div>
          <AreaField label="Arbitrator's reasoning, in short" value={f.note} onChange={set("note")} />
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
  const eligible = (cases.data ?? []).filter((c: any) => c.stage >= marks().cleared);
  return (
    <>
      <PageHead title="Disputes and arbitration" sub="Disagreements with regional findings. The State has 20 calendar days from the day after it receives the findings letter to ask for arbitration. Talking to the region does not stop that clock." />
      <Panel title="Record a regional findings letter that disagrees with the State" className="mb-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <PickField label="Review" placeholder="Choose a cleared review" value={f.caseId} onChange={(v) => setF({ ...f, caseId: v })} options={eligible.map((c: any) => ({ value: c.id, label: `${c.reviewNo} · ${c.head}` }))} />
          <TextField label="Letter received" type="date" value={f.letterReceived} onChange={(e) => setF({ ...f, letterReceived: e.target.value })} />
          <TextField label="State disposed of the review on (if no clearance date)" type="date" value={f.disposedOn} onChange={(e) => setF({ ...f, disposedOn: e.target.value })} />
          <TextField label="What the region disagrees with" value={f.finding} onChange={(e) => setF({ ...f, finding: e.target.value })} /></div>
        <Button className="mt-3" onClick={async () => { try { const b: any = { letterReceived: f.letterReceived, finding: f.finding }; if (f.disposedOn) b.disposedOn = f.disposedOn; const r: any = await api("POST", `/api/cases/${f.caseId}/disputes`, b); setF({ caseId: "", letterReceived: "", finding: "", disposedOn: "" }); await reload(); setOpen(r.id); } catch (e) { toast.error((e as Error).message); } }}>Start the clock</Button>
      </Panel>
      <Panel className="overflow-x-auto p-0">
        <Table><TableCaption className="sr-only">Regional findings disputes and their deadlines</TableCaption><TableHeader><TableRow>{["Review", "Office", "Letter received", "Last day to request", "Status", ""].map((h) => <TableHead key={h}>{h || <span className="sr-only">Actions</span>}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{(data ?? []).map((d) => <TableRow key={d.id}><TableCell className="mono">{d.reviewNo}</TableCell><TableCell>{d.office}</TableCell><TableCell>{fmtD(d.letterReceived)}</TableCell><TableCell>{fmtD(d.lastDay)}</TableCell><TableCell>{clockChip(d)}</TableCell><TableCell><Button size="sm" variant="outline" onClick={() => setOpen(d.id)}>Open</Button></TableCell></TableRow>)}
            {!data?.length && <TableRow><TableCell colSpan={6}><Empty>No disputes are open. Start one above when a Regional Office finding is disputed.</Empty></TableCell></TableRow>}</TableBody></Table>
      </Panel>
      <Dialog open={open !== null} onOpenChange={(o) => !o && setOpen(null)}><DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>Dispute</DialogTitle><DialogDescription>Records the State's side. The regional office and the arbitrator are outside parties.</DialogDescription></DialogHeader>
        {open && <Detail id={open} close={() => setOpen(null)} reload={reload} />}</DialogContent></Dialog>
    </>
  );
}
