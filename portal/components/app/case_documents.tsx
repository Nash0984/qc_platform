// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The case page's "Documents and income" tab: adding documents, the checklist, the documents with retention and holds, income lines with how each was verified, employer or payroll requests, wage data and what looks wrong, and the checks on the case's documents with a confirm or dismiss choice for each flag.
 * @see X-5.1; X-5.2; X-6.1; X-6.2
 * @module components/app/case_documents
 * @remarks
 * Data handled: income labels and amounts, verification method and date, document titles, flag reasons and decisions; nothing is kept in the browser.
 * Access: anyone who can open the case sees it; the buttons that record something need doc:verify. The server enforces both.
 */
import { safely } from "@/lib/safely";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  api,
  has,
  errText,
  type CaseDocument,
  type Checklist,
  money,
  todayYmd,
} from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { Chip, Empty, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { DocumentUpload } from "@/components/app/documents/document_upload";
import { DocumentChecklist } from "@/components/app/documents/document_checklist";
import { DocumentFiles } from "@/components/app/documents/document_files";
import { CaseEvidenceReview } from "@/components/app/documents/case_evidence_review";
import { MailroomEvidence } from "@/components/app/documents/mailroom_evidence";
import { EmployerVerification } from "@/components/app/income/employer_verification";
import { WageData } from "@/components/app/income/wage_data";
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
const today = () => todayYmd();
const METHODS = [
  ["document", "Document"],
  ["employer_payroll", "Employer or payroll data"],
  ["data_match", "Data match"],
  ["collateral_contact", "Collateral contact"],
  ["client_statement", "Household statement"],
].map(([value, label]) => ({ value, label }));

interface Standard {
  code: string;
  title: string;
  kind: string;
  status: string;
}
interface IncomeLine {
  id: string;
  label: string;
  origin: string;
  amountCents: number;
  verification?: {
    methodLabel?: string;
    verifiedOn?: string;
    standard?: string;
  } | null;
  flags: { code: string; reason: string }[];
}
interface DocFlags {
  measurement?: { runAt: string; agreement: number; sampleSize: number } | null;
  flags: {
    id: string;
    title: string;
    reason: string;
    measured?: boolean;
    status: string;
    decidedBy?: string;
    decidedAt: string;
    note?: string | null;
  }[];
}

function VerifyForm({
  caseId,
  lineId,
  docs,
  done,
}: {
  caseId: string;
  lineId: string;
  docs: CaseDocument[];
  done: () => void;
}) {
  const standards = useApi<Standard[]>("/api/document-requirements");
  const [f, setF] = useState({
    method: "",
    verifiedOn: today(),
    requirementCode: "",
    documentId: "",
    matched: "",
    note: "",
  });
  const save = async () => {
    try {
      await api("POST", `/api/cases/${caseId}/income/${lineId}/verification`, {
        method: f.method,
        verifiedOn: f.verifiedOn,
        ...(f.requirementCode ? { requirementCode: f.requirementCode } : {}),
        ...(f.method === "document" ? { documentId: f.documentId } : {}),
        ...(f.method === "data_match"
          ? { matchedAmountCents: Math.round(Number(f.matched) * 100) }
          : {}),
        ...(f.note ? { note: f.note } : {}),
      });
      toast.success("Verification recorded");
      done();
    } catch (e) {
      err(e);
    }
  };
  const income = (standards.data ?? []).filter(
    (s) => s.kind === "income" && s.status === "approved",
  );
  // The button that opened this form is gone, so keyboard focus moves into the form.
  const chk = useCheck([
    ["method", !!f.method, "Choose how it was verified"],
    [
      "date",
      /^\d{4}-\d{2}-\d{2}$/.test(f.verifiedOn),
      "Write the date as year, dash, month, dash, day, like 2026-10-14",
    ],
    ["doc", f.method !== "document" || !!f.documentId, "Choose the document"],
    [
      "amt",
      f.method !== "data_match" ||
        (f.matched !== "" && !Number.isNaN(Number(f.matched))),
      "Enter the amount in dollars",
    ],
  ]);
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    top.current?.focus();
  }, []);
  return (
    <div
      ref={top}
      tabIndex={-1}
      role="group"
      aria-label="Record a verification"
    >
      <Form check={chk} onSubmit={chk.submit(save)}>
        <PickField
          label="How it was verified"
          id={chk.id("method")}
          error={chk.err("method")}
          value={f.method}
          onChange={(v) => setF({ ...f, method: v })}
          options={METHODS}
        />
        <TextField
          label="Date verified"
          hint="For example 2026-10-14"
          id={chk.id("date")}
          error={chk.err("date")}
          value={f.verifiedOn}
          onChange={(e) => setF({ ...f, verifiedOn: e.target.value })}
        />
        <PickField
          label="Standard it meets"
          optional
          value={f.requirementCode}
          onChange={(v) => setF({ ...f, requirementCode: v })}
          options={income.map((s) => ({ value: s.code, label: s.title }))}
        />
        {f.method === "document" && (
          <PickField
            label="Document"
            id={chk.id("doc")}
            error={chk.err("doc")}
            value={f.documentId}
            onChange={(v) => setF({ ...f, documentId: v })}
            options={docs.map((d) => ({ value: d.id, label: d.title }))}
          />
        )}
        {f.method === "data_match" && (
          <TextField
            label="Amount the data match showed, in dollars"
            inputMode="decimal"
            id={chk.id("amt")}
            error={chk.err("amt")}
            value={f.matched}
            onChange={(e) => setF({ ...f, matched: e.target.value })}
          />
        )}
        <AreaField
          label="Note"
          optional
          value={f.note}
          onChange={(e) => setF({ ...f, note: e.target.value })}
        />
        <Actions>
          <Button type="submit" aria-disabled={chk.busy}>
            Record the verification
          </Button>
        </Actions>
      </Form>
    </div>
  );
}

