// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Management screens: unit workload, transmittal of cleared reviews to FNA, statewide results with a cost-share calculator, and corrective actions.
 * @module pages/Manage
 * @see QC Policy Memo 16-02
 * @see Handbook 623 and 1240
 * @see H.R.1 section 10105
 * @see docs/SUPERVISOR_DUTIES.md
 * @remarks
 * Data handled: Reviewer names and workload counts, aggregate error figures, the transmittal file with its SHA-256 hash, and corrective-action owners. Reviewer error counts are deliberately not shown.
 * Access: Unit: coaching:read:unit. Transmit: transmit:create, with step-up to approve. Results: analytics:read:state, :office or :unit. Corrective actions: ca:read, and ca:write to add.
 */
import { TextField, Form, Actions as FormActions, useCheck } from "@/components/app/form";
import { useState } from "react";
import { S, api, has, money, fmtD } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, Empty, Bar, Chip, Banner } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { DialogDescription, Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";

export function Unit() {
  const co = useApi<any[]>("/api/coaching"); const cs = useApi<any[]>("/api/cases");
  if (co.loading || cs.loading) return <Loading />; if (co.error || cs.error) return <ErrorBox e={(co.error || cs.error)!} />;
  const cases = cs.data ?? []; const stages: string[] = S.ref.stages;
  return (
    <>
      <PageHead title="Unit workload" sub="Workload and rework only. Reviewer error counts are deliberately not shown: metrics must not reward undercounting errors (QC Policy Memo 16-02)." />
      <Panel className="mb-4 overflow-x-auto p-0">
        <Table aria-label="Workload and rework by reviewer"><TableHeader><TableRow><TableHead>Reviewer</TableHead><TableHead className="text-right">Assigned</TableHead><TableHead className="text-right">Submitted</TableHead><TableHead className="text-right">Returned for rework</TableHead></TableRow></TableHeader>
          <TableBody>{(co.data ?? []).map((c) => <TableRow key={c.id}><TableCell>{c.name}</TableCell><TableCell className="text-right">{c.cases}</TableCell><TableCell className="text-right">{c.submitted}</TableCell><TableCell className="text-right">{c.returned}</TableCell></TableRow>)}</TableBody></Table>
      </Panel>
      <Panel title="Cases by stage">
        <div className="space-y-2">{stages.map((s, i) => { const n = cases.filter((c) => c.stage === i).length; return (
          <div key={s} className="grid grid-cols-[140px_1fr_32px] items-center gap-3 text-sm"><span>{s}</span><Bar pct={cases.length ? (100 * n) / cases.length : 0} /><b className="text-right">{n}</b></div>); })}</div>
      </Panel>
    </>
  );
}

export function Transmit() {
  const { data, error, loading, reload } = useApi<any[]>("/api/transmittals");
  const stepUp = useStepUp(); const [fy, setFy] = useState(""); const [file, setFile] = useState<any>(null);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  return (
    <>
      <PageHead title="Send to Federal office" sub="Cleared reviews are batched into a SNAP-QCS upload file. You approve the batch; you cannot approve a batch containing cases you cleared. This demo produces the file only and does not contact SNAP-QCS." />
      <Banner tone="warn">The file layout follows the public SNAP-QCS 380 variable-length schema page but has not been validated against a SNAP-QCS test upload.</Banner>
      <Panel className="mb-4"><div className="flex flex-wrap items-end gap-3">
        <TextField label="Fiscal year" type="number" placeholder="e.g. 2026" value={fy} onChange={(e) => setFy(e.target.value)} className="w-28" />
        <Button disabled={!fy} onClick={async () => { try { await api("POST", "/api/transmittals", { fiscalYear: +fy }); toast.success("Upload drafted"); reload(); } catch (e: any) { toast.error(e.message + (e.detail ? ": " + JSON.stringify(e.detail) : "")); } }}>Draft an upload from cleared cases</Button>
      </div></Panel>
      <div className="space-y-3">
        {(data ?? []).map((t) => (
          <Panel key={t.id}>
            <div className="flex flex-wrap items-center justify-between gap-2"><b>{t.review_count} {t.review_count === 1 ? "review" : "reviews"} · FY{t.fiscal_year} · {t.case_type}</b><Chip tone={t.status === "released" ? "ok" : "warn"}>{t.status}</Chip></div>
            <div className="mt-3 flex gap-2">
              <Button size="sm" variant="outline" onClick={async () => { try { setFile(await api("GET", `/api/transmittals/${t.id}`)); } catch (e) { toast.error((e as Error).message); } }}>View file</Button>
              {t.status === "drafted" && <Button size="sm" onClick={async () => { try { await stepUp(() => api("POST", `/api/transmittals/${t.id}/approve`, {})); toast.success("Upload approved and released"); reload(); } catch (e) { toast.error((e as Error).message); } }}>Approve and release</Button>}
            </div>
          </Panel>))}
        {!data?.length && <Empty>No uploads have been drafted. Choose a fiscal year above, then select “Draft an upload from cleared cases”.</Empty>}
      </div>
      <Dialog open={!!file} onOpenChange={(o) => !o && setFile(null)}><DialogContent className="max-w-3xl"><DialogHeader><DialogTitle className="serif">Upload file</DialogTitle><DialogDescription>Review the parsed rows before they are saved.</DialogDescription></DialogHeader>
        <div className="mono text-xs text-muted-foreground">SHA-256 {file?.hash}</div><pre tabIndex={0} aria-label="Scrollable text" className="mono max-h-96 overflow-auto rounded bg-secondary p-3 text-xs">{file?.file}</pre></DialogContent></Dialog>
    </>
  );
}

function CostShare({ per: per0 }: { per: string }) {
  const [per, setPer] = useState(per0 || "8");
  const [cost, setCost] = useState("150000000");
  const [fy, setFy] = useState("2028");
  const [r, setR] = useState<any>(null);
  const [err, setErr] = useState("");
  const run = async () => { try { setErr(""); setR(await api("GET", `/api/cost-share?per=${encodeURIComponent(per)}&benefitCosts=${encodeURIComponent(cost)}&fiscalYear=${encodeURIComponent(fy)}`)); } catch (e: any) { setR(null); setErr(e.message); } };
  return (
    <Panel title="State cost share of benefits (H.R.1 section 10105)" hint="Starts FFY2028" className="mb-4">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Payment error rate (%)" className="w-32" inputMode="decimal" value={per} onChange={(e) => setPer(e.target.value)} />
        <TextField label="Fiscal year" className="w-24" inputMode="numeric" value={fy} onChange={(e) => setFy(e.target.value)} />
        <TextField label="Annual benefit costs ($)" className="w-44" inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />
        <Button onClick={run}>Calculate</Button>
      </div>
      {err && <p className="mt-2 text-sm text-destructive">{err}</p>}
      {r && <p className="mt-3 text-sm">At {r.per}% ({r.tier}) the state pays <b>{r.sharePct}%</b> of benefit costs: <b>{money(r.stateCost)}</b>.</p>}
      <p className="mt-2 text-xs text-muted-foreground">The rate above is the sample dollar error rate, not the weighted PER, so use the state's reported PER here. Which year's PER applies to FFY2028, and the delay provision for high-PER states, are not modelled.</p>
    </Panel>
  );
}

export function Insights() {
  const { data: a, error, loading } = useApi<any>("/api/analytics");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const offices = Object.entries<any>(a.byOffice).sort((x, y) => y[1].err / (y[1].n || 1) - x[1].err / (x[1].n || 1));
  const elems = Object.entries<any>(a.byElem).sort((x, y) => y[1].dollars - x[1].dollars);
  const maxD = Math.max(1, ...elems.map(([, v]) => v.dollars));
  const months = Object.entries<any>(a.byMonth).sort((x, y) => x[0].localeCompare(y[0]));
  const maxM = Math.max(0.0001, ...months.map(([, v]) => (v.issued ? v.dollars / v.issued : 0)));
  const causes = Object.entries<any>(a.byCause).sort((x, y) => y[1].dollars - x[1].dollars);
  const maxC = Math.max(1, ...causes.map(([, v]) => v.dollars));
  return (
    <>
      <PageHead title="Results" sub={a.postTransmissionOnly ? "Shows only reviews already transmitted to FNA. Results are not shared with the agency before transmission (Handbook 623, 1240; QC Policy Memo 16-02)." : `Scope: ${a.scope}.`} />
      {a.unratedReviewsByMonth && Object.keys(a.unratedReviewsByMonth).length > 0 && <Banner tone="warn">The error tolerance has not been published for {Object.entries<number>(a.unratedReviewsByMonth).map(([m, n]) => `${m} (${n} review${n === 1 ? "" : "s"})`).join(", ")}. Those reviews are counted but not classed as error or no error.</Banner>}
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3"><Stat label="Reviews" value={a.cases} /><Stat label="With errors" value={a.errors} /><Stat label="Dollar error rate (sample)" value={a.dollarErrorRate == null ? "—" : `${(a.dollarErrorRate * 100).toFixed(2)}%`} /><Stat label="Overissued and underissued error dollars" value={`${money(a.overissuedDollars)} / ${money(a.underissuedDollars)}`} /></div>
      <div className="mb-4 grid gap-4 lg:grid-cols-2">
        <Panel title="Dollar error rate by sample month">{months.length === 0 ? <Empty>No results to show yet. They appear after reviews are cleared.</Empty> : <div className="space-y-3">{months.map(([m, v]) => (
          <div key={m}><div className="mb-1 flex justify-between text-sm"><span>{m}</span><span className="text-xs text-muted-foreground">{v.issued ? ((100 * v.dollars) / v.issued).toFixed(2) : "0.00"}% · {v.err} of {v.n} reviews</span></div><Bar pct={(100 * (v.issued ? v.dollars / v.issued : 0)) / maxM} tone="warn" /></div>))}</div>}</Panel>
        <Panel title="Error dollars by cause">{causes.length === 0 ? <Empty>No error dollars have been found.</Empty> : <div className="space-y-3">{causes.map(([c, v]) => (
          <div key={c}><div className="mb-1 flex justify-between text-sm"><span>{c} {S.ref.CAUSE[c] || ""}</span><span className="text-xs text-muted-foreground">{v.party} · {v.n} · {money(v.dollars)}</span></div><Bar pct={(100 * v.dollars) / maxC} tone="warn" /></div>))}</div>}</Panel>
      </div>
      <CostShare per={a.dollarErrorRate == null ? "" : String((100 * a.dollarErrorRate).toFixed(2))} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="By office">{offices.length === 0 ? <Empty>No results have been sent to the Federal office yet.</Empty> : <div className="space-y-3">{offices.map(([o, v]) => (
          <div key={o}><div className="mb-1 flex justify-between text-sm"><span>{o}</span><span className="text-xs text-muted-foreground">{v.err} of {v.n} · {money(v.dollars)}</span></div><Bar pct={v.n ? (100 * v.err) / v.n : 0} /></div>))}</div>}</Panel>
        <Panel title="By element">{elems.length === 0 ? <Empty>No errors by element have been found.</Empty> : <div className="space-y-3">{elems.map(([e, v]) => (
          <div key={e}><div className="mb-1 flex justify-between text-sm"><span>{e} {S.ref.ELNAME[e] || ""}</span><span className="text-xs text-muted-foreground">{v.n} · {money(v.dollars)}</span></div><Bar pct={(100 * v.dollars) / maxD} tone="warn" /></div>))}</div>}</Panel>
      </div>
    </>
  );
}

export function Actions() {
  const { data, error, loading, reload } = useApi<any[]>("/api/corrective-actions");
  const [f, setF] = useState({ title: "", office: "", element: "", owner: "", due: "" });
  const chk = useCheck([["title", f.title.trim().length >= 3, "Enter a title of at least 3 characters"]]);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <>
      <PageHead title="Corrective actions" sub="Plans and training that come from finalized results. They cannot change a finding." />
      {has("ca:write") && <Panel title="New action" className="mb-4">
        <Form check={chk} onSubmit={chk.submit(async () => { try { const b: any = { title: f.title }; (["office", "element", "owner", "due"] as const).forEach((k) => f[k] && (b[k] = f[k])); await api("POST", "/api/corrective-actions", b); setF({ title: "", office: "", element: "", owner: "", due: "" }); reload(); } catch (e) { toast.error((e as Error).message); } })}>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <TextField id={chk.id("title")} label="Title" value={f.title} onChange={set("title")} error={chk.err("title")} />
            <TextField label="Office" optional value={f.office} onChange={set("office")} />
            <TextField label="Element" optional hint="For example 311" value={f.element} onChange={set("element")} />
            <TextField label="Owner" optional value={f.owner} onChange={set("owner")} />
            <TextField label="Due" optional type="date" value={f.due} onChange={set("due")} />
          </div>
          <FormActions><Button type="submit">Add</Button></FormActions>
        </Form>
      </Panel>}
      <Panel className="overflow-x-auto p-0">
        <Table><TableHeader><TableRow>{["Action", "Office", "Element", "Owner", "Due", "Status"].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
          <TableBody>{(data ?? []).map((a) => <TableRow key={a.id}><TableCell>{a.title}</TableCell><TableCell>{a.office}</TableCell><TableCell>{a.element}</TableCell><TableCell>{a.owner}</TableCell><TableCell>{a.due ? fmtD(a.due) : ""}</TableCell><TableCell><Chip>{a.status}</Chip></TableCell></TableRow>)}
            {!data?.length && <TableRow><TableCell colSpan={6}><Empty>No corrective actions yet. People with permission can add one above.</Empty></TableCell></TableRow>}</TableBody></Table>
      </Panel>
    </>
  );
}
