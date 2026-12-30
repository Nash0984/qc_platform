// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Confirms saved case facts and displays the original rules, arithmetic, and human decisions for an eligibility advisory.
 * @module components/app/case_eligibility_replay
 * @remarks
 * Data handled: protected case inputs and calculation evidence; no browser persistence.
 * Access: case read, assigned reviewer, and supervisory permissions are enforced by the server.
 */
import { useState } from "react";
import { api, money } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDateTime } from "@/lib/terms";
import { Banner, ErrorBox, Loading, Panel } from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProgramRuleFacts } from "./program_rule_facts";

interface RecordSummary {
  id: string;
  at: string;
  caseVersion: number;
  eligible: boolean | null;
  matchesReviewedInputs: boolean;
}

interface ReplayList {
  supported: boolean;
  program: string;
  usesSnapWorksheet: boolean;
  ruleChecks?: SourceAxiomCheck[];
  version: number;
  inputs?: Record<string, unknown>;
  message?: string;
  verification?: { verifiedAt: string };
  records: RecordSummary[];
}

interface SourceAxiomCheck {
  ruleId: string;
  title: string;
  program: string;
  jurisdiction: string;
  effective: { from: string; to?: string };
  source: {
    repository: string;
    sourceId: string;
    locator: string;
    versionSha256: string;
    sourceOccurrenceCount: number;
  };
  status:
    "verified" | "facts_missing" | "solver_unavailable" | "engine_mismatch";
  mappedFactUnits: Record<string, string>;
  missingFacts?: string[];
  result?: boolean;
  evaluatorResult?: unknown;
  solverResult?: unknown;
  proof?: { ruleSetHash: string; scriptSha256: string; rulesUsed: string[] };
  limitation: string;
}

interface Replay {
  exchangeId: string;
  advice: {
    caseVersion: number;
    verification: { evidenceReference: string };
    calculationHash: string;
    calculation: {
      kind?: "program_rules";
      program?: string;
      scope: { rulesInForceOn: string; jurisdiction?: string };
      inputs: Record<string, unknown>;
      result: {
        elig?: boolean;
        allot?: number;
        sourceAxioms?: SourceAxiomCheck[];
      };
      evaluations: unknown[];
      proofs: unknown[];
      rules: {
        id: string;
        title: string;
        jurisdiction: string;
        effective: unknown;
        source: unknown;
        origin?: {
          repository: string;
          sourceId: string;
          locator: string;
          versionSha256: string;
          sourceOccurrences?: unknown[];
        };
      }[];
    };
  };
  matched: boolean;
  problem?: string;
  decisions: {
    id: number;
    decision: "cleared" | "returned";
    decidedByName: string;
    decidedAt: string;
    reviewedCaseVersion: number;
  }[];
}

function Detail({ label, value }: { label: string; value: unknown }) {
  return (
    <details className="rounded border p-2">
      <summary className="cursor-pointer font-medium">{label}</summary>
      <pre
        tabIndex={0}
        role="region"
        aria-label={label}
        className="mt-2 max-h-80 overflow-auto whitespace-pre-wrap break-words text-xs"
      >
        {JSON.stringify(value, null, 2)}
      </pre>
    </details>
  );
}

