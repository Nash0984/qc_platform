import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Actions, AreaField, Form, PickField, TextField } from "@/components/app/form";
import { Chip, PageHead, Panel, Loading, ErrorBox, Empty } from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const show = (v: unknown) => (typeof v === "string" ? v : JSON.stringify(v));
const err = (e: unknown) => toast.error((e as Error).message);
const TARGET: Record<string, string> = { availability_pct: "Uptime (percent)", backup_interval_hours: "Hours between backups", rpo_minutes: "Most data we can lose (minutes)", rto_minutes: "Longest time to get back up (minutes)", scan_fix_days: "Days to fix a scan finding", pen_test_interval_days: "Days between security tests", incident_notify_hours: "Hours to tell the state about an incident" };
const EVID: Record<string, string> = { dependency_scan: "Check of software parts for known flaws", code_scan: "Scan of our own code", pen_test: "Security test by an outside team", restore_test: "Test of restoring from backup", incident_drill: "Practice incident", tls_scan: "Check that connections are encrypted", encryption_check: "Check that stored data is encrypted" };

/** Operations: status against agreed targets, evidence records, releases, identifier scan. */
export default function Ops() {
  const manage = has("ops:manage"); const rel = has("ops:release");
  return (
    <>
      <PageHead title="Operations" sub="Records and checks against the targets this state has agreed. A target that is not set shows as “target not set”." />
      <Tabs defaultValue="status">
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start"><TabsTrigger value="status">Status</TabsTrigger><TabsTrigger value="targets">Targets</TabsTrigger>{manage && <TabsTrigger value="evidence">Record a check</TabsTrigger>}<TabsTrigger value="releases">Releases</TabsTrigger>{manage && <TabsTrigger value="scan">Real-data scan</TabsTrigger>}</TabsList>
        <TabsContent value="status"><Status /></TabsContent>
        <TabsContent value="targets"><Targets manage={manage} /></TabsContent>
        {manage && <TabsContent value="evidence"><Evidence /></TabsContent>}
        <TabsContent value="releases"><Releases can={rel} /></TabsContent>
        {manage && <TabsContent value="scan"><Scan /></TabsContent>}
      </Tabs>
    </>
  );
}

const opts = (o: Record<string,string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

function Status() {
  const st = useApi<any>("/api/ops/status", []);
  if (st.loading && !st.data) return <Loading />; if (st.error) return <ErrorBox e={st.error} />;
  const entries: [string, any][] = Object.entries(st.data ?? {});
  return (
    <Panel title="Status">
      {entries.length === 0 ? <Empty>No status yet</Empty> : (
        <Table>
          <TableCaption className="sr-only">Operations status</TableCaption>
          <TableHeader><TableRow><TableHead>Item</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
          <TableBody>{entries.map(([k, v]) => <TableRow key={k}><TableCell className="font-medium">{TARGET[k] ?? EVID[k] ?? k}</TableCell><TableCell><code className="mono text-sm">{show(v)}</code></TableCell></TableRow>)}</TableBody>
        </Table>)}
    </Panel>
  );
}

function Targets({ manage }: { manage: boolean }) {
  const { data, error, loading, reload } = useApi<Record<string, any>>("/api/ops/targets");
  const [f, setF] = useState({ name: "availability_pct", value: "", agreementRef: "", agreedOn: "" });
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const ok = f.value !== "" && Number(f.value) > 0 && f.agreementRef.trim().length >= 3 && f.agreedOn;
  const save = async () => { if (!ok) return; try { await api("POST", "/api/ops/targets", { name: f.name, value: Number(f.value), agreementRef: f.agreementRef.trim(), agreedOn: f.agreedOn }); toast.success("Target saved"); setF({ ...f, value: "", agreementRef: "" }); reload(); } catch (e) { err(e); } };
  return (
    <>
      <Panel title="Agreed targets" hint="Each target must point to the agreement it came from. Saving a new value keeps the old one on record." className="mb-4">
        <Table>
          <TableCaption className="sr-only">Agreed operating targets</TableCaption>
          <TableHeader><TableRow><TableHead>Target</TableHead><TableHead>Value</TableHead><TableHead>Agreed in</TableHead></TableRow></TableHeader>
          <TableBody>{Object.entries(TARGET).map(([k, l]) => { const t = data?.[k]; return <TableRow key={k}><TableCell className="font-medium">{l}</TableCell><TableCell>{t ? t.value : <Chip tone="warn">Not set</Chip>}</TableCell><TableCell>{t ? `${t.agreementRef}, ${t.agreedOn}` : "—"}</TableCell></TableRow>; })}</TableBody>
        </Table>
      </Panel>
      {manage && (
        <Panel title="Set a target">
          <Form onSubmit={save}>
            <PickField className="max-w-md" label="Target" value={f.name} onChange={(v) => setF({ ...f, name: v || "availability_pct" })} options={opts(TARGET)} />
            <TextField className="max-w-[10rem]" label="Value" type="number" min={0} step="any" value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} />
            <TextField className="max-w-md" label="Where it was agreed" hint="A contract section or a letter." value={f.agreementRef} onChange={(e) => setF({ ...f, agreementRef: e.target.value })} />
            <TextField className="max-w-xs" label="Date agreed" type="date" value={f.agreedOn} onChange={(e) => setF({ ...f, agreedOn: e.target.value })} />
            <Actions><Button type="submit" disabled={!ok}>Save target</Button></Actions>
          </Form>
        </Panel>)}
    </>
  );
}

