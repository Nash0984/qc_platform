// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Document checks settings: measure the document checks against sample files the State has labelled, read past measurements, set the State's income verification settings (household statements, the age limit, data match difference, employer request wording, wage data threshold), turn IRS and SSA income on or off with a reason, and load wage data from a file.
 * @see X-5.4; X-6.2; X-6.3; X-6.4; X-6.5
 * @module pages/DocumentChecks
 * @remarks
 * Data handled: sample files are read in the browser and sent once for measuring; only file names, hashes and results are kept. Income settings hold no personal data.
 * Access: doc:requirements:approve. The server enforces it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, has } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Actions, AreaField, CheckRow, FileField, Form, TextField } from "@/components/app/form";
import { Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const err = (e: unknown) => toast.error(e instanceof Error ? e.message : "Something went wrong");
const CODES: [string, string][] = [["damaged", "Damaged or cut off"], ["blank", "Blank"], ["low_resolution", "Too small to read"], ["blurry", "Blurry"], ["low_detail", "Very little detail"], ["too_short", "Almost no words"]];
const b64 = (f: File) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1] ?? ""); r.onerror = () => no(r.error); r.readAsDataURL(f); });

function Measure() {
  const past = useApi<any[]>("/api/document-screening/measurements");
  const [files, setFiles] = useState<{ file: File; expected: string[] }[]>([]);
  const run = async () => {
    try {
      const samples = await Promise.all(files.map(async (x) => ({ fileName: x.file.name, mediaType: x.file.type, contentBase64: await b64(x.file), expected: x.expected })));
      const r = await api<any>("POST", "/api/document-screening/measurements", { samples });
      toast.success(`Measured ${r.sampleSize} files: the checks matched your labels on ${r.agreement}%`); setFiles([]); past.reload();
    } catch (e) { err(e); }
  };
  if (past.loading) return <Loading />; if (past.error) return <ErrorBox e={past.error} what="section" />;
  return (<div>
    <p className="mb-2 text-sm text-muted-foreground">Choose at least 5 sample files (PDF, PNG, JPEG or text). For each one, tick every problem it really has. The system runs its checks on the same files and compares.</p>
    <FileField label="Sample files" multiple accept="application/pdf,image/png,image/jpeg,text/plain" onFiles={(fs) => setFiles(fs.map((file) => ({ file, expected: [] })))} />
    {files.map((x, i) => (<fieldset key={i} className="my-2"><legend className="font-semibold">{x.file.name}</legend>{CODES.map(([c, l]) => <CheckRow key={c} label={l} checked={x.expected.includes(c)} onChange={(v) => setFiles(files.map((y, j) => j === i ? { ...y, expected: v ? [...y.expected, c] : y.expected.filter((e) => e !== c) } : y))} />)}</fieldset>))}
    <Actions><Button onClick={run} disabled={files.length < 5}>Measure the checks</Button></Actions>
    <h3 className="mt-4 mb-1 font-semibold">Past measurements</h3>
    {!past.data?.length ? <Empty>Not measured yet. The checks run on every upload, but each result says "not yet measured" until you measure.</Empty> : past.data.map((m) => (<div key={m.id} className="mb-3"><div>{String(m.runAt).slice(0, 10)}: {m.sampleSize} files, matched your labels on {m.agreement}%</div>
      <div className="overflow-x-auto"><Table aria-label="Results of the last measurement, by problem"><TableHeader><TableRow><TableHead>Problem</TableHead><TableHead>You labelled</TableHead><TableHead>Checks raised</TableHead><TableHead>Both</TableHead></TableRow></TableHeader><TableBody>{m.byFlag.map((b: any) => (<TableRow key={b.code}><TableCell>{b.code}</TableCell><TableCell>{b.expected}</TableCell><TableCell>{b.raised}</TableCell><TableCell>{b.matched}</TableCell></TableRow>))}</TableBody></Table></div></div>))}
  </div>);
}

function IncomeSettings() {
  const s = useApi<any>("/api/income-settings"); const [f, setF] = useState<any>(null);
  if (s.loading) return <Loading />; if (s.error) return <ErrorBox e={s.error} what="section" />;
  const v = f ?? { self: s.data.selfAttestationAllowed, days: s.data.defaultWindowDays == null ? "" : String(s.data.defaultWindowDays), tol: String(s.data.conflictToleranceCents / 100), consent: s.data.consentVerificationOffered, wording: s.data.consentLetterWording, wage: s.data.wageThresholdCents == null ? "" : String(s.data.wageThresholdCents / 100) };
  const save = async () => { try { await api("PUT", "/api/income-settings", { selfAttestationAllowed: v.self, defaultWindowDays: v.days === "" ? null : Number(v.days), conflictToleranceCents: Math.round(Number(v.tol) * 100), consentVerificationOffered: v.consent, consentLetterWording: v.wording, wageThresholdCents: v.wage === "" ? null : Math.round(Number(v.wage) * 100) }); toast.success("Saved"); s.reload(); } catch (e) { err(e); } };
  return (<Form onSubmit={save}>
    <CheckRow label="A household statement counts as verification" checked={v.self} onChange={(x) => setF({ ...v, self: x })} />
    <TextField label="Days before a verification is out of date" hint="Used when the standard has no limit of its own. Leave empty for no limit." inputMode="numeric" value={v.days} onChange={(e) => setF({ ...v, days: e.target.value })} />
    <TextField label="Difference allowed against a data match, in dollars" inputMode="decimal" value={v.tol} onChange={(e) => setF({ ...v, tol: e.target.value })} />
    <TextField label="Wage data difference that gets flagged, in dollars" hint="Leave empty until your State sets a limit. While empty, nothing is flagged." inputMode="decimal" value={v.wage} onChange={(e) => setF({ ...v, wage: e.target.value })} />
    <CheckRow label="My State offers employer or payroll verification with the household's consent" checked={v.consent} onChange={(x) => setF({ ...v, consent: x })} />
    <AreaField label="Wording for the request to the employer" optional hint="Your State's own text. You can use {employer}, {person}, {income}, {date} and {consent_date}. No wording is built in." rows={6} value={v.wording} onChange={(e) => setF({ ...v, wording: e.target.value })} />
    <Actions><Button type="submit">Save the settings</Button></Actions>
  </Form>);
}