export function CaseEligibilityReplay({
  caseId,
  caseVersion,
  editable,
  canLink,
  linkedId,
  onLink,
}: {
  caseId: string;
  caseVersion: number;
  editable: boolean;
  canLink: boolean;
  linkedId?: string;
  onLink: (id?: string) => void;
}) {
  const [selected, setSelected] = useState(
    () =>
      new URLSearchParams(location.hash.split("?")[1] ?? "").get(
        "eligibility",
      ) ?? "",
  );
  const [evidence, setEvidence] = useState("");
  const [saving, setSaving] = useState(false);
  const [verified, setVerified] = useState(false);
  const [problem, setProblem] = useState("");
  const root = `/api/cases/${encodeURIComponent(caseId)}`;
  const list = useApi<ReplayList>(`${root}/eligibility-replay`, [caseVersion]);
  const replay = useApi<Replay>(
    selected
      ? `${root}/eligibility-replay/${encodeURIComponent(selected)}`
      : null,
    [caseVersion],
  );
  const current =
    replay.data?.exchangeId === selected ? replay.data : undefined;
  const linked = list.data?.records.find((r) => r.id === linkedId);
  const active = list.data?.records.find((r) => r.id === selected);
  const verify = async () => {
    setSaving(true);
    setProblem("");
    setVerified(false);
    try {
      await api("POST", `${root}/eligibility-verification`, {
        version: list.data?.version ?? caseVersion,
        evidenceReference: evidence.trim(),
      });
      setEvidence("");
      setVerified(true);
      await list.reload();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  if (
    !selected &&
    ((list.loading && !list.data) || list.data?.supported === false)
  )
    return null;
  return (
    <Panel
      title={`${list.data?.program ?? "Program"} QC rule review`}
      className="mb-4"
      hint="Advisory evidence for this QC review. It cannot change a household’s benefits or decide the case."
    >
      {list.error && <ErrorBox e={list.error} />}
      {list.data?.supported && (
        <div className="space-y-3 text-sm">
          {list.data.message && <p>{list.data.message}</p>}
          {!list.data.usesSnapWorksheet && (
            <>
              <p>
                Each applicable rule is checked separately. These checks do not
                calculate a combined eligibility decision or a SNAP allotment.
              </p>
              {editable && (
                <ProgramRuleFacts
                  caseId={caseId}
                  version={list.data.version}
                  inputs={
                    (list.data.inputs ?? {}) as Record<
                      string,
                      {
                        value: number | boolean | string;
                        unit: string;
                      }
                    >
                  }
                  missing={(list.data.ruleChecks ?? []).flatMap(
                    (check) => check.missingFacts ?? [],
                  )}
                  onSaved={list.reload}
                />
              )}
              <Detail
                label="Current program rule checks"
                value={list.data.ruleChecks ?? []}
              />
              {!list.data.ruleChecks?.length && (
                <p>
                  No active boolean rules match this program, jurisdiction, and
                  sample date.
                </p>
              )}
            </>
          )}
          {editable && list.data.inputs && (
            <details className="space-y-2">
              <summary className="cursor-pointer font-medium">
                Verify the current case inputs
              </summary>
              <p>
                Compare the saved facts and their units with the case evidence
                and the applicable rule source. Record where you verified them;
                do not include personal numbers.
              </p>
              <Detail
                label="Current inputs and units"
                value={list.data.inputs}
              />
              <Label htmlFor="eligibility-evidence-reference">
                Evidence reference
              </Label>
              <Input
                id="eligibility-evidence-reference"
                value={evidence}
                maxLength={500}
                onChange={(e) => setEvidence(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void verify()}
                disabled={saving || evidence.trim().length < 5 || list.loading}
              >
                I verified these inputs
              </Button>
            </details>
          )}
          {problem && <Banner tone="bad">{problem}</Banner>}
          {verified && <p role="status">Verification recorded.</p>}
          {list.data.verification && (
            <p>
              Current inputs verified{" "}
              {fmtDateTime(list.data.verification.verifiedAt)}.{" "}
              <a href={`#/manual/${caseId}`} className="underline">
                Open case chat to calculate
              </a>
              .
            </p>
          )}
          {list.data.records.length > 0 ? (
            <div>
              <Label htmlFor="eligibility-replay">
                Replay a saved calculation
              </Label>
              <Select value={selected} onValueChange={setSelected}>
                <SelectTrigger
                  id="eligibility-replay"
                  className="ml-2 max-w-full"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="">Choose a calculation</SelectItem>
                  {list.data.records.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {fmtDateTime(r.at)} · version {r.caseVersion} ·{" "}
                      {r.eligible === null
                        ? "individual rule checks"
                        : r.eligible
                          ? "meets evaluated requirements"
                          : "does not meet evaluated requirements"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <p>No advisory calculation has been saved for this case.</p>
          )}
          {linked && (
            <p role="status">
              Calculation from {fmtDateTime(linked.at)} will be linked when you
              clear or return the review.{" "}
              <Button
                type="button"
                variant="link"
                size="sm"
                onClick={() => onLink(undefined)}
              >
                Remove link
              </Button>
            </p>
          )}
        </div>
      )}
      {selected && (
        <div className="mt-3 space-y-2 text-sm">
          {replay.loading ? (
            <Loading />
          ) : replay.error ? (
            <ErrorBox e={replay.error} />
          ) : (
            current && (
              <>
                <Banner tone={current.matched ? "ok" : "warn"}>
                  {current.matched
                    ? "The archived rules reproduced the saved result."
                    : current.problem}
                </Banner>
                <p>
                  Sample date {current.advice.calculation.scope.rulesInForceOn}{" "}
                  · Case version {current.advice.caseVersion} ·{" "}
                  {current.advice.calculation.kind === "program_rules" ? (
                    "Individual program rule checks; no combined eligibility decision or benefit amount."
                  ) : (
                    <>
                      {current.advice.calculation.result.elig
                        ? "Meets"
                        : "Does not meet"}{" "}
                      the evaluated requirements ·{" "}
                      {money(current.advice.calculation.result.allot!)}{" "}
                      calculated allotment.
                    </>
                  )}
                </p>
                <p>
                  Evidence reference:{" "}
                  {current.advice.verification.evidenceReference}
                </p>
                <Detail
                  label="Verified inputs and units"
                  value={current.advice.calculation.inputs}
                />
                <Detail
                  label="Rule versions and citations"
                  value={current.advice.calculation.rules.map((r) => ({
                    id: r.id,
                    title: r.title,
                    jurisdiction: r.jurisdiction,
                    effective: r.effective,
                    source: r.source,
                    origin: r.origin,
                  }))}
                />
                <section
                  aria-labelledby="captured-axiom-checks-heading"
                  className="space-y-2 rounded border p-3"
                >
                  <h3
                    id="captured-axiom-checks-heading"
                    className="font-semibold"
                  >
                    Captured source-rule checks
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    These rule checks do not decide a QC finding or change
                    benefits. A verified predicate is not a complete program
                    decision or proof of legal authority.
                  </p>
                  {current.advice.calculation.result.sourceAxioms?.length ? (
                    <ul className="space-y-3">
                      {current.advice.calculation.result.sourceAxioms.map(
                        (check) => (
                          <li
                            key={`${check.ruleId}-${check.source.versionSha256}`}
                            className="min-w-0 rounded border p-3"
                          >
                            <p className="break-words font-medium">
                              {check.title} · {check.ruleId}
                            </p>
                            <p className="mt-1 text-xs">
                              {check.program} · {check.jurisdiction} · in force{" "}
                              {check.effective.from}
                              {check.effective.to
                                ? ` through ${check.effective.to}`
                                : ""}
                            </p>
                            <p className="mt-1 text-xs">
                              {check.status === "verified"
                                ? check.result
                                  ? "Z3 verified: predicate satisfied."
                                  : "Z3 verified: predicate not satisfied."
                                : check.status === "facts_missing"
                                  ? "Not evaluated: mapped facts are missing."
                                  : check.status === "engine_mismatch"
                                    ? "Not verified: evaluator and Z3 disagree."
                                    : "Not verified: evaluator or Z3 unavailable."}
                            </p>
                            {check.missingFacts?.length ? (
                              <p className="mt-1 break-words text-xs">
                                Missing source facts:{" "}
                                {check.missingFacts.join(", ")}
                              </p>
                            ) : null}
                            {Object.keys(check.mappedFactUnits).length > 0 && (
                              <p className="mt-1 break-words text-xs">
                                Mapped units:{" "}
                                {Object.entries(check.mappedFactUnits)
                                  .map(([name, unit]) => `${name}: ${unit}`)
                                  .join("; ")}
                              </p>
                            )}
                            <p className="mt-1 break-all font-mono text-xs">
                              Source version SHA-256:{" "}
                              {check.source.versionSha256}
                            </p>
                            {check.proof && (
                              <p className="mt-1 break-all font-mono text-xs">
                                Solver script SHA-256:{" "}
                                {check.proof.scriptSha256}
                              </p>
                            )}
                            <p className="mt-2 text-xs text-muted-foreground">
                              {check.limitation}
                            </p>
                          </li>
                        ),
                      )}
                    </ul>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No active source predicates matched this case&apos;s
                      program, jurisdiction, and date.
                    </p>
                  )}
                </section>
                <Detail
                  label="Arithmetic, rule steps, and solver checks"
                  value={{
                    result: current.advice.calculation.result,
                    evaluations: current.advice.calculation.evaluations,
                    proofs: current.advice.calculation.proofs,
                    hash: current.advice.calculationHash,
                  }}
                />
                {current.decisions.length > 0 ? (
                  <ul className="list-disc pl-5">
                    {current.decisions.map((d) => (
                      <li key={d.id}>
                        {d.decidedByName}{" "}
                        {d.decision === "cleared" ? "cleared" : "returned"} the
                        QC review on {fmtDateTime(d.decidedAt)} after reviewing
                        case version {d.reviewedCaseVersion}.
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>
                    No supervisory decision has been linked to this calculation.
                  </p>
                )}
                {canLink &&
                  current.matched &&
                  active?.matchesReviewedInputs &&
                  linkedId !== current.exchangeId && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onLink(current.exchangeId)}
                    >
                      Link this calculation to my QC decision
                    </Button>
                  )}
                {active?.matchesReviewedInputs === false && (
                  <p>
                    This calculation does not use the case’s current verified
                    inputs. It is shown for historical review only.
                  </p>
                )}
              </>
            )
          )}
        </div>
      )}
    </Panel>
  );
}
