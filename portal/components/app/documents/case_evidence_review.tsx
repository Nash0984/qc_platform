// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows applicable evidence standards, decisions and verified wage applications on a case.
 * @module components/app/documents/case_evidence_review
 * @remarks
 * Data handled: wage facts, case calculation history, and verification references.
 * Access: the server enforces case access, verification, and application permissions.
 */
import {useState} from 'react';
import {api, errText, money, type CaseDocument} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {ErrorBox, Loading, Panel} from '@/components/app/bits';
import {downloadCaseDocument} from './document_files';
import {EvidenceDecision, evidenceOutcomes} from './case_evidence_decision';
import type {EvidenceSheet as Sheet} from '../../../../contracts/case_evidence';
function EvidenceHistory({sheet}: {sheet: Sheet}) {
  return (
    <details className="mt-4">
      <summary className="cursor-pointer font-medium">
        Evidence decisions and calculation history ({sheet.reviews.length})
      </summary>
      {!sheet.reviews.length && (
        <p className="text-sm">No decisions recorded.</p>
      )}
      {sheet.reviews.map(r => (
        <div
          key={r.id}
          className="mt-3 space-y-1 break-words rounded border p-3 text-sm"
        >
          <p>
            <strong>
              {evidenceOutcomes.find(x => x.value === r.outcome)?.label}
            </strong>{' '}
            · {r.reviewer_name ?? r.reviewed_by} ·{' '}
            {new Date(r.reviewed_at).toLocaleString()} · Case version{' '}
            {r.case_version}
          </p>
          <p>
            {r.rule_version.citation} · {r.rule_version.jurisdiction} ·
            Effective {r.rule_version.effective.from}
            {r.rule_version.effective.to
              ? ` through ${r.rule_version.effective.to}`
              : ''}
          </p>
          <p>{r.reason}</p>
          {r.source.kind === 'document' ? (
            <>
              <p>
                {r.source.title} · Version {r.source.version}
                {r.source.page ? ` · Page ${r.source.page}` : ''}
              </p>
              <Button
                variant="link"
                className="px-0"
                onClick={() => {
                  if (r.source.kind === 'document')
                    void downloadCaseDocument(
                      r.source.documentId,
                      r.source.version,
                    );
                }}
              >
                Download reviewed version {r.source.version}
              </Button>
              {r.source.extraction && (
                <p>
                  Original suggestion:{' '}
                  {money(r.source.extraction.suggestion.grossPayCents)} paid{' '}
                  {r.source.extraction.suggestion.paidOn}.
                </p>
              )}
            </>
          ) : (
            <p>
              Employer verification: {r.source.reference} ·{' '}
              {r.source.observedOn}
            </p>
          )}
          {r.fact && (
            <>
              <p>
                Confirmed: {money(r.fact.amountCents)} per month,{' '}
                {r.fact.periodStart} through {r.fact.periodEnd}.
              </p>
              {r.fact.payment && (
                <p>
                  Reviewed payment: {money(r.fact.payment.grossPayCents)} on{' '}
                  {r.fact.payment.paidOn}.
                </p>
              )}
            </>
          )}
          {sheet.applications
            .filter(a => a.review_id === r.id)
            .map(a => (
              <details key={a.case_version} className="mt-2">
                <summary className="cursor-pointer">
                  Calculation saved at case version {a.case_version}
                </summary>
                <p>
                  Applied by {a.applier_name ?? a.applied_by} on{' '}
                  {new Date(a.applied_at).toLocaleString()}, from case version{' '}
                  {a.calculation.previousCaseVersion}.
                </p>
                <p>
                  QC calculation: gross earned income{' '}
                  {money(a.calculation.result.b.L[1])}; allotment{' '}
                  {money(a.calculation.result.b.allot)}.
                </p>
                {a.frozen_rounds?.map(round => (
                  <p key={round.round}>
                    Used in cleared review round {round.round} (
                    {new Date(round.frozenAt).toLocaleDateString()}), case
                    version {round.calculation.previousCaseVersion}. The cleared
                    QC allotment was {money(round.calculation.result.b.allot)}.
                  </p>
                ))}
                <ul className="list-disc pl-5">
                  {a.calculation.ruleVersions.map(t => (
                    <li key={t.id}>
                      {t.title} · {t.citation} · {t.jurisdiction} · Effective{' '}
                      {t.effective.from}
                      {t.effective.to ? ` through ${t.effective.to}` : ''}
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
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [confirm, setConfirm] = useState<string | null>(null);
  const sheet = query.data;
  const refresh = () => {
    void query.reload();
    changed();
  };
  const apply = async (reviewId: string) => {
    if (!sheet) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await api('POST', `${path}/apply`, {
        reviewId,
        caseVersion: sheet.caseVersion,
      });
      setConfirm(null);
      setStatus(
        'Confirmed figure applied. The computation still needs the case reviewer’s acceptance.',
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
            Rules for{' '}
            {sheet.scope.jurisdiction ?? 'the configured jurisdiction'} on{' '}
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
                ? 'Unresolved: no supported, approved evidence requirement is in force for this case.'
                : 'Unresolved: rule-driven wage verification does not cover this case type.'}
            </p>
          )}
          {!!sheet.unresolved.length && (
            <p className="mt-2 break-words text-sm">
              Unresolved standards: {sheet.unresolved.join(', ')}.
            </p>
          )}
          {sheet.requirements.map(rule => {
            const latest = sheet.reviews.find(r => r.rule_id === rule.id);
            const source = latest?.source;
            const current =
              source?.kind !== 'document' ||
              docs.some(
                d =>
                  d.id === source.documentId &&
                  d.versions.at(-1)?.version === source.version &&
                  !d.versions.at(-1)?.disposed &&
                  d.state !== 'superseded',
              );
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
                  {rule.citation} · {rule.jurisdiction} · Effective{' '}
                  {rule.effective.from}
                  {rule.effective.to ? ` through ${rule.effective.to}` : ''}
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
                      ? 'Re-verification required: the evidence or governing standard changed.'
                      : `Latest decision: ${evidenceOutcomes.find(x => x.value === latest.outcome)?.label}. ${latest.id === sheet.appliedReviewId ? 'Applied to the case calculation.' : 'Not applied to the case calculation.'}`}
                  </p>
                )}
                {sheet.canVerify && (
                  <EvidenceDecision
                    key={`${rule.digest}:${docs.map(d => `${d.id}:${d.versions.at(-1)?.version}:${d.versions.at(-1)?.disposed}`).join(',')}`}
                    path={path}
                    rule={rule}
                    sheet={sheet}
                    docs={docs}
                    saved={refresh}
                  />
                )}
                {sheet.canApply &&
                  applicable &&
                  latest.id !== sheet.appliedReviewId &&
                  (confirm === latest.id ? (
                    <div className="space-y-2 rounded border p-3">
                      <p className="text-sm">
                        Replace the current QC wage figure of{' '}
                        {money(sheet.currentAmountCents)} with{' '}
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
