// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows how this deployment is set up: state, environment, roles, stages, decisions still open before go-live, and the State rules beside the Federal rules they replace.
 * @module pages/Configuration
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - agency and rule configuration only.
 * Access: Any signed-in user (open in the route table); the server enforces what its endpoints return.
 */
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, Chip, Empty, Banner } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

type Dep = { tenantId: string; brand: { agency: string; stateName: string; stateCode?: string; stateFips: string; federalOnly?: boolean }; environment: string; roles: string[]; stages: string[]; openDecisions: { key: string; label: string; why: string; blocksGoLive: boolean }[] };
type Row = { id: string; title: string; authority: string | null; unit: string; stateValue: unknown; federalId: string; federalValue: unknown; federalCitation: string | null; differs: boolean | null; citation: string; tier: number };
const show = (v: unknown, unit: string) => v === null || v === undefined ? "n/a" : unit === "cents" && typeof v === "number" ? `$${(v / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })}` : typeof v === "object" ? JSON.stringify(v) : `${v}${unit === "percent" ? "%" : unit === "days" || unit === "months" ? " " + unit : ""}`;

/** What this deployment is, what its State still has to decide, and the State's rules beside the Federal rules they stand in for. */
export default function Configuration() {
  const dep = useApi<Dep>("/api/config/deployment");
  const code = dep.data?.brand.stateCode;
  const cmp = useApi<{ asOf: string; rules: Row[] }>(code ? `/api/rules/state-comparison?state=${code}` : null, [code]);
  if (dep.loading) return <Loading />; if (dep.error) return <ErrorBox e={dep.error} />;
  const d = dep.data!; const blockers = d.openDecisions.filter((x) => x.blocksGoLive);
  return (
    <>
      <PageHead title={`${d.brand.stateName} configuration`} sub={`${d.brand.agency}. A State is two files: who and where it is, and how its work is done.`} />
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label="State" value={d.brand.stateCode ?? (d.brand.federalOnly ? "Federal only" : "not set")} note={`FIPS ${d.brand.stateFips}`} />
        <Stat label="Environment" value={d.environment} tone={d.environment === "production" ? "ok" : "warn"} />
        <Stat label="Roles" value={d.roles.length} />
        <Stat label="Open before go-live" value={blockers.length} tone={blockers.length ? "bad" : "ok"} />
      </div>
      <Panel title="Decisions still open" hint="Read from the configuration itself. A value that is a demonstration placeholder counts as undecided." className="mb-4">
        {d.openDecisions.length === 0 ? <Empty>Nothing is open.</Empty> : (
          <ul className="divide-y">{d.openDecisions.map((o) => (
            <li key={o.key} className="flex flex-wrap items-start gap-3 py-3"><Chip tone={o.blocksGoLive ? "bad" : "warn"}>{o.blocksGoLive ? "Blocks go-live" : "Before go-live"}</Chip>
              <div className="min-w-0 flex-1"><div className="font-bold">{o.label}</div><div className="text-sm text-muted-foreground">{o.why}</div></div></li>))}</ul>)}
      </Panel>
      <Panel title="Case stages" className="mb-4"><ol className="flex flex-wrap gap-2">{d.stages.map((s, i) => <li key={s}><Chip tone="info">{i + 1}. {s}</Chip></li>)}</ol></Panel>
      <Panel title="State rules beside Federal rules" hint={code ? `${code} rules in force on ${cmp.data?.asOf ?? "today"}, each next to the Federal rule it stands in for.` : "This deployment has no State code, so no State rules apply."} className="overflow-x-auto p-0">
        {cmp.loading ? <Loading /> : cmp.error ? <ErrorBox e={cmp.error} /> : !cmp.data?.rules.length ? <Empty>No State rule is paired with a Federal rule yet.</Empty> : (
          <Table aria-label="State rules beside Federal rules"><TableHeader><TableRow><TableHead>Rule</TableHead><TableHead className="text-right">{code} value</TableHead><TableHead className="text-right">Federal value</TableHead><TableHead>Compared</TableHead><TableHead>Where it comes from</TableHead></TableRow></TableHeader>
            <TableBody>{cmp.data.rules.map((r) => (
              <TableRow key={r.id}><TableCell><div className="font-medium">{r.title}</div><div className="mono text-xs text-muted-foreground">{r.id} against {r.federalId}</div></TableCell>
                <TableCell className="text-right font-bold">{show(r.stateValue, r.unit)}</TableCell><TableCell className="text-right">{show(r.federalValue, r.unit)}</TableCell>
                <TableCell>{r.differs === null ? <Chip>Not comparable</Chip> : r.differs ? <Chip tone="warn">Differs{r.authority ? ` (${r.authority})` : ""}</Chip> : <Chip tone="ok">Same</Chip>}</TableCell>
                <TableCell className="text-sm">{r.citation}<div className="text-xs text-muted-foreground">Federal: {r.federalCitation ?? "n/a"} · checked to tier {r.tier}</div></TableCell></TableRow>))}</TableBody></Table>)}
      </Panel>
      {code && <div className="mt-3"><Banner tone="info">Every active {code} value stored today equals its Federal counterpart. A difference appears here only when a sourced State rule says otherwise.</Banner></div>}
    </>
  );
}
