// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Records one monthly wage decision and the sources relied on by the reviewer.
 * @module components/app/documents/case_evidence_decision
 * @remarks
 * Data handled: private case evidence, wages, and staff reasons.
 * Access: the server enforces `doc:verify` and case access.
 */
import {useRef, useState, type FormEvent} from 'react';
import {api, errText, type CaseDocument} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {AreaField, PickField, TextField} from '@/components/app/form';
import {
  blankWageSource,
  WageEvidenceSourceFields,
  wageSourceDocument,
} from './wage_evidence_source_fields';
import {WageRevisionSources, wageSourceLabel} from './wage_revision_sources';
import type {
  EvidenceReview,
  EvidenceSheet as Sheet,
  EvidenceRule,
  WageObservation,
} from '../../../../contracts/case_evidence';

export const evidenceOutcomes = [
  {value: 'confirmed', label: 'Confirmed'},
  {value: 'insufficient', label: 'Insufficient evidence'},
  {value: 'contradictory', label: 'Contradictory evidence'},
];

function cents(text: string) {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text.trim())) return null;
  const amount = Math.round(Number(text) * 100);
  return amount <= 100_000_000 ? amount : null;
}

function sourceInput(
  draft: ReturnType<typeof blankWageSource>,
  docs: CaseDocument[],
  number: number,
) {
  const prefix = `Source ${number}: `;
  const {unit, paidOn, periodStart, periodEnd} = draft;
  let observation: WageObservation | undefined;
  if (unit) {
    const amount = cents(draft.amount);
    if (amount === null)
      throw new Error(`${prefix}enter an amount in dollars and cents.`);
    if (
      (periodStart || periodEnd) &&
      (!periodStart || !periodEnd || periodStart > periodEnd)
    )
      throw new Error(
        `${prefix}enter both period dates in chronological order.`,
      );
    if (unit === 'cents/payment' && paidOn)
      observation = {
        unit,
        grossPayCents: amount,
        paidOn,
        ...(periodStart && periodEnd ? {periodStart, periodEnd} : {}),
      };
    else if (unit === 'cents/month' && periodStart && periodEnd)
      observation = {unit, amountCents: amount, periodStart, periodEnd};
    else throw new Error(`${prefix}enter the pay date or monthly period.`);
  }
  const details = {
    employerName: draft.employerName.trim() || undefined,
    payFrequency: draft.payFrequency || undefined,
    observation,
  };
  if (draft.kind === 'employer')
    return {
      ...details,
      kind: 'employer',
      reference: draft.reference,
      observedOn: draft.observedOn,
    };
  if (draft.kind !== 'document')
    throw new Error(`${prefix}choose the kind of evidence you reviewed.`);
  const original = wageSourceDocument(draft, docs);
  if (!original) throw new Error(`${prefix}choose the document you reviewed.`);
  return {
    ...details,
    kind: 'document',
    documentId: draft.documentId,
    version: original.file.version,
    page: draft.page ? Number(draft.page) : undefined,
    extractionId: draft.suggestion?.id,
  };
}

interface SourceRow {
  key: number;
  value: ReturnType<typeof blankWageSource>;
  priorIndex?: number;
  opened?: boolean;
  reviewed?: boolean;
}

