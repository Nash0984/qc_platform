// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Previews a JSON rule bundle and proposes each record through the governed rule-change API.
 * @module pages/rules/rule_bundle_import
 * @remarks
 * Data handled: uploaded rule definitions, source citations, and a staff explanation for the proposal.
 * Access: the caller opens the Rules workspace; the proposal API enforces `param:propose`.
 * Rule bodies stay as JSON data and are validated by the server. Upload creates proposals only; approval installs them in the database-backed rule store.
 */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, S } from "@/lib/api";
import { useStepUp } from "@/lib/hooks";
import { Banner } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { AreaField, PickField } from "@/components/app/form";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const MAX_FILE_BYTES = 2 * 1024 * 1024;
const MAX_RULES = 100;

type RuleRecordInput = Record<string, unknown>;
interface ImportEntry {
  record: RuleRecordInput;
  status: "ready" | "proposed" | "failed";
  error?: string;
}

function isRecord(value: unknown): value is RuleRecordInput {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, fallback = "—"): string {
  return typeof value === "string" && value.trim() ? value : fallback;
}

function effectiveStart(record: RuleRecordInput): string {
  const effective = record.effective;
  return isRecord(effective) ? text(effective.from) : "—";
}

function identity(record: RuleRecordInput): string | null {
  const effective = record.effective;
  const origin = record.origin;
  const sourceVersion =
    isRecord(origin) && typeof origin.versionSha256 === "string"
      ? origin.versionSha256
      : "";
  if (
    typeof record.id !== "string" ||
    typeof record.jurisdiction !== "string" ||
    !isRecord(effective) ||
    typeof effective.from !== "string"
  )
    return null;
  return `${record.id}|${record.jurisdiction}|${effective.from}|${sourceVersion}`;
}

interface CapturedAxiomEntry {
  captureId: string;
  sourceKey: string;
  ruleId: string | null;
  program: string | null;
  canonicalProgram: string | null;
  jurisdiction: string | null;
  canonicalJurisdiction: string | null;
  title: string | null;
  contentSha256: string;
  sourceOccurrenceCount: number;
  proposal:
    | { available: true; record: RuleRecordInput }
    | { available: false; reason: string };
}

interface CapturedAxiomPage {
  capture: {
    branchCount: number;
    revisionCount: number;
    totalRules: number;
    registryRuleVersions: number;
    workbookRuleVersions: number;
    linkedVersionGroups: number;
  };
  programOptions: string[];
  jurisdictionOptions: string[];
  totalMatching: number;
  offset: number;
  limit: number;
  nextOffset: number | null;
  entries: CapturedAxiomEntry[];
}

interface TaxCorrectionBundle {
  rules: RuleRecordInput[];
  limitation: string;
}

