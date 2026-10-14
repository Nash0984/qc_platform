// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Corrective action plans: add a plan, see its status, due date and history, and move it through draft, submitted, approved, in progress and closed, or withdraw it with a reason. Late plans are marked.
 * @module pages/CorrectiveActions
 * @see X-18
 * @remarks
 * Data handled: plan titles, offices, elements, owners and notes; no client data.
 * Access: Viewing needs ca:read; adding and moving need ca:write. The server enforces both, including that a plan's writer cannot approve it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { TextField, AreaField, ErrorSummary, Form, Actions as FormActions, useCheck } from "@/components/app/form";
import { PageHead, Panel, Loading, ErrorBox, Empty, Chip } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Plan = { id: string; title: string; description?: string | null; office?: string | null; element?: string | null; owner?: string | null; due?: string | null; status: string; daysLeft: number | null; flag: "overdue" | "due_soon" | null; moves: string[] };
const STATUS: Record<string, string> = { draft: "Draft", submitted: "Waiting for approval", approved: "Approved", in_progress: "In progress", closed: "Closed", withdrawn: "Withdrawn" };
const MOVE: Record<string, string> = { submitted: "Submit for approval", approved: "Approve", draft: "Return to draft", in_progress: "Start work", closed: "Close", withdrawn: "Withdraw" };
const NEEDS_NOTE = ["draft", "withdrawn"];

/** Corrective action plans. */
export default function CorrectiveActions() {
  const { data, error, loading, reload } = useApi<Plan[]>("/api/corrective-actions");
  const [f, setF] = useState({ title: "", office: "", element: "", owner: "", due: "", description: "" });
  const [moving, setMoving] = useState<Plan | null>(null);
  const [seeing, setSeeing] = useState<Plan | null>(null);
  const chk = useCheck([["title", f.title.trim().length >= 3, "Enter a title of at least 3 characters"]]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  const late = (data ?? []).filter((p) => p.flag === "overdue").length;
  return (
    <>
      <PageHead title="Corrective actions" sub="Plans that come from finalized results. They cannot change a finding." />
      {late > 0 && <p role="status" className="mb-4 border-2 border-bad p-3 font-bold">{late} {late === 1 ? "plan is" : "plans are"} past the due date.</p>}
      {has("ca:write") && <Panel title="New plan" className="mb-4">
        <Form check={chk} onSubmit={chk.submit(async () => {
          try { const b: Record<string, string> = { title: f.title.trim() }; (["office", "element", "owner", "due", "description"] as const).forEach((k) => f[k] && (b[k] = f[k].trim())); await api("POST", "/api/corrective-actions", b); setF({ title: "", office: "", element: "", owner: "", due: "", description: "" }); toast.success("Plan added as a draft"); reload(); }
          catch (e) { toast.error((e as Error).message); }
        })}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <TextField id={chk.id("title")} label="Title" value={f.title} onChange={set("title")} error={chk.err("title")} />
            <TextField label="Office" optional value={f.office} onChange={set("office")} />
            <TextField label="Element" optional hint="For example 311" value={f.element} onChange={set("element")} />
            <TextField label="Owner" optional value={f.owner} onChange={set("owner")} />
            <TextField label="Due date" optional hint="Needed before you submit" type="date" value={f.due} onChange={set("due")} />
          </div>
          <FormActions><Button type="submit">Add plan</Button></FormActions>
        </Form>
      </Panel>}
      <Panel className="overflow-x-auto p-0">
        <Table aria-label="Corrective action plans">
          <TableHeader><TableRow>{["Plan", "Office", "Element", "Owner", "Due", "Status", "Actions"].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>
            {(data ?? []).map((p) => (
              <TableRow key={p.id}>
                <TableCell>{p.title}</TableCell><TableCell>{p.office}</TableCell><TableCell>{p.element}</TableCell><TableCell>{p.owner}</TableCell>
                <TableCell>{p.due ? fmtD(p.due) : ""} {p.flag === "overdue" && <Chip tone="bad">{-(p.daysLeft ?? 0)} days over</Chip>}{p.flag === "due_soon" && <Chip tone="warn">{p.daysLeft} days left</Chip>}</TableCell>
                <TableCell><Chip>{STATUS[p.status] ?? p.status}</Chip></TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-1">
                    {p.moves.map((m) => <Button key={m} size="sm" variant="outline" onClick={() => setMoving({ ...p, moves: [m] })}>{MOVE[m]}<span className="sr-only"> {p.title}</span></Button>)}
                    <Button size="sm" variant="outline" onClick={() => setSeeing(p)}>History<span className="sr-only"> of {p.title}</span></Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {!data?.length && <TableRow><TableCell colSpan={7}><Empty>No plans yet. People with permission can add one above.</Empty></TableCell></TableRow>}
          </TableBody>
        </Table>
      </Panel>
      {moving && <MovePlan p={moving} onClose={(done) => { setMoving(null); if (done) reload(); }} />}
      {seeing && <History p={seeing} onClose={() => setSeeing(null)} />}
    </>
  );
}

function MovePlan({ p, onClose }: { p: Plan; onClose: (done: boolean) => void }) {
  const to = p.moves[0];
  const [note, setNote] = useState(""); const [due, setDue] = useState(p.due ?? ""); const [busy, setBusy] = useState(false); const [err, setErr] = useState("");
  const need = NEEDS_NOTE.includes(to);
  const askDue = to === "submitted";
  const chk = useCheck([["note", !need || note.trim().length >= 5, "Write at least 5 characters"], ["due", !askDue || due !== "", "Enter a due date"]]);
  const go = async () => {
    setBusy(true);
    try { await api("POST", `/api/corrective-actions/${p.id}/move`, { to, note: note.trim() || undefined, due: askDue ? due : undefined }); toast.success(`${p.title}: ${STATUS[to].toLowerCase()}`); onClose(true); }
    catch (e) { setErr((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent>
        <DialogHeader><DialogTitle>{MOVE[to]}</DialogTitle><DialogDescription>{p.title}. This is recorded in the plan history.</DialogDescription></DialogHeader>
        <ErrorSummary errors={chk.errors} />
        {err && <p role="alert" className="border-2 border-bad p-2 font-bold">{err}</p>}
        {askDue && <TextField id={chk.id("due")} label="Due date" type="date" value={due} onChange={(e) => setDue(e.target.value)} error={chk.err("due")} />}
        <AreaField label={need ? "Reason" : "Note"} optional={!need} id={chk.id("note")} error={chk.err("note")} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        <DialogFooter><Button disabled={busy} onClick={chk.submit(go)}>{MOVE[to]}</Button><Button variant="outline" onClick={() => onClose(false)}>Cancel</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function History({ p, onClose }: { p: Plan; onClose: () => void }) {
  const { data, error, loading } = useApi<{ from: string | null; to: string; note: string | null; byName: string | null; at: string }[]>(`/api/corrective-actions/${p.id}/history`, [p.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>History</DialogTitle><DialogDescription>{p.title}</DialogDescription></DialogHeader>
        {loading ? <Loading /> : error ? <ErrorBox e={error} /> : (
          <ol className="grid gap-2">{(data ?? []).map((e, i) => <li key={i} className="border-2 border-border p-2 text-sm"><b>{STATUS[e.to] ?? e.to}</b>{e.from ? ` (from ${(STATUS[e.from] ?? e.from).toLowerCase()})` : ""}, {e.byName ?? "someone"}, {new Date(e.at).toLocaleString()}{e.note ? `. ${e.note}` : ""}</li>)}</ol>
        )}
        <DialogFooter><Button variant="outline" onClick={onClose}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
