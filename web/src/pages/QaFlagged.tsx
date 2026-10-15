// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The daily list of cases flagged for likely errors before they reach QC, and the flag rules the State sets.
 * @see X-2.6
 * @module pages/QaFlagged
 * @remarks
 * Data handled: keyed case digests, worker references and the reasons for each flag; nothing is kept in the browser.
 * Access: sample:manage, enforced by the server; the menu entry hides without it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, Form, PickField, TextField } from "@/components/app/form";
import { Banner, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const FIELD: Record<string, string> = { householdSize: "Household size", earnedCents: "Earned income (cents)", unearnedCents: "Other income (cents)", medicalCents: "Medical costs (cents)", dependentCareCents: "Dependent care (cents)", childSupportCents: "Child support (cents)", rentCents: "Rent or mortgage (cents)", utilityCents: "Utilities (cents)", monthsSinceCert: "Months since certification", recomputeDifferenceCents: "Difference from the agency amount (cents)" };
const OP: Record<string, string> = { gt: "is more than", lt: "is less than", eq: "is exactly" };

function Rules() {
  const rules = useApi<any[]>("/api/qa/flag-rules");
  const [f, setF] = useState({ name: "", field: "earnedCents", op: "gt", value: "" });
  if (rules.loading) return <Loading />; if (rules.error) return <ErrorBox e={rules.error} />;
  const add = async () => { try { await api("POST", "/api/qa/flag-rules", { name: f.name, field: f.field, op: f.op, value: Number(f.value) }); setF({ ...f, name: "", value: "" }); rules.reload(); } catch (e) { err(e); } };
  const flip = async (r: any) => { try { await api("PUT", `/api/qa/flag-rules/${r.id}`, { enabled: !r.enabled }); rules.reload(); } catch (e) { err(e); } };
  return (<Panel className="mt-4">
    <h2 className="mb-2 text-base font-semibold">Flag rules</h2>
    <Banner>A case is also flagged when the recompute found a different amount from the agency's. A rule never flags a case whose fact is missing.</Banner>
    {!rules.data?.length ? <Empty>No rules yet.</Empty> : <ul className="mb-3">{rules.data.map((r) => (<li key={r.id} className="flex flex-wrap items-center gap-3 py-1"><span>{r.name}: {FIELD[r.field]} {OP[r.op]} {r.value}{!r.enabled && " (off)"}</span><Button variant="link" size="sm" onClick={() => flip(r)}>{r.enabled ? "Turn off" : "Turn on"}</Button></li>))}</ul>}
    <Form onSubmit={add}>
      <TextField label="Rule name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
      <PickField label="Fact" value={f.field} onChange={(v) => setF({ ...f, field: v })} options={Object.entries(FIELD).map(([value, label]) => ({ value, label }))} />
      <PickField label="Test" value={f.op} onChange={(v) => setF({ ...f, op: v })} options={Object.entries(OP).map(([value, label]) => ({ value, label }))} />
      <TextField label="Number" type="number" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
      <Actions><Button type="submit" disabled={f.name.trim().length < 3 || f.value === ""}>Add the rule</Button></Actions>
    </Form>
  </Panel>);
}

export default function QaFlagged() {
  const lists = useApi<any[]>("/api/qa/flag-lists");
  const [shown, setShown] = useState("");
  const list = useApi<any>(shown ? `/api/qa/flag-lists/${shown}` : null, [shown]);
  if (lists.loading) return <Loading />; if (lists.error) return <ErrorBox e={lists.error} />;
  const make = async () => { try { const r = await api("POST", "/api/qa/flag-lists", {}); toast.success(`${r.items} case(s) flagged`); lists.reload(); setShown(r.listId); } catch (e) { err(e); } };
  return (
    <div>
      <PageHead title="Flagged cases" sub="Cases that look likely to have an error, listed before they reach QC." />
      <Panel className="overflow-x-auto">
        <Actions><Button onClick={make}>Make today's list now</Button></Actions>
        {!lists.data?.length ? <Empty>No list has been made yet. One is made each day once an extract is loaded.</Empty> : (
          <Table aria-label="Flagged cases by date"><TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Cases flagged</TableHead><TableHead><span className="sr-only">Open</span></TableHead></TableRow></TableHeader><TableBody>
            {lists.data.map((l) => (<TableRow key={l.id}><TableCell>{l.date}</TableCell><TableCell>{l.items}</TableCell><TableCell><Button variant="link" size="sm" onClick={() => setShown(l.id)}>Show the list</Button></TableCell></TableRow>))}</TableBody></Table>)}
      </Panel>
      {shown && list.data && (
        <Panel className="mt-4 overflow-x-auto">
          <h2 className="mb-2 text-base font-semibold">List for {list.data.date}</h2>
          {!list.data.items.length ? <Empty>No cases were flagged.</Empty> : (
            <Table aria-label="Flagged cases on the chosen list"><TableHeader><TableRow><TableHead>Worker</TableHead><TableHead>Case reference</TableHead><TableHead>Why it was flagged</TableHead></TableRow></TableHeader><TableBody>
              {list.data.items.map((i: any) => (<TableRow key={i.caseKey}><TableCell>{i.workerRef}</TableCell><TableCell><code>{i.caseKey.slice(0, 12)}</code></TableCell><TableCell>{i.reasons.join("; ")}</TableCell></TableRow>))}</TableBody></Table>)}
        </Panel>)}
      <Rules />
    </div>
  );
}