/** Uploads JSON data to the existing rule proposal workflow without activating it. */
export function RuleBundleImport({
  open,
  onClose,
  onImported,
}: {
  open: boolean;
  onClose: () => void;
  onImported: () => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState<ImportEntry[]>([]);
  const [fileName, setFileName] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [captureOptions, setCaptureOptions] = useState<{
    programs: string[];
    jurisdictions: string[];
    capture: CapturedAxiomPage["capture"];
  } | null>(null);
  const [captureProgram, setCaptureProgram] = useState("");
  const [captureJurisdiction, setCaptureJurisdiction] = useState("");
  const [captureLoading, setCaptureLoading] = useState(false);
  const [captureError, setCaptureError] = useState("");
  const [taxCorrectionLoading, setTaxCorrectionLoading] = useState(false);
  const [taxCorrectionError, setTaxCorrectionError] = useState("");
  const [taxCorrectionLimitation, setTaxCorrectionLimitation] = useState("");
  const [captureBlocked, setCaptureBlocked] = useState<CapturedAxiomEntry[]>(
    [],
  );
  const [captureOffset, setCaptureOffset] = useState(0);
  const [captureNextOffset, setCaptureNextOffset] = useState<number | null>(
    null,
  );
  const [captureTotal, setCaptureTotal] = useState(0);
  const stepUp = useStepUp();
  const canActivate =
    !!S.me?.softwareOwner?.enabled && !!S.me.softwareOwner.soloApproval;
  const [activation, setActivation] = useState<{
    activated: number;
    unchanged: number;
    issues: { sourceKey: string; reason: string }[];
  } | null>(null);

  useEffect(() => {
    if (!open || captureOptions) return;
    let ignore = false;
    void api<CapturedAxiomPage>(
      "GET",
      "/api/rules/captured-sources/axioms?limit=1",
    ).then(
      (result) => {
        if (ignore) return;
        setCaptureError("");
        setActivation(null);
        setCaptureOptions({
          programs: result.programOptions,
          jurisdictions: result.jurisdictionOptions,
          capture: result.capture,
        });
      },
      (cause: unknown) => {
        if (ignore) return;
        setCaptureError(
          cause instanceof Error
            ? cause.message
            : "The captured policy rules could not be loaded.",
        );
      },
    );
    return () => {
      ignore = true;
    };
  }, [open, captureOptions]);

  const reset = () => {
    setActivation(null);
    setEntries([]);
    setFileName("");
    setReason("");
    setError("");
    setProgress("");
    setCaptureBlocked([]);
    setCaptureOffset(0);
    setCaptureNextOffset(null);
    setCaptureTotal(0);
    setCaptureError("");
    if (fileInput.current) fileInput.current.value = "";
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const loadFile = async (file: File | undefined) => {
    setError("");
    setEntries([]);
    setFileName("");
    setCaptureBlocked([]);
    setCaptureNextOffset(null);
    setCaptureTotal(0);
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      setError("Choose a JSON rule file.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(
        "The file is larger than 2 MB. Split it into smaller rule bundles.",
      );
      return;
    }
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isRecord(parsed) || !Array.isArray(parsed.rules)) {
        setError('The file must contain a top-level "rules" array.');
        return;
      }
      if (parsed.rules.length === 0) {
        setError("The file does not contain any rules.");
        return;
      }
      if (parsed.rules.length > MAX_RULES) {
        setError(`Upload no more than ${MAX_RULES} rules at a time.`);
        return;
      }
      if (!parsed.rules.every(isRecord)) {
        setError('Every item in "rules" must be a JSON object.');
        return;
      }
      const rules = parsed.rules.filter(isRecord);
      const seen = new Set<string>();
      for (const record of rules) {
        const key = identity(record);
        if (key && seen.has(key)) {
          setError(
            `The file contains the same rule version more than once: ${key}. Nothing was sent.`,
          );
          return;
        }
        if (key) seen.add(key);
      }
      setEntries(
        rules.map((record) => ({
          record,
          status: "ready" as const,
        })),
      );
      setFileName(file.name);
      setProgress("");
    } catch {
      setError("The file is not valid JSON. Nothing was sent.");
    }
  };

  const loadCapturedPage = async (
    offset: number,
    append: boolean,
  ): Promise<void> => {
    if (busy || captureLoading) return;
    setCaptureLoading(true);
    setCaptureError("");
    setError("");
    try {
      const query = new URLSearchParams({
        offset: String(offset),
        limit: String(MAX_RULES),
      });
      if (captureProgram) query.set("program", captureProgram);
      if (captureJurisdiction) query.set("jurisdiction", captureJurisdiction);
      const page = await api<CapturedAxiomPage>(
        "GET",
        `/api/rules/captured-sources/axioms?${query.toString()}`,
      );
      const ready = page.entries
        .filter(
          (
            entry,
          ): entry is CapturedAxiomEntry & {
            proposal: { available: true; record: RuleRecordInput };
          } => entry.proposal.available,
        )
        .map((entry) => ({
          record: entry.proposal.record,
          status: "ready" as const,
        }));
      setEntries((current) => {
        const existing = new Set(
          current.map((entry) => identity(entry.record)).filter(Boolean),
        );
        const additions: ImportEntry[] = [];
        for (const entry of ready) {
          const key = identity(entry.record);
          if (key && existing.has(key)) continue;
          if (key) existing.add(key);
          additions.push(entry);
        }
        return append ? [...current, ...additions] : additions;
      });
      setCaptureBlocked(
        page.entries.filter((entry) => !entry.proposal.available),
      );
      setCaptureOffset(offset);
      setCaptureNextOffset(page.nextOffset);
      setCaptureTotal(page.totalMatching);
      setCaptureOptions({
        programs: page.programOptions,
        jurisdictions: page.jurisdictionOptions,
        capture: page.capture,
      });
      setFileName(
        `Captured policy rules · ${captureProgram || "all programs"}${captureJurisdiction ? ` · ${captureJurisdiction}` : ""} · ${offset + 1}–${offset + page.entries.length}`,
      );
      setProgress("");
    } catch (cause) {
      setCaptureError(
        cause instanceof Error
          ? cause.message
          : "The captured rules could not be prepared.",
      );
    } finally {
      setCaptureLoading(false);
    }
  };

  const loadTaxCorrections = async () => {
    if (busy || captureLoading || taxCorrectionLoading) return;
    setTaxCorrectionLoading(true);
    setTaxCorrectionError("");
    setError("");
    try {
      const bundle = await api<TaxCorrectionBundle>(
        "GET",
        "/api/rules/inventory/tax-corrections",
      );
      if (
        !Array.isArray(bundle.rules) ||
        bundle.rules.length === 0 ||
        !bundle.rules.every(isRecord)
      )
        throw new Error("The reviewed tax correction bundle is invalid.");
      setEntries(
        bundle.rules.map((record) => ({
          record,
          status: "ready" as const,
        })),
      );
      setFileName("Reviewed federal and state tax corrections");
      setTaxCorrectionLimitation(bundle.limitation);
      setCaptureBlocked([]);
      setCaptureNextOffset(null);
      setCaptureTotal(0);
      setProgress("");
    } catch (cause) {
      setTaxCorrectionError(
        cause instanceof Error
          ? cause.message
          : "The reviewed tax corrections could not be loaded.",
      );
    } finally {
      setTaxCorrectionLoading(false);
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const pending = entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ entry }) => entry.status !== "proposed");
    if (!pending.length || reason.trim().length < 5) return;
    setBusy(true);
    setError("");
    let proposedCount = 0;
    for (let i = 0; i < pending.length; i++) {
      const { entry, index } = pending[i];
      setProgress(`Submitting rule ${i + 1} of ${pending.length}`);
      try {
        await api("POST", "/api/rule-changes", {
          record: entry.record,
          reason: reason.trim(),
        });
        proposedCount++;
        setEntries((current) =>
          current.map((item, row) =>
            row === index
              ? { ...item, status: "proposed", error: undefined }
              : item,
          ),
        );
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : "The server did not accept this rule.";
        setEntries((current) =>
          current.map((item, row) =>
            row === index
              ? { ...item, status: "failed", error: message }
              : item,
          ),
        );
      }
    }
    setBusy(false);
    setProgress("");
    if (proposedCount) onImported();
  };

  const activateAll = async () => {
    if (busy || captureLoading || reason.trim().length < 5) return;
    setBusy(true);
    setError("");
    const result = {
      activated: 0,
      unchanged: 0,
      issues: [] as { sourceKey: string; reason: string }[],
    };
    setActivation(result);
    try {
      let offset: number | null = 0;
      while (offset !== null) {
        const page: CapturedAxiomPage = await api(
          "GET",
          `/api/rules/captured-sources/axioms?offset=${offset}&limit=${MAX_RULES}`,
        );
        for (let index = 0; index < page.entries.length; index++) {
          const entry = page.entries[index];
          setProgress(
            `Activating captured version ${offset + index + 1} of ${page.totalMatching}`,
          );
          if (!entry.proposal.available) {
            result.issues.push({
              sourceKey: entry.sourceKey,
              reason: entry.proposal.reason,
            });
          } else {
            try {
              const installed = await stepUp(() =>
                api<{ status: "activated" | "already_active" }>(
                  "POST",
                  `/api/rule-changes/captured/${entry.captureId}/activate`,
                  { reason: reason.trim() },
                ),
              );
              if (installed.status === "activated") result.activated++;
              else result.unchanged++;
            } catch (cause) {
              if (
                cause instanceof ApiError &&
                (cause.status === 409 || cause.status === 422)
              ) {
                result.issues.push({
                  sourceKey: entry.sourceKey,
                  reason: cause.message,
                });
              } else {
                // Authentication, server, and transport failures stop the run.
                throw new Error(
                  `${entry.sourceKey}: ${cause instanceof Error ? cause.message : "Activation failed."}`,
                  { cause },
                );
              }
            }
          }
          setActivation({ ...result, issues: [...result.issues] });
        }
        offset = page.nextOffset;
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Activation stopped.");
    } finally {
      setProgress("");
      setBusy(false);
      onImported();
    }
  };

  const remaining = entries.filter(
    (entry) => entry.status !== "proposed",
  ).length;
  const proposed = entries.length - remaining;

  return (
    <Dialog open={open} onOpenChange={(value) => !value && close()}>
      <DialogContent className="max-h-[90vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Upload rule data</DialogTitle>
          <DialogDescription>
            Select a JSON file with a top-level <code>rules</code> array. Its
            rule bodies are sent as data to the existing rules workflow, not
            added to server code.
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-4" onSubmit={(event) => void submit(event)}>
          <Label
            className="block text-sm font-medium"
            htmlFor="rule-bundle-file"
          >
            Rule bundle (.json)
          </Label>
          <input
            ref={fileInput}
            id="rule-bundle-file"
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={(event) => void loadFile(event.currentTarget.files?.[0])}
            className="block min-h-11 w-full max-w-full rounded-sm border p-2 text-sm file:mr-3 file:min-h-9 file:rounded-sm file:border-0 file:bg-secondary file:px-3 file:font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          <p className="text-sm text-muted-foreground">
            Files are limited to 2 MB and {MAX_RULES} rules. The app checks each
            record with its existing rule validation before it can be approved.
          </p>
          <div className="space-y-2 rounded-md border p-3">
            <p className="text-sm text-muted-foreground">
              Or load the reviewed corrections for federal and state tax rules.
              Each record still goes through the same proposal and approval
              workflow.
            </p>
            <Button
              type="button"
              variant="outline"
              disabled={busy || captureLoading || taxCorrectionLoading}
              onClick={() => void loadTaxCorrections()}
            >
              {taxCorrectionLoading
                ? "Loading tax corrections…"
                : "Load reviewed tax corrections"}
            </Button>
            {taxCorrectionError && (
              <p role="alert" className="text-sm text-bad">
                {taxCorrectionError}
              </p>
            )}
            {taxCorrectionLimitation && (
              <p role="status" className="text-sm text-muted-foreground">
                {taxCorrectionLimitation}
              </p>
            )}
          </div>

          <section
            aria-labelledby="captured-policy-heading"
            className="space-y-3 rounded-md border p-3"
          >
            <div>
              <h3 id="captured-policy-heading" className="font-semibold">
                Captured policy rules
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {captureOptions
                  ? `${captureOptions.capture.totalRules} unique rule versions from ${captureOptions.capture.registryRuleVersions} registry and ${captureOptions.capture.workbookRuleVersions} workbook entries, linked across ${captureOptions.capture.linkedVersionGroups} matching versions and ${captureOptions.capture.revisionCount} revisions in ${captureOptions.capture.branchCount} branches.`
                  : "Loading the captured source summary…"}{" "}
                The initial filter includes all programs and jurisdictions.
                Loading creates proposals only; each still requires the normal
                review, test, and approval steps.
              </p>
            </div>
            {canActivate && (
              <div className="space-y-3 rounded-md border p-3">
                <Label
                  htmlFor="captured-activation-reason"
                  className="block text-sm font-medium"
                >
                  Reason for activating the captured rules
                </Label>
                <Textarea
                  id="captured-activation-reason"
                  value={reason}
                  onChange={(event) => setReason(event.currentTarget.value)}
                  disabled={busy || captureLoading}
                  className="min-h-24 w-full rounded-sm border bg-background p-2"
                />
                <p className="text-sm text-muted-foreground">
                  This action includes every captured program and jurisdiction,
                  regardless of the filters below. Each usable version goes
                  through the existing proposal and owner approval checks.
                  Missing source details remain unresolved. Differing installed
                  rules are never overwritten. A second sign-in step may be
                  required.
                </p>
                <Button
                  type="button"
                  disabled={busy || captureLoading || reason.trim().length < 5}
                  onClick={() => void activateAll()}
                >
                  Activate all captured rules
                </Button>
                {activation && (
                  <div role="status" className="space-y-2 text-sm">
                    <p>
                      {activation.activated} activated; {activation.unchanged}{" "}
                      already active; {activation.issues.length} source versions
                      unresolved.
                    </p>
                    {!!activation.issues.length && (
                      <details>
                        <summary>Unresolved source versions</summary>
                        <ul className="space-y-2 break-words pl-4">
                          {activation.issues.map((issue, index) => (
                            <li key={`${index}-${issue.sourceKey}`}>
                              <strong>{issue.sourceKey}</strong>: {issue.reason}
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </div>
            )}
            {captureOptions && (
              <div className="grid gap-3 sm:grid-cols-2">
                <PickField
                  label="Program"
                  id="captured-program"
                  value={captureProgram}
                  onChange={setCaptureProgram}
                  disabled={busy || captureLoading}
                  placeholder="All programs"
                  options={captureOptions.programs.map((program) => ({
                    value: program,
                    label: program,
                  }))}
                />
                <PickField
                  label="Jurisdiction"
                  id="captured-jurisdiction"
                  value={captureJurisdiction}
                  onChange={setCaptureJurisdiction}
                  disabled={busy || captureLoading}
                  placeholder="All jurisdictions"
                  options={captureOptions.jurisdictions.map((jurisdiction) => ({
                    value: jurisdiction,
                    label: jurisdiction,
                  }))}
                />
              </div>
            )}
            {captureTotal > 0 && (
              <p className="text-sm" role="status">
                Showing source page {captureOffset + 1}–
                {captureOffset + MAX_RULES} of {captureTotal} matching records.
                Unsupported entries remain visible below; they are not silently
                imported.
              </p>
            )}
            {captureError && (
              <p role="alert" className="text-sm text-bad">
                {captureError}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={!captureOptions || busy || captureLoading}
                onClick={() => void loadCapturedPage(0, false)}
              >
                {captureLoading ? "Loading…" : "Load matching captured rules"}
              </Button>
              {captureNextOffset !== null && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy || captureLoading || remaining > 0}
                  onClick={() => void loadCapturedPage(captureNextOffset, true)}
                >
                  Load next source page
                </Button>
              )}
            </div>
            {captureBlocked.length > 0 && (
              <details>
                <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">
                  {captureBlocked.length} record
                  {captureBlocked.length === 1 ? "" : "s"} on this page need
                  mapping or source review
                </summary>
                <ul className="max-h-48 space-y-2 overflow-y-auto text-xs">
                  {captureBlocked.map((entry) => (
                    <li
                      key={entry.captureId}
                      className="break-words border-t pt-2"
                    >
                      <p className="font-medium">
                        {entry.title ?? entry.ruleId ?? entry.sourceKey}
                      </p>
                      <p>
                        {entry.program ?? "Program not mapped"} ·{" "}
                        {entry.jurisdiction ?? "Jurisdiction not mapped"}
                      </p>
                      {!entry.proposal.available && (
                        <p>{entry.proposal.reason}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          {entries.length > 0 && (
            <>
              <div className="rounded-md border p-3">
                <p className="font-medium">
                  {fileName}: {entries.length} rule
                  {entries.length === 1 ? "" : "s"}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Review the program, jurisdiction, effective date, and rule ID
                  before submitting.
                </p>
                <ol className="mt-3 max-h-64 space-y-2 overflow-y-auto">
                  {entries.map((entry, index) => {
                    const record = entry.record;
                    return (
                      <li
                        key={`${text(record.id, "row")}-${index}`}
                        className="break-words rounded-sm bg-secondary/50 p-3 text-sm"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium">
                              {text(
                                record.title,
                                text(record.id, "Untitled rule"),
                              )}
                            </p>
                            <p className="mono text-xs text-muted-foreground">
                              {text(record.id)} · {text(record.program)} ·{" "}
                              {text(record.jurisdiction)} · from{" "}
                              {effectiveStart(record)}
                            </p>
                          </div>
                          <span
                            className={
                              entry.status === "failed"
                                ? "text-bad"
                                : entry.status === "proposed"
                                  ? "text-foreground"
                                  : "text-muted-foreground"
                            }
                            aria-label={
                              entry.status === "failed"
                                ? "Import failed"
                                : entry.status === "proposed"
                                  ? "Proposal created"
                                  : "Ready to submit"
                            }
                          >
                            {entry.status === "failed"
                              ? "Failed"
                              : entry.status === "proposed"
                                ? "Proposed"
                                : "Ready"}
                          </span>
                        </div>
                        {entry.error && (
                          <p role="alert" className="mt-1 text-bad">
                            {entry.error}
                          </p>
                        )}
                      </li>
                    );
                  })}
                </ol>
              </div>
              <AreaField
                label="Why are these rules being proposed?"
                id="rule-bundle-reason"
                required
                minLength={5}
                maxLength={2000}
                value={reason}
                onChange={(event) => setReason(event.currentTarget.value)}
                disabled={busy}
                placeholder="Example: Add the approved Medicaid rules from the current source register"
                rows={4}
              />
            </>
          )}

          {error && (
            <div role="alert">
              <Banner tone="bad">{error}</Banner>
            </div>
          )}
          {progress && <p role="status">{progress}</p>}
          {proposed > 0 && (
            <p role="status" className="text-sm">
              {proposed} proposal{proposed === 1 ? "" : "s"} created. They are
              not active; review them in Changes, test them, and approve them
              there to install them in the database-backed rule set.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {entries.length > 0 && remaining > 0 && (
              <Button type="submit" disabled={busy || reason.trim().length < 5}>
                {busy
                  ? "Submitting…"
                  : proposed
                    ? `Retry ${remaining} rule${remaining === 1 ? "" : "s"}`
                    : `Create ${entries.length} proposals`}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              {proposed > 0 ? "Close" : "Cancel"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
