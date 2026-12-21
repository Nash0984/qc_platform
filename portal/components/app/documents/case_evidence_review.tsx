// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows applicable evidence standards, decisions and verified wage applications on a case.
 * @module components/app/documents/case_evidence_review
 * @remarks
 * Data handled: wage facts, case calculation history, and verification references.
 * Access: the server enforces case access, verification, and application permissions.
 */
import { useState } from "react";
import { api, errText, money, type CaseDocument } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { ErrorBox, Loading, Panel } from "@/components/app/bits";
import { downloadCaseDocument } from "./document_files";
import { EvidenceDecision, evidenceOutcomes } from "./case_evidence_decision";
import { frequencyLabels } from "./wage_evidence_source_fields";
import type {
  EvidenceSheet as Sheet,
  EvidenceSource,
} from "../../../../contracts/case_evidence";

function SourceHistory({ source }: { source: EvidenceSource }) {
  const observation = source.observation;
  const [downloadError, setDownloadError] = useState("");
  return (
    <li className="space-y-1">
      {(!!source.employerName || !!source.payFrequency) && (
        <p>
          {source.employerName}
          {source.employerName && source.payFrequency ? " · " : ""}
          {source.payFrequency && frequencyLabels[source.payFrequency]}
        </p>
      )}
      {source.kind === "document" ? (
        <>
          <p>
            {source.title} · Version {source.version}
            {source.page ? ` · Page ${source.page}` : ""}
          </p>
          {(!!source.declaredPeriodStart || !!source.declaredPeriodEnd) && (
            <p>
              Declared period: {source.declaredPeriodStart ?? "not supplied"} to{" "}
              {source.declaredPeriodEnd ?? "not supplied"}.
            </p>
          )}
          <Button
            variant="link"
            className="px-0"
            onClick={() => {
              setDownloadError("");
              void downloadCaseDocument(
                source.documentId,
                source.version,
              ).catch((e) => setDownloadError(errText(e)));
            }}
          >
            Download reviewed version {source.version}
          </Button>
          {downloadError && (
            <p role="alert" className="text-bad">
              {downloadError}
            </p>
          )}
          {source.extraction && (
            <p>
              Original suggestion:{" "}
              {money(source.extraction.suggestion.grossPayCents)} paid{" "}
              {source.extraction.suggestion.paidOn}.
            </p>
          )}
        </>
      ) : (
        <p>
          Employer verification: {source.reference} · {source.observedOn}
        </p>
      )}
      {observation?.unit === "cents/payment" && (
        <p>
          Reviewed payment: {money(observation.grossPayCents)} on{" "}
          {observation.paidOn}.
          {observation.periodStart &&
            ` Pay period: ${observation.periodStart} through ${observation.periodEnd}.`}
        </p>
      )}
      {observation?.unit === "cents/month" && (
        <p>
          Source monthly amount: {money(observation.amountCents)} per month,{" "}
          {observation.periodStart} through {observation.periodEnd}.
        </p>
      )}
      {source.carriedFrom && (
        <p>Carried forward from the preceding decision.</p>
      )}
    </li>
  );
}
function EvidenceHistory({ sheet }: { sheet: Sheet }) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer font-medium">
        Evidence decisions and calculation history ({sheet.reviews.length})
      </summary>
      {!sheet.reviews.length && (
        <p className="text-sm">No decisions recorded.</p>
      )}
      {sheet.reviews.map((r) => (
        <div
          key={r.id}
          className="mt-3 space-y-1 break-words rounded border p-3 text-sm"
        >
          <p>
            <strong>
              {evidenceOutcomes.find((x) => x.value === r.outcome)?.label}
            </strong>{" "}
            · {r.reviewer_name ?? r.reviewed_by} ·{" "}
            {new Date(r.reviewed_at).toLocaleString()} · Case version{" "}
            {r.case_version}
          </p>
          <p>
            {r.rule_version.citation} · {r.rule_version.jurisdiction} ·
            Effective {r.rule_version.effective.from}
            {r.rule_version.effective.to
              ? ` through ${r.rule_version.effective.to}`
              : ""}
          </p>
          {r.withdrawnSource ? (
            <p>
              Historical decision: a scan it relied on was withdrawn from this
              case. Review the evidence again before relying on this decision.
            </p>
          ) : (
            <p>{r.reason}</p>
          )}
          <ol
            className="list-decimal space-y-2 pl-5"
            aria-label="Reviewed wage sources"
          >
            {r.sources.map((source, i) => (
              <SourceHistory key={i} source={source} />
            ))}
          </ol>
          {r.fact && (
            <p>
              Confirmed: {money(r.fact.amountCents)} per month,{" "}
              {r.fact.periodStart} through {r.fact.periodEnd}.
            </p>
          )}
          {sheet.applications
            .filter((a) => a.review_id === r.id)
            .map((a) => (
              <details key={a.case_version} className="mt-2">
                <summary className="cursor-pointer">
                  Calculation saved at case version {a.case_version}
                </summary>
                <p>
                  Applied by {a.applier_name ?? a.applied_by} on{" "}
                  {new Date(a.applied_at).toLocaleString()}, from case version{" "}
                  {a.calculation.previousCaseVersion}.
                </p>
                <p>
                  QC calculation: gross earned income{" "}
                  {money(a.calculation.result.b.L[1])}; allotment{" "}
                  {money(a.calculation.result.b.allot)}.
                </p>
                {a.frozen_rounds?.map((round) => (
                  <p key={round.round}>
                    Used in cleared review round {round.round} (
                    {new Date(round.frozenAt).toLocaleDateString()}), case
                    version {round.calculation.previousCaseVersion}. The cleared
                    QC allotment was {money(round.calculation.result.b.allot)}.
                  </p>
                ))}
                <ul className="list-disc pl-5">
                  {a.calculation.ruleVersions.map((t) => (
                    <li key={t.id}>
                      {t.title} · {t.citation} · {t.jurisdiction} · Effective{" "}
                      {t.effective.from}
                      {t.effective.to ? ` through ${t.effective.to}` : ""}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
        </div>
      ))}
    </details>
  );
}

export function CaseEvidenceReview({
  caseId,
  docs,
  revision,
  changed,
  blocked,
}: {
  caseId: string;
  docs: CaseDocument[];
  revision: number;
  changed: () => void;
  blocked?: string | null;
}) {
  const path = `/api/cases/${caseId}/evidence-review`;
  const query = useApi<Sheet>(path, [revision]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const sheet = query.data;
  const refresh = () => {
    void query.reload();
    changed();
  };
  const apply = async (reviewId: string) => {
    if (!sheet) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      await api("POST", `${path}/apply`, {
        reviewId,
        caseVersion: sheet.caseVersion,
      });
      setConfirm(null);
      setStatus(
        "Confirmed figure applied. The computation still needs the case reviewer’s acceptance.",
      );
      refresh();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Rule-driven evidence review">
      {query.error ? (
        <ErrorBox e={query.error} />
      ) : !sheet ? (
        <Loading />
      ) : (
        <>
          <p className="text-sm">
            Rules for{" "}
            {sheet.scope.jurisdiction ?? "the configured jurisdiction"} on{" "}
            {sheet.scope.rulesInForceOn}.
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Staff can review evidence without automatic reading. An unresolved
            verification is not an eligibility or disposition decision.
          </p>
          {blocked && (
            <p role="alert" className="mt-2 text-sm text-bad">
              {blocked}
            </p>
          )}
          {!sheet.requirements.length && (
            <p className="mt-2 text-sm">
              {sheet.supported
                ? "Unresolved: no supported, approved evidence requirement is in force for this case."
                : "Unresolved: rule-driven wage verification does not cover this case type."}
            </p>
          )}
          {!!sheet.unresolved.length && (
            <p className="mt-2 break-words text-sm">
              Unresolved standards: {sheet.unresolved.join(", ")}.
            </p>
          )}
          {sheet.requirements.map((rule) => {
            const latest = sheet.reviews.find((r) => r.rule_id === rule.id);
            const current =
              !latest?.withdrawnSource &&
              (latest?.sources.every(
                (source) =>
                  source.kind !== "document" ||
                  docs.some(
                    (d) =>
                      d.id === source.documentId &&
                      d.versions.at(-1)?.version === source.version &&
                      d.versions.at(-1)?.contentHash === source.contentHash &&
                      !d.versions.at(-1)?.disposed &&
                      !["superseded", "disposed"].includes(d.state),
                  ),
              ) ??
                false);
            const applicable =
              !!latest?.fact &&
              latest.rule_version.digest === rule.digest &&
              current;
            return (
              <section
                key={rule.id}
                className="mt-4 space-y-2 rounded border p-3"
              >
                <h3 className="font-semibold">{rule.title}</h3>
                <p className="text-sm">{rule.instructions}</p>
                <p className="text-sm">
                  {rule.citation} · {rule.jurisdiction} · Effective{" "}
                  {rule.effective.from}
                  {rule.effective.to ? ` through ${rule.effective.to}` : ""}
                </p>
                <details>
                  <summary className="cursor-pointer text-sm">
                    Read the cited passage
                  </summary>
                  <blockquote className="mt-1 border-l pl-3 text-sm">
                    {rule.quote}
                  </blockquote>
                </details>
                {latest && (
                  <p className="text-sm">
                    {!current || latest.rule_version.digest !== rule.digest
                      ? "Re-verification required: the evidence or governing standard changed."
                      : `Latest decision: ${evidenceOutcomes.find((x) => x.value === latest.outcome)?.label}. ${latest.id === sheet.appliedReviewId ? "Applied to the case calculation." : "Not applied to the case calculation."}`}
                  </p>
                )}
                {sheet.canVerify && (
                  <EvidenceDecision
                    key={`${caseId}:${sheet.caseVersion}:${rule.digest}:${docs.map((d) => `${d.id}:${d.state}:${d.versions.at(-1)?.version}:${d.versions.at(-1)?.contentHash}:${d.versions.at(-1)?.disposed}`).join(",")}`}
                    path={path}
                    rule={rule}
                    sheet={sheet}
                    docs={docs}
                    latest={latest}
                    saved={refresh}
                  />
                )}
                {sheet.canApply &&
                  applicable &&
                  latest.id !== sheet.appliedReviewId &&
                  (confirm === latest.id ? (
                    <div className="space-y-2 rounded border p-3">
                      <p className="text-sm">
                        Replace the current QC wage figure of{" "}
                        {money(sheet.currentAmountCents)} with{" "}
                        {money(latest.fact!.amountCents)} per month? This does
                        not clear the case or record its disposition.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={busy}
                          onClick={() => void apply(latest.id)}
                        >
                          Apply confirmed figure
                        </Button>
                        <Button
                          disabled={busy}
                          variant="outline"
                          onClick={() => setConfirm(null)}
                        >
                          Keep current figure
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button
                      variant="outline"
                      onClick={() => setConfirm(latest.id)}
                    >
                      Review change to calculation
                    </Button>
                  ))}
              </section>
            );
          })}
          {status && (
            <p role="status" className="text-sm">
              {status}
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-bad">
              {error}
            </p>
          )}
          <EvidenceHistory sheet={sheet} />
        </>
      )}
    </Panel>
  );
}
