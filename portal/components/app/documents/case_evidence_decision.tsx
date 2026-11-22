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
import type {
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

export function EvidenceDecision({
  path,
  rule,
  sheet,
  docs,
  latestReviewId,
  saved,
}: {
  path: string;
  rule: EvidenceRule;
  sheet: Sheet;
  docs: CaseDocument[];
  latestReviewId: string | null;
  saved: () => void;
}) {
  const sequence = useRef(0);
  const running = useRef(false);
  const [rows, setRows] = useState([{key: 0, value: blankWageSource()}]);
  const [previousReviewId, setPreviousReviewId] = useState(latestReviewId);
  const [outcome, setOutcome] = useState('confirmed');
  const [monthly, setMonthly] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const confirmed = outcome === 'confirmed';
  const outdated = latestReviewId !== previousReviewId;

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
      const sources = rows.map(({value}, index) =>
        sourceInput(value, docs, index + 1),
      );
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
        <PickField
          label="Verification decision"
          value={outcome}
          onChange={setOutcome}
          options={evidenceOutcomes}
        />
        {rows.map(({key, value}, i) => (
          <fieldset key={key} className="min-w-0 space-y-3 rounded border p-3">
            <legend className="px-1 text-sm font-medium">Source {i + 1}</legend>
            <WageEvidenceSourceFields
              path={path}
              rule={rule}
              docs={docs}
              draft={value}
              confirmed={confirmed}
              run={run}
              change={next =>
                setRows(old =>
                  old.map(row => (row.key === key ? {key, value: next} : row)),
                )
              }
            />
            {rows.length > 1 && (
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
          disabled={rows.length >= 50}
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