function Restricted() {
  const s = useApi<any>("/api/income-settings"); const [reason, setReason] = useState("");
  if (s.loading) return <Loading />; if (s.error) return <ErrorBox e={s.error} what="section" />;
  const on = s.data.restrictedIncomeAllowed;
  const set = async (allowed: boolean) => { try { await api("PUT", "/api/income-settings/restricted", { allowed, reason }); toast.success(allowed ? "IRS and SSA income turned on" : "IRS and SSA income turned off"); setReason(""); s.reload(); } catch (e) { err(e); } };
  return (<div>
    <p className="mb-2 text-sm">Income from the IRS or SSA is <b>{on ? "on" : "off"}</b>. While it is off, that income cannot be entered or loaded. Turn it on only after your State has confirmed how this data must be handled (section S-4 of the requirements).</p>
    {s.data.restrictedIncomeReason && <p className="mb-2 text-sm text-muted-foreground">Last change{s.data.restrictedIncomeChangedAt ? ` on ${String(s.data.restrictedIncomeChangedAt).slice(0, 10)}` : ""}: {s.data.restrictedIncomeReason}</p>}
    <Form onSubmit={() => set(!on)}><TextField label="Why are you changing this? (at least 10 characters)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Actions><Button type="submit" disabled={reason.trim().length < 10}>{on ? "Turn IRS and SSA income off" : "Turn IRS and SSA income on"}</Button></Actions></Form>
  </div>);
}

/** Reads a simple comma-separated file: caseNumber, employer, month, amount in dollars, and optionally where the data came from. */
function parseCsv(text: string) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean); const rows: any[] = []; const bad: string[] = [];
  const head = lines[0]?.toLowerCase().replace(/\s/g, ""); const start = head?.startsWith("casenumber") ? 1 : 0;
  lines.slice(start).forEach((l, i) => { const [caseNumber, employer, periodMonth, amount, src] = l.split(",").map((x) => x.trim()); const n = Number(amount);
    if (!caseNumber || !employer || !periodMonth || !amount || Number.isNaN(n)) bad.push(`Line ${i + 1 + start}`); else rows.push({ caseNumber, employer, periodMonth, amountCents: Math.round(n * 100), ...(src ? { dataSource: src.toLowerCase() } : {}) }); });
  return { rows, bad };
}

function WageLoad() {
  const past = useApi<any[]>("/api/wage-data/batches"); const [res, setRes] = useState<any>(null);
  if (past.loading) return <Loading />; if (past.error) return <ErrorBox e={past.error} what="section" />;
  const run = async (file: File | null) => {
    if (!file) return;
    try { const { rows, bad } = parseCsv(await file.text()); if (!rows.length) { toast.error("No usable rows in that file"); return; }
      const r = await api<any>("POST", "/api/wage-data/load", { rows }); setRes({ ...r, unreadable: bad }); toast.success(`${r.loaded} of ${r.received} rows loaded`); past.reload(); } catch (e) { err(e); }
  };
  return (<div>
    <p className="mb-2 text-sm text-muted-foreground">Choose a comma-separated file with one row per case, employer and month: case number, employer, month (for example 2026-09), amount in dollars. A State system can also send the same rows to the wage data feed. Rows that cannot be loaded are listed below.</p>
    <FileField label="Wage data file" accept=".csv,text/csv,text/plain" onFile={run} />
    {res && <div className="mt-3" role="status"><p>{res.loaded} of {res.received} rows loaded.{!!res.unreadable.length && ` ${res.unreadable.length} line(s) could not be read: ${res.unreadable.join(", ")}.`}</p>
      {!!res.rejects.length && <ul className="list-disc pl-5 text-sm">{res.rejects.map((r: any) => <li key={r.row}>Row {r.row}: {r.reason}</li>)}</ul>}</div>}
    <h3 className="mt-4 mb-1 font-semibold">Recent loads</h3>
    {!past.data?.length ? <Empty>Nothing loaded yet.</Empty> : <ul className="text-sm">{past.data.map((b) => <li key={b.id}>{String(b.loadedAt).slice(0, 10)}, {b.route === "feed" ? "feed" : "file"}: {b.loaded} of {b.received} loaded, {b.rejects.length} rejected</li>)}</ul>}
  </div>);
}

export default function DocumentChecks() {
  return (<div><PageHead title="Document checks" sub="Measure the document checks and set the income verification rules." />
    <Panel title="Measure the checks"><Measure /></Panel><Panel title="Income verification settings"><IncomeSettings /></Panel>
    <Panel title="IRS and SSA income"><Restricted /></Panel>{has("wage:load") && <Panel title="Load wage data"><WageLoad /></Panel>}</div>);
}
