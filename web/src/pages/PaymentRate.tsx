// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the weighted payment error rate beside the published State and national rates, the cost-share tier, what-if budget scenarios with a spreadsheet download, the State review results by month and county office, how often State findings match Regional Office results, and the sample plan.
 * @module pages/PaymentRate
 * @see 7 CFR 275.23
 * @see X-15.1; X-15.2
 * @see P.L. 119-21
 * @remarks
 * Data handled: none - aggregate rates only; scenario figures are typed by the user and sent to the server for calculation, not stored.
 * Access: analytics:read:state.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, Banner, Chip, Empty } from "@/components/app/bits";
import { Actions, Form, TextField } from "@/components/app/form";
import { ReviewResults } from "@/components/app/ReviewResults";
import { ErrorRateForecast } from "@/components/app/ErrorRateForecast";
import { FederalAgreement } from "@/components/app/FederalAgreement";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table";

const fy0 = () => { const d = new Date(); return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear(); };
const pct = (v: number | null | undefined) => v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(2)}%`;

const usd = (cents: number) => (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
type Row = { name: string; fiscalYear: string; per: string; benefits: string; admin: string };
const blank = (name: string, fy: string): Row => ({ name, fiscalYear: fy, per: "", benefits: "", admin: "" });

/** Lets budget staff try a different error rate or caseload and see the State's benefit and administrative share, then download the result as a spreadsheet file. */
function WhatIf({ fy }: { fy: string }) {
  const [rows, setRows] = useState<Row[]>([blank("Current", String(Number(fy) + 1)), blank("What if", String(Number(fy) + 1))]);
  const [out, setOut] = useState<any>(null);
  const set = (i: number, k: keyof Row, v: string) => setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const ready = rows.every((r) => r.name.trim() && /^\d{4}$/.test(r.fiscalYear) && r.per !== "" && r.benefits !== "" && r.admin !== "");
  const run = async () => {
    try {
      const scenarios = rows.map((r) => ({ name: r.name.trim(), fiscalYear: Number(r.fiscalYear), perPercent: Number(r.per), benefitCosts: Math.round(Number(r.benefits) * 100), adminCosts: Math.round(Number(r.admin) * 100) }));
      setOut(await api("POST", "/api/cost-share/scenarios", { scenarios }));
    } catch (e) { toast.error((e as Error).message); }
  };
  const download = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([out.csv], { type: "text/csv" })); a.download = "cost-share-scenarios.csv"; a.click(); URL.revokeObjectURL(a.href); };
  return (
    <Panel title="What-if scenarios" hint="Try a different error rate or caseload. Benefit sharing starts with fiscal year 2028; the State pays 75% of administrative costs from fiscal year 2027. Type benefit and administrative costs in dollars for the whole year." className="mb-4">
      <Form onSubmit={run}>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3 border-b pb-3">
            <TextField className="w-40" label="Name" value={r.name} onChange={(e) => set(i, "name", e.target.value)} />
            <TextField className="w-28" label="Fiscal year" inputMode="numeric" value={r.fiscalYear} onChange={(e) => set(i, "fiscalYear", e.target.value)} />
            <TextField className="w-32" label="Error rate (%)" type="number" min={0} step="0.01" value={r.per} onChange={(e) => set(i, "per", e.target.value)} />
            <TextField className="w-44" label="Benefit costs ($)" type="number" min={0} value={r.benefits} onChange={(e) => set(i, "benefits", e.target.value)} />
            <TextField className="w-44" label="Administrative costs ($)" type="number" min={0} value={r.admin} onChange={(e) => set(i, "admin", e.target.value)} />
            {rows.length > 1 && <Button type="button" variant="outline" size="sm" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</Button>}
          </div>))}
        <Actions>
          {rows.length < 8 && <Button type="button" variant="outline" onClick={() => setRows([...rows, blank(`What if ${rows.length}`, rows[0].fiscalYear)])}>Add a scenario</Button>}
          <Button type="submit" disabled={!ready}>Work it out</Button>
        </Actions>
      </Form>
      {out && <div className="mt-4 overflow-x-auto"><Table aria-label="What-if results"><TableBody>
        <TableRow>{["Scenario", "Benefit share", "State benefit cost", "State administrative cost", "State total", "Change from first"].map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow>
        {out.rows.map((r: any) => <TableRow key={r.name}><TableCell>{r.name} ({r.fiscalYear})</TableCell><TableCell>{r.benefitSharePct}% ({r.tier})</TableCell><TableCell>{usd(r.stateBenefitCost)}</TableCell><TableCell>{usd(r.stateAdminCost)} ({r.stateAdminSharePct}%)</TableCell><TableCell><b>{usd(r.stateTotal)}</b></TableCell><TableCell>{r.changeFromFirst === 0 ? "None" : `${r.changeFromFirst > 0 ? "+" : "-"}${usd(Math.abs(r.changeFromFirst))}`}</TableCell></TableRow>)}
      </TableBody></Table><Actions><Button type="button" variant="outline" onClick={download}>Download spreadsheet file</Button></Actions></div>}
    </Panel>
  );
}

/** The weighted payment error rate beside the published State and national rates, the sample plan, and where the cost-share tier stands. */
/** Turns a sample plan field name such as "sampleSize" into "Sample size". */
const planLabel = (k: string) => { const t = k.replace(/([A-Z])/g, " $1").replace(/_/g, " ").trim().toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1); };
/** One line for a cost-share result: no rate yet, not in force, or the State's share and tier. */
const tierText = (t: { inForce: boolean; sharePct?: number; tier?: string } | null) => (t === null ? "No rate yet, so no tier applies." : !t.inForce ? "Cost sharing is not in force this year." : `The State pays ${t.sharePct}% of benefit costs (tier ${t.tier}).`);
export default function PaymentRate() {
  const [fy, setFy] = useState(String(fy0()));
  const ok = /^\d{4}$/.test(fy);
  const rate = useApi<any>(ok ? `/api/payment-error-rate?fy=${fy}` : null, [fy]);
  const plan = useApi<any>(ok ? `/api/sample/plan?fy=${fy}&caseType=Active` : null, [fy]);
  return (
    <>
      <PageHead title="Payment error rate" sub="Each month's reviews are weighted up to that month's universe of cases (7 CFR 275.23), then compared with what FNA has published." />
      <Panel className="mb-4"><TextField label="Federal fiscal year" hint="October to September" value={fy} onChange={(e) => setFy(e.target.value)} className="w-40" inputMode="numeric" /></Panel>
      {rate.loading ? <Loading /> : rate.error ? <ErrorBox e={rate.error} /> : rate.data && (() => { const r = rate.data; const c = r.computed; return (<>
        <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <Stat label="Weighted payment error rate (overissued plus underissued)" value={c.rate === null ? "No rate yet" : pct((c.rate ?? 0) + (c.underRate ?? 0))} tone={c.rate === null ? "warn" : undefined} note={c.rate === null ? "A month with completed reviews has no universe count loaded" : `${c.completed} completed review(s)`} />
          {c.rate !== null && <><Stat label="Overissuance" value={pct(c.rate)} /><Stat label="Underissuance" value={pct(c.underRate)} /></>}
          <Stat label="Published State rate" value={r.published.state ? `${r.published.state.pct}%` : "Not published"} note={r.published.national ? `National ${r.published.national.pct}%` : "National not published"} />
        </div>
        {c.rate === null && <div className="mb-4"><Banner tone="warn">No rate is shown because at least one month with completed reviews has no universe count loaded. A rate built on a guessed denominator would look like an answer and be wrong.</Banner></div>}
        <Panel title="Cost-share tier" hint="State cost sharing of benefits under the 2025 reconciliation law (P.L. 119-21) starts with fiscal year 2028; before that the answer says so instead of naming a tier." className="mb-4">
          {r.costShare.computed?.inForce === false ? <Chip tone="info">Not in force for fiscal year {r.fiscalYear}</Chip> : <dl className="grid grid-cols-[12rem_1fr] gap-y-1 text-sm"><dt className="text-muted-foreground">Your computed rate</dt><dd>{tierText(r.costShare.computed)}</dd><dt className="text-muted-foreground">Published rate</dt><dd>{tierText(r.costShare.published)}</dd></dl>}
        </Panel>
        <div className="mb-4"><Banner tone="info">Method: {r.method.replaceAll("_", " ")}. The federal re-review regression (275.23(b)(2)) needs FNA's own findings, which this platform does not hold, so this is the State's rate before that adjustment.</Banner></div>
      </>); })()}
      {ok && <WhatIf key={fy} fy={fy} />}
      <Tabs defaultValue="results" className="mb-4"><TabsList><TabsTrigger value="results">State review results</TabsTrigger><TabsTrigger value="agreement">State and Regional Office agreement</TabsTrigger></TabsList>
        <TabsContent value="results"><ReviewResults /><div className="mt-6"><ErrorRateForecast /></div></TabsContent><TabsContent value="agreement"><FederalAgreement /></TabsContent></Tabs>
      <Panel title="Sample plan (Active cases)" className="overflow-x-auto">
        {plan.loading ? <Loading /> : plan.error ? <Empty>{plan.error.message}</Empty> : !plan.data ? <Empty>No sample plan has been set for this year yet.</Empty> : (
          <dl aria-label="Sample plan for Active cases" className="grid grid-cols-[14rem_1fr] gap-y-1 text-sm">{Object.entries<any>(plan.data).filter(([, v]) => typeof v !== "object").map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{planLabel(k)}</dt><dd>{String(v)}</dd></div>)}</dl>)}
      </Panel>
    </>
  );
}
