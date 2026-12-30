// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Displays a captured rule's original fields, citations and logic on demand.
 * @module pages/rules/source_inventory_record
 * @remarks
 * Data handled: captured policy records and source provenance, rendered as text.
 * Access: the source-detail API independently requires sign-in and config:read.
 */
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { api, errText, has } from "@/lib/api";
import type {
  CapturedRecord,
  CapturedRuleTestInfo,
  CapturedRuleTestResponse,
  CapturedRuleSourceDetail,
  CapturedRuleSourceField,
  InventoryGlossaryEntry,
} from "./source_inventory_types";
import { InventoryTerm } from "./source_inventory_glossary";

const pretty = (value: unknown) =>
  JSON.stringify(value, null, 2) ?? String(value);
const readableTerm = (value: string) =>
  value.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
const todayIso = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
};

function SourceFieldList({
  title,
  emptyText,
  fields,
  glossary,
}: {
  title: string;
  emptyText: string;
  fields: CapturedRuleSourceField[];
  glossary: InventoryGlossaryEntry[];
}) {
  return (
    <section aria-label={title} className="min-w-0">
      <h6 className="font-semibold">{title}</h6>
      {fields.length ? (
        <dl className="mt-2 space-y-3">
          {fields.map((field, index) => (
            <div
              key={`${field.path}-${index}`}
              className="min-w-0 rounded border p-2"
            >
              <dt className="break-all font-mono text-xs">
                {field.path}{" "}
                <span className="font-sans">
                  (
                  <InventoryTerm
                    termKey={field.termKey}
                    value={field.key}
                    glossary={glossary}
                  />
                  )
                </span>
              </dt>
              <dd>
                <pre className="mt-1 max-h-64 max-w-full overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-2 text-xs">
                  {pretty(field.value)}
                </pre>
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-1 text-sm text-muted-foreground">{emptyText}</p>
      )}
    </section>
  );
}

function SourceJson({ title, value }: { title: string; value: unknown }) {
  return (
    <details className="min-w-0 rounded border p-3">
      <summary className="cursor-pointer font-semibold">{title}</summary>
      <pre
        role="region"
        tabIndex={0}
        aria-label={title}
        className="mt-2 max-h-96 max-w-full overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-xs"
      >
        {pretty(value)}
      </pre>
    </details>
  );
}

export function SourceInventoryRecord({
  record,
  glossary,
}: {
  record: CapturedRecord;
  glossary: InventoryGlossaryEntry[];
}) {
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<CapturedRuleSourceDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [testInfo, setTestInfo] = useState<CapturedRuleTestInfo | null>(null);
  const [testInfoLoaded, setTestInfoLoaded] = useState(false);
  const [testInfoLoading, setTestInfoLoading] = useState(false);
  const [testInfoError, setTestInfoError] = useState("");
  const [testDate, setTestDate] = useState("");
  const [facts, setFacts] = useState<Record<string, string>>({});
  const [testSubmitting, setTestSubmitting] = useState(false);
  const [testError, setTestError] = useState("");
  const [testResult, setTestResult] = useState<CapturedRuleTestResponse | null>(
    null,
  );
  const [proposalReason, setProposalReason] = useState("");
  const [proposalSubmitting, setProposalSubmitting] = useState(false);
  const [proposalError, setProposalError] = useState("");
  const [proposalId, setProposalId] = useState("");
  const [testedInputs, setTestedInputs] = useState<{
    rulesInForceOn: string;
    facts: Record<string, number | boolean>;
  } | null>(null);
  const panelId = `source-record-${record.occurrenceId}`;

  const loadTestInfo = async () => {
    if (testInfoLoaded || testInfoLoading) return;
    setTestInfoLoading(true);
    setTestInfoError("");
    try {
      const result = await api<CapturedRuleTestInfo>(
        "GET",
        `/api/rules/inventory/records/${encodeURIComponent(record.occurrenceId)}/test-info`,
      );
      setTestInfo(result);
      setTestInfoLoaded(true);
      if (result.testable) {
        setTestDate((current) => {
          if (current) return current;
          return result.rule.sourceEffectiveFrom ?? todayIso();
        });
        setFacts(
          Object.fromEntries(
            Object.keys(result.rule.inputTypes).map((name) => [name, ""]),
          ),
        );
      }
    } catch (cause) {
      setTestInfoError(errText(cause));
    } finally {
      setTestInfoLoading(false);
    }
  };

  const toggleDetails = async () => {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    void loadTestInfo();
    if (detail || loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await api<CapturedRuleSourceDetail>(
        "GET",
        `/api/rules/inventory/records/${encodeURIComponent(record.occurrenceId)}`,
      );
      setDetail(result);
    } catch (cause) {
      setError(errText(cause));
    } finally {
      setLoading(false);
    }
  };

  const submitTest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!testInfo?.testable) return;
    setTestError("");
    setTestResult(null);
    const submittedFacts: Record<string, number | boolean> = {};
    for (const [name, kind] of Object.entries(testInfo.rule.inputTypes)) {
      const value = facts[name] ?? "";
      if (kind === "number") {
        const numberValue = Number(value);
        if (value.trim() === "" || !Number.isSafeInteger(numberValue)) {
          setTestError(`Enter a whole number for ${name}.`);
          return;
        }
        submittedFacts[name] = numberValue;
      } else {
        if (value !== "true" && value !== "false") {
          setTestError(`Choose true or false for ${name}.`);
          return;
        }
        submittedFacts[name] = value === "true";
      }
    }
    if (!testDate) {
      setTestError("Choose the date to test.");
      return;
    }
    const requestInputs = { rulesInForceOn: testDate, facts: submittedFacts };
    setTestSubmitting(true);
    setTestResult(null);
    setProposalError("");
    try {
      const result = await api<CapturedRuleTestResponse>(
        "POST",
        `/api/rules/inventory/records/${encodeURIComponent(record.occurrenceId)}/test`,
        requestInputs,
      );
      setTestResult(result);
      setTestedInputs(requestInputs);
    } catch (cause) {
      setTestError(errText(cause));
    } finally {
      setTestSubmitting(false);
    }
  };

  const submitProposal = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      !testInfo?.testable ||
      !testInfo.proposal.available ||
      !testResult ||
      proposalReason.trim().length < 5
    )
      return;
    setProposalSubmitting(true);
    setProposalError("");
    try {
      const result = await api<{ id: string }>("POST", "/api/rule-changes", {
        record: testInfo.proposal.record,
        reason: proposalReason.trim(),
      });
      setProposalId(result.id);
    } catch (cause) {
      setProposalError(errText(cause));
    } finally {
      setProposalSubmitting(false);
    }
  };

  return (
    <li className="min-w-0 rounded border p-3 text-sm">
      <h5 className="break-all font-semibold">{record.id}</h5>
      <p className="flex flex-wrap items-center gap-1">
        <InventoryTerm
          termKey={record.termKeys.program}
          value={record.program}
          glossary={glossary}
        />
        ·{" "}
        <InventoryTerm
          termKey={record.termKeys.jurisdiction}
          value={record.jurisdiction}
          glossary={glossary}
        />
        ·{" "}
        <InventoryTerm
          termKey={record.termKeys.kind}
          value={record.kind}
          displayValue={readableTerm(record.kind)}
          glossary={glossary}
        />
        ·{" "}
        <InventoryTerm
          termKey={record.termKeys.status}
          value={record.status}
          glossary={glossary}
        />
      </p>
      <p className="flex flex-wrap items-center gap-1">
        Representation:{" "}
        <InventoryTerm
          termKey={record.termKeys.representation}
          value={record.representation}
          displayValue={readableTerm(record.representation)}
          glossary={glossary}
        />
        . Source-declared product:{" "}
        {record.sourceDeclaredProduct && record.termKeys.product ? (
          <InventoryTerm
            termKey={record.termKeys.product}
            value={record.sourceDeclaredProduct}
            glossary={glossary}
          />
        ) : (
          "not specified"
        )}
        .
      </p>
      <p>
        Canonical program family: {record.canonicalProgram} (
        {record.mappingStatus}; {record.mappingBasis}). Original source program
        label remains {record.program}.
      </p>
      <p>
        Tax year declared in source:{" "}
        {record.declaredTaxYear ?? "Unknown / not recorded"}
      </p>
      <p>
        Effective {record.effective.from ?? "date not recorded"} through{" "}
        {record.effective.to ?? "open ended"}
      </p>
      <p className="break-all">
        {record.locator}#{record.jsonPointer}
      </p>
      <p>
        {record.matchesInstalledPayload
          ? "Exact payload also present in this runtime"
          : "No exact payload match in this runtime"}
        . Inspection: {record.inspection}.
      </p>
      <p className="break-all font-mono text-xs">
        Payload SHA-256: {record.contentSha256}
      </p>
      <p className="text-muted-foreground">
        Citation and logic fields are shown from the original source when
        expanded. The complete source record remains available even when its
        field names differ.
      </p>
      <Button
        type="button"
        variant="outline"
        className="mt-3"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => void toggleDetails()}
        disabled={loading}
      >
        {loading
          ? "Loading source record…"
          : expanded
            ? "Hide full source record"
            : error
              ? "Retry source record"
              : "Show citation, logic, and full record"}
      </Button>
      <section
        id={panelId}
        aria-label={`Full source details for ${record.id}`}
        hidden={!expanded}
        className="mt-4 min-w-0 space-y-4 border-t pt-4"
      >
        {expanded && (
          <>
            {loading && (
              <p role="status" className="text-muted-foreground">
                Loading the original source record…
              </p>
            )}
            {error && (
              <p role="alert" className="break-words text-destructive">
                {error}
              </p>
            )}
            {detail && (
              <>
                <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-2">
                  <SourceFieldList
                    title="Source citations and authority"
                    fields={detail.citationFields}
                    glossary={glossary}
                    emptyText="No separately named citation or authority field was found. Check the complete source record below; a source may express its citation in another field or in prose."
                  />
                  <SourceFieldList
                    title="Source logic and expressions"
                    fields={detail.logicFields}
                    glossary={glossary}
                    emptyText="No separately named logic field was found. Check the complete source record below; logic may use another representation or field name."
                  />
                </div>
                <dl className="grid min-w-0 grid-cols-1 gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold">
                      Source locator and pointer
                    </dt>
                    <dd className="break-all">
                      {detail.locator}#{detail.jsonPointer}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Captured value pointer</dt>
                    <dd className="break-all">
                      {detail.capturedValueJsonPointer}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Source file SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.sourceSha256 ?? "Not recorded"}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Captured value SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.capturedValueSha256}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold">Policy payload SHA-256</dt>
                    <dd className="break-all font-mono">
                      {detail.contentSha256}
                    </dd>
                  </div>
                </dl>
                {detail.sourceDocumentMetadata && (
                  <SourceJson
                    title="Source file context and attribution"
                    value={detail.sourceDocumentMetadata}
                  />
                )}
                <SourceJson
                  title="Complete original source record"
                  value={detail.sourceRecord}
                />
                {!detail.capturedValueIsSourceRecord && (
                  <SourceJson
                    title="Exact value at the captured source pointer"
                    value={detail.capturedValue}
                  />
                )}
                {!detail.policyPayloadIsCapturedValue && (
                  <SourceJson
                    title="Policy record inside the source wrapper"
                    value={detail.policyPayload}
                  />
                )}
              </>
            )}
            <section
              aria-labelledby={`${panelId}-test-heading`}
              className="min-w-0 rounded-md border border-l-4 border-l-primary/70 bg-muted/30 p-3 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Isolated evaluation
                  </p>
                  <h6
                    id={`${panelId}-test-heading`}
                    className="mt-1 text-base font-semibold"
                  >
                    Try this captured rule
                  </h6>
                  <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                    A test-only evaluation of this captured rule body. It does
                    not install policy and is not a full eligibility decision.
                  </p>
                  <p className="mt-1 max-w-3xl text-xs text-muted-foreground">
                    Use made-up test values. This does not create or save a
                    case.
                  </p>
                </div>
                {!testInfoLoaded && !testInfoLoading && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => void loadTestInfo()}
                  >
                    {testInfoError ? "Retry test details" : "Load test details"}
                  </Button>
                )}
              </div>
              {testInfoLoading && (
                <p
                  role="status"
                  className="mt-4 animate-pulse rounded bg-muted p-3 text-sm"
                >
                  Checking whether this captured rule can be tested…
                </p>
              )}
              {testInfoError && (
                <div className="mt-4 rounded border border-destructive/50 p-3">
                  <p
                    role="alert"
                    className="break-words text-sm text-destructive"
                  >
                    {testInfoError}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-2"
                    onClick={() => void loadTestInfo()}
                  >
                    Try loading test details again
                  </Button>
                </div>
              )}
              {testInfo && !testInfo.testable && (
                <p className="mt-4 rounded border p-3 text-sm" role="status">
                  This source rule cannot be tested: {testInfo.reason}
                </p>
              )}
              {testInfo?.testable && (
                <>
                  <dl className="mt-4 grid min-w-0 grid-cols-1 gap-x-6 gap-y-3 rounded bg-background/70 p-3 text-sm sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="font-semibold">Rule and program</dt>
                      <dd className="mt-1 break-words">
                        {testInfo.rule.title} · {testInfo.rule.program}
                      </dd>
                      <dd className="break-words text-muted-foreground">
                        Program mapping:{" "}
                        {testInfo.proposal.programMapping.mappingStatus ===
                        "mapped"
                          ? `${testInfo.proposal.programMapping.canonicalProgram} (${testInfo.proposal.programMapping.mappingBasis})`
                          : testInfo.proposal.programMapping.canonicalProgram}
                      </dd>
                      <dd className="break-words text-muted-foreground">
                        {testInfo.rule.ruleId}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">
                        Jurisdiction and citation
                      </dt>
                      <dd className="mt-1 break-words">
                        {testInfo.rule.jurisdiction}
                      </dd>
                      <dd className="break-words">{testInfo.rule.citation}</dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-semibold">Source effective dates</dt>
                      <dd className="mt-1 break-words">
                        {testInfo.rule.sourceEffectiveFrom ??
                          "Start date not recorded"}
                        {" — "}
                        {testInfo.rule.sourceEffectiveTo ??
                          "End date not recorded"}
                      </dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-semibold">Exact source evidence</dt>
                      <dd className="mt-1 break-all">
                        {testInfo.rule.sourceId} · {testInfo.rule.locator}#
                        {testInfo.rule.jsonPointer}
                      </dd>
                      <dd className="mt-1 break-all font-mono text-xs">
                        Captured payload SHA-256: {testInfo.rule.contentSha256}
                      </dd>
                    </div>
                  </dl>
                  <form
                    className="mt-4 space-y-4"
                    onSubmit={(event) => void submitTest(event)}
                  >
                    <div className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <Label
                          htmlFor={`${panelId}-test-date`}
                          className="mb-1 block font-semibold"
                        >
                          Rules in force on
                        </Label>
                        <Input
                          id={`${panelId}-test-date`}
                          className="min-h-11 w-full"
                          type="date"
                          required
                          value={testDate}
                          onChange={(event) => setTestDate(event.target.value)}
                        />
                        <p className="mt-1 text-xs text-muted-foreground">
                          The selected date is only a test input. Source period:{" "}
                          {testInfo.rule.sourceEffectiveFrom ?? "not recorded"}{" "}
                          to {testInfo.rule.sourceEffectiveTo ?? "not recorded"}
                          .
                          {(!testInfo.rule.sourceEffectiveFrom ||
                            !testInfo.rule.sourceEffectiveTo) &&
                            " At least one source effective date is not recorded; this date does not fill that evidence gap."}
                        </p>
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold">Rule inputs</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          Enter values as defined by the rule. No units are
                          supplied.
                        </p>
                        <div className="mt-2 grid grid-cols-1 gap-3">
                          {Object.entries(testInfo.rule.inputTypes).map(
                            ([name, kind], index) => (
                              <div key={name} className="min-w-0">
                                <Label
                                  htmlFor={`${panelId}-fact-${index}`}
                                  className="mb-1 block break-words font-medium"
                                >
                                  {name}{" "}
                                  <span className="font-normal text-muted-foreground">
                                    ({kind})
                                  </span>
                                </Label>
                                {kind === "number" ? (
                                  <Input
                                    id={`${panelId}-fact-${index}`}
                                    className="min-h-11 w-full"
                                    type="number"
                                    step="1"
                                    required
                                    value={facts[name] ?? ""}
                                    onChange={(event) =>
                                      setFacts((current) => ({
                                        ...current,
                                        [name]: event.target.value,
                                      }))
                                    }
                                  />
                                ) : (
                                  <Select
                                    value={facts[name] ?? ""}
                                    onValueChange={(next) =>
                                      setFacts((current) => ({
                                        ...current,
                                        [name]: next,
                                      }))
                                    }
                                  >
                                    <SelectTrigger
                                      id={`${panelId}-fact-${index}`}
                                      className="min-h-11 w-full"
                                      required
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem value="">
                                        Choose a value
                                      </SelectItem>
                                      <SelectItem value="true">true</SelectItem>
                                      <SelectItem value="false">
                                        false
                                      </SelectItem>
                                    </SelectContent>
                                  </Select>
                                )}
                              </div>
                            ),
                          )}
                          {Object.keys(testInfo.rule.inputTypes).length ===
                            0 && (
                            <p className="text-sm text-muted-foreground">
                              This rule declares no fact inputs.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                    {testError && (
                      <p
                        role="alert"
                        className="break-words text-sm text-destructive"
                      >
                        {testError}
                      </p>
                    )}
                    <Button
                      type="submit"
                      className="w-full sm:w-auto"
                      disabled={testSubmitting}
                    >
                      {testSubmitting
                        ? "Evaluating captured rule…"
                        : "Run test only"}
                    </Button>
                  </form>
                  {testResult && testedInputs && (
                    <section
                      aria-label="Captured rule test result"
                      aria-live="polite"
                      className="mt-5 min-w-0 border-t pt-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <p className="font-semibold">
                          Test result and solver evidence
                        </p>
                        <span className="rounded border px-2 py-1 text-xs font-semibold">
                          Test only · not installed
                        </span>
                      </div>
                      <p className="mt-2 text-sm">
                        Test date:{" "}
                        <span className="font-mono">
                          {testedInputs.rulesInForceOn}
                        </span>
                        {" · "}date basis: {testResult.testDateBasis}
                      </p>
                      <div className="mt-3 grid min-w-0 grid-cols-1 gap-3 lg:grid-cols-2">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">
                            Exact inputs submitted
                          </p>
                          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-background p-3 text-xs">
                            {pretty(testedInputs)}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">
                            Evaluation result
                          </p>
                          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-background p-3 text-xs">
                            {pretty(testResult.result)}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">Trace</p>
                          <pre className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-background p-3 text-xs">
                            {pretty(testResult.trace)}
                          </pre>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold">Solver proof</p>
                          <dl className="mt-1 space-y-2 rounded bg-background p-3 text-xs">
                            <div>
                              <dt className="font-semibold">Agreement</dt>
                              <dd className="break-all">
                                {testResult.agreement}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-semibold">Rule-set hash</dt>
                              <dd className="break-all font-mono">
                                {testResult.proof.ruleSetHash}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-semibold">Script SHA-256</dt>
                              <dd className="break-all font-mono">
                                {testResult.proof.scriptSha256}
                              </dd>
                            </div>
                            <div>
                              <dt className="font-semibold">Rules used</dt>
                              <dd className="break-words">
                                {pretty(testResult.proof.rulesUsed)}
                              </dd>
                            </div>
                          </dl>
                        </div>
                      </div>
                      <div className="mt-3 rounded border p-3 text-xs">
                        <p className="font-semibold">
                          Evidence bound to this test
                        </p>
                        <p className="mt-1 break-all">
                          {testResult.evidence.sourceId} ·{" "}
                          {testResult.evidence.locator}#
                          {testResult.evidence.jsonPointer}
                        </p>
                        <p className="mt-1 break-all font-mono">
                          Content SHA-256: {testResult.evidence.contentSha256}
                        </p>
                        <p className="mt-1">
                          Source effective period:{" "}
                          {testResult.evidence.sourceEffectiveFrom ??
                            "not recorded"}
                          {" — "}
                          {testResult.evidence.sourceEffectiveTo ??
                            "not recorded"}
                        </p>
                      </div>
                      <p className="mt-3 text-sm text-muted-foreground">
                        {testResult.limitation}
                      </p>
                      <p className="mt-2 text-sm font-medium">
                        This is not an official agency eligibility decision.
                      </p>
                    </section>
                  )}
                  {has("param:propose") && (
                    <section
                      aria-labelledby={`${panelId}-proposal-heading`}
                      className="mt-5 min-w-0 rounded-md border p-3 sm:p-5"
                    >
                      <h6
                        id={`${panelId}-proposal-heading`}
                        className="font-semibold"
                      >
                        Add captured logic to QC rules
                      </h6>
                      <p className="mt-1 text-sm text-muted-foreground">
                        This creates a rule proposal from the captured
                        expression. It remains inactive until approved, and it
                        is only one predicate—not a complete eligibility
                        decision. Solver agreement does not verify legal
                        authority or current law.
                      </p>
                      {!testInfo.proposal.available ? (
                        <p
                          role="status"
                          className="mt-3 rounded border p-3 text-sm"
                        >
                          This source cannot be proposed yet:{" "}
                          {testInfo.proposal.reason}
                        </p>
                      ) : proposalId ? (
                        <p
                          role="status"
                          className="mt-3 rounded border p-3 text-sm"
                        >
                          Proposal created ({proposalId}). It is not active.
                          Review it under Rules → Changes, test it there, and
                          approve it to add the rule data to the database.
                        </p>
                      ) : testResult ? (
                        <form
                          className="mt-3 space-y-3"
                          onSubmit={(event) => void submitProposal(event)}
                        >
                          <p className="break-all text-sm">
                            The source date is{" "}
                            {testInfo.rule.sourceEffectiveFrom}; program label
                            maps to{" "}
                            {testInfo.proposal.programMapping.canonicalProgram}
                            {". Source: "}
                            {testInfo.rule.sourceId}
                            {"#"}
                            {testInfo.rule.jsonPointer}
                            {"."}
                          </p>
                          <Label
                            htmlFor={`${panelId}-proposal-reason`}
                            className="block font-semibold"
                          >
                            Why propose this rule?
                          </Label>
                          <Textarea
                            id={`${panelId}-proposal-reason`}
                            required
                            minLength={5}
                            maxLength={2000}
                            value={proposalReason}
                            onChange={(event) =>
                              setProposalReason(event.target.value)
                            }
                            disabled={proposalSubmitting}
                            className="min-h-24 w-full rounded-sm border bg-background p-3 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                            placeholder="Describe how this captured rule should be maintained in QC."
                          />
                          {proposalError && (
                            <p
                              role="alert"
                              className="text-sm text-destructive"
                            >
                              {proposalError}
                            </p>
                          )}
                          <Button
                            type="submit"
                            disabled={
                              proposalSubmitting ||
                              proposalReason.trim().length < 5
                            }
                          >
                            {proposalSubmitting
                              ? "Creating proposal…"
                              : "Create rule proposal"}
                          </Button>
                        </form>
                      ) : (
                        <p role="status" className="mt-3 text-sm">
                          Run the source test first. A proposal requires a
                          source effective start date and a mapped program
                          label.
                        </p>
                      )}
                    </section>
                  )}
                </>
              )}
            </section>
          </>
        )}
      </section>
    </li>
  );
}
