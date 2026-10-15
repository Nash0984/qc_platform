// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Extra check list (called the second-look list in code and early design docs): the monthly work list of cases to look at again (decide each one), the run report, and the governed settings with the back-test and fairness evidence a rule list needs before it can be turned on.
 * @module pages/SecondLookList
 * @see docs/SECOND_LOOK_DESIGN.md (slice 8); HG-10
 * @remarks
 * Data handled: Case numbers and decisions on the work list; counts, rates, list names, user ids and free-text reasons elsewhere. A labelled-cases file chosen on the Settings tab is read in the browser, sent once for scoring and not kept; the server stores only counts and rates.
 * Access: Open the page with second_look:work, second_look:read, second_look:run or second_look:configure. Deciding a case needs second_look:work; starting a run needs second_look:run; proposing a change or preparing evidence needs second_look:configure; approving a change needs the State QC director with step-up. The server checks the same permissions.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, has, fmtD, S } from "@/lib/api";
import { useApi, useStepUp } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Actions, AreaField, CheckRow, FileField, Form, PickField, TextField, useCheck } from "@/components/app/form";
import { Banner, Chip, Empty, ErrorBox, Loading, PageHead, Panel, Stat } from "@/components/app/bits";

type Interval = { estimate: number | null; low: number | null; high: number | null; n: number };
type Back = { nCases: number; nScored: number; nUnavailable: number; nFlagged: number; flagRate: Interval; baseRate: Interval; precision: Interval; recall: Interval; lift: number | null; liftLow: number | null; dollarRecall: number | null };
type Fair = { groupName: string; comparable: boolean; findings: string[]; rows: { group: string; n: number; status: string; nFlagged: number; flagRate: Interval; burdenShare: number | null }[] };
type Evidence = { id: string; listFile: string; roles: string; nCases: number; groupName: string; backtest: Back; holdout: Back | null; fairness: Fair | null; preparedBy: string; preparedByName: string | null; preparedAt: string };
type Gate = { id: string; pass: boolean; detail: string };
type Change = { id: string; version: number | null; baseVersion: number; enabled: boolean; listFile: string; roles: string; reason: string; evidenceId: string | null; emergency: boolean; status: string; proposedBy: string; proposedByName: string | null; proposedAt: string; decisionNote: string | null };
type SettingsView = { current: { version: number; enabled: boolean; listFile: string; rolesText: string } | null; changes: Change[] };
type Run = { id: string; sampleMonth: string; listFile: string; budget: string; nCases: number; nFlagged: number; nNotFlagged: number; nUnavailable: number; nComparison: number; runBy: string; createdAt: string };
type Item = { position: number; predictionId: string; caseId: string; caseNumber: string; disposition: string | null; decidedAt: string | null; assignedTo: string | null; assignedToName?: string | null; arm?: string; firedRanks?: number[] };
type Arm = { onList: number; decided: number; notReviewed: number; reviewed: number; corrected: number };
type Report = { sampleMonth: string; nCases: number; nFlagged: number; nNotFlagged: number; nUnavailable: number; nComparison: number; flagged: Arm; comparison: Arm };

const pct = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? "n/a" : `${(x * 100).toFixed(d)}%`);
const ci = (i: Interval) => (i.estimate === null ? "n/a" : `${pct(i.estimate)} (${pct(i.low)} to ${pct(i.high)})`);
const WORDS: Record<string, string> = { proposed: "Waiting for director approval", active: "In force", superseded: "No longer in force", rejected: "Rejected", withdrawn: "Withdrawn" };
const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = { proposed: "warn", active: "ok", superseded: "neutral", rejected: "bad", withdrawn: "neutral" };
const DISP: Record<string, string> = { reviewed_no_issue: "Reviewed, no issue", reviewed_corrected: "Reviewed and corrected", not_reviewed: "Not reviewed" };
const err = (e: unknown) => toast.error((e as ApiError).message);

/** A short note on what the list is, shown wherever people act on it (the training copy the design asks for). */
function Training() {
  return (
    <Banner tone="info">
      <b>How to read this.</b> This list is a starting point, not a finding. It was built from public data in other States and has not yet been checked against this State's own results, so a case being on the list says nothing about the household. It never changes which cases are sampled or what a household receives. Some cases are on the list by chance, so the QC team can see whether the list picks out more problems than chance; you will not be told which until you record your decision.
    </Banner>
  );
}