function Evidence() {
  const [f, setF] = useState<any>({ kind: "dependency_scan", performedOn: "", performedBy: "", result: "pass", findingsOpen: "", restoreMinutes: "", notifyMinutes: "", reportRef: "", summary: "" });
  const set = (k: string) => (e: any) => setF({ ...f, [k]: e.target.value });
  const ok = f.performedOn && f.performedBy.trim().length >= 2 && f.reportRef.trim().length >= 3 && f.summary.trim().length >= 10 && (f.kind !== "restore_test" || f.restoreMinutes !== "") && (f.kind !== "incident_drill" || f.notifyMinutes !== "");
  const save = async () => {
    if (!ok) return;
    const b: any = { kind: f.kind, performedOn: f.performedOn, performedBy: f.performedBy.trim(), result: f.result, reportRef: f.reportRef.trim(), summary: f.summary.trim() };
    if (f.findingsOpen !== "") b.findingsOpen = Number(f.findingsOpen); if (f.restoreMinutes !== "") b.restoreMinutes = Number(f.restoreMinutes); if (f.notifyMinutes !== "") b.notifyMinutes = Number(f.notifyMinutes);
    try { await api("POST", "/api/ops/evidence", b); toast.success("Check recorded"); setF({ ...f, reportRef: "", summary: "" }); } catch (e) { err(e); }
  };
  return (
    <Panel title="Record a check that was done" hint="This keeps proof that the check happened. Records cannot be changed later.">
      <Form onSubmit={save}>
        <PickField className="max-w-md" label="Kind of check" value={f.kind} onChange={(v) => setF({ ...f, kind: v || "dependency_scan" })} options={opts(EVID)} />
        <TextField className="max-w-xs" label="Date it was done" type="date" value={f.performedOn} onChange={set("performedOn")} />
        <TextField className="max-w-sm" label="Who did it" value={f.performedBy} onChange={set("performedBy")} />
        <PickField className="max-w-xs" label="Result" value={f.result} onChange={(v) => setF({ ...f, result: v || "pass" })} options={[{ value: "pass", label: "Passed" }, { value: "findings", label: "Found problems" }, { value: "fail", label: "Failed" }]} />
        {f.result !== "pass" && <TextField className="max-w-[10rem]" label="Problems still open" type="number" min={0} value={f.findingsOpen} onChange={set("findingsOpen")} />}
        {f.kind === "restore_test" && <TextField className="max-w-[10rem]" label="Minutes the restore took" type="number" min={0} value={f.restoreMinutes} onChange={set("restoreMinutes")} />}
        {f.kind === "incident_drill" && <TextField className="max-w-[10rem]" label="Minutes it took to tell the state" type="number" min={0} value={f.notifyMinutes} onChange={set("notifyMinutes")} />}
        <TextField className="max-w-md" label="Where the report is kept" value={f.reportRef} onChange={set("reportRef")} />
        <AreaField label="Summary" hint="Write at least 10 characters." rows={3} value={f.summary} onChange={set("summary")} />
        <Actions><Button type="submit" disabled={!ok}>Record check</Button></Actions>
      </Form>
    </Panel>
  );
}

