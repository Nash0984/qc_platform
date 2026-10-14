// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the weighted payment error rate beside the published State and national rates, the cost-share tier, and the sample plan.
 * @module pages/PaymentRate
 * @see 7 CFR 275.23
 * @see P.L. 119-21
 * @remarks
 * Data handled: none - aggregate rates only.
 * Access: analytics:read:state.
 */
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, Banner, Chip, Empty } from "@/components/app/bits";
import { TextField } from "@/components/app/form";
import { Table, TableBody, TableCell, TableHead, TableRow } from "@/components/ui/table";

const fy0 = () => { const d = new Date(); return d.getMonth() >= 9 ? d.getFullYear() + 1 : d.getFullYear(); };
const pct = (v: number | null | undefined) => v === null || v === undefined ? "n/a" : `${(v * 100).toFixed(2)}%`;

/** The weighted payment error rate beside the published State and national rates, the sample plan, and where the cost-share tier stands. */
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
          <Stat label="Weighted payment error rate (overissued plus underissued)" value={c.rate === null ? "No rate yet" : pct((c.rate ?? 0) + (c.underRate ?? 0))} tone={c.rate === null ? "warn" : undefined} note={c.rate === null ? "A month with reviews has no universe count" : `${c.completed} completed review(s)`} />
          <Stat label="Overissuance" value={pct(c.rate)} /><Stat label="Underissuance" value={pct(c.underRate)} />
          <Stat label="Published State rate" value={r.published.state ? `${r.published.state.pct}%` : "Not published"} note={r.published.national ? `National ${r.published.national.pct}%` : "National not published"} />
        </div>
        {c.rate === null && <div className="mb-4"><Banner tone="warn">No rate is shown because at least one month with completed reviews has no universe count loaded. A rate built on a guessed denominator would look like an answer and be wrong.</Banner></div>}
        <Panel title="Cost-share tier" hint="State cost sharing of benefits under the 2025 reconciliation law (P.L. 119-21) starts with fiscal year 2028; before that the answer says so instead of naming a tier." className="mb-4">
          {r.costShare.computed?.inForce === false ? <Chip tone="info">Not in force for fiscal year {r.fiscalYear}</Chip> : <pre className="mono text-xs">{JSON.stringify(r.costShare, null, 1)}</pre>}
        </Panel>
        <div className="mb-4"><Banner tone="info">Method: {r.method.replaceAll("_", " ")}. The federal re-review regression (275.23(b)(2)) needs FNA's own findings, which this platform does not hold, so this is the State's rate before that adjustment.</Banner></div>
      </>); })()}
      <Panel title="Sample plan (Active cases)" className="overflow-x-auto">
        {plan.loading ? <Loading /> : plan.error ? <Empty>{plan.error.message}</Empty> : !plan.data ? <Empty>No sample plan has been set for this year yet.</Empty> : (
          <Table><TableBody>{Object.entries<any>(plan.data).filter(([, v]) => typeof v !== "object").map(([k, v]) => <TableRow key={k}><TableHead className="w-64">{k.replace(/([A-Z])/g, " $1").toLowerCase()}</TableHead><TableCell>{String(v)}</TableCell></TableRow>)}</TableBody></Table>)}
      </Panel>
    </>
  );
}
