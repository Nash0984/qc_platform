// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Rules health strip and filterable table of every rule version, opening the detail panel on click.
 * @module pages/rules/RulesList
 * @see docs/rules-layout.md
 * @remarks
 * Data handled: none - rule configuration only.
 * Access: none - gated by the Rules page.
 */
import { useMemo, useState } from "react";
import { Chip, Empty, Panel, Stat } from "@/components/app/bits";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { HASH, TIER, place, span, type Health, type RuleRow } from "./ruleDisplay";
import { TierChip } from "./TierChip";

function Filter({ value, onChange, label, opts }: { value: string; onChange: (v: string) => void; label: string; opts: [string, string][] }) {
  return (
    <Select value={value} onValueChange={onChange}><SelectTrigger className="w-40" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{label}</SelectItem>{opts.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
  );
}

/** Health strip + filterable table of every rule version. Selecting a row opens its detail. */
export function RulesList({ rows, health, onOpen }: { rows: RuleRow[]; health: Health; onOpen: (id: string) => void }) {
  const [q, setQ] = useState(""); const [live, setLive] = useState(true);
  const [f, setF] = useState({ layer: "all", tier: "all", kind: "all", program: "all" });
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return rows.filter((r) => (!live || r.inForce) && (f.layer === "all" || r.layer === f.layer) && (f.tier === "all" || String(r.tier) === f.tier)
      && (f.kind === "all" || r.kind === f.kind) && (f.program === "all" || r.program === f.program)
      && (!t || r.id.toLowerCase().includes(t) || r.title.toLowerCase().includes(t) || r.citation.toLowerCase().includes(t)));
  }, [rows, q, live, f]);
  const uniq = (k: "kind" | "program") => [...new Set(rows.map((r) => r[k]))].sort().map((x) => [x, x] as [string, string]);
  const issues = health.lintProblems + health.overlaps.length + health.hashMismatch;
  return (
    <>
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
        <Stat label={`In force ${health.asOf}`} value={health.inForce} note={`${health.total} versions in all`} />
        <Stat label="In force, not checked" value={health.unchecked} tone={health.unchecked ? "warn" : "ok"} note="Tier 2 or 3: shown in traces as below tier" />
        <Stat label="Problems" value={issues} tone={issues ? "bad" : "ok"} note={issues ? `${health.lintProblems} lint · ${health.overlaps.length} overlaps · ${health.hashMismatch} changed quotes` : "Lint, date overlaps and quote hashes are clean"} />
        <Stat label="Checked, no hash" value={health.hashMissingChecked} tone={health.hashMissingChecked ? "warn" : "ok"} note="Tier 0/1 rules whose quote is not hash-protected" />
      </div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search id, title or citation" aria-label="Search rules" className="w-64" />
        <Filter value={f.layer} onChange={(v) => setF({ ...f, layer: v })} label="All layers" opts={[["federal", "Federal"], ["state", "State"], ["office", "Office"]]} />
        <Filter value={f.tier} onChange={(v) => setF({ ...f, tier: v })} label="All tiers" opts={[0, 1, 2, 3].map((t) => [String(t), `${TIER[t].short}`] as [string, string])} />
        <Filter value={f.kind} onChange={(v) => setF({ ...f, kind: v })} label="All kinds" opts={uniq("kind")} />
        <Filter value={f.program} onChange={(v) => setF({ ...f, program: v })} label="All programs" opts={uniq("program")} />
        <div className="ml-auto flex items-center gap-2"><Switch id="live" checked={live} onCheckedChange={setLive} /><Label htmlFor="live" className="text-sm">In force today only</Label></div>
      </div>
      <Panel className="[&>div]:p-0">
        {list.length === 0 ? <Empty>No rules match.</Empty> : (
          <Table aria-label="Rules">
            <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead>Applies to</TableHead><TableHead>Effective</TableHead><TableHead>Evidence</TableHead><TableHead>Checks</TableHead></TableRow></TableHeader>
            <TableBody>
              {list.map((r) => (
                <TableRow key={`${r.id}|${r.layer}|${r.jurisdiction}|${r.office}|${r.from}`} className="cursor-pointer" tabIndex={0} onClick={() => onOpen(r.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen(r.id))}>
                  <TableCell><div className="font-medium">{r.title}</div><div className="mono text-xs text-muted-foreground">{r.id}</div></TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{place(r)}<div className="text-xs text-muted-foreground">{r.program} · {r.kind}</div></TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{span(r)}<div className="mt-0.5">{r.status !== "active" ? <Chip tone="neutral">{r.status}</Chip> : r.inForce ? <Chip tone="ok">In force</Chip> : <Chip>Not in force today</Chip>}</div></TableCell>
                  <TableCell className="text-sm"><TierChip tier={r.tier} /><div className="mt-0.5 max-w-xs truncate text-xs text-muted-foreground" title={r.citation}>{r.citation}</div></TableCell>
                  <TableCell className="space-x-1 whitespace-nowrap">{r.problems > 0 && <Chip tone="bad">{r.problems} lint</Chip>}{r.hash !== "ok" && r.hash !== "none" && <Chip tone={HASH[r.hash].tone}><span title={HASH[r.hash].label}>{r.hash === "missing" ? "No hash" : "Quote changed"}</span></Chip>}{r.problems === 0 && (r.hash === "ok" || r.hash === "none") && <Chip tone="ok">Clean</Chip>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <p className="mt-2 text-xs text-muted-foreground">{list.length} of {rows.length} versions shown.</p>
    </>
  );
}
