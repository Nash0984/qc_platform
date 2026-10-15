// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file All-cases or my-cases view as a stage board or a list, with filters and (for supervisors) reviewer assignment.
 * @module pages/Cases
 * @remarks
 * Data handled: Household head name, review number and office. The view choice is kept in browser local storage.
 * Access: case:read:assigned, case:read:unit or case:read:all to see cases; assigning a reviewer needs case:assign.
 */
import type React from "react";
import { ReassignDialog } from "@/pages/CaseExtras";
import { useEffect, useMemo, useState } from "react";
import { dueSoonDays, S, api, has, isOpen, isDueSoon, isLate } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { PageHead, Panel, Stat, Loading, ErrorBox, DueChip, Empty, CaseRow } from "@/components/app/bits";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { toast } from "sonner";

function FilterSelect({ value, onChange, label, opts }: { value: string; onChange: (v: string) => void; label: string; opts: [string, string][] }) {
  return (
    <Select value={value} onValueChange={onChange}><SelectTrigger className="w-40" aria-label={label}><SelectValue /></SelectTrigger>
      <SelectContent><SelectItem value="all">{label}</SelectItem>{opts.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select>
  );
}

export default function Cases({ go }: { go: (t: string) => void }) {
  const { data, error, loading, reload } = useApi<any[]>("/api/cases");
  const [view, setView] = useState(() => { try { return localStorage.getItem("view") || "list"; } catch { return "list"; } });
  const [f, setF] = useState({ stage: "all", office: "all" });
  const [people, setPeople] = useState<Record<string, string>>({});
  const [re, setRe] = useState<{ c: any; v: string } | null>(null);
  const assignTo = async (c: any, v: string, reason?: string) => { try { await api("POST", `/api/cases/${c.id}/assign`, { reviewerId: v, ...(reason ? { reason } : {}) }); toast.success("Case assigned"); setRe(null); reload(); } catch (e) { toast.error((e as Error).message); } };
  const mineOnly = has("case:read:assigned") && !has("case:read:unit") && !has("case:read:all");
  useEffect(() => { if (has("case:assign")) api("GET", "/api/coaching").then((u: any[]) => setPeople(Object.fromEntries(u.map((x) => [x.id, x.name])))).catch(() => {}); }, []);
  const list = useMemo(() => (data ?? []).filter((c) => (f.stage === "all" || String(c.stage) === f.stage) && (f.office === "all" || c.office === f.office)).sort((a, b) => a.due.localeCompare(b.due)), [data, f]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const all = data ?? []; const stages: string[] = S.ref.stages; const offices = [...new Set(all.map((c) => c.office))];
  const open = all.filter(isOpen); const soon = open.filter(isDueSoon).length; const late = open.filter(isLate).length;
  const setView2 = (v: string) => { if (!v) return; setView(v); try { localStorage.setItem("view", v); } catch { /* ignore */ } };
  return (
    <>
      <PageHead title={mineOnly ? "My cases" : "All cases"} sub={mineOnly ? `Cases assigned to you. Each needs a final decision (disposition) within ${S.ref.dispositionDays} days of the end of the sample month.` : "All cases in your QC unit, by stage and due date."}
        actions={<ToggleGroup type="single" value={view} onValueChange={setView2} variant="outline"><ToggleGroupItem value="board">Board</ToggleGroupItem><ToggleGroupItem value="list">List</ToggleGroupItem></ToggleGroup>} />
      <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3"><Stat label="Open cases" value={open.length} /><Stat label={`Due in ${dueSoonDays()} days`} value={soon} tone={soon ? "warn" : undefined} /><Stat label={`Past the ${S.ref.dispositionDays}-day limit`} value={late} tone={late ? "bad" : undefined} /></div>
      <div className="mb-4 flex flex-wrap gap-2">
        <FilterSelect value={f.stage} onChange={(v) => setF({ ...f, stage: v })} label="All stages" opts={stages.map((s, i) => [String(i), s])} />
        <FilterSelect value={f.office} onChange={(v) => setF({ ...f, office: v })} label="All offices" opts={offices.map((o) => [o, o])} />
      </div>
      {view === "board" ? (
        <div className="grid grid-cols-1 gap-3 pb-2 md:overflow-x-auto md:[grid-template-columns:repeat(var(--n),minmax(190px,1fr))]" style={{ "--n": stages.length } as React.CSSProperties}>
          {stages.map((s, i) => {
            const col = list.filter((c) => c.stage === i);
            return (
              <div key={s} className="rounded-md bg-secondary/60 p-2">
                <h2 className="mb-2 flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground"><span>{s}</span><span>{col.length}</span></h2>
                <div className="space-y-2">
                  {col.map((c) => (
                    <CaseRow key={c.id} onOpen={() => go(`/case/${c.id}`)} variant="card">
                      <div className="flex items-start justify-between gap-2"><b className="text-sm">{c.head}</b></div>
                      <div className="mono mt-1 text-xs text-muted-foreground">{c.reviewNo} · {c.office}</div>
                      <div className="mt-1.5"><DueChip due={c.due} stage={c.stage} /></div>
                    </CaseRow>
                  ))}
                  {!col.length && <div className="p-2 text-xs text-muted-foreground">No cases</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <Panel className="overflow-x-auto p-0">
          {list.length === 0 ? <Empty>No cases match these filters. Choose “All stages” and “All offices” to see every case.</Empty> : (
            <Table aria-label="Cases that match the filters">
              <TableHeader><TableRow><TableHead>Review</TableHead><TableHead>Household</TableHead><TableHead>Office</TableHead><TableHead>Stage</TableHead><TableHead>Due</TableHead>{has("case:assign") && <TableHead>Reviewer</TableHead>}</TableRow></TableHeader>
              <TableBody>
                {list.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="mono"><a className="underline" href={`#/case/${c.id}`}>{c.reviewNo}</a></TableCell>
                    <TableCell>{c.head}</TableCell><TableCell>{c.office}</TableCell><TableCell>{c.stageName}</TableCell>
                    <TableCell><DueChip due={c.due} stage={c.stage} /></TableCell>
                    {has("case:assign") && <TableCell>
                      <Select value={c.reviewerId ?? ""} onValueChange={(v) => { if (c.reviewerId && c.reviewerId !== v) setRe({ c, v }); else assignTo(c, v); }}>
                        <SelectTrigger className="w-40" aria-label="Reviewer"><SelectValue placeholder={people[c.reviewerId] ?? "Unassigned"} /></SelectTrigger>
                        <SelectContent>{Object.entries(people).map(([id, n]) => <SelectItem key={id} value={id}>{n}</SelectItem>)}</SelectContent>
                      </Select></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
    {re && <ReassignDialog caseNo={re.c.reviewNo} toName={people[re.v] ?? "reviewer"} onCancel={() => setRe(null)} onSubmit={(r) => assignTo(re.c, re.v, r)} />}
    </>
  );
}