function getFlagLabel(code: string): string {
  switch (code) {
    case "unverified":
      return "Not verified";
    case "out_of_date":
      return "Out of date";
    case "conflict":
      return "Conflicts with a data match";
    default:
      return "Household statement only";
  }
}

function IncomeRow({
  l,
  can,
  open,
  setOpen,
  caseId,
  docs,
  reload,
}: {
  l: IncomeLine;
  can: boolean;
  open: string | null;
  setOpen: (id: string | null) => void;
  caseId: string;
  docs: CaseDocument[];
  reload: () => void;
}) {
  return (
    <TableRow key={l.id}>
      <TableCell>
        {l.label}
        <div className="text-xs text-muted-foreground">
          {l.origin === "extract"
            ? "From the extract"
            : "Entered by a reviewer"}
        </div>
      </TableCell>
      <TableCell>{money(l.amountCents)}</TableCell>
      <TableCell>{l.verification?.methodLabel ?? "Not verified"}</TableCell>
      <TableCell>{l.verification?.verifiedOn ?? "None"}</TableCell>
      <TableCell>{l.verification?.standard ?? "None"}</TableCell>
      <TableCell>
        {l.flags.length
          ? l.flags.map((f) => (
              <div key={f.code}>
                <Chip tone="bad">{getFlagLabel(f.code)}</Chip>{" "}
                <span className="text-sm">{f.reason}</span>
              </div>
            ))
          : "Nothing"}
      </TableCell>
      <TableCell>
        {can &&
          (open === l.id ? (
            <VerifyForm
              caseId={caseId}
              lineId={l.id}
              docs={docs}
              done={() => {
                setOpen(null);
                reload();
                setTimeout(
                  () => document.getElementById(`verify-${l.id}`)?.focus(),
                  0,
                );
              }}
            />
          ) : (
            <Button
              id={`verify-${l.id}`}
              variant="link"
              size="sm"
              aria-label={`Record a verification for ${l.label}`}
              onClick={() => setOpen(l.id)}
            >
              Record a verification
            </Button>
          ))}
      </TableCell>
    </TableRow>
  );
}

