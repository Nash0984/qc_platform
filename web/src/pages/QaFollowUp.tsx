// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QA follow-up: errors and corrections, QA error rates, who owes what, and the State's list of causes. Workers see only the corrections they owe.
 * @see X-2.3; X-2.4; X-2.5; X-2.7
 * @module pages/QaFollowUp
 * @remarks
 * Data handled: staff references, finding elements and amounts, correction text; nothing is kept in the browser.
 * Access: sample:manage for the full page; finding:read:own or finding:read:team for the worker's own list. The server enforces both.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, Form, TextField } from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const pct = (r: number | null) => (r == null ? "No finished reviews" : `${(r * 100).toFixed(1)}%`);
const usd = (c: number) => `$${(c / 100).toFixed(2)}`;
const today = () => new Date().toISOString().slice(0, 10);

function Corrections({ url }: { url: string }) {
  const rows = useApi<any[]>(url);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  if (rows.loading) return <Loading />; if (rows.error) return <ErrorBox e={rows.error} />;
  const save = async (id: string) => { try { await api("POST", `/api/qa/errors/${id}/correction`, { text }); toast.success("Correction logged"); setOpen(null); setText(""); rows.reload(); } catch (e) { err(e); } };
  if (!rows.data?.length) return <Empty>No QA errors yet.</Empty>;
  return (
    <div className="overflow-x-auto"><Table aria-label="QA errors waiting for a correction"><TableHeader><TableRow><TableHead>Due</TableHead><TableHead>Worker</TableHead><TableHead>Office</TableHead><TableHead>Element</TableHead><TableHead>Amount</TableHead><TableHead>Cause</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader><TableBody>
      {rows.data.map((e) => (<TableRow key={e.id}><TableCell>{e.due} {e.status === "open" && e.due < today() && <Chip tone="bad">Late</Chip>}</TableCell><TableCell>{e.workerRef}</TableCell><TableCell>{e.office}</TableCell><TableCell>{e.element}</TableCell><TableCell>{usd(e.amountCents)}</TableCell><TableCell>{e.cause}</TableCell>
        <TableCell>{e.status === "open" ? "Open" : `Corrected: ${e.correction}`}</TableCell>
        <TableCell>{e.status === "open" && (open === e.id
          ? <Form onSubmit={() => save(e.id)}><AreaField label="What was done to correct it" value={text} onChange={(x) => setText(x.target.value)} /><Actions><Button type="submit" disabled={text.trim().length < 5}>Log the correction</Button><Button type="button" variant="outline" onClick={() => setOpen(null)}>Cancel</Button></Actions></Form>
          : <Button variant="link" size="sm" onClick={() => setOpen(e.id)}>Log the correction</Button>)}</TableCell></TableRow>))}
    </TableBody></Table></div>
  );
}

function RateTable({ title, rows }: { title: string; rows: any[] }) {
  return (<div className="mb-4 overflow-x-auto"><h3 className="mb-1 font-semibold">{title}</h3>{!rows?.length ? <Empty>No finished QA reviews.</Empty> : (
    <Table aria-label="Finished QA reviews and error rates by group"><TableHeader><TableRow><TableHead>Group</TableHead><TableHead>Finished reviews</TableHead><TableHead>With an error</TableHead><TableHead>Error rate</TableHead></TableRow></TableHeader><TableBody>
      {rows.map((r) => (<TableRow key={r.key}><TableCell>{r.key}</TableCell><TableCell>{r.reviews}</TableCell><TableCell>{r.withError}</TableCell><TableCell>{pct(r.rate)}</TableCell></TableRow>))}
    </TableBody></Table>)}</div>);
}

function Rates() {
  const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  const r = useApi<any>(`/api/qa/report?${from ? `from=${from}&` : ""}${to ? `to=${to}` : ""}`, [from, to]);
  if (r.loading) return <Loading />; if (r.error) return <ErrorBox e={r.error} />;
  return (<div>
    <div className="mb-3 flex flex-wrap gap-3"><TextField label="From month" hint="For example 2026-01" value={from} onChange={(e) => setFrom(e.target.value)} /><TextField label="To month" value={to} onChange={(e) => setTo(e.target.value)} /></div>
    <p className="mb-3 text-sm text-muted-foreground">An error rate is finished QA reviews with at least one recorded error, over all finished QA reviews. Office stands in for locality.</p>
    <RateTable title="By month" rows={r.data.trend} /><RateTable title="By office" rows={r.data.byOffice} /><RateTable title="By unit" rows={r.data.byUnit} /><RateTable title="By worker" rows={r.data.byWorker} />
    <h3 className="mb-1 font-semibold">Errors by cause</h3>{!r.data.byCause.length ? <Empty>No errors recorded.</Empty> : <ul className="list-disc pl-5">{r.data.byCause.map((c: any) => <li key={c.cause}>{c.cause}: {c.n}</li>)}</ul>}
  </div>);
}

