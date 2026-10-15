// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Post-QA audits and reviewer feedback: the share of finished reviews each kind of auditor checks, the monthly draw, naming an auditor, recording a result, and feedback on reviewers with a monthly report. Vendors and peers see only the audits assigned to them.
 * @see X-14.2; X-14.3
 * @module pages/QaAudits
 * @remarks
 * Data handled: review numbers, offices, reviewer and auditor names, scores and result text; nothing is kept in the browser.
 * Access: sample:manage for the full page; audit:work:assigned for an auditor's own list. The server enforces both.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, CheckRow, Form, PickField, TextField } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, Panel, PageHead } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const TYPES: Record<string, string> = { state: "State QA lead", vendor: "Independent vendor", federal: "Federal reviewer", peer: "Peer reviewer" };

function Result({ a, done }: { a: any; done: () => void }) {
  const [f, setF] = useState({ score: "", result: "", escalate: false, escalationNote: "", auditorName: "" });
  const save = async () => {
    try { await api("POST", `/api/qa/audits/${a.id}/result`, { score: Number(f.score), result: f.result, escalate: f.escalate, ...(f.escalate ? { escalationNote: f.escalationNote } : {}), ...(a.auditorType === "federal" ? { auditorName: f.auditorName || a.auditor } : {}) }); toast.success("Result saved"); done(); } catch (e) { err(e); }
  };
  return (<Form onSubmit={save}>
    {a.auditorType === "federal" && !a.auditor && <TextField label="Federal reviewer's name" value={f.auditorName} onChange={(e) => setF({ ...f, auditorName: e.target.value })} />}
    <TextField label="Score, 0 to 100" inputMode="numeric" value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} />
    <AreaField label="Result" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })} />
    <CheckRow label="Escalate this review" checked={f.escalate} onChange={(v) => setF({ ...f, escalate: v })} />
    {f.escalate && <AreaField label="Why you are escalating" value={f.escalationNote} onChange={(e) => setF({ ...f, escalationNote: e.target.value })} />}
    <Actions><Button type="submit" disabled={f.score === "" || f.result.trim().length < 5}>Save the result</Button></Actions>
  </Form>);
}

function Audits({ lead }: { lead: boolean }) {
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));
  const rows = useApi<any[]>(`/api/qa/audits?period=${period}`, [period]);
  const auditors = useApi<any[]>(lead ? "/api/qa/auditors" : null);
  const [open, setOpen] = useState<string | null>(null);
  const draw = async () => { try { const r = await api<any>("POST", "/api/qa/audits/draw", { period }); toast.success(`Drawn from ${r.finishedReviews} finished reviews`); rows.reload(); } catch (e) { err(e); } };
  const assign = async (id: string, userId: string) => { try { await api("PUT", `/api/qa/audits/${id}/auditor`, { userId }); toast.success("Auditor named"); rows.reload(); } catch (e) { err(e); } };
  if (rows.loading) return <Loading />; if (rows.error) return <ErrorBox e={rows.error} />;
  return (<div>
    <div className="mb-3 flex flex-wrap items-end gap-3"><TextField label="Month" hint="For example 2026-10" value={period} onChange={(e) => setPeriod(e.target.value)} />{lead && <Button onClick={draw}>Draw this month's audits</Button>}</div>
    {!rows.data?.length ? <Empty>No audits for this month.</Empty> : <div className="overflow-x-auto"><Table aria-label="Audits for the chosen month"><TableHeader><TableRow><TableHead>Review</TableHead><TableHead>Office</TableHead>{lead && <TableHead>Reviewer</TableHead>}<TableHead>Auditor type</TableHead><TableHead>Auditor</TableHead><TableHead>Result</TableHead><TableHead /></TableRow></TableHeader><TableBody>
      {rows.data.map((a) => (<TableRow key={a.id}><TableCell>{a.reviewNo}</TableCell><TableCell>{a.office}</TableCell>{lead && <TableCell>{a.reviewer}</TableCell>}<TableCell>{TYPES[a.auditorType]}</TableCell>
        <TableCell>{a.auditor ?? (lead && a.auditorType !== "federal" ? <PickField label="Name an auditor" value="" onChange={(v) => assign(a.id, v)} options={(auditors.data ?? []).map((u) => ({ value: u.id, label: u.name }))} /> : "Not named")}</TableCell>
        <TableCell>{a.status === "done" ? <>{a.score}/100 {a.escalate && <Chip tone="bad">Escalated</Chip>}<div className="text-sm">{a.result}</div></> : "Waiting"}</TableCell>
        <TableCell>{a.status === "drawn" && (open === a.id ? <Result a={a} done={() => { setOpen(null); rows.reload(); }} /> : <Button variant="link" size="sm" onClick={() => setOpen(a.id)}>Record the result</Button>)}</TableCell></TableRow>))}
    </TableBody></Table></div>}
  </div>);
}

