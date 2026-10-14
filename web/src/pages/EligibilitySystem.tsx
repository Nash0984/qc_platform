// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Eligibility system: each State's approved extract mapping, proposals waiting for the State QC director, loading an extract under the approved mapping, and what was loaded and rejected.
 * @module pages/EligibilitySystem
 * @see docs/IEE_ADAPTERS_DESIGN.md; gate HG-11
 * @remarks
 * Data handled: Layout descriptions, reasons, user ids, extract counts and reject reasons. An uploaded extract is sent to the server and only canonical facts keyed by a keyed digest are kept; the page never shows case numbers or names.
 * Access: Open the page with iee:read or iee:configure. Proposing a mapping needs iee:configure; approving or rejecting needs the State QC director with step-up; loading an extract or recomputing every case in one needs iee:load. The server checks the same permissions.
 */
import { useState } from "react";
import { toast } from "sonner";
import { ApiError, api, has, fmtD, S } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, Field, Form, PickField, TextField, useCheck } from "@/components/app/form";
import { Banner, Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";

type Change = { id: string; stateCode: string; version: number | null; status: string; reason: string; proposedBy: string; proposedAt: string; decidedAt: string | null; decisionNote: string | null; testOnly: boolean };
type Extract = { id: string; sourceLabel: string; mappingId: string; mappingVersion: number; nCases: number; nRejects: number; loadedAt: string };
type View = { changes: Change[]; active: Record<string, { version: number; mappingId: string; mappingVersion: number } | null>; extracts: Extract[] };
type Run = { id: string; sampleMonth: string; stateCode: string; nCases: number; done: number; complete: boolean; runAt: string; counts: Record<string, number> };
type Result = { caseKey: string; status: string; recomputedCents: number | null; agencyCents: number | null; differenceCents: number | null; detail: string | null };
const usd = (c: number | null) => (c === null ? "none" : `$${(c / 100).toFixed(2)}`);
type Reject = { source: string; line: number | null; reason: string };

const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { proposed: "warn", active: "ok", rejected: "bad", withdrawn: "neutral", superseded: "neutral" };
const WORDS: Record<string, string> = { proposed: "Waiting for director approval", active: "In force", rejected: "Rejected", withdrawn: "Withdrawn", superseded: "Replaced by a newer version" };
const err = (e: unknown) => toast.error((e as ApiError).message);
const readText = (f: File) => new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result ?? "")); r.onerror = () => bad(new Error("That file could not be read")); r.readAsText(f); });

/** A file picker in the same label, hint and error markup as every other field, with the design system's file-input styling. */
const FileField = ({ id, label, hint, error, optional, accept, onFile }: { id?: string; label: string; hint?: string; error?: string; optional?: boolean; accept?: string; onFile: (f: File | null) => void }) => (
  <Field {...{ id, label, hint, error, optional, className: "max-w-md" }}>{(a) => <input {...a} type="file" accept={accept} className="usa-file-input" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />}</Field>
);