function Backtest({ b, label }: { b: Back; label: string }) {
  return (
    <div className="mt-2">
      <div className="text-sm font-semibold">{label}</div>
      <dl className="mt-1 grid min-w-0 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex justify-between gap-3"><dt>Cases scored</dt><dd>{b.nScored} of {b.nCases} ({b.nUnavailable} could not be scored)</dd></div>
        <div className="flex justify-between gap-3"><dt>Flagged</dt><dd>{b.nFlagged}</dd></div>
        <div className="flex justify-between gap-3"><dt>Error rate, all scored</dt><dd>{ci(b.baseRate)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Error rate, flagged (precision)</dt><dd>{ci(b.precision)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Share of errors caught (recall)</dt><dd>{ci(b.recall)}</dd></div>
        <div className="flex justify-between gap-3"><dt>Lift (low end)</dt><dd>{b.lift === null ? "n/a" : `${b.lift.toFixed(2)} (${b.liftLow === null ? "n/a" : b.liftLow.toFixed(2)})`}</dd></div>
        <div className="flex justify-between gap-3"><dt>Share of error dollars caught</dt><dd>{pct(b.dollarRecall)}</dd></div>
      </dl>
    </div>
  );
}

function EvidenceCard({ e }: { e: Evidence }) {
  return (
    <li className="min-w-0 py-3 text-sm [overflow-wrap:anywhere]">
      <div className="font-semibold [overflow-wrap:anywhere]">{e.listFile} <span className="font-normal text-muted-foreground">· {e.roles === "core" ? "core rules" : "core and buffer rules"}</span></div>
      <div className="text-xs text-muted-foreground">{e.nCases} labelled cases · prepared {fmtD(e.preparedAt)} by {e.preparedByName ?? e.preparedBy}</div>
      <details className="mt-1"><summary className="min-h-11 cursor-pointer py-2 font-semibold">Back-test and fairness</summary>
        <Backtest b={e.backtest} label="All cases" />
        {e.holdout ? <Backtest b={e.holdout} label="Latest year, held out" /> : <p className="mt-2 text-warn">No year was held back for testing: the data covers one year or less.</p>}
        {e.fairness && (
          <div className="mt-3">
            <div className="font-semibold">Groups by {e.fairness.groupName}</div>
            {!e.fairness.comparable && <p className="text-warn">Fewer than two groups had enough cases to compare.</p>}
            <div tabIndex={0} role="region" aria-label={`Flag rates by ${e.fairness.groupName}`} className="mt-1 overflow-x-auto focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring"><table className="w-full whitespace-nowrap text-left text-xs"><thead><tr><th className="py-1 pr-3">Group</th><th className="pr-3">Cases</th><th className="pr-3">Flagged</th><th className="pr-3">Flag rate</th><th>Share of flags</th></tr></thead>
              <tbody>{e.fairness.rows.map((r) => <tr key={r.group} className="border-t"><td className="py-1 pr-3">{r.group}{r.status === "insufficient_data" ? " (too few to compare)" : ""}</td><td className="pr-3">{r.n}</td><td className="pr-3">{r.nFlagged}</td><td className="pr-3">{pct(r.flagRate.estimate)}</td><td>{pct(r.burdenShare)}</td></tr>)}</tbody></table></div>
            {e.fairness.findings.map((f) => <p key={f} className="mt-1 text-xs">{f}</p>)}
          </div>)}
      </details>
    </li>
  );
}

function WorkTab() {
  const runs = useApi<Run[]>("/api/second-look/runs");
  const [runId, setRunId] = useState("");
  const [month, setMonth] = useState("");
  const [reason, setReason] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const canAssign = has("second_look:work") && has("case:assign");
  const reviewers = useApi<{ id: string; name: string }[]>(canAssign ? "/api/second-look/reviewers" : null);
  const id = runId || runs.data?.[0]?.id || "";
  const work = useApi<Item[]>(id ? `/api/second-look/runs/${id}/work` : null, [id]);
  const report = useApi<Report>(id && has("second_look:read") ? `/api/second-look/runs/${id}/report` : null, [id]);
  if (runs.loading) return <Loading />; if (runs.error) return <ErrorBox e={runs.error} />;
  const start = async () => { try { await api("POST", "/api/second-look/runs", { sampleMonth: month.trim() }); toast.success("Run finished"); setRunId(""); runs.reload(); } catch (e) { err(e); } };
  const decide = async (it: Item, disposition: string) => {
    const why = (reason[it.predictionId] ?? "").trim();
    if (disposition === "not_reviewed" && why.length < 10) { toast.error("Say why the case was not reviewed (at least 10 characters)"); return; }
    try { await api("POST", `/api/second-look/runs/${id}/work/${it.predictionId}/decision`, { disposition, reason: why }); toast.success("Decision recorded"); work.reload(); report.reload(); } catch (e) { err(e); }
  };
  const assign = async (it: Item) => {
    const to = pick[it.predictionId]; if (!to) { toast.error("Choose a reviewer first"); return; }
    try { await api("POST", `/api/second-look/runs/${id}/work/${it.predictionId}/assign`, { assigneeId: to }); toast.success("Case assigned"); work.reload(); } catch (e) { err(e); }
  };
  const nameOf = (uid: string | null) => (uid ? reviewers.data?.find((r) => r.id === uid)?.name ?? "a reviewer" : null);
  const run = runs.data?.find((r) => r.id === id);
  const arm = (a: Arm | undefined) => (a ? `${a.corrected} of ${a.reviewed} reviewed cases corrected` : "");
  return (
    <>
      <Training />
      {has("second_look:run") && (
        <Panel title="Start a run" hint="Scores every sampled case in the month under the approved settings. It does nothing while the list is off." className="mb-4">
          <Form onSubmit={start}><TextField label="Sample month" hint="Year and month as YYYY-MM, for example 2026-09." className="max-w-xs" value={month} onChange={(e) => setMonth(e.target.value)} /><Actions><Button type="submit" disabled={!/^\d{4}-(0[1-9]|1[0-2])$/.test(month.trim())}>Start the run</Button></Actions></Form>
        </Panel>)}
      {!runs.data?.length ? <Panel><Empty>No run yet. When the list is switched on and a run is made, the cases to look at again appear here.</Empty></Panel> : (
        <>
          <PickField label="Run" value={id} onChange={setRunId} className="max-w-md" options={runs.data.map((r) => ({ value: r.id, label: `${r.sampleMonth} · ${fmtD(r.createdAt)}` }))} />
          {run && <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Stat label="Cases in the month" value={run.nCases} /><Stat label="Flagged" value={run.nFlagged} /><Stat label="Could not be scored" value={run.nUnavailable} /><Stat label="Chance comparison" value={run.nComparison} /></div>}
          {report.data && (
            <Panel title="How the run is going" hint="Share of reviewed cases that needed a correction. If flagged cases are not corrected more often than the comparison, the list is not helping." className="mb-4">
              <ul className="space-y-1 text-sm"><li><b>Flagged:</b> {report.data.flagged.decided} of {report.data.flagged.onList} decided; {arm(report.data.flagged)}</li><li><b>Comparison:</b> {report.data.comparison.decided} of {report.data.comparison.onList} decided; {arm(report.data.comparison)}</li></ul>
            </Panel>)}
          <Panel title="Cases to look at again" hint="In random order. Position means nothing about risk.">
            {work.loading ? <Loading /> : work.error ? <ErrorBox e={work.error} /> : !work.data?.length ? <Empty>No cases on this list for you.</Empty> : (
              <ul className="divide-y text-sm">{work.data.map((it) => (
                <li key={it.predictionId} className="py-3">
                  <div className="flex flex-wrap items-center gap-2"><a className="font-semibold underline" href={`#/case/${it.caseId}`}>{it.caseNumber}</a>
                    {it.disposition ? <Chip tone={it.disposition === "reviewed_corrected" ? "warn" : "neutral"}>{DISP[it.disposition]}</Chip> : <Chip tone="info">Waiting for your decision</Chip>}
                    {it.arm && <span className="text-xs text-muted-foreground">{it.arm === "flagged" ? "Flagged" : "Chance comparison"}{it.firedRanks?.length ? ` · rules ${it.firedRanks.join(", ")}` : ""}</span>}</div>
                  {canAssign && !it.disposition && (
                    <div className="mt-2 flex flex-wrap items-end gap-2">
                      <PickField label={it.assignedTo ? `Assigned to ${nameOf(it.assignedTo)}. Reassign to` : "Assign to"} value={pick[it.predictionId] ?? ""} onChange={(v) => setPick({ ...pick, [it.predictionId]: v })} className="min-w-0 max-w-xs flex-1" options={(reviewers.data ?? []).map((r) => ({ value: r.id, label: r.name }))} />
                      <Button size="sm" variant="outline" className="mb-3 min-h-11" disabled={!pick[it.predictionId]} onClick={() => assign(it)}>Assign</Button>
                    </div>)}
                  {has("second_look:work") && !it.disposition && (
                    <div className="mt-2">
                      <AreaField label="Why was it not reviewed?" optional hint="Only if you choose Not reviewed. At least 10 characters." rows={2} className="max-w-xl" value={reason[it.predictionId] ?? ""} onChange={(e) => setReason({ ...reason, [it.predictionId]: e.target.value })} />
                      <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => decide(it, "reviewed_no_issue")}>Reviewed, no issue</Button><Button size="sm" onClick={() => decide(it, "reviewed_corrected")}>Reviewed and corrected</Button><Button size="sm" variant="outline" onClick={() => decide(it, "not_reviewed")}>Not reviewed</Button></div>
                    </div>)}
                </li>))}</ul>)}
          </Panel>
        </>)}
    </>
  );
}

function SettingsTab() {
  const view = useApi<SettingsView>("/api/second-look/settings");
  const lists = useApi<{ lists: string[] }>("/api/second-look/lists");
  const ev = useApi<Evidence[]>("/api/second-look/evidence");
  const stepUp = useStepUp();
  const [listFile, setListFile] = useState(""); const [roles, setRoles] = useState("core"); const [enabled, setEnabled] = useState("on"); const [evidenceId, setEvidenceId] = useState(""); const [reason, setReason] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [offReason, setOffReason] = useState("");
  const [groupName, setGroupName] = useState("household"); const [attest, setAttest] = useState(false); const [file, setFile] = useState<File | null>(null); const [gates, setGates] = useState<Gate[] | null>(null); const [warns, setWarns] = useState<string[]>([]); const [busy, setBusy] = useState(false);
  const chk = useCheck([["list", !!listFile, "Choose a rule list"], ["reason", reason.trim().length >= 10, "Write at least 10 characters on why"], ["evidence", enabled === "off" || !!evidenceId, "Choose the evidence this rests on"]]);
  const mine = S.me?.user?.id as string | undefined;
  const fits = useMemo(() => (ev.data ?? []).filter((e) => e.listFile === listFile && e.roles === roles), [ev.data, listFile, roles]);
  if (view.loading || ev.loading || lists.loading) return <Loading />; if (view.error) return <ErrorBox e={view.error} />; if (!view.data) return null;
  const cur = view.data.current;

  const propose = chk.submit(async () => {
    try { await api("POST", "/api/second-look/settings/changes", { enabled: enabled === "on", listFile, roles, reason: reason.trim(), ...(enabled === "on" ? { evidenceId } : {}) }); toast.success("Proposed. The State QC director approves next."); setReason(""); view.reload(); } catch (e) { err(e); }
  });
  const decide = async (c: Change, approve: boolean) => {
    const note = (notes[c.id] ?? "").trim(); if (note.length < 10) { toast.error("Write at least 10 characters in the note for your decision"); return; }
    try { await stepUp(() => api("POST", `/api/second-look/settings/changes/${c.id}/decision`, { approve, note })); toast.success(approve ? "Approved" : "Rejected"); setNotes({ ...notes, [c.id]: "" }); view.reload(); } catch (e) { err(e); }
  };
  const isDirector = !!(S.me?.user?.roles as string[] | undefined)?.includes("qc_director");
  const emergencyOff = async () => {
    const why = offReason.trim(); if (why.length < 10) { toast.error("Write at least 10 characters on why the list is being switched off"); return; }
    try { await stepUp(() => api("POST", "/api/second-look/settings/emergency-off", { reason: why })); toast.success("The extra check list is off"); setOffReason(""); view.reload(); } catch (e) { err(e); }
  };
  const withdraw = async (c: Change) => { try { await api("POST", `/api/second-look/settings/changes/${c.id}/withdraw`); toast.success("Withdrawn"); view.reload(); } catch (e) { err(e); } };
  const upload = async () => {
    if (!file) return; setBusy(true); setGates(null);
    try { const cases = JSON.parse(await file.text()); const r = await api<{ id: string; pass: boolean; gates: Gate[]; warnings: string[] }>("POST", "/api/second-look/evidence", { listFile, roles, cases, groupName, attestRandomSample: attest }); setGates(r.gates); setWarns(r.warnings ?? []); toast.success(r.pass ? "Evidence prepared. It passes every check." : "Evidence prepared, but it does not pass every check."); ev.reload(); }
    catch (e) { toast.error(e instanceof SyntaxError ? "That file is not valid JSON" : (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <>
      <Banner tone={cur?.enabled ? "ok" : "warn"}>{cur?.enabled ? <>The extra check list is <b>on</b> (version {cur.version}) using <span className="[overflow-wrap:anywhere]">{cur.listFile}</span>.</> : <>The extra check list is <b>off</b>. {cur ? `Version ${cur.version} switched it off.` : "Nothing has been approved yet."}</>}</Banner>
      {cur?.enabled && isDirector && (
        <Panel title="Switch off now" hint="For a fault or a harm you cannot wait to fix. One director, a reason and a recent second sign-in step; no evidence or second approver. Turning the list back on takes the full path." className="mb-4">
          <Form onSubmit={emergencyOff}>
            <AreaField label="Why is the list being switched off now?" hint="At least 10 characters. This goes in the audit trail." rows={2} className="max-w-xl" value={offReason} onChange={(e) => setOffReason(e.target.value)} />
            <Actions><Button type="submit" variant="destructive" disabled={offReason.trim().length < 10}>Switch the list off now</Button></Actions>
          </Form>
        </Panel>)}
      {has("second_look:configure") && (
        <>
          <Panel title="Prepare evidence" hint="Score a delivered rule list against past cases whose final result is known. Only counts and rates are kept; the file is not." className="mb-4">
            <Form onSubmit={upload}>
              <PickField label="Rule list" value={listFile} onChange={setListFile} options={(lists.data?.lists ?? []).map((l) => ({ value: l, label: l }))} />
              <PickField label="Rules used" value={roles} onChange={setRoles} className="max-w-sm" options={[{ value: "core", label: "Core rules" }, { value: "core,buffer", label: "Core and buffer rules" }]} />
              <TextField label="Group to compare" hint="The field in each case's groups, for example household." className="max-w-sm" value={groupName} onChange={(e) => setGroupName(e.target.value)} />
              <FileField label="Labelled cases (JSON file)" hint="One entry per case: key, month, features, error, errorDollars and groups." accept="application/json,.json" onFile={setFile} />
              <CheckRow label="Every case is from the random QC sample. None was sent for extra review because the extra check list flagged it." checked={attest} onChange={setAttest} />
              <Actions><Button type="submit" disabled={!listFile || !file || !attest || busy}>{busy ? "Scoring…" : "Score and keep the results"}</Button></Actions>
            </Form>
            {warns.length > 0 && <div role="alert" className="mt-3 rounded border border-amber-600 p-3 text-sm"><b>Check before you trust these numbers</b><ul className="mt-1 list-disc pl-5">{warns.map((w) => <li key={w}>{w}</li>)}</ul></div>}
            {gates && <ul className="mt-3 space-y-1 text-sm" aria-label="Checks">{gates.map((g) => <li key={g.id}><Chip tone={g.pass ? "ok" : "bad"}>{g.pass ? "Pass" : "Fails"}</Chip> <b className="capitalize">{g.id}</b>: {g.detail}</li>)}</ul>}
          </Panel>
          <Panel title="Propose a change" hint="Nothing changes until the State QC director approves. Turning the list on needs evidence that passes every check." className="mb-4">
            <Form onSubmit={propose} check={chk}>
              <PickField label="Extra check list" value={enabled} onChange={setEnabled} className="max-w-xs" options={[{ value: "on", label: "Turn on" }, { value: "off", label: "Turn off" }]} />
              <PickField id={chk.id("list")} error={chk.err("list")} label="Rule list" value={listFile} onChange={setListFile} options={(lists.data?.lists ?? []).map((l) => ({ value: l, label: l }))} />
              <PickField label="Rules used" value={roles} onChange={setRoles} className="max-w-sm" options={[{ value: "core", label: "Core rules" }, { value: "core,buffer", label: "Core and buffer rules" }]} />
              {enabled === "on" && <PickField id={chk.id("evidence")} error={chk.err("evidence")} label="Evidence" hint={listFile && !fits.length ? "None prepared for this list and these rules yet." : undefined} value={evidenceId} onChange={setEvidenceId} options={fits.map((e) => ({ value: e.id, label: `${fmtD(e.preparedAt)} · ${e.nCases} cases` }))} />}
              <AreaField id={chk.id("reason")} error={chk.err("reason")} label="Why is this changing?" hint="At least 10 characters." rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
              <Actions><Button type="submit">Send for approval</Button></Actions>
            </Form>
          </Panel>
        </>)}
      <Panel title="Changes" hint="Newest first. Every step is in the audit trail." className="mb-4">
        {!view.data.changes.length ? <Empty>No changes yet. The list is off until one is approved.</Empty> : (
          <ul className="divide-y text-sm">{view.data.changes.map((c) => (
            <li key={c.id} className="py-3">
              <Chip tone={TONE[c.status] ?? "neutral"}>{WORDS[c.status] ?? c.status}</Chip>{c.version != null && <span className="ml-2 text-xs">Version {c.version}</span>}
              <div className="mt-1 [overflow-wrap:anywhere]"><b>{c.emergency ? "Emergency switch-off" : c.enabled ? "Turn on" : "Turn off"}</b> · {c.listFile} · {c.roles === "core" ? "core rules" : "core and buffer rules"}</div>
              <div className="mt-1">{c.reason}</div>
              <div className="text-xs text-muted-foreground">{c.emergency ? "Switched off" : "Proposed"} {fmtD(c.proposedAt)} by {c.proposedByName ?? c.proposedBy}{c.evidenceId ? " · rests on stored evidence" : ""}{c.decisionNote ? ` · Note: ${c.decisionNote}` : ""}</div>
              {c.status === "proposed" && has("second_look:configure") && c.proposedBy !== mine && <AreaField label="Note for your decision" hint="At least 10 characters." rows={2} className="mt-2 max-w-xl" value={notes[c.id] ?? ""} onChange={(e) => setNotes({ ...notes, [c.id]: e.target.value })} />}
              <div className="mt-2 flex flex-wrap gap-2">
                {c.status === "proposed" && c.proposedBy !== mine && <><Button size="sm" onClick={() => decide(c, true)}>Approve</Button><Button size="sm" variant="outline" onClick={() => decide(c, false)}>Reject</Button></>}
                {c.status === "proposed" && c.proposedBy === mine && <Button size="sm" variant="outline" onClick={() => withdraw(c)}>Withdraw</Button>}
              </div>
            </li>))}</ul>)}
      </Panel>
      <Panel title="Evidence on file" hint="Back-test and fairness results for each rule list that was scored.">
        {!ev.data?.length ? <Empty>No evidence has been prepared. Score a rule list against past cases above.</Empty> : <ul className="divide-y">{ev.data.map((e) => <EvidenceCard key={e.id} e={e} />)}</ul>}
      </Panel>
    </>
  );
}

/** The extra check list: the work list for people who look at cases, and the settings and evidence for those who govern it. */
export default function SecondLookList() {
  const [tab, setTab] = useState(has("second_look:work") || has("second_look:read") || has("second_look:run") ? "work" : "settings");
  return (
    <>
      <PageHead title="Extra check list" sub="A starting list of sampled cases to look at again, and the controls and evidence behind it." />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-3 flex h-auto flex-wrap justify-start"><TabsTrigger value="work">Work list</TabsTrigger><TabsTrigger value="settings">Settings and evidence</TabsTrigger></TabsList>
        <TabsContent value="work"><WorkTab /></TabsContent>
        <TabsContent value="settings"><SettingsTab /></TabsContent>
      </Tabs>
    </>
  );
}