function Shares() {
  const s = useApi<any[]>("/api/qa/audit-settings"); const [v, setV] = useState<Record<string, string>>({});
  if (s.loading) return <Loading />; if (s.error) return <ErrorBox e={s.error} />;
  const save = async (t: string) => { try { await api("PUT", "/api/qa/audit-settings", { auditorType: t, percent: Number(v[t]) }); toast.success("Share saved. It applies to the next draw."); s.reload(); } catch (e) { err(e); } };
  return (<div><p className="mb-3 text-sm text-muted-foreground">The share of the month's finished QC reviews each kind of auditor checks. A new share applies to the next draw only.</p>
    {s.data!.map((r) => (<div key={r.auditorType} className="mb-2 flex flex-wrap items-end gap-3"><TextField label={`${TYPES[r.auditorType]}, percent`} inputMode="numeric" value={v[r.auditorType] ?? String(r.percent)} onChange={(e) => setV({ ...v, [r.auditorType]: e.target.value })} /><Button onClick={() => save(r.auditorType)}>Save</Button></div>))}
  </div>);
}

function Feedback() {
  const rep = useApi<any>("/api/qa/feedback/report"); const people = useApi<any[]>("/api/coaching"); const audits = useApi<any[]>("/api/qa/audits");
  const [f, setF] = useState({ reviewerId: "", score: "", escalate: false, note: "", auditId: "" });
  if (rep.loading) return <Loading />; if (rep.error) return <ErrorBox e={rep.error} />;
  const save = async () => { try { await api("POST", "/api/qa/feedback", { reviewerId: f.reviewerId, score: Number(f.score), escalate: f.escalate, ...(f.note ? { note: f.note } : {}), ...(f.auditId ? { auditId: f.auditId } : {}) }); toast.success("Feedback saved"); setF({ reviewerId: "", score: "", escalate: false, note: "", auditId: "" }); rep.reload(); } catch (e) { err(e); } };
  return (<div>
    <Form onSubmit={save} className="mb-4">
      <PickField label="Reviewer" value={f.reviewerId} onChange={(v) => setF({ ...f, reviewerId: v })} options={(people.data ?? []).map((u: any) => ({ value: u.id, label: u.name }))} />
      <PickField label="Audit it came from" optional hint="Leave empty for feedback that is not tied to an audit." value={f.auditId} onChange={(v) => setF({ ...f, auditId: v })} options={(audits.data ?? []).filter((a) => a.status === "done").map((a) => ({ value: a.id, label: `${a.reviewNo}, ${a.score}/100` }))} />
      <TextField label="Accuracy score, 0 to 100" inputMode="numeric" value={f.score} onChange={(e) => setF({ ...f, score: e.target.value })} />
      <AreaField label="Note" optional value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      <CheckRow label="Escalate" checked={f.escalate} onChange={(v) => setF({ ...f, escalate: v })} />
      <Actions><Button type="submit" disabled={!f.reviewerId || f.score === ""}>Save the feedback</Button></Actions>
    </Form>
    <h3 className="mb-1 font-semibold">By reviewer and month</h3>
    {!rep.data.groups.length ? <Empty>No feedback yet.</Empty> : <div className="overflow-x-auto"><Table aria-label="Feedback given, by reviewer and month"><TableHeader><TableRow><TableHead>Reviewer</TableHead><TableHead>Month</TableHead><TableHead>Feedback given</TableHead><TableHead>Average score</TableHead><TableHead>Escalated</TableHead></TableRow></TableHeader><TableBody>
      {rep.data.groups.map((g: any) => (<TableRow key={g.reviewerId + g.month}><TableCell>{g.reviewer}</TableCell><TableCell>{g.month}</TableCell><TableCell>{g.count}</TableCell><TableCell>{g.averageScore}</TableCell><TableCell>{g.escalated}</TableCell></TableRow>))}
    </TableBody></Table></div>}
  </div>);
}

export default function QaAudits() {
  const lead = has("sample:manage");
  return (<div>
    <PageHead title="Post-QA audits" sub="Finished QC reviews are checked after the fact. The auditor records a score, a result and any escalation." />
    <Panel>{lead ? (<Tabs defaultValue="audits"><TabsList><TabsTrigger value="audits">Audits</TabsTrigger><TabsTrigger value="shares">Shares</TabsTrigger><TabsTrigger value="feedback">Reviewer feedback</TabsTrigger></TabsList>
      <TabsContent value="audits"><Audits lead /></TabsContent><TabsContent value="shares"><Shares /></TabsContent><TabsContent value="feedback"><Feedback /></TabsContent></Tabs>) : <Audits lead={false} />}</Panel>
  </div>);
}
