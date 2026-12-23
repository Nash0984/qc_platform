// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Document checks settings, one tab per job: measure the document checks against sample files the agency has labeled and read past measurements; set the agency's income verification settings (household statements, the age limit, data match difference, employer request wording, the consent wording for a consent to use and a consent to disclose with the IRS wording shown when it is empty, wage data threshold); turn IRS and SSA income on or off with a reason; and load wage data from a file.
 * @see X-5.4; X-6.2; X-6.3; X-6.4; X-6.5; Rev. Proc. 2013-14 section 5.04(1)
 * @module pages/document_checks
 * @remarks
 * Data handled: sample files are read in the browser and sent once for measuring; only file names, hashes and results are kept. Income settings hold no personal data.
 * Access: doc:requirements:approve. The server enforces it.
 */
import { safely } from "@/lib/safely";
import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD, errText } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Actions,
  AreaField,
  CheckRow,
  Field,
  FileField,
  Form,
  TextField,
  useCheck,
} from "@/components/app/form";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { fmtLong } from "@/lib/terms";

const err = (e: unknown) => toast.error(errText(e));
const CODES: [string, string][] = [
  ["damaged", "Damaged or cut off"],
  ["manual_review", "Needs a manual check"],
  ["blank", "Blank"],
  ["low_resolution", "Too small to read"],
  ["blurry", "Blurry"],
  ["low_detail", "Very little detail"],
  ["too_short", "Almost no words"],
];
const problem = (code: string) =>
  CODES.find(([c]) => c === code)?.[1] ?? code.replace(/_/g, " ");
const b64 = (f: File) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1] ?? "");
    r.onerror = () =>
      no(r.error ?? new Error("The file could not be read. Choose it again."));
    r.readAsDataURL(f);
  });
/** The fields an agency's employer request can fill in, in plain words, with the placeholder each button adds to the text. */
const FIELDS: [string, string][] = [
  ["Employer name", "{employer}"],
  ["Person's name", "{person}"],
  ["Income", "{income}"],
  ["Date", "{date}"],
  ["Consent date", "{consent_date}"],
];

/** A dollar amount box with "$" in front, in the USWDS input group. */
function DollarField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label={label} hint={hint}>
      {(a) => (
        <div className="usa-input-group">
          <div className="usa-input-prefix" aria-hidden="true">
            $
          </div>
          {/* The three attributes Field gives, named one by one: Lizard 1.24.3 (Codacy) cannot read a JSX spread attribute and counts the rest of the file as this function. */}
          <Input
            id={a.id}
            aria-describedby={a["aria-describedby"]}
            aria-invalid={a["aria-invalid"]}
            inputMode="decimal"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
      )}
    </Field>
  );
}

interface Measurement {
  id: string;
  runAt: string;
  sampleSize: number;
  agreement: number;
  byFlag: { code: string; expected: number; raised: number; matched: number }[];
}
interface IncomeSettingsData {
  selfAttestationAllowed: boolean;
  defaultWindowDays: number | null;
  conflictToleranceCents: number;
  consentVerificationOffered: boolean;
  consentLetterWording: string;
  consentUseWording: string;
  consentDiscloseWording: string;
  /** The IRS wording used while the agency's consent wording is empty. */
  consentWordingDefaults: { use: string; disclose: string };
  wageThresholdCents: number | null;
  restrictedIncomeAllowed: boolean;
  restrictedIncomeReason?: string | null;
  restrictedIncomeChangedAt?: string | null;
}
interface SettingsDraft {
  self: boolean;
  days: string;
  tol: string;
  consent: boolean;
  wording: string;
  useWording: string;
  discloseWording: string;
  wage: string;
}