function Accountability() {
  const a = useApi<any>("/api/qa/accountability");
  if (a.loading) return <Loading />; if (a.error) return <ErrorBox e={a.error} />;
  return (<div>
    <h3 className="mb-1 font-semibold">Corrections owed, by person</h3>
    {!a.data.corrections.length ? <Empty>No open QA corrections.</Empty> : <div className="mb-4 overflow-x-auto"><Table aria-label="Open QA corrections by worker"><TableHeader><TableRow><TableHead>Owner</TableHead><TableHead>Open</TableHead><TableHead>Late</TableHead><TableHead>Oldest (days)</TableHead></TableRow></TableHeader><TableBody>
      {a.data.corrections.map((c: any) => (<TableRow key={c.owner}><TableCell>{c.owner}</TableCell><TableCell>{c.open}</TableCell><TableCell>{c.late}</TableCell><TableCell>{c.oldestDays}</TableCell></TableRow>))}</TableBody></Table></div>}
    <h3 className="mb-1 font-semibold">Corrective action plans not yet closed</h3>
    {!a.data.plans.length ? <Empty>No open plans.</Empty> : <div className="overflow-x-auto"><Table aria-label="Corrective action plans not yet closed"><TableHeader><TableRow><TableHead>Plan</TableHead><TableHead>Owner</TableHead><TableHead>Status</TableHead><TableHead>Due</TableHead><TableHead>Age (days)</TableHead></TableRow></TableHeader><TableBody>
      {a.data.plans.map((x: any) => (<TableRow key={x.id}><TableCell>{x.title}</TableCell><TableCell>{x.owner ?? "No owner"}</TableCell><TableCell>{x.status}</TableCell><TableCell>{x.due ?? "None"} {x.late && <Chip tone="bad">Late</Chip>}</TableCell><TableCell>{x.ageDays}</TableCell></TableRow>))}</TableBody></Table></div>}
  </div>);
}

function Causes() {
  const c = useApi<any[]>("/api/qa/causes?all=1"); const [name, setName] = useState("");
  if (c.loading) return <Loading />; if (c.error) return <ErrorBox e={c.error} />;
  const add = async () => { try { await api("POST", "/api/qa/causes", { name }); setName(""); c.reload(); } catch (e) { err(e); } };
  const flip = async (x: any) => { try { await api("PUT", `/api/qa/causes/${x.id}`, { active: !x.active }); c.reload(); } catch (e) { err(e); } };
  return (<div>
    <p className="mb-3 text-sm text-muted-foreground">The causes a QA error can be tagged with. A cause that is no longer used is retired, not deleted, so past reports still group by it.</p>
    <ul className="mb-3">{c.data?.map((x) => (<li key={x.id} className="flex items-center gap-3 py-1"><span>{x.name}{!x.active && " (retired)"}</span><Button variant="link" size="sm" onClick={() => flip(x)}>{x.active ? "Retire" : "Use again"}</Button></li>))}</ul>
    <Form onSubmit={add}><TextField label="New cause" value={name} onChange={(e) => setName(e.target.value)} /><Actions><Button type="submit" disabled={name.trim().length < 2}>Add the cause</Button></Actions></Form>
  </div>);
}

export default function QaFollowUp() {
  const manage = has("sample:manage");
  return (
    <div>
      <PageHead title="QA follow-up" sub="Errors QA found, who must fix them, and how often they happen." />
      <Panel>
        {!manage ? <><h2 className="mb-2 text-base font-semibold">Corrections you owe</h2><Corrections url="/api/qa/errors/mine" /></> : (
          <Tabs defaultValue="errors"><TabsList><TabsTrigger value="errors">Errors and corrections</TabsTrigger><TabsTrigger value="rates">Error rates</TabsTrigger><TabsTrigger value="who">Who owes what</TabsTrigger><TabsTrigger value="causes">Causes</TabsTrigger></TabsList>
            <TabsContent value="errors"><Corrections url="/api/qa/errors" /></TabsContent>
            <TabsContent value="rates"><Rates /></TabsContent>
            <TabsContent value="who"><Accountability /></TabsContent>
            <TabsContent value="causes"><Causes /></TabsContent>
          </Tabs>)}
      </Panel>
    </div>
  );
}
