// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Pre-sample QA page: set reviews per worker, upload a case list, draw each month's reviews, and see each worker's count.
 * @see X-2.1; X-2.2
 * @module pages/QaReviews
 * @remarks
 * Data handled: case numbers pasted into the upload box; they go to the server and are not kept in the browser.
 * Access: sample:manage, enforced by the server; the menu entry hides without it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, Form, PickField, TextField } from "@/components/app/form";
import { Banner, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import QaRecordErrors from "@/components/app/QaRecordErrors";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const thisMonth = () => new Date().toISOString().slice(0, 7);

const STATUS: Record<string, string> = { drawn: "Drawn", assigned: "Assigned", in_review: "In review", done: "Done" };
const cents = (v: string) => Math.round((Number(v) || 0) * 100);
const BLANK = { reviewerId: "", caseNumber: "", type: "Active", office: "", head: "", program: "SNAP", participation: "Ongoing", hh: "1", earned: "", unearned: "", medical: "", depcare: "", child: "", rent: "", util: "", ed: false, homeless: false };

export default function QaReviews({ go }: { go: (t: string) => void }) {
  const settings = useApi<{ perWorkerCount: number | null }>("/api/qa/settings");
  const draws = useApi<any[]>("/api/qa/draws");
  const [count, setCount] = useState("");
  const [period, setPeriod] = useState(thisMonth());
  const [source, setSource] = useState("extract");
  const [rows, setRows] = useState("");
  const [viewed, setViewed] = useState("");
  const reviews = useApi<any>(viewed ? `/api/qa/reviews?period=${viewed}` : null);
  const people = useApi<any[]>("/api/coaching");
  const [starting, setStarting] = useState<string | null>(null);
  const [recording, setRecording] = useState<string | null>(null);
  const [f, setF] = useState<any>(BLANK);
  const set = (k: string, v: any) => setF({ ...f, [k]: v });
  if (settings.loading || draws.loading) return <Loading />;
  if (settings.error) return <ErrorBox e={settings.error} />;
  const saveCount = async () => { try { await api("PUT", "/api/qa/settings", { perWorkerCount: Number(count) }); toast.success("Saved. It applies to the next draw."); setCount(""); settings.reload(); } catch (e) { err(e); } };
  const upload = async () => {
    const parsed = rows.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [caseNumber, workerRef, office] = l.split(",").map((x) => x.trim()); return { caseNumber, workerRef: workerRef || undefined, office: office || undefined }; });
    try { const r = await api("POST", "/api/qa/pool", { period, rows: parsed }); toast.success(`${r.loaded} cases loaded for ${period}`); setRows(""); } catch (e) { err(e); }
  };
  const start = async () => {
    const ew = { hh: Number(f.hh), ed: f.ed, cat: false, earned: cents(f.earned), unearned: cents(f.unearned), medical: cents(f.medical), depcare: cents(f.depcare), child: cents(f.child), rent: cents(f.rent), util: cents(f.util), homeless: f.homeless };
    try { const r = await api("POST", `/api/qa/reviews/${starting}/start`, { reviewerId: f.reviewerId, caseNumber: f.caseNumber, type: f.type, office: f.office, head: f.head, program: f.program, participation: f.participation, ew }); toast.success("Review started and assigned"); setStarting(null); setF(BLANK); reviews.reload(); go(`/case/${r.caseId}`); } catch (e) { err(e); }
  };
  const draw = async () => { try { const r = await api("POST", "/api/qa/draws", { period, source }); toast.success(`${r.drawn} reviews drawn for ${r.workers} workers`); draws.reload(); setViewed(period); } catch (e) { err(e); } };
  return (
    <div>
      <PageHead title="QA reviews" sub="Reviews of cases that were not drawn for the QC sample. They are kept apart from QC counts and exports." />
      <Panel className="mb-4">
        <h2 className="mb-2 text-base font-semibold">Reviews for each worker each month</h2>
        <Banner>{settings.data?.perWorkerCount == null ? "No number is set yet." : `Now ${settings.data.perWorkerCount} per worker. A change applies to the next draw only.`}</Banner>
        <Form onSubmit={saveCount}><TextField label="Number of reviews" type="number" min={0} max={50} value={count} onChange={(e) => setCount(e.target.value)} /><Actions><Button type="submit" disabled={count === ""}>Save number</Button></Actions></Form>
      </Panel>
      <Panel className="mb-4">
        <h2 className="mb-2 text-base font-semibold">Draw a month</h2>
        <Form onSubmit={draw}>
          <TextField label="Month" hint="Year and month, for example 2026-10" value={period} onChange={(e) => setPeriod(e.target.value)} />
          <PickField label="Case list" value={source} onChange={setSource} options={[{ value: "extract", label: "Eligibility-system extract" }, { value: "upload", label: "List you uploaded" }]} />
          <Actions><Button type="submit">Draw the reviews</Button></Actions>
        </Form>
        {source === "upload" && (
          <div className="mt-4"><Form onSubmit={upload}>
            <AreaField label="Case list for this month" hint="One case per line: case number, worker, office. Worker and office are optional." value={rows} onChange={(e) => setRows(e.target.value)} />
            <Actions><Button type="submit" variant="outline" disabled={!rows.trim()}>Load the list</Button></Actions>
          </Form></div>)}
      </Panel>
      <Panel className="mb-4 overflow-x-auto">
        <h2 className="mb-2 text-base font-semibold">Past draws</h2>
        {!draws.data?.length ? <Empty>Nothing has been drawn yet.</Empty> : (
          <Table aria-label="Past draws"><TableHeader><TableRow><TableHead>Month</TableHead><TableHead>List</TableHead><TableHead>Per worker</TableHead><TableHead>Cases in list</TableHead><TableHead>Left out (in QC sample)</TableHead><TableHead>Drawn</TableHead><TableHead><span className="sr-only">Open</span></TableHead></TableRow></TableHeader><TableBody>
            {draws.data.map((d) => (<TableRow key={d.id}><TableCell>{d.period}</TableCell><TableCell>{d.source === "extract" ? "Extract" : "Uploaded"}</TableCell><TableCell>{d.perWorkerCount}</TableCell><TableCell>{d.poolSize}</TableCell><TableCell>{d.excludedQc}</TableCell><TableCell>{d.drawn}</TableCell>
              <TableCell><Button variant="link" size="sm" onClick={() => setViewed(d.period)}>Show workers</Button></TableCell></TableRow>))}
          </TableBody></Table>)}
      </Panel>
      {viewed && reviews.data && (
        <Panel className="overflow-x-auto">
          <h2 className="mb-2 text-base font-semibold">Workers in {viewed}</h2>
          {!reviews.data.workers.length ? <Empty>No reviews drawn.</Empty> : (
            <Table aria-label="Workers and their QA review targets"><TableHeader><TableRow><TableHead>Worker</TableHead><TableHead>Target</TableHead><TableHead>Drawn</TableHead><TableHead>Done</TableHead></TableRow></TableHeader><TableBody>
              {reviews.data.workers.map((w: any) => (<TableRow key={w.workerRef}><TableCell>{w.workerRef}</TableCell><TableCell>{w.target}</TableCell><TableCell>{w.drawn}</TableCell><TableCell>{w.done}</TableCell></TableRow>))}
            </TableBody></Table>)}
        </Panel>)}
      {viewed && reviews.data && (
        <Panel className="mt-4 overflow-x-auto">
          <h2 className="mb-2 text-base font-semibold">Reviews in {viewed}</h2>
          {!reviews.data.reviews.length ? <Empty>No reviews drawn.</Empty> : (
            <Table aria-label="QA reviews drawn for the month"><TableHeader><TableRow><TableHead>Worker</TableHead><TableHead>Case</TableHead><TableHead>Status</TableHead><TableHead><span className="sr-only">Action</span></TableHead></TableRow></TableHeader><TableBody>
              {reviews.data.reviews.map((r: any) => (<TableRow key={r.id}><TableCell>{r.workerRef}</TableCell><TableCell>{r.reviewNo ?? (r.source === "upload" ? r.caseRef : "Held in the extract")}</TableCell><TableCell>{STATUS[r.status]}</TableCell>
                <TableCell>{r.caseId ? <><Button variant="link" size="sm" onClick={() => go(`/case/${r.caseId}`)}>Open the case</Button><Button variant="link" size="sm" onClick={() => setRecording(r.id)}>Record errors</Button></> : <Button variant="link" size="sm" onClick={() => { setStarting(r.id); setF({ ...BLANK, caseNumber: r.source === "upload" ? r.caseRef : "", office: r.office ?? "" }); }}>Start this review</Button>}</TableCell></TableRow>))}
            </TableBody></Table>)}
        </Panel>)}
      {recording && <QaRecordErrors reviewId={recording} onClose={() => setRecording(null)} />}
      {starting && (
        <Panel className="mt-4">
          <h2 className="mb-2 text-base font-semibold">Start the review</h2>
          <Banner>Type the case facts as the eligibility worker recorded them. The reviewer then records what they find, and the review moves through the same stages as a QC case. It is never sent to the Federal office.</Banner>
          <Form onSubmit={start}>
            <PickField label="Reviewer" value={f.reviewerId} onChange={(v) => set("reviewerId", v)} options={(people.data ?? []).map((u: any) => ({ value: u.id, label: u.name }))} />
            <TextField label="Case number" hint="Must be the case that was drawn" value={f.caseNumber} onChange={(e) => set("caseNumber", e.target.value)} />
            <PickField label="Case type" value={f.type} onChange={(v) => set("type", v)} options={[{ value: "Active", label: "Active" }, { value: "Negative", label: "Negative" }]} />
            <TextField label="Office" value={f.office} onChange={(e) => set("office", e.target.value)} />
            <TextField label="Head of household" value={f.head} onChange={(e) => set("head", e.target.value)} />
            <TextField label="Household size" type="number" min={1} value={f.hh} onChange={(e) => set("hh", e.target.value)} />
            {(["earned", "unearned", "medical", "depcare", "child", "rent", "util"] as const).map((k) => (
              <TextField key={k} label={{ earned: "Earned income per month ($)", unearned: "Other income per month ($)", medical: "Medical costs per month ($)", depcare: "Dependent care per month ($)", child: "Child support paid per month ($)", rent: "Rent or mortgage per month ($)", util: "Utilities per month ($)" }[k]} type="number" min={0} value={f[k]} onChange={(e) => set(k, e.target.value)} />))}
            <Actions><Button type="submit" disabled={!f.reviewerId || !f.caseNumber || !f.head || !f.office}>Start and assign</Button><Button type="button" variant="outline" onClick={() => setStarting(null)}>Cancel</Button></Actions>
          </Form>
        </Panel>)}
    </div>
  );
}