/** The layout of each State's extract, who approved it, and the extracts loaded under it. */
export default function EligibilitySystem() {
  const { data, error, loading, reload } = useApi<View>("/api/iee");
  const stepUp = useStepUp();
  const [state, setState] = useState(""); const [layout, setLayout] = useState(""); const [reason, setReason] = useState("");
  const [rc, setRc] = useState<{ id: string; state: string; month: string } | null>(null);
  const [runs, setRuns] = useState<Record<string, Run[]>>({}); const [results, setResults] = useState<{ id: string; rows: Result[] } | null>(null);
  const [busy, setBusy] = useState(false); const [tried, setTried] = useState(false); const [refused, setRefused] = useState<string | null>(null);
  const loadRuns = async (id: string) => { try { const r = await api<Run[]>("GET", `/api/iee/extracts/${id}/runs`); setRuns((o) => ({ ...o, [id]: r })); } catch (e) { err(e); } };
  const showResults = async (id: string) => { try { setResults({ id, rows: await api<Result[]>("GET", `/api/iee/runs/${id}/results`) }); } catch (e) { err(e); } };
  const monthErr = rc && tried && !/^\d{4}-(0[1-9]|1[0-2])$/.test(rc.month) ? "Choose the sample month" : undefined;
  const runRecompute = async () => {
    setTried(true); if (!rc || !/^\d{4}-(0[1-9]|1[0-2])$/.test(rc.month) || !rc.state) return; setBusy(true); setRefused(null);
    try { await stepUp(() => api("POST", `/api/iee/extracts/${rc.id}/recompute`, { stateCode: rc.state, sampleMonth: rc.month })); toast.success("Recalculation finished"); await loadRuns(rc.id); setRc(null); } catch (e) { setRefused((e as ApiError).message); } finally { setBusy(false); }
  };
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [ls, setLs] = useState(""); const [label, setLabel] = useState(""); const [cases, setCases] = useState<File | null>(null); const [members, setMembers] = useState<File | null>(null);
  const [rejects, setRejects] = useState<{ id: string; rows: Reject[] } | null>(null);
  const pchk = useCheck([["state", /^[A-Za-z]{2}$/.test(state.trim()), "Enter the two-letter State code"], ["layout", layout.trim().length > 2, "Paste the mapping or choose its file"], ["reason", reason.trim().length >= 10, "Write at least 10 characters on why this mapping is needed"]]);
  const lchk = useCheck([["ls", !!ls, "Choose a State"], ["label", label.trim().length > 0, "Name where this extract came from"], ["cases", !!cases, "Choose the cases file"], ["members", !!members, "Choose the members file"]]);
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />; if (!data) return null;

  const mine = S.me?.user?.id as string | undefined;
  const isDirector = !!(S.me?.user?.roles as string[] | undefined)?.includes("qc_director");
  const states = Object.keys(data.active).filter((s) => data.active[s]).sort();

  const propose = pchk.submit(async () => {
    let mapping: unknown; try { mapping = JSON.parse(layout); } catch { toast.error("The mapping is not valid JSON. Check the file and try again"); return; }
    try { await api("POST", "/api/iee/mappings", { stateCode: state.trim().toUpperCase(), mapping, reason: reason.trim() }); toast.success("Proposed. The State QC director approves next."); setState(""); setLayout(""); setReason(""); reload(); } catch (e) { err(e); }
  });
  const decide = async (id: string, what: "approve" | "reject") => {
    if ((notes[id] ?? "").trim().length < 10) { toast.error("Write at least 10 characters in the note for your decision"); return; }
    try { await stepUp(() => api("POST", `/api/iee/mappings/${id}/${what}`, { note: notes[id].trim() })); toast.success(what === "approve" ? "Approved. This mapping is now in force." : "Rejected"); reload(); } catch (e) { err(e); }
  };
  const withdraw = async (id: string) => { try { await api("POST", `/api/iee/mappings/${id}/withdraw`); toast.success("Withdrawn"); reload(); } catch (e) { err(e); } };
  const load = lchk.submit(async () => {
    try {
      const r = await api("POST", "/api/iee/extracts", { stateCode: ls, sourceLabel: label.trim(), cases: await readText(cases!), members: await readText(members!) });
      toast.success(r.alreadyLoaded ? "That exact extract was already loaded. Nothing was added." : `Loaded ${r.nCases} cases${r.nRejects ? `, ${r.nRejects} rows rejected` : ""}.`);
      setLabel(""); setCases(null); setMembers(null); reload();
    } catch (e) { err(e); }
  });
  const showRejects = async (id: string) => { try { setRejects({ id, rows: await api("GET", `/api/iee/extracts/${id}/rejects`) }); } catch (e) { err(e); } };

  return (
    <>
      <PageHead title="Eligibility system" sub="How each State's eligibility-system extract maps to this platform, and what has been loaded." />
      <Banner tone="info">The platform only reads. It never writes back to the eligibility system, and it recomputes every figure itself rather than trusting the system's own. A State with no approved mapping has nothing to load.</Banner>

      <Panel title="Mappings in force" hint="One approved mapping per State. A State is never read with another State's layout." className="mb-4">
        {!states.length ? <Empty>No State has an approved mapping yet.</Empty> : (
          <ul className="divide-y text-sm">{states.map((s) => <li key={s} className="flex flex-wrap items-center gap-2 py-3"><b>{s}</b><Chip tone="ok">Version {data.active[s]!.version}</Chip><span className="text-muted-foreground">{data.active[s]!.mappingId}, layout version {data.active[s]!.mappingVersion}</span></li>)}</ul>)}
      </Panel>

      {has("iee:configure") && (
        <Panel title="Propose a mapping" hint="Nothing changes until the State QC director approves." className="mb-4">
          <Form onSubmit={propose} check={pchk}>
            <TextField id={pchk.id("state")} error={pchk.err("state")} label="State code" hint="Two letters, for example DE." className="max-w-xs" value={state} onChange={(e) => setState(e.target.value)} />
            <FileField label="Mapping file" optional hint="Choose the mapping file, or paste it below." accept="application/json,.json" onFile={async (f) => { if (f) setLayout(await readText(f)); }} />
            <AreaField id={pchk.id("layout")} error={pchk.err("layout")} label="Mapping" hint="The layout of each file and how each column becomes a case fact." rows={6} value={layout} onChange={(e) => setLayout(e.target.value)} />
            <AreaField id={pchk.id("reason")} error={pchk.err("reason")} label="Why is this needed?" hint="At least 10 characters." rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            <Actions><Button type="submit">Send for approval</Button></Actions>
          </Form>
        </Panel>)}

      <Panel title="Mapping changes" hint="Newest first. Every step is in the audit trail." className="mb-4">
        {!data.changes.length ? <Empty>No mappings have been proposed.</Empty> : (
          <ul className="divide-y text-sm">{data.changes.map((c) => (
            <li key={c.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2"><b>{c.stateCode}</b><Chip tone={TONE[c.status] ?? "neutral"}>{WORDS[c.status] ?? c.status}</Chip>{c.version != null && <span className="text-xs">Version {c.version}</span>}{c.testOnly && <Chip>Test only</Chip>}</div>
              <div className="mt-1 break-words">{c.reason}</div>
              <div className="text-xs text-muted-foreground">Proposed {fmtD(c.proposedAt)}{c.decisionNote ? ` · Decision note: ${c.decisionNote}` : ""}</div>
              {c.status === "proposed" && isDirector && c.proposedBy !== mine && <AreaField label="Note for your decision" hint="At least 10 characters." rows={2} className="mt-2 max-w-xl" value={notes[c.id] ?? ""} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />}
              <div className="mt-2 flex flex-wrap gap-2">
                {c.status === "proposed" && isDirector && c.proposedBy !== mine && <><Button size="sm" onClick={() => decide(c.id, "approve")}>Approve</Button><Button size="sm" variant="outline" onClick={() => decide(c.id, "reject")}>Reject</Button></>}
                {c.status === "proposed" && c.proposedBy === mine && <Button size="sm" variant="outline" onClick={() => withdraw(c.id)}>Withdraw</Button>}
              </div>
            </li>))}</ul>)}
      </Panel>

      {has("iee:load") && (
        <Panel title="Load an extract" hint="Read under the mapping approved for the State. If either file is damaged, nothing is loaded." className="mb-4">
          {!states.length ? <Empty>Approve a mapping first. There is nothing to load an extract under.</Empty> : (
            <Form onSubmit={load} check={lchk}>
              <PickField id={lchk.id("ls")} error={lchk.err("ls")} label="State" value={ls} onChange={setLs} options={states.map((s) => ({ value: s, label: s }))} className="max-w-xs" />
              <TextField id={lchk.id("label")} error={lchk.err("label")} label="Where is this extract from?" hint="For example: Delaware nightly, 13 Oct." className="max-w-md" value={label} onChange={(e) => setLabel(e.target.value)} />
              <FileField id={lchk.id("cases")} error={lchk.err("cases")} label="Cases file" onFile={setCases} />
              <FileField id={lchk.id("members")} error={lchk.err("members")} label="Members file" onFile={setMembers} />
              <Actions><Button type="submit">Load extract</Button></Actions>
            </Form>)}
        </Panel>)}

      {has("iee:read") && <Panel title="Extracts loaded" hint="Loading the same file again adds nothing." className="mb-4">
        {!data.extracts.length ? <Empty>No extract has been loaded.</Empty> : (
          <ul className="divide-y text-sm">{data.extracts.map((x) => (
            <li key={x.id} className="py-3">
              <div className="flex flex-wrap items-center gap-2"><b className="break-words">{x.sourceLabel}</b><Chip tone={x.nRejects ? "warn" : "ok"}>{x.nCases} cases{x.nRejects ? `, ${x.nRejects} rejected` : ""}</Chip></div>
              <div className="text-xs text-muted-foreground">Loaded {fmtD(x.loadedAt)} · mapping {x.mappingId}, layout version {x.mappingVersion}</div>
              {x.nRejects > 0 && <div className="mt-2"><Button size="sm" variant="outline" onClick={() => showRejects(x.id)}>Why were rows rejected?</Button></div>}
              {has("iee:load") && <div className="mt-2"><Button size="sm" variant="outline" onClick={() => { setTried(false); setRefused(null); setRc({ id: x.id, state: "", month: "" }); loadRuns(x.id); }}>Recompute every case</Button></div>}
              {rc?.id === x.id && (
                <Form onSubmit={runRecompute} className="mt-3 max-w-md">
                  {refused && <Banner tone="bad"><b>Not run.</b> {refused}</Banner>}
                  <PickField id={`rc-state-${x.id}`} label="State" hint="The State whose rules apply." value={rc.state} error={tried && !rc.state ? "Choose a State" : undefined} onChange={(v) => setRc({ ...rc, state: v })} options={Object.keys(data.active).sort().map((k) => ({ value: k, label: k }))} />
                  <TextField id={`rc-month-${x.id}`} label="Sample month" hint="The review date falls in this month (7 CFR 275.12(a)); it sets the benefit tables and allowances used." type="month" value={rc.month} onChange={(e) => setRc({ ...rc, month: e.target.value })} error={monthErr} />
                  <Actions><Button type="submit" disabled={busy}>{busy ? "Recomputing" : "Run recompute"}</Button><Button type="button" variant="outline" onClick={() => setRc(null)}>Cancel</Button></Actions>
                </Form>)}
              {(runs[x.id] ?? []).length > 0 && <ul className="mt-3 space-y-2 text-xs">{runs[x.id].map((r) => (
                <li key={r.id} className="border-t pt-2"><b>{r.stateCode} · {r.sampleMonth}</b> · run {fmtD(r.runAt)} · {r.done} of {r.nCases} cases{r.complete ? "" : " (not finished)"}
                  <div className="mt-1 flex flex-wrap gap-2">{(["match", "variance", "unavailable", "error"] as const).map((k) => <Chip key={k} tone={k === "match" ? "ok" : k === "variance" ? "warn" : k === "error" ? "bad" : "neutral"}>{r.counts[k] ?? 0} {k}</Chip>)}</div>
                  <div className="mt-1"><Button size="sm" variant="outline" onClick={() => showResults(r.id)}>Show cases that need a look</Button></div>
                  {results?.id === r.id && (results.rows.length ? <ul className="mt-2 list-disc pl-5">{results.rows.map((z) => <li key={z.caseKey} className="break-words">{z.status}: {z.status === "variance" ? `recomputed ${usd(z.recomputedCents)}, agency ${usd(z.agencyCents)}` : (z.detail ?? "").replace(/_/g, " ")}</li>)}</ul> : <p className="mt-2">Every case matched the agency's figure.</p>)}
                </li>))}</ul>}
              {rejects?.id === x.id && <ul className="mt-2 list-disc pl-5 text-xs">{rejects.rows.map((r, i) => <li key={i}>{r.source}{r.line != null ? `, line ${r.line}` : ""}: {r.reason.replace(/_/g, " ")}</li>)}</ul>}
            </li>))}</ul>)}
      </Panel>}
    </>
  );
}