export function EvidenceDecision({
  path,
  rule,
  sheet,
  docs,
  latest,
  saved,
}: {
  path: string;
  rule: EvidenceRule;
  sheet: Sheet;
  docs: CaseDocument[];
  latest: EvidenceReview | undefined;
  saved: () => void;
}) {
  const sequence = useRef(0);
  const running = useRef(false);
  const latestReviewId = latest?.id ?? null;
  const statuses = latest && sheet.revisionSources[latest.id];
  const [rows, setRows] = useState<SourceRow[]>([
    {key: 0, value: blankWageSource()},
  ]);
  const [revision, setRevision] = useState<{
    carried: number[];
    pendingContacts: number[];
  } | null>(null);
  const [previousReviewId, setPreviousReviewId] = useState(latestReviewId);
  const [outcome, setOutcome] = useState('confirmed');
  const [monthly, setMonthly] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const confirmed = outcome === 'confirmed';
  const outdated = latestReviewId !== previousReviewId;
  const sourceCount = rows.length + (revision?.carried.length ?? 0);

  function startRevision() {
    if (!latest || !statuses) return;
    const carried: number[] = [];
    const pendingContacts: number[] = [];
    const replacements: SourceRow[] = [];
    statuses.forEach((status, i) => {
      const source = latest.sources[i];
      if (status.status === 'unchanged') carried.push(i);
      if (status.status === 'check_contact') pendingContacts.push(i);
      if (status.status === 'replaced' && source.kind === 'document') {
        replacements.push({
          key: ++sequence.current,
          priorIndex: i,
          value: {...blankWageSource(), documentId: source.documentId},
        });
      }
    });
    setRevision({carried, pendingContacts});
    setRows(replacements);
    setOutcome('confirmed');
    setMonthly('');
    setReason('');
    setError('');
    setStatus('');
  }

  function choosePrior(i: number, carry: boolean) {
    setRevision(
      old =>
        old && {
          carried: carry
            ? [...old.carried, i].sort((a, b) => a - b)
            : old.carried.filter(n => n !== i),
          pendingContacts: old.pendingContacts.filter(n => n !== i),
        },
    );
  }

  async function run(work: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setError('');
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
      running.current = false;
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      setStatus('');
      const amountCents = cents(monthly);
      if (confirmed && amountCents === null)
        throw new Error(
          'Enter the confirmed monthly gross amount in dollars and cents.',
        );
      if (revision?.pendingContacts.length)
        throw new Error(
          'Decide whether to keep, correct, or leave out each prior employer contact.',
        );
      if (!sourceCount)
        throw new Error(
          'Attach at least one source for the evidence decision.',
        );
      const sources = [
        ...(revision?.carried ?? []).map(sourceIndex => ({
          kind: 'carried',
          sourceIndex,
        })),
        ...rows.map(({value, reviewed}, index) => {
          if (revision && !reviewed)
            throw new Error(
              `Source ${index + 1}: review the new evidence before recording the revision.`,
            );
          return {
            ...sourceInput(value, docs, index + 1),
            ...(revision ? {reviewed: true} : {}),
          };
        }),
      ];
      const result = await api<{id: string}>('POST', `${path}/decisions`, {
        ruleId: rule.id,
        ruleDigest: rule.digest,
        caseVersion: sheet.caseVersion,
        previousReviewId,
        outcome,
        reason,
        sources,
        ...(confirmed
          ? {
              fact: {
                amountCents,
                unit: 'cents/month',
                periodStart: sheet.scope.rulesInForceOn,
                periodEnd: sheet.periodEnd,
              },
            }
          : {}),
      });
      setPreviousReviewId(result.id);
      setReason('');
      setMonthly('');
      setRows([{key: ++sequence.current, value: blankWageSource()}]);
      setRevision(null);
      setStatus('Decision recorded. The case calculation has not changed.');
      saved();
    });
  }

  return (
    <form onSubmit={e => void submit(e)} className="mt-3 space-y-3">
      <fieldset disabled={busy} className="min-w-0 space-y-3">
        <legend className="font-medium">Record or revise a verification</legend>
        <p className="text-sm">
          Attach every pay record or employer contact you relied on, including
          evidence from other pay cycles. If an employer corrects a prior
          contact and the monthly figure is no longer verified, record an
          insufficient or contradictory decision to flag it for re-verification.
        </p>
        {!revision && statuses && !outdated && (
          <Button type="button" variant="outline" onClick={startRevision}>
            Start revised decision from latest evidence
          </Button>
        )}
        {revision && latest && statuses && !outdated && (
          <>
            <p className="text-sm">
              Only unchanged evidence is carried forward. Inspect any
              replacement or corrected contact you rely on, then confirm the
              full monthly figure again.
            </p>
            <WageRevisionSources
              latest={latest}
              statuses={statuses}
              carried={revision.carried}
              pendingContacts={revision.pendingContacts}
              reviewing={rows.flatMap(row =>
                row.priorIndex === undefined ? [] : [row.priorIndex],
              )}
              carry={i => {
                if (sourceCount < 50) choosePrior(i, true);
                else
                  setError(
                    'Leave out a source before adding another. A decision can include up to 50 sources.',
                  );
              }}
              omit={i => choosePrior(i, false)}
              correct={i => {
                if (sourceCount >= 50 && !revision.carried.includes(i)) {
                  setError(
                    'Leave out a source before adding another. A decision can include up to 50 sources.',
                  );
                  return;
                }
                choosePrior(i, false);
                const key = ++sequence.current;
                setRows(old => [
                  ...old,
                  {
                    key,
                    priorIndex: i,
                    value: {...blankWageSource(), kind: 'employer'},
                  },
                ]);
              }}
            />
          </>
        )}
        {(!latest || revision) && (
          <>
            <PickField
              label="Verification decision"
              value={outcome}
              onChange={setOutcome}
              options={evidenceOutcomes}
            />
            {rows.map(({key, value, priorIndex, opened, reviewed}, i) => (
              <fieldset
                key={key}
                className="min-w-0 space-y-3 rounded border p-3"
              >
                <legend className="px-1 text-sm font-medium">
                  Source {i + 1}
                </legend>
                {revision &&
                  latest &&
                  priorIndex !== undefined &&
                  !outdated && (
                    <p className="break-words text-sm">
                      New review for{' '}
                      {wageSourceLabel(latest.sources[priorIndex])}.
                    </p>
                  )}
                <WageEvidenceSourceFields
                  path={path}
                  rule={rule}
                  docs={docs}
                  draft={value}
                  confirmed={confirmed}
                  run={run}
                  onOpenOriginal={() =>
                    setRows(old =>
                      old.map(row =>
                        row.key === key ? {...row, opened: true} : row,
                      ),
                    )
                  }
                  change={next =>
                    setRows(old =>
                      old.map(row =>
                        row.key === key
                          ? {
                              ...row,
                              value: next,
                              reviewed: false,
                              opened:
                                row.opened &&
                                next.kind === row.value.kind &&
                                next.documentId === row.value.documentId,
                            }
                          : row,
                      ),
                    )
                  }
                />
                {revision && (
                  <label className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={!!reviewed}
                      required
                      disabled={value.kind === 'document' && !opened}
                      onChange={e => {
                        const checked = e.target.checked;
                        setRows(old =>
                          old.map(row =>
                            row.key === key ? {...row, reviewed: checked} : row,
                          ),
                        );
                      }}
                    />
                    {value.kind === 'document'
                      ? 'I inspected the original or replacement document and reviewed the details above.'
                      : 'I reviewed this employer contact and checked the details above.'}
                  </label>
                )}
                {(revision !== null || rows.length > 1) && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setRows(old => old.filter(row => row.key !== key))
                    }
                  >
                    Remove source {i + 1}
                  </Button>
                )}
              </fieldset>
            ))}
            <Button
              type="button"
              variant="outline"
              disabled={sourceCount >= 50}
              onClick={() => {
                const key = ++sequence.current;
                setRows(old => [...old, {key, value: blankWageSource()}]);
              }}
            >
              Add evidence source
            </Button>
            {confirmed && (
              <TextField
                label="Confirmed monthly gross earned income ($)"
                inputMode="decimal"
                required
                value={monthly}
                onChange={e => setMonthly(e.target.value)}
                hint={`Enter the entire household total for ${sheet.scope.rulesInForceOn} to ${sheet.periodEnd}. The sheet does not add or convert source amounts.`}
              />
            )}
            <AreaField
              label="Reason for the evidence decision"
              required
              minLength={5}
              maxLength={1200}
              value={reason}
              onChange={e => setReason(e.target.value)}
              hint={
                confirmed
                  ? 'Explain how the sources, pay schedules, and budgeting policy support the full monthly figure.'
                  : 'Describe what evidence changed, was missing, or conflicts.'
              }
            />
            {outdated && !status && (
              <p role="alert" className="text-sm text-bad">
                The decision changed while you were reviewing. Reload the sheet
                before recording a new decision.
              </p>
            )}
            <Button type="submit" disabled={outdated}>
              Record evidence decision
            </Button>
          </>
        )}
      </fieldset>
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
    </form>
  );
}