function Releases({ can }: { can: boolean }) {
  const rel = useApi<any[]>("/api/ops/releases", []);
  const people = useApi<any[]>(can ? "/api/reports/access" : null);
  const [f, setF] = useState({ action: "release", version: "", fromEnvironment: "", rolledBackTo: "", approvedBy: "", notes: "" });
  const ok = f.version.trim() && f.approvedBy && f.notes.trim().length >= 5 && (f.action !== "rollback" || f.rolledBackTo.trim());
  const save = async () => {
    if (!ok) return;
    const b: any = { action: f.action, version: f.version.trim(), approvedBy: f.approvedBy, notes: f.notes.trim() };
    if (f.fromEnvironment) b.fromEnvironment = f.fromEnvironment; if (f.action === "rollback") b.rolledBackTo = f.rolledBackTo.trim();
    try { await api("POST", "/api/ops/releases", b); toast.success("Recorded"); setF({ ...f, version: "", notes: "" }); rel.reload(); } catch (e) { err(e); }
  };
  return (
    <>
      <Panel title="Release history" className="mb-4">
        {!(rel.data ?? []).length ? <Empty>No releases recorded</Empty> : (
          <ul className="divide-y">{(rel.data ?? []).map((r: any) => <li key={r.id} className="py-3"><Chip tone={r.action === "rollback" ? "warn" : "info"}>{r.action === "rollback" ? "Rolled back" : "Released"}</Chip> <b>{r.version}</b>{r.rolledBackTo ? ` back to ${r.rolledBackTo}` : ""} <span className="text-muted-foreground">{fmtD(r.at ?? r.createdAt)}</span><div className="text-muted-foreground">{r.notes}</div></li>)}</ul>)}
      </Panel>
      {can && (
        <Panel title="Record a release" hint="A second person must approve. You cannot approve your own release. This works only on the live system.">
          <Form onSubmit={save}>
            <PickField className="max-w-md" label="What happened" value={f.action} onChange={(v) => setF({ ...f, action: v || "release" })} options={[{ value: "release", label: "New version released" }, { value: "rollback", label: "Went back to an older version" }]} />
            <TextField className="max-w-sm" label="Version" value={f.version} onChange={(e) => setF({ ...f, version: e.target.value })} />
            {f.action === "rollback" && <TextField className="max-w-sm" label="Version we went back to" value={f.rolledBackTo} onChange={(e) => setF({ ...f, rolledBackTo: e.target.value })} />}
            {f.action === "release" && <PickField optional className="max-w-xs" label="Tested first in" placeholder="Not stated" value={f.fromEnvironment} onChange={(v) => setF({ ...f, fromEnvironment: v })} options={[{ value: "test", label: "Test system" }, { value: "training", label: "Training system" }]} />}
            {people.data
              ? <PickField className="max-w-sm" label="Approved by" placeholder="Choose a person" value={f.approvedBy} onChange={(v) => setF({ ...f, approvedBy: v })} options={people.data.filter((u) => u.status === "active").map((u) => ({ value: u.id, label: u.name }))} />
              : <TextField className="max-w-sm" label="Approved by" hint="The approver's account ID." value={f.approvedBy} onChange={(e) => setF({ ...f, approvedBy: e.target.value })} />}
            <AreaField label="Notes" hint="Write at least 5 characters." rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
            <Actions><Button type="submit" disabled={!ok}>Record</Button></Actions>
          </Form>
        </Panel>)}
    </>
  );
}

function Scan() {
  const [scan, setScan] = useState<any>(null); const [busy, setBusy] = useState(false);
  const run = async () => { setBusy(true); try { setScan(await api("GET", "/api/ops/identifier-scan")); } catch (e) { err(e); } setBusy(false); };
  const hits = scan ? (scan.findings ?? scan.hits ?? []) : [];
  return (
    <Panel title="Real-data scan" hint="Looks for anything that is not synthetic, such as real-looking Social Security numbers or email addresses. Use it before a system is used for training or testing.">
      <Button disabled={busy} onClick={run}>Run scan</Button>
      {scan && <div role="status" className="mt-4">{hits.length === 0 ? <Chip tone="ok">Nothing found</Chip> : <Chip tone="bad">{hits.length} possible real record(s)</Chip>}<pre className="mono mt-2 overflow-x-auto rounded border bg-secondary/40 p-3 text-sm">{JSON.stringify(scan, null, 2)}</pre></div>}
    </Panel>
  );
}