function Income({ id, docs }: { id: string; docs: CaseDocument[] }) {
  const inc = useApi<{ lines: IncomeLine[] }>(`/api/cases/${id}/income`);
  const [open, setOpen] = useState<string | null>(null);
  const [n, setN] = useState({ label: "", kind: "earned", amount: "" });
  const can = has("doc:verify");
  const addChk = useCheck([
    ["label", n.label.trim().length >= 2, "Write the income source"],
    [
      "amount",
      n.amount !== "" && !Number.isNaN(Number(n.amount)),
      "Enter the monthly amount in dollars",
    ],
  ]);
  if (inc.loading) return <Loading />;
  if (inc.error) return <ErrorBox e={inc.error} />;
  const add = async () => {
    try {
      await api("POST", `/api/cases/${id}/income`, {
        label: n.label,
        kind: n.kind,
        amountCents: Math.round(Number(n.amount) * 100),
      });
      setN({ label: "", kind: "earned", amount: "" });
      void inc.reload();
    } catch (e) {
      err(e);
    }
  };
  const imp = async () => {
    try {
      const r = await api<{ imported: number }>(
        "POST",
        `/api/cases/${id}/income/import`,
        {},
      );
      toast.success(
        r.imported
          ? `${r.imported} line(s) read from the extract`
          : "Nothing new in the extract",
      );
      void inc.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      {!inc.data!.lines.length ? (
        <Empty>No income lines on this case yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Income lines on this case and how each was verified">
            <TableHeader>
              <TableRow>
                <TableHead>Income</TableHead>
                <TableHead>Monthly amount</TableHead>
                <TableHead>Verified by</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Standard met</TableHead>
                <TableHead>What looks wrong</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {inc.data!.lines.map((l) => (
                <IncomeRow
                  key={l.id}
                  l={l}
                  can={can}
                  open={open}
                  setOpen={setOpen}
                  caseId={id}
                  docs={docs}
                  reload={() => {
                    void inc.reload();
                  }}
                />
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      {can && (
        <div className="mt-4">
          <Form check={addChk} onSubmit={addChk.submit(add)}>
            <div className="flex flex-wrap items-end gap-3">
              <TextField
                label="Income source"
                id={addChk.id("label")}
                error={addChk.err("label")}
                value={n.label}
                onChange={(e) => setN({ ...n, label: e.target.value })}
              />
              <PickField
                label="Kind"
                value={n.kind}
                onChange={(v) => setN({ ...n, kind: v })}
                options={[
                  { value: "earned", label: "Earned" },
                  { value: "unearned", label: "Unearned" },
                ]}
              />
              <TextField
                label="Monthly amount, in dollars"
                inputMode="decimal"
                id={addChk.id("amount")}
                error={addChk.err("amount")}
                value={n.amount}
                onChange={(e) => setN({ ...n, amount: e.target.value })}
              />
              <Button type="submit" aria-disabled={addChk.busy}>
                Add the income line
              </Button>
              <Button type="button" variant="outline" onClick={safely(imp)}>
                Read income from the extract
              </Button>
            </div>
          </Form>
        </div>
      )}
    </div>
  );
}

function Flags({ id, docs }: { id: string; docs: CaseDocument[] }) {
  const fl = useApi<DocFlags>(`/api/cases/${id}/document-flags`);
  const [note, setNote] = useState<Record<string, string>>({});
  const [miss, setMiss] = useState<Record<string, boolean>>({});
  const can = has("doc:verify");
  if (fl.loading) return <Loading />;
  if (fl.error) return <ErrorBox e={fl.error} />;
  const run = async (docId: string) => {
    try {
      const r = await api<{ flags: unknown[] }>(
        "POST",
        `/api/documents/${docId}/screen`,
        {},
      );
      toast.success(
        r.flags.length
          ? `${r.flags.length} thing(s) to look at`
          : "Nothing looks wrong",
      );
      void fl.reload();
    } catch (e) {
      err(e);
    }
  };
  const decide = async (flagId: string, outcome: string) => {
    try {
      await api("POST", `/api/document-flags/${flagId}/decision`, {
        outcome,
        ...(note[flagId] ? { note: note[flagId] } : {}),
      });
      void fl.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <p className="mb-2 text-sm text-muted-foreground">
        These checks are advice. They never decide whether a document is
        accepted.{" "}
        {fl.data!.measurement
          ? `Last measured ${fmtLong(fl.data!.measurement.runAt)}: they matched the agency's labels on ${fl.data!.measurement.agreement}% of ${fl.data!.measurement.sampleSize} sample files.`
          : "The checks have not been measured against an agency-labeled sample yet."}
      </p>
      {can && !!docs.length && (
        <div className="mb-3 flex flex-wrap gap-2">
          {docs.map((d) => (
            <Button
              key={d.id}
              size="sm"
              variant="outline"
              onClick={safely(() => run(d.id))}
            >
              Check: {d.title}
            </Button>
          ))}
        </div>
      )}
      {!fl.data!.flags.length ? (
        <Empty>No flags on this case's documents.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Flags on this case's documents and decisions">
            <TableHeader>
              <TableRow>
                <TableHead>Document</TableHead>
                <TableHead>What looks wrong</TableHead>
                <TableHead>Decision</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {fl.data!.flags.map((f) => (
                <TableRow key={f.id}>
                  <TableCell>{f.title}</TableCell>
                  <TableCell>
                    {f.reason}
                    {!f.measured && (
                      <div className="text-xs text-muted-foreground">
                        Not yet measured
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    {f.status !== "open" ? (
                      `${f.status === "confirmed" ? "Confirmed" : "Dismissed"} by ${f.decidedBy} on ${fmtLong(f.decidedAt)}${f.note ? `: ${f.note}` : ""}`
                    ) : can ? (
                      <div>
                        <TextField
                          label={`Reason for ${f.title} (needed to dismiss)`}
                          error={
                            miss[f.id] && !(note[f.id] ?? "").trim()
                              ? "Write the reason to dismiss the flag."
                              : undefined
                          }
                          value={note[f.id] ?? ""}
                          onChange={(e) =>
                            setNote({ ...note, [f.id]: e.target.value })
                          }
                        />
                        <Actions>
                          <Button
                            size="sm"
                            aria-label={`Confirm the flag on ${f.title}`}
                            onClick={safely(() => decide(f.id, "confirmed"))}
                          >
                            Confirm the flag
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Dismiss the flag on ${f.title}`}
                            onClick={safely(() =>
                              (note[f.id] ?? "").trim()
                                ? decide(f.id, "dismissed")
                                : setMiss({ ...miss, [f.id]: true }),
                            )}
                          >
                            Dismiss the flag
                          </Button>
                        </Actions>
                      </div>
                    ) : (
                      "Open"
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

/** The "Documents and income" tab. */
export function CaseDocuments({
  id,
  version,
  reloadCase,
  calculationBlocked,
}: {
  id: string;
  version: number;
  reloadCase: () => void;
  calculationBlocked?: string | null;
}) {
  const docs = useApi<CaseDocument[]>(`/api/cases/${id}/documents`);
  const list = docs.data ?? [];
  const cl = useApi<Checklist>(`/api/cases/${id}/document-checklist`);
  const [filingRefresh, setFilingRefresh] = useState(0);
  const reloadAll = () => {
    void docs.reload();
    void cl.reload();
    reloadCase();
  };
  return (
    <div className="space-y-4">
      <MailroomEvidence
        caseId={id}
        documents={list}
        onWithdrawal={() => {
          reloadAll();
          setFilingRefresh((v) => v + 1);
        }}
      />
      <Panel title="Add a document">
        <DocumentUpload
          caseId={id}
          docs={list}
          items={cl.data?.items ?? []}
          done={reloadAll}
        />
      </Panel>
      <CaseEvidenceReview
        key={`review-${filingRefresh}`}
        caseId={id}
        docs={list}
        revision={version}
        changed={reloadCase}
        blocked={calculationBlocked}
      />
      <Panel title="Agency document checklist">
        {cl.loading ? (
          <Loading />
        ) : cl.error ? (
          <ErrorBox e={cl.error} />
        ) : (
          <DocumentChecklist caseId={id} list={cl.data!} reload={reloadAll} />
        )}
      </Panel>
      <Panel title="Documents on this case">
        {docs.loading ? (
          <Loading />
        ) : docs.error ? (
          <ErrorBox e={docs.error} />
        ) : (
          <DocumentFiles docs={list} reload={reloadAll} />
        )}
      </Panel>
      <Panel title="Income and how it was verified">
        <Income key={`income-${filingRefresh}`} id={id} docs={list} />
      </Panel>
      <Panel title="Employer and payroll verification">
        <EmployerVerification caseId={id} onChange={() => {}} />
      </Panel>
      <Panel title="Wage data the agency supplies">
        <WageData caseId={id} />
      </Panel>
      <Panel title="Document checks">
        <Flags
          key={
            list.length + ":" + list.reduce((n, d) => n + d.versions.length, 0)
          }
          id={id}
          docs={list}
        />
      </Panel>
    </div>
  );
}