/** One consent wording box. While it is empty, the IRS wording that is used in its place is shown under it. */
function ConsentWording({
  label,
  section,
  value,
  irs,
  onChange,
}: {
  label: string;
  section: string;
  value: string;
  irs: string;
  onChange: (v: string) => void;
}) {
  const id = useId();
  const empty = !value.trim();
  return (
    <div>
      <AreaField
        id={id}
        label={label}
        optional
        hint={`Your agency's own text. Leave it empty to use the IRS wording from IRS Revenue Procedure 2013-14, section ${section}. The text is saved with each consent when it is recorded.`}
        rows={6}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby={empty ? `${id}-h ${id}-irs` : `${id}-h`}
      />
      {empty && (
        <div className="mt-1" id={`${id}-irs`}>
          <p className="usa-hint">
            This box is empty, so this IRS wording is used:
          </p>
          <p className="whitespace-pre-wrap border-l-4 border-border pl-3">
            {irs}
          </p>
        </div>
      )}
    </div>
  );
}
interface WageRow {
  caseNumber: string;
  employer: string;
  periodMonth: string;
  amountCents: number;
  dataSource?: string;
}
interface WageResult {
  loaded: number;
  received: number;
  rejects: { row: number; reason: string }[];
  unreadable: string[];
}

function Measure() {
  const past = useApi<Measurement[]>("/api/document-screening/measurements");
  const [files, setFiles] = useState<{ file: File; expected: string[] }[]>([]);
  const chk = useCheck([
    [
      "files",
      files.length >= 5,
      `Choose at least 5 sample files. You have chosen ${files.length}`,
    ],
  ]);
  const run = chk.submit(async () => {
    try {
      const samples = await Promise.all(
        files.map(async (x) => ({
          fileName: x.file.name,
          mediaType: x.file.type,
          contentBase64: await b64(x.file),
          expected: x.expected,
        })),
      );
      const r = await api<Measurement>(
        "POST",
        "/api/document-screening/measurements",
        {
          samples,
        },
      );
      toast.success(
        `Measured ${r.sampleSize} files: the checks matched your labels on ${r.agreement}%`,
      );
      setFiles([]);
      void past.reload();
    } catch (e) {
      err(e);
    }
  });
  if (past.loading) return <Loading />;
  if (past.error) return <ErrorBox e={past.error} what="section" />;
  return (
    <div>
      <p className="mb-3 text-base">
        Choose at least 5 sample files (PDF, PNG, JPEG or text). For each file,
        select every problem it really has. The system runs its checks on the
        same files and compares.
      </p>
      <Form onSubmit={run} check={chk}>
        <FileField
          id={chk.id("files")}
          error={chk.err("files")}
          label="Sample files"
          multiple
          accept="application/pdf,image/png,image/jpeg,text/plain"
          onFiles={(fs) => setFiles(fs.map((file) => ({ file, expected: [] })))}
        />
        {files.map((x, i) => (
          <fieldset key={i} className="usa-fieldset">
            <legend className="usa-legend margin-top-0 wrap-anywhere">
              Problems in file {i + 1}: {x.file.name}
            </legend>
            {CODES.map(([c, l]) => (
              <CheckRow
                key={c}
                label={l}
                checked={x.expected.includes(c)}
                onChange={(v) =>
                  setFiles(
                    files.map((y, j) =>
                      j === i
                        ? {
                            ...y,
                            expected: v
                              ? [...y.expected, c]
                              : y.expected.filter((e) => e !== c),
                          }
                        : y,
                    ),
                  )
                }
              />
            ))}
          </fieldset>
        ))}
        <Actions>
          <Button type="submit">Measure the checks</Button>
        </Actions>
      </Form>
      <h3 className="mt-6 mb-1 text-lg font-bold">Past measurements</h3>
      {!past.data?.length ? (
        <p className="text-base">
          Not measured yet. The checks run on every upload, but each result says
          "not yet measured" until you measure.
        </p>
      ) : (
        past.data.map((m) => (
          <div key={m.id} className="mb-3">
            <div>
              {fmtD(m.runAt)}: {m.sampleSize} files, matched your labels on{" "}
              {m.agreement}%
            </div>
            <Table aria-label="Results of the measurement, by problem">
              <TableHeader>
                <TableRow>
                  <TableHead>Problem</TableHead>
                  <TableHead>You labelled</TableHead>
                  <TableHead>Checks raised</TableHead>
                  <TableHead>Both</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {m.byFlag.map((b) => (
                  <TableRow key={b.code}>
                    <TableCell>{problem(b.code)}</TableCell>
                    <TableCell>{b.expected}</TableCell>
                    <TableCell>{b.raised}</TableCell>
                    <TableCell>{b.matched}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))
      )}
    </div>
  );
}

function IncomeSettings() {
  const s = useApi<IncomeSettingsData>("/api/income-settings");
  const [f, setF] = useState<SettingsDraft | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  if (s.loading) return <Loading />;
  if (s.error) return <ErrorBox e={s.error} what="section" />;
  const v: SettingsDraft = f ?? {
    self: s.data!.selfAttestationAllowed,
    days:
      s.data!.defaultWindowDays === null ||
      s.data!.defaultWindowDays === undefined
        ? ""
        : String(s.data!.defaultWindowDays),
    tol: String(s.data!.conflictToleranceCents / 100),
    consent: s.data!.consentVerificationOffered,
    wording: s.data!.consentLetterWording,
    useWording: s.data!.consentUseWording ?? "",
    discloseWording: s.data!.consentDiscloseWording ?? "",
    wage:
      s.data!.wageThresholdCents === null ||
      s.data!.wageThresholdCents === undefined
        ? ""
        : String(s.data!.wageThresholdCents / 100),
  };
  const save = async () => {
    try {
      await api("PUT", "/api/income-settings", {
        selfAttestationAllowed: v.self,
        defaultWindowDays: v.days === "" ? null : Number(v.days),
        conflictToleranceCents: Math.round(Number(v.tol) * 100),
        consentVerificationOffered: v.consent,
        consentLetterWording: v.wording,
        consentUseWording: v.useWording,
        consentDiscloseWording: v.discloseWording,
        wageThresholdCents:
          v.wage === "" ? null : Math.round(Number(v.wage) * 100),
      });
      toast.success("Settings saved");
      void s.reload();
    } catch (e) {
      err(e);
    }
  };
  // Puts a field where the cursor is in the wording box, then puts the cursor after it.
  const insert = (token: string) => {
    const el = box.current;
    const t = v.wording ?? "";
    const at = el ? el.selectionStart : t.length;
    const end = el ? el.selectionEnd : t.length;
    setF({ ...v, wording: t.slice(0, at) + token + t.slice(end) });
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at + token.length, at + token.length);
    });
  };
  return (
    <Form onSubmit={safely(save)}>
      <CheckRow
        label="A household statement counts as verification"
        checked={v.self}
        onChange={(x) => setF({ ...v, self: x })}
      />
      <TextField
        label="Days before a verification is out of date"
        hint="Used when the standard has no limit of its own. Leave empty for no limit."
        inputMode="numeric"
        className="max-w-sm"
        value={v.days}
        onChange={(e) => setF({ ...v, days: e.target.value })}
      />
      <DollarField
        label="Difference allowed against a data match"
        hint="Used for data matches. The largest difference from what the household reported that still counts as agreeing. 0 means any difference counts."
        value={v.tol}
        onChange={(x) => setF({ ...v, tol: x })}
      />
      <DollarField
        label="Wage data difference that gets flagged"
        hint="Used only for loaded wage data. A difference larger than this is flagged. Leave empty until your agency sets a limit. While empty, nothing is flagged."
        value={v.wage}
        onChange={(x) => setF({ ...v, wage: x })}
      />
      <CheckRow
        label="My agency offers employer or payroll verification with the household's consent"
        checked={v.consent}
        onChange={(x) => setF({ ...v, consent: x })}
      />
      <div>
        <AreaField
          label="Wording for the request to the employer"
          optional
          hint="Your agency's own text. No wording is built in. Use the buttons below to add a detail that is filled in for each request."
          rows={6}
          value={v.wording}
          onChange={(e) => setF({ ...v, wording: e.target.value })}
          ref={box}
        />
        <div
          className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1"
          role="group"
          aria-label="Add a detail to the wording"
        >
          <span className="text-base">Add:</span>
          {FIELDS.map(([l, t]) => (
            <Button
              key={t}
              type="button"
              variant="link"
              onClick={() => insert(t)}
            >
              {l}
            </Button>
          ))}
        </div>
      </div>
      <ConsentWording
        label="Consent wording for a consent to disclose"
        section="5.04(1)(a)"
        value={v.discloseWording}
        irs={s.data!.consentWordingDefaults.disclose}
        onChange={(x) => setF({ ...v, discloseWording: x })}
      />
      <ConsentWording
        label="Consent wording for a consent to use"
        section="5.04(1)(c)"
        value={v.useWording}
        irs={s.data!.consentWordingDefaults.use}
        onChange={(x) => setF({ ...v, useWording: x })}
      />
      <Actions>
        <Button type="submit">Save the settings</Button>
      </Actions>
    </Form>
  );
}

