// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Confirms saved case facts and displays the original rules, arithmetic, and human decisions for an eligibility advisory.
 * @module components/app/case_eligibility_replay
 * @remarks
 * Data handled: protected case inputs and calculation evidence; no browser persistence.
 * Access: case read, assigned reviewer, and supervisory permissions are enforced by the server.
 */
import {useState} from 'react';
import {api, money} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {fmtDateTime} from '@/lib/terms';
import {Banner, ErrorBox, Loading, Panel} from '@/components/app/bits';
import {Button} from '@/components/ui/button';
import {Label} from '@/components/ui/label';
import {Input} from '@/components/ui/input';

interface RecordSummary {
  id: string;
  at: string;
  caseVersion: number;
  eligible: boolean;
  matchesReviewedInputs: boolean;
}

interface ReplayList {
  supported: boolean;
  version: number;
  inputs?: Record<string, unknown>;
  message?: string;
  verification?: {verifiedAt: string};
  records: RecordSummary[];
}

interface Replay {
  exchangeId: string;
  advice: {
    caseVersion: number;
    verification: {evidenceReference: string};
    calculationHash: string;
    calculation: {
      scope: {rulesInForceOn: string; jurisdiction?: string};
      inputs: Record<string, unknown>;
      result: {elig: boolean; allot: number};
      evaluations: unknown[];
      proofs: unknown[];
      rules: {
        id: string;
        title: string;
        jurisdiction: string;
        effective: unknown;
        source: unknown;
      }[];
    };
  };
  matched: boolean;
  problem?: string;
  decisions: {
    id: number;
    decision: 'cleared' | 'returned';
    decidedByName: string;
    decidedAt: string;
    reviewedCaseVersion: number;
  }[];
}

function Detail({label, value}: {label: string; value: unknown}) {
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
      new URLSearchParams(location.hash.split('?')[1] ?? '').get(
        'eligibility',
      ) ?? '',
  );
  const [evidence, setEvidence] = useState('');
  const [saving, setSaving] = useState(false);
  const [verified, setVerified] = useState(false);
  const [problem, setProblem] = useState('');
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
  const linked = list.data?.records.find(r => r.id === linkedId);
  const active = list.data?.records.find(r => r.id === selected);
  const verify = async () => {
    setSaving(true);
    setProblem('');
    setVerified(false);
    try {
      await api('POST', `${root}/eligibility-verification`, {
        version: caseVersion,
        evidenceReference: evidence.trim(),
      });
      setEvidence('');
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
      title="SNAP eligibility calculation"
      className="mb-4"
      hint="Advisory evidence for this QC review. It cannot change a household’s benefits or decide the case."
    >
      {list.error && <ErrorBox e={list.error} />}
      {list.data?.supported && (
        <div className="space-y-3 text-sm">
          {list.data.message && <p>{list.data.message}</p>}
          {editable && list.data.inputs && (
            <details className="space-y-2">
              <summary className="cursor-pointer font-medium">
                Verify the current case inputs
              </summary>
              <p>
                Compare the saved income, expenses, resources, and member facts
                with the case evidence. Record where you verified them; do not
                include personal numbers.
              </p>
              <Detail
                label="Current inputs (amounts in cents)"
                value={list.data.inputs}
              />
              <Label htmlFor="eligibility-evidence-reference">
                Evidence reference
              </Label>
              <Input
                id="eligibility-evidence-reference"
                value={evidence}
                maxLength={500}
                onChange={e => setEvidence(e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void verify()}
                disabled={
                  saving ||
                  evidence.trim().length < 5 ||
                  list.loading ||
                  list.data.version !== caseVersion
                }
              >
                I verified these inputs
              </Button>
            </details>
          )}
          {problem && <Banner tone="bad">{problem}</Banner>}
          {verified && <p role="status">Verification recorded.</p>}
          {list.data.verification && (
            <p>
              Current inputs verified{' '}
              {fmtDateTime(list.data.verification.verifiedAt)}.{' '}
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
              <select
                id="eligibility-replay"
                className="ml-2 max-w-full rounded border p-1"
                value={selected}
                onChange={e => setSelected(e.target.value)}
              >
                <option value="">Choose a calculation</option>
                {list.data.records.map(r => (
                  <option key={r.id} value={r.id}>
                    {fmtDateTime(r.at)} · version {r.caseVersion} ·{' '}
                    {r.eligible ? 'meets' : 'does not meet'} evaluated
                    requirements
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <p>No advisory calculation has been saved for this case.</p>
          )}
          {linked && (
            <p role="status">
              Calculation from {fmtDateTime(linked.at)} will be linked when you
              clear or return the review.{' '}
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
                <Banner tone={current.matched ? 'ok' : 'warn'}>
                  {current.matched
                    ? 'The archived rules reproduced the saved result.'
                    : current.problem}
                </Banner>
                <p>
                  Sample date {current.advice.calculation.scope.rulesInForceOn}{' '}
                  · Case version {current.advice.caseVersion} ·{' '}
                  {current.advice.calculation.result.elig
                    ? 'Meets'
                    : 'Does not meet'}{' '}
                  the evaluated requirements ·{' '}
                  {money(current.advice.calculation.result.allot)} calculated
                  allotment.
                </p>
                <p>
                  Evidence reference:{' '}
                  {current.advice.verification.evidenceReference}
                </p>
                <Detail
                  label="Verified inputs (amounts in cents)"
                  value={current.advice.calculation.inputs}
                />
                <Detail
                  label="Rule versions and citations"
                  value={current.advice.calculation.rules.map(r => ({
                    id: r.id,
                    title: r.title,
                    jurisdiction: r.jurisdiction,
                    effective: r.effective,
                    source: r.source,
                  }))}
                />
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
                    {current.decisions.map(d => (
                      <li key={d.id}>
                        {d.decidedByName}{' '}
                        {d.decision === 'cleared' ? 'cleared' : 'returned'} the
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
