// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file System health records: status against targets (agreed, or provisional until agreed), setting targets, recording checks (scans, backups, restore tests, drills), the incident register with the clock for telling the agency, release history, and a scan for real-looking identifiers.
 * @module pages/ops
 * @remarks
 * Data handled: No personal data in normal use; the check for real personal data shows counts of cases and accounts that may hold real data.
 * Access: ops:read or ops:manage to open the page; recording checks, incidents and the scan need ops:manage; recording a release needs ops:release.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Empty,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const words = (k: string) => {
  const t = k
    .replace(/_/g, " ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** Turns a stored result into a sentence or a short list, never raw JSON. */
const show = (v: unknown): string => {
  if (v === null || v === undefined || v === "") return "Nothing recorded yet.";
  if (typeof v === "string")
    return v === "no report"
      ? "No report yet. Add one under Record a check."
      : v;
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.length ? v.map(show).join("; ") : "None";
  const o = v as Record<string, unknown>;
  if (Object.keys(o).length === 1 && "status" in o) return show(o.status);
  return Object.entries(o)
    .map(([k, x]) => `${words(k)}: ${show(x)}`)
    .join("; ");
};
const err = (e: unknown) => toast.error((e as Error).message);
const TARGET: Record<string, string> = {
  availability_pct: "Uptime (percent)",
  backup_interval_hours: "Hours between backups",
  rpo_minutes: "Most data that can be lost (minutes)",
  rto_minutes: "Longest time to get back up (minutes)",
  restore_test_interval_days: "Days between restore tests",
  scan_fix_days_critical: "Days to fix a critical scan finding",
  scan_fix_days_high: "Days to fix a high scan finding",
  scan_fix_days_moderate: "Days to fix a moderate scan finding",
  scan_fix_days_low: "Days to fix a low scan finding",
  pen_test_interval_days: "Days between security tests",
  incident_notify_hours: "Hours to tell the agency about an incident",
  incident_drill_interval_days: "Days between practice incidents",
};
const EVID: Record<string, string> = {
  dependency_scan: "Check of software parts for known flaws",
  code_scan: "Scan of the app's code",
  pen_test: "Security test by an outside team",
  restore_test: "Test of restoring from backup",
  incident_drill: "Practice incident",
  tls_scan: "Check that connections are encrypted",
  encryption_check: "Check that stored data is encrypted",
  backup_run: "Backup that was taken",
};
const STATUS: Record<string, string> = {
  environment: "System",
  scans: "Scans for known flaws",
  penTest: "Security test by an outside team",
  backup: "Latest backup",
  restore: "Latest restore test",
  incidentDrill: "Latest practice incident",
  transport: "Encrypted connections",
  storageEncryption: "Encrypted storage",
  incidents: "Incidents",
  lastRelease: "Latest release",
  accountWatch: "Account checks (inactivity, reviews, security notices)",
};
const SEV: Record<string, string> = {
  critical: "Critical",
  high: "High",
  moderate: "Moderate",
  low: "Low",
};

/** System health: status against agreed targets, evidence records, releases, identifier scan. */
export default function Ops() {
  const manage = has("ops:manage");
  const rel = has("ops:release");
  const [tab, setTab] = useUrlTab("status", [
    "status",
    "targets",
    "incidents",
    "releases",
    ...(manage ? ["evidence", "scan"] : []),
  ]);
  return (
    <>
      <PageHead
        title="System health"
        sub="Checks and records measured against your targets. Until your agency agrees on a target, a starting value is used and marked Provisional."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4 flex h-auto flex-wrap justify-start">
          <TabsTrigger value="status">Status</TabsTrigger>
          <TabsTrigger value="targets">Targets</TabsTrigger>
          <TabsTrigger value="incidents">Incidents</TabsTrigger>
          {manage && <TabsTrigger value="evidence">Record a check</TabsTrigger>}
          <TabsTrigger value="releases">Releases</TabsTrigger>
          {manage && (
            <TabsTrigger value="scan">Check for real personal data</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="status">
          <Status onRecord={manage ? () => setTab("evidence") : undefined} />
        </TabsContent>
        <TabsContent value="targets">
          <Targets manage={manage} />
        </TabsContent>
        <TabsContent value="incidents">
          <Incidents manage={manage} />
        </TabsContent>
        {manage && (
          <TabsContent value="evidence">
            <Evidence />
          </TabsContent>
        )}
        <TabsContent value="releases">
          <Releases can={rel} />
        </TabsContent>
        {manage && (
          <TabsContent value="scan">
            <Scan />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

type AccountWatch = { running?: boolean; lastRun?: string } | null | undefined;
type OpsStatus = Record<string, unknown> & { accountWatch?: AccountWatch };
interface Target {
  value?: number;
  provisional?: boolean;
  agreementRef?: string;
  agreedOn?: string;
}
interface Release {
  id: string;
  action: string;
  version: string;
  rolledBackTo?: string | null;
  at?: string;
  createdAt: string;
  notes: string;
}
interface Incident {
  id: string;
  notice: string;
  severity: string;
  closed?: boolean;
  detectedAt: string;
  noticeDueAt: string;
  stateNotifiedAt?: string | null;
  summary: string;
}
interface IdentifierScan {
  clean: boolean;
  casesNotMarkedSynthetic?: number;
  casesWithSsnPattern?: number;
  usersWithRealLookingEmail?: number;
}
interface EvidenceForm {
  kind: string;
  performedOn: string;
  performedBy: string;
  result: string;
  findingsOpen: string;
  restoreMinutes: string;
  notifyMinutes: string;
  reportRef: string;
  summary: string;
  sev: Record<string, { open: string; oldest: string }>;
}

const opts = (o: Record<string, string>) =>
  Object.entries(o).map(([value, label]) => ({ value, label }));

/** Where a status row stands: nothing on file, needs attention, or fine. */
const state = (k: string, v: unknown): "missing" | "bad" | "ok" | null => {
  if (k === "accountWatch") return (v as AccountWatch)?.running ? "ok" : "bad";
  if (k === "lastRelease") return null;
  const t = show(v).toLowerCase();
  if (
    /(^no )|no report|nothing recorded/.test(t) ||
    /: no [a-z ]*on file/.test(t)
  )
    return "missing";
  if (/does not meet|did not pass|not running|never run/.test(t)) return "bad";
  return "ok";
};
const TAG = {
  missing: <Chip tone="warn">Nothing on file</Chip>,
  bad: <Chip tone="bad">Needs attention</Chip>,
  ok: <Chip tone="ok">Meets target</Chip>,
};

function Status({ onRecord }: { onRecord?: () => void }) {
  const st = useApi<OpsStatus>("/api/ops/status", []);
  if (st.loading && !st.data) return <Loading />;
  if (st.error) return <ErrorBox e={st.error} />;
  // The system name is in the site banner; incidents show only when one is overdue.
  const entries: [string, unknown][] = Object.entries(st.data ?? {}).filter(
    ([k, v]) =>
      k !== "targets" &&
      k !== "environment" &&
      !(k === "incidents" && !(v as { overdue?: number } | null)?.overdue),
  );
  const watch = st.data?.accountWatch;
  return (
    <>
      {watch && !watch.running && (
        <Banner tone="warn">
          Automatic account checks are off. Inactive accounts, account reviews
          and security notices wait until they run. Ask your technical team to
          turn them on.
        </Banner>
      )}
      <Panel
        title="Where each item stands"
        hint="This system records backups and restore tests. The backups themselves are taken by the hosting service."
      >
        {entries.length === 0 ? (
          <Empty>
            No status to show. Set targets and record checks on the other tabs.
          </Empty>
        ) : (
          <Table aria-label="Where each item stands">
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Result</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map(([k, v]) => {
                const s = state(k, v);
                return (
                  <TableRow key={k}>
                    <TableCell className="font-medium">
                      {STATUS[k] ?? TARGET[k] ?? EVID[k] ?? words(k)}
                    </TableCell>
                    <TableCell>{s ? TAG[s] : null}</TableCell>
                    <TableCell className="whitespace-normal wrap-break-word">
                      {k === "accountWatch"
                        ? (v as AccountWatch)?.running
                          ? "Running"
                          : (v as AccountWatch)?.lastRun
                            ? `Not running. Last ran ${fmtD((v as NonNullable<AccountWatch>).lastRun!)}`
                            : "Has never run"
                        : k === "incidents"
                          ? `${(v as { overdue: number }).overdue} overdue: the agency has not been told in time`
                          : show(v)}
                      {s === "missing" && onRecord && (
                        <div>
                          <button
                            type="button"
                            className="usa-button usa-button--unstyled"
                            onClick={onRecord}
                          >
                            Record a check
                            <span className="usa-sr-only">
                              {" "}
                              for {STATUS[k] ?? k}
                            </span>
                          </button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Panel>
    </>
  );
}

function Targets({ manage }: { manage: boolean }) {
  const { data, error, loading, reload } =
    useApi<Record<string, Target>>("/api/ops/targets");
  const [f, setF] = useState({
    name: "availability_pct",
    value: "",
    agreementRef: "",
    agreedOn: "",
  });
  const chk = useCheck([
    [
      "value",
      f.value !== "" && Number(f.value) > 0,
      "Enter a number greater than 0",
    ],
    [
      "ref",
      f.agreementRef.trim().length >= 3,
      "Say where the target was agreed",
    ],
    ["date", !!f.agreedOn, "Enter the date it was agreed"],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const ok =
    f.value !== "" &&
    Number(f.value) > 0 &&
    f.agreementRef.trim().length >= 3 &&
    f.agreedOn;
  const save = async () => {
    if (!ok) return;
    try {
      await api("POST", "/api/ops/targets", {
        name: f.name,
        value: Number(f.value),
        agreementRef: f.agreementRef.trim(),
        agreedOn: f.agreedOn,
      });
      toast.success("Target saved");
      setF({ ...f, value: "", agreementRef: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel
        title="Agreed targets"
        hint="A provisional value stands in until your agency agrees on one. Each agreed target must point to the agreement it came from. Saving a new value keeps the old one on record."
        className="mb-4"
      >
        <Table aria-label="Agreed operations targets">
          <TableCaption className="sr-only">
            Agreed operating targets
          </TableCaption>
          <TableHeader>
            <TableRow>
              <TableHead>Target</TableHead>
              <TableHead>Value</TableHead>
              <TableHead>Agreed in</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {Object.entries(TARGET).map(([k, l]) => {
              const t = data?.[k];
              return (
                <TableRow key={k}>
                  <TableCell className="font-medium">{l}</TableCell>
                  <TableCell>
                    {t?.value}
                    {t?.provisional && (
                      <>
                        {" "}
                        <Chip tone="warn">Provisional</Chip>
                      </>
                    )}
                  </TableCell>
                  <TableCell>
                    {t && !t.provisional
                      ? `${t.agreementRef}, ${t.agreedOn}`
                      : "Not agreed yet"}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Panel>
      {manage && (
        <Panel title="Set a target">
          <Form check={chk} onSubmit={chk.submit(save)}>
            <PickField
              className="max-w-md"
              label="Target"
              value={f.name}
              onChange={(v) => setF({ ...f, name: v || "availability_pct" })}
              options={opts(TARGET)}
            />
            <TextField
              className="max-w-40"
              label="Value"
              id={chk.id("value")}
              error={chk.err("value")}
              type="number"
              min={0}
              step="any"
              value={f.value}
              onChange={(e) => setF({ ...f, value: e.target.value })}
            />
            <TextField
              className="max-w-md"
              label="Where it was agreed"
              id={chk.id("ref")}
              error={chk.err("ref")}
              hint="A contract section or a letter."
              value={f.agreementRef}
              onChange={(e) => setF({ ...f, agreementRef: e.target.value })}
            />
            <TextField
              className="max-w-xs"
              label="Date agreed"
              id={chk.id("date")}
              error={chk.err("date")}
              type="date"
              value={f.agreedOn}
              onChange={(e) => setF({ ...f, agreedOn: e.target.value })}
            />
            <Actions>
              <Button type="submit">Save target</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

function Evidence() {
  const [f, setF] = useState<EvidenceForm>({
    kind: "dependency_scan",
    performedOn: "",
    performedBy: "",
    result: "pass",
    findingsOpen: "",
    restoreMinutes: "",
    notifyMinutes: "",
    reportRef: "",
    summary: "",
    sev: {
      critical: { open: "", oldest: "" },
      high: { open: "", oldest: "" },
      moderate: { open: "", oldest: "" },
      low: { open: "", oldest: "" },
    },
  });
  const set = (k: string) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const scan =
    (f.kind === "dependency_scan" || f.kind === "code_scan") &&
    f.result !== "pass";
  const sevRows = Object.entries(f.sev).filter(
    ([, v]) => v.open !== "" || v.oldest !== "",
  );
  const sevOk =
    !scan ||
    (sevRows.length > 0 &&
      sevRows.every(([, v]) => Number(v.open) >= 1 && !!v.oldest));
  const ok =
    sevOk &&
    f.performedOn &&
    f.performedBy.trim().length >= 2 &&
    f.reportRef.trim().length >= 3 &&
    f.summary.trim().length >= 10 &&
    (f.kind !== "restore_test" || f.restoreMinutes !== "") &&
    (f.kind !== "incident_drill" || f.notifyMinutes !== "");
  const chk = useCheck([
    ["on", !!f.performedOn, "Enter the date the check was done"],
    ["by", f.performedBy.trim().length >= 2, "Enter who did the check"],
    ["ref", f.reportRef.trim().length >= 3, "Say where the report is kept"],
    ["sum", f.summary.trim().length >= 10, "Write at least 10 characters"],
    [
      "rest",
      f.kind !== "restore_test" || f.restoreMinutes !== "",
      "Enter the minutes the restore took",
    ],
    [
      "notify",
      f.kind !== "incident_drill" || f.notifyMinutes !== "",
      "Enter the minutes it took",
    ],
    [
      "sev",
      sevOk,
      "Add at least one severity with how many are open and the date the oldest was found",
    ],
  ]);
  const save = async () => {
    if (!ok) return;
    const b: Record<string, unknown> = {
      kind: f.kind,
      performedOn: f.performedOn,
      performedBy: f.performedBy.trim(),
      result: f.result,
      reportRef: f.reportRef.trim(),
      summary: f.summary.trim(),
    };
    if (scan)
      b.findingsBySeverity = Object.fromEntries(
        sevRows.map(([k, v]) => [
          k,
          { open: Number(v.open), oldest: v.oldest },
        ]),
      );
    if (f.findingsOpen !== "" && !scan) b.findingsOpen = Number(f.findingsOpen);
    if (f.restoreMinutes !== "") b.restoreMinutes = Number(f.restoreMinutes);
    if (f.notifyMinutes !== "") b.notifyMinutes = Number(f.notifyMinutes);
    try {
      await api("POST", "/api/ops/evidence", b);
      toast.success("Check recorded");
      setF({ ...f, reportRef: "", summary: "" });
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Record a check that was done"
      hint="This keeps proof that the check happened. Records cannot be changed later."
    >
      <Form check={chk} onSubmit={chk.submit(save)}>
        <PickField
          className="max-w-md"
          label="Kind of check"
          value={f.kind}
          onChange={(v) => setF({ ...f, kind: v || "dependency_scan" })}
          options={opts(EVID)}
        />
        <TextField
          className="max-w-xs"
          label="Date it was done"
          id={chk.id("on")}
          error={chk.err("on")}
          type="date"
          value={f.performedOn}
          onChange={set("performedOn")}
        />
        <TextField
          className="max-w-sm"
          label="Who did it"
          id={chk.id("by")}
          error={chk.err("by")}
          value={f.performedBy}
          onChange={set("performedBy")}
        />
        <PickField
          className="max-w-xs"
          label="Result"
          value={f.result}
          onChange={(v) => setF({ ...f, result: v || "pass" })}
          options={[
            { value: "pass", label: "Passed" },
            { value: "findings", label: "Found problems" },
            { value: "fail", label: "Failed" },
          ]}
        />
        {f.result !== "pass" && !scan && (
          <TextField
            className="max-w-40"
            label="Problems still open"
            type="number"
            min={0}
            value={f.findingsOpen}
            onChange={set("findingsOpen")}
          />
        )}
        {scan && (
          <fieldset id={chk.id("sev")} className="grid max-w-xl gap-3">
            <legend className="font-bold">
              Problems still open, by severity
            </legend>
            {chk.err("sev") && (
              <p className="text-bad" role="alert">
                {chk.err("sev")}
              </p>
            )}
            {Object.keys(SEV).map((k) => (
              <div key={k} className="grid grid-cols-2 gap-3">
                <TextField
                  label={`${SEV[k]}: how many are open`}
                  type="number"
                  min={0}
                  value={f.sev[k].open}
                  onChange={(e) =>
                    setF({
                      ...f,
                      sev: {
                        ...f.sev,
                        [k]: { ...f.sev[k], open: e.target.value },
                      },
                    })
                  }
                />
                <TextField
                  label={`${SEV[k]}: date the oldest was found`}
                  type="date"
                  value={f.sev[k].oldest}
                  onChange={(e) =>
                    setF({
                      ...f,
                      sev: {
                        ...f.sev,
                        [k]: { ...f.sev[k], oldest: e.target.value },
                      },
                    })
                  }
                />
              </div>
            ))}
          </fieldset>
        )}
        {f.kind === "restore_test" && (
          <TextField
            className="max-w-40"
            label="Minutes the restore took"
            id={chk.id("rest")}
            error={chk.err("rest")}
            type="number"
            min={0}
            value={f.restoreMinutes}
            onChange={set("restoreMinutes")}
          />
        )}
        {f.kind === "incident_drill" && (
          <TextField
            className="max-w-40"
            label="Minutes it took to tell the agency"
            id={chk.id("notify")}
            error={chk.err("notify")}
            type="number"
            min={0}
            value={f.notifyMinutes}
            onChange={set("notifyMinutes")}
          />
        )}
        <TextField
          className="max-w-md"
          label="Where the report is kept"
          id={chk.id("ref")}
          error={chk.err("ref")}
          value={f.reportRef}
          onChange={set("reportRef")}
        />
        <AreaField
          label="Summary"
          id={chk.id("sum")}
          error={chk.err("sum")}
          hint="Write at least 10 characters."
          rows={3}
          value={f.summary}
          onChange={set("summary")}
        />
        <Actions>
          <Button type="submit">Record check</Button>
        </Actions>
      </Form>
    </Panel>
  );
}

function Releases({ can }: { can: boolean }) {
  const rel = useApi<Release[]>("/api/ops/releases", []);
  const people = useApi<{ id: string; name: string; status: string }[]>(
    can ? "/api/reports/access" : null,
  );
  const [f, setF] = useState({
    action: "release",
    version: "",
    fromEnvironment: "",
    rolledBackTo: "",
    approvedBy: "",
    notes: "",
  });
  const ok =
    f.version.trim() &&
    f.approvedBy &&
    f.notes.trim().length >= 5 &&
    (f.action !== "rollback" || f.rolledBackTo.trim());
  const chk = useCheck([
    ["ver", f.version.trim(), "Enter the version"],
    [
      "back",
      f.action !== "rollback" || f.rolledBackTo.trim(),
      "Enter the version that was restored",
    ],
    ["appr", !!f.approvedBy, "Say who approved it"],
    ["notes", f.notes.trim().length >= 5, "Write at least 5 characters"],
  ]);
  const save = async () => {
    if (!ok) return;
    const b: Record<string, string> = {
      action: f.action,
      version: f.version.trim(),
      approvedBy: f.approvedBy,
      notes: f.notes.trim(),
    };
    if (f.fromEnvironment) b.fromEnvironment = f.fromEnvironment;
    if (f.action === "rollback") b.rolledBackTo = f.rolledBackTo.trim();
    try {
      await api("POST", "/api/ops/releases", b);
      toast.success("Recorded");
      setF({ ...f, version: "", notes: "" });
      void rel.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel title="Release history" className="mb-4">
        {!(rel.data ?? []).length ? (
          <Empty>
            No releases have been recorded. Record one below after each release.
          </Empty>
        ) : (
          <ul className="divide-y">
            {(rel.data ?? []).map((r) => (
              <li key={r.id} className="py-3">
                <Chip tone={r.action === "rollback" ? "warn" : "info"}>
                  {r.action === "rollback" ? "Rolled back" : "Released"}
                </Chip>{" "}
                <b>{r.version}</b>
                {r.rolledBackTo ? ` back to ${r.rolledBackTo}` : ""}{" "}
                <span className="text-muted-foreground">
                  {fmtD(r.at ?? r.createdAt)}
                </span>
                <div className="text-muted-foreground">{r.notes}</div>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {can && (
        <Panel
          title="Record a release"
          hint="A second person must approve. You cannot approve your own release. This works only on the live system."
        >
          <Form check={chk} onSubmit={chk.submit(save)}>
            <PickField
              className="max-w-md"
              label="What happened"
              value={f.action}
              onChange={(v) => setF({ ...f, action: v || "release" })}
              options={[
                { value: "release", label: "New version released" },
                { value: "rollback", label: "Went back to an older version" },
              ]}
            />
            <TextField
              className="max-w-sm"
              label="Version"
              id={chk.id("ver")}
              error={chk.err("ver")}
              value={f.version}
              onChange={(e) => setF({ ...f, version: e.target.value })}
            />
            {f.action === "rollback" && (
              <TextField
                className="max-w-sm"
                label="Version restored"
                id={chk.id("back")}
                error={chk.err("back")}
                value={f.rolledBackTo}
                onChange={(e) => setF({ ...f, rolledBackTo: e.target.value })}
              />
            )}
            {f.action === "release" && (
              <PickField
                optional
                className="max-w-xs"
                label="Tested first in"
                placeholder="Not stated"
                value={f.fromEnvironment}
                onChange={(v) => setF({ ...f, fromEnvironment: v })}
                options={[
                  { value: "test", label: "Test system" },
                  { value: "training", label: "Training system" },
                ]}
              />
            )}
            {people.data ? (
              <PickField
                className="max-w-sm"
                label="Approved by"
                id={chk.id("appr")}
                error={chk.err("appr")}
                placeholder="Choose a person"
                value={f.approvedBy}
                onChange={(v) => setF({ ...f, approvedBy: v })}
                options={people.data
                  .filter((u) => u.status === "active")
                  .map((u) => ({ value: u.id, label: u.name }))}
              />
            ) : (
              <TextField
                className="max-w-sm"
                label="Approved by"
                id={chk.id("appr")}
                error={chk.err("appr")}
                hint="The list of people is not available to you, so enter the approver's account ID. An administrator can find it on the Accounts page."
                value={f.approvedBy}
                onChange={(e) => setF({ ...f, approvedBy: e.target.value })}
              />
            )}
            <AreaField
              label="Notes"
              id={chk.id("notes")}
              error={chk.err("notes")}
              hint="Write at least 5 characters."
              rows={3}
              value={f.notes}
              onChange={(e) => setF({ ...f, notes: e.target.value })}
            />
            <Actions>
              <Button type="submit">Record release</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

function Scan() {
  const [scan, setScan] = useState<IdentifierScan | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      setScan(await api<IdentifierScan>("GET", "/api/ops/identifier-scan"));
    } catch (e) {
      err(e);
    }
    setBusy(false);
  };
  return (
    <Panel
      title="Check for real personal data"
      hint="Looks for anything that is not made up for testing, such as real-looking Social Security numbers or email addresses. Run it before a system is used for training or testing."
    >
      <Button onClick={safely(() => !busy && run())} aria-busy={busy}>
        {busy ? "Checking" : "Run check"}
      </Button>
      {scan && (
        <div role="status" className="mt-4">
          {scan.clean ? (
            <Chip tone="ok">Nothing found</Chip>
          ) : (
            <Chip tone="bad">Possible real data found</Chip>
          )}
          <ul className="usa-list mt-2">
            <li>
              Cases not marked as test cases:{" "}
              {scan.casesNotMarkedSynthetic ?? 0}
            </li>
            <li>
              Cases with a number shaped like a Social Security number:{" "}
              {scan.casesWithSsnPattern ?? 0}
            </li>
            <li>
              Accounts with a real-looking email address:{" "}
              {scan.usersWithRealLookingEmail ?? 0}
            </li>
          </ul>
        </div>
      )}
    </Panel>
  );
}

function Incidents({ manage }: { manage: boolean }) {
  const inc = useApi<Incident[]>("/api/ops/incidents", []);
  const [f, setF] = useState({
    detectedAt: "",
    severity: "moderate",
    involvesClientData: "no",
    summary: "",
  });
  const chk = useCheck([
    ["when", !!f.detectedAt, "Enter when the incident was found"],
    ["sum", f.summary.trim().length >= 10, "Write at least 10 characters"],
  ]);
  const save = async () => {
    try {
      await api("POST", "/api/ops/incidents", {
        detectedAt: new Date(f.detectedAt).toISOString(),
        severity: f.severity,
        involvesClientData: f.involvesClientData === "yes",
        summary: f.summary.trim(),
      });
      toast.success("Incident recorded");
      setF({ ...f, summary: "" });
      void inc.reload();
    } catch (e) {
      err(e);
    }
  };
  const update = async (id: string, kind: "state_notified" | "closed") => {
    try {
      await api("POST", `/api/ops/incidents/${id}/updates`, {
        kind,
        at: new Date().toISOString(),
        note: kind === "closed" ? "Incident closed." : "The agency was told.",
      });
      toast.success("Recorded");
      void inc.reload();
    } catch (e) {
      err(e);
    }
  };
  if (inc.loading && !inc.data) return <Loading />;
  if (inc.error) return <ErrorBox e={inc.error} />;
  const tone = (n: string) =>
    n === "Notice overdue" || n === "State told late"
      ? "bad"
      : n === "State told in time"
        ? "ok"
        : "warn";
  return (
    <>
      <Panel
        title="Incidents"
        hint="The time to tell the agency starts when the incident is found. Do not put client names or numbers in a summary."
        className="mb-4"
      >
        {!(inc.data ?? []).length ? (
          <Empty>No incidents have been recorded.</Empty>
        ) : (
          <ul className="divide-y">
            {(inc.data ?? []).map((i) => (
              <li key={i.id} className="py-3">
                <Chip tone={tone(i.notice)}>{i.notice}</Chip>{" "}
                <Chip>{SEV[i.severity]}</Chip>{" "}
                {i.closed && <Chip tone="ok">Closed</Chip>}{" "}
                <span className="text-muted-foreground">
                  Found {fmtD(i.detectedAt)}. Tell the agency by{" "}
                  {fmtD(i.noticeDueAt)}.
                </span>
                <div>{i.summary}</div>
                {manage && !i.closed && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {!i.stateNotifiedAt && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={safely(() => update(i.id, "state_notified"))}
                      >
                        The agency was told now
                        <span className="sr-only"> for this incident</span>
                      </Button>
                    )}
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={safely(() => update(i.id, "closed"))}
                    >
                      Close incident
                      <span className="sr-only"> {i.summary.slice(0, 40)}</span>
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {manage && (
        <Panel title="Record an incident">
          <Form check={chk} onSubmit={chk.submit(save)}>
            <TextField
              className="max-w-xs"
              label="When it was found"
              id={chk.id("when")}
              error={chk.err("when")}
              type="datetime-local"
              value={f.detectedAt}
              onChange={(e) => setF({ ...f, detectedAt: e.target.value })}
            />
            <PickField
              className="max-w-xs"
              label="How serious"
              value={f.severity}
              onChange={(v) => setF({ ...f, severity: v || "moderate" })}
              options={opts(SEV)}
            />
            <PickField
              className="max-w-xs"
              label="Is client data involved?"
              value={f.involvesClientData}
              onChange={(v) => setF({ ...f, involvesClientData: v || "no" })}
              options={[
                { value: "no", label: "No" },
                { value: "yes", label: "Yes" },
              ]}
            />
            <AreaField
              label="What happened"
              id={chk.id("sum")}
              error={chk.err("sum")}
              hint="Write at least 10 characters."
              rows={3}
              value={f.summary}
              onChange={(e) => setF({ ...f, summary: e.target.value })}
            />
            <Actions>
              <Button type="submit">Record incident</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}