function Restricted() {
  const s = useApi<IncomeSettingsData>("/api/income-settings");
  const [reason, setReason] = useState("");
  const chk = useCheck([
    [
      "reason",
      reason.trim().length >= 10,
      "Write at least 10 characters on why you are making this change",
    ],
  ]);
  if (s.loading) return <Loading />;
  if (s.error) return <ErrorBox e={s.error} what="section" />;
  const on = s.data!.restrictedIncomeAllowed;
  const set = chk.submit(async () => {
    try {
      await api("PUT", "/api/income-settings/restricted", {
        allowed: !on,
        reason,
      });
      toast.success(
        !on ? "IRS and SSA income turned on" : "IRS and SSA income turned off",
      );
      setReason("");
      void s.reload();
    } catch (e) {
      err(e);
    }
  });
  return (
    <div>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-base">
        Income from the IRS or SSA is{" "}
        <Chip tone={on ? "warn" : "neutral"}>{on ? "On" : "Off"}</Chip>
      </p>
      <p className="mb-2 text-base">
        While it is off, that income cannot be entered or loaded. Turn it on
        only after your agency confirms how it must protect this data under{" "}
        <a
          className="usa-link"
          href="https://www.irs.gov/pub/irs-pdf/p1075.pdf"
          target="_blank"
          rel="noreferrer"
        >
          IRS Publication 1075, Tax Information Security Guidelines (opens in a
          new tab)
        </a>{" "}
        and its data exchange agreement with SSA.
      </p>
      {s.data!.restrictedIncomeReason && (
        <p className="mb-2 text-sm text-muted-foreground">
          Last change
          {s.data!.restrictedIncomeChangedAt
            ? ` on ${fmtLong(s.data!.restrictedIncomeChangedAt)}`
            : ""}
          : {s.data!.restrictedIncomeReason}
        </p>
      )}
      <Form onSubmit={set} check={chk}>
        <AreaField
          id={chk.id("reason")}
          error={chk.err("reason")}
          label="Why are you making this change?"
          hint={`At least 10 characters. This goes in the audit trail. ${reason.trim().length} typed.`}
          rows={2}
          className="max-w-xl"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <Actions>
          <Button type="submit">
            {on ? "Turn IRS and SSA income off" : "Turn IRS and SSA income on"}
          </Button>
        </Actions>
      </Form>
    </div>
  );
}

/** Reads a simple comma-separated file: caseNumber, employer, month, amount in dollars, and optionally where the data came from. */
function parseCsv(text: string) {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rows: WageRow[] = [];
  const bad: string[] = [];
  const head = lines[0]?.toLowerCase().replace(/\s/g, "");
  const start = head?.startsWith("casenumber") ? 1 : 0;
  lines.slice(start).forEach((l, i) => {
    const [caseNumber, employer, periodMonth, amount, src] = l
      .split(",")
      .map((x) => x.trim());
    const n = Number(amount);
    if (!caseNumber || !employer || !periodMonth || !amount || Number.isNaN(n))
      bad.push(`Line ${i + 1 + start}`);
    else
      rows.push({
        caseNumber,
        employer,
        periodMonth,
        amountCents: Math.round(n * 100),
        ...(src ? { dataSource: src.toLowerCase() } : {}),
      });
  });
  return { rows, bad };
}

function WageLoad() {
  const past = useApi<
    {
      id: string;
      loadedAt: string;
      route: string;
      loaded: number;
      received: number;
      rejects: unknown[];
    }[]
  >("/api/wage-data/batches");
  const [res, setRes] = useState<WageResult | null>(null);
  if (past.loading) return <Loading />;
  if (past.error) return <ErrorBox e={past.error} what="section" />;
  const run = async (file: File | null) => {
    if (!file) return;
    try {
      const { rows, bad } = parseCsv(await file.text());
      if (!rows.length) {
        toast.error(
          "No usable rows in that file. Check that each line has a case number, employer, month and amount.",
        );
        return;
      }
      const r = await api<Omit<WageResult, "unreadable">>(
        "POST",
        "/api/wage-data/load",
        {
          rows,
        },
      );
      setRes({ ...r, unreadable: bad });
      toast.success(`${r.loaded} of ${r.received} rows loaded`);
      void past.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <p className="mb-2 text-base">
        Choose a comma-separated (CSV) file with one row per case, employer and
        month: case number, employer, month (for example 2026-09), amount in
        dollars. An agency system can also send the same rows to the wage data
        feed. Rows that cannot be loaded are listed below.
      </p>
      <FileField
        label="Wage data file"
        accept=".csv,text/csv,text/plain"
        onFile={safely(run)}
      />
      {res && (
        <div className="mt-3" role="status">
          <p>
            {res.loaded} of {res.received} rows loaded.
            {!!res.unreadable.length &&
              ` ${res.unreadable.length} ${res.unreadable.length === 1 ? "line" : "lines"} could not be read: ${res.unreadable.join(", ")}.`}
          </p>
          {!!res.rejects.length && (
            <ul className="list-disc pl-5 text-sm">
              {res.rejects.map((r) => (
                <li key={r.row}>
                  Row {r.row}: {r.reason}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <h3 className="mt-6 mb-1 text-lg font-bold">Recent loads</h3>
      {!past.data?.length ? (
        <Empty>Nothing loaded yet.</Empty>
      ) : (
        <ul className="text-sm">
          {past.data.map((b) => (
            <li key={b.id}>
              {fmtD(b.loadedAt)}, from the{" "}
              {b.route === "feed" ? "feed" : "file"}: {b.loaded} of {b.received}{" "}
              loaded, {b.rejects.length} rejected
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Four separate jobs, one tab each, so each has its own heading and action. */
export default function DocumentChecks() {
  const wage = has("wage:load");
  const [tab, setTab] = useUrlTab("measure", [
    "measure",
    "income",
    "restricted",
    ...(wage ? ["wage"] : []),
  ]);
  return (
    <div>
      <PageHead
        title="Document checks"
        sub="Measure the document checks and set the income verification rules."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-3 flex h-auto flex-wrap justify-start">
          <TabsTrigger value="measure">Measure the checks</TabsTrigger>
          <TabsTrigger value="income">Income settings</TabsTrigger>
          <TabsTrigger value="restricted">IRS and SSA income</TabsTrigger>
          {wage && <TabsTrigger value="wage">Wage data</TabsTrigger>}
        </TabsList>
        <TabsContent value="measure">
          <Panel title="Measure the checks">
            <Measure />
          </Panel>
        </TabsContent>
        <TabsContent value="income">
          <Panel title="Income verification settings">
            <IncomeSettings />
          </Panel>
        </TabsContent>
        <TabsContent value="restricted">
          <Panel title="IRS and SSA income">
            <Restricted />
          </Panel>
        </TabsContent>
        {wage && (
          <TabsContent value="wage">
            <Panel title="Load wage data">
              <WageLoad />
            </Panel>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
