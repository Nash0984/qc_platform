// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reviews the original evidence and records a staff decision, with optional local extraction.
 * @module components/app/documents/case_evidence_decision
 * @remarks
 * Data handled: private evidence images, wage amounts, and staff reasons.
 * Access: the server enforces `doc:verify` and case access.
 */
import {useState, type FormEvent} from 'react';
import {api, errText, money, type CaseDocument} from '@/lib/api';
import {Button} from '@/components/ui/button';
import {AreaField, PickField, TextField} from '@/components/app/form';
import {downloadCaseDocument} from './document_files';
import type {
  EvidenceSheet as Sheet,
  EvidenceRule,
  WageSuggestion,
} from '../../../../contracts/case_evidence';
export const evidenceOutcomes = [
  {value: 'confirmed', label: 'Confirmed'},
  {value: 'insufficient', label: 'Insufficient evidence'},
  {value: 'contradictory', label: 'Contradictory evidence'},
];
const amount = (text: string) => {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text.trim())) return null;
  const cents = Math.round(Number(text) * 100);
  return cents <= 100_000_000 ? cents : null;
};
const extractionMessages: Record<string, string> = {
  unsupported:
    'Automatic reading is not available for this file. Review the original manually.',
  unavailable:
    'The document reader is unavailable. You can still review the original manually.',
  no_scan_receipt:
    'There is no recorded clean scan for this version. Use manual review.',
  busy: 'The reader is busy. Try again or review the original manually.',
  unconfirmed:
    'The reader could not distinguish one clear gross pay amount and pay date. Review the original manually.',
};

export function EvidenceDecision({
  path,
  rule,
  sheet,
  docs,
  saved,
}: {
  path: string;
  rule: EvidenceRule;
  sheet: Sheet;
  docs: CaseDocument[];
  saved: () => void;
}) {
  const [kind, setKind] = useState('document');
  const [documentId, setDocumentId] = useState('');
  const [outcome, setOutcome] = useState('confirmed');
  const [monthly, setMonthly] = useState('');
  const [reason, setReason] = useState('');
  const [reference, setReference] = useState('');
  const [observedOn, setObservedOn] = useState('');
  const [page, setPage] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<
    (WageSuggestion & {id: string}) | null
  >(null);
  const [payment, setPayment] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const doc = docs.find(d => d.id === documentId);
  const file = doc?.versions.at(-1);
  const v = file?.version;
  const selector = {ruleId: rule.id, ruleDigest: rule.digest};
  const clearSuggestion = () => {
    setSuggestion(null);
    setPayment('');
    setPaidOn('');
    setStatus('');
  };

  async function run(work: () => Promise<void>) {
    setError('');
    setBusy(true);
    try {
      await work();
    } catch (e) {
      setError(errText(e));
    } finally {
      setBusy(false);
    }
  }

  const read = () =>
    run(async () => {
      clearSuggestion();
      const r = await api<{
        status: string;
        suggestion?: WageSuggestion;
        extractionId?: string;
      }>('POST', `${path}/extract`, {...selector, documentId, version: v});
      if (r.suggestion && r.extractionId) {
        setSuggestion({...r.suggestion, id: r.extractionId});
        setPage(String(r.suggestion.page));
        setPayment((r.suggestion.grossPayCents / 100).toFixed(2));
        setPaidOn(r.suggestion.paidOn);
        setStatus(
          'Suggested fields are not verified. Compare them with the original.',
        );
      } else {
        setStatus(
          extractionMessages[r.status] ??
            'No suggestion was returned. Review the original manually.',
        );
      }
    });

  const showOriginal = () =>
    run(async () => {
      const r = await api<{contentBase64: string; mediaType: string}>(
        'GET',
        `/api/documents/${documentId}/content?version=${v}`,
      );
      if (!['image/jpeg', 'image/png'].includes(r.mediaType)) {
        await downloadCaseDocument(documentId, v!);
        return;
      }
      setPreview(`data:${r.mediaType};base64,${r.contentBase64}`);
    });

  async function submit(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      const amountCents = amount(monthly);
      const confirmed = outcome === 'confirmed';
      if (confirmed && amountCents === null)
        throw new Error(
          'Enter the confirmed monthly gross amount in dollars and cents.',
        );
      if (kind === 'document' && (!documentId || !v))
        throw new Error('Choose the document you reviewed.');
      const payCents = amount(payment);
      const hasPayment =
        kind === 'document' &&
        (suggestion !== null || payment !== '' || paidOn !== '');
      if (confirmed && hasPayment && (payCents === null || !paidOn))
        throw new Error(
          'Enter both the reviewed payment amount and the pay date, or discard the suggestion.',
        );
      await api('POST', `${path}/decisions`, {
        ...selector,
        caseVersion: sheet.caseVersion,
        outcome,
        reason,
        source:
          kind === 'document'
            ? {
                kind,
                documentId,
                version: v,
                ...(page ? {page: Number(page)} : {}),
                ...(suggestion ? {extractionId: suggestion.id} : {}),
              }
            : {kind, reference, observedOn},
        ...(confirmed
          ? {
              fact: {
                amountCents,
                unit: 'cents/month',
                periodStart: sheet.scope.rulesInForceOn,
                periodEnd: sheet.periodEnd,
                ...(hasPayment
                  ? {
                      payment: {
                        grossPayCents: payCents,
                        unit: 'cents/payment',
                        paidOn,
                      },
                    }
                  : {}),
              },
            }
          : {}),
      });
      setReason('');
      setMonthly('');
      clearSuggestion();
      setStatus('Decision recorded. The case calculation has not changed.');
      saved();
    });
  }

  return (
    <form onSubmit={e => void submit(e)} className="mt-3 space-y-3">
      <fieldset disabled={busy} className="space-y-3">
        <legend className="font-medium">Record or revise a verification</legend>
        <PickField
          label="Evidence source"
          value={kind}
          onChange={value => {
            setKind(value);
            clearSuggestion();
            setPreview(null);
          }}
          options={[
            {value: 'document', label: 'Case document'},
            ...(rule.allowEmployerVerification
              ? [{value: 'employer', label: 'Employer verification'}]
              : []),
          ]}
        />
        {kind === 'document' ? (
          <>
            <PickField
              label="Document reviewed"
              value={documentId}
              onChange={id => {
                setDocumentId(id);
                setPage('');
                setPreview(null);
                clearSuggestion();
              }}
              options={docs
                .filter(
                  d =>
                    d.state !== 'superseded' &&
                    d.versions.at(-1) &&
                    !d.versions.at(-1)?.disposed,
                )
                .map(d => ({
                  value: d.id,
                  label: `${d.title} (version ${d.versions.at(-1)?.version})`,
                }))}
            />
            {doc && file && (
              <>
                <p className="break-words text-sm">
                  {file.fileName} · Version {v}
                  {doc.periodStart || doc.periodEnd
                    ? ` · Declared period ${doc.periodStart ?? 'not supplied'} to ${doc.periodEnd ?? 'not supplied'}`
                    : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  {['image/png', 'image/jpeg'].includes(
                    file.mediaType ?? '',
                  ) ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={
                          preview
                            ? () => setPreview(null)
                            : () => void showOriginal()
                        }
                      >
                        {preview
                          ? 'Hide original page 1'
                          : 'View original page 1'}
                      </Button>
                      {rule.acceptedDocumentTypes.includes(doc.docType) && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => void read()}
                        >
                          Suggest payment facts
                        </Button>
                      )}
                    </>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void downloadCaseDocument(documentId, v!)}
                    >
                      Download original version {v}
                    </Button>
                  )}
                </div>
                {preview && (
                  <img
                    src={preview}
                    className="max-h-[32rem] max-w-full rounded border object-contain"
                    alt={`Original page 1, version ${v} of ${doc.title}`}
                  />
                )}
                <TextField
                  label="Page reviewed"
                  type="number"
                  min={1}
                  max={10000}
                  optional
                  value={page}
                  onChange={e => setPage(e.target.value)}
                />
              </>
            )}
            {suggestion && (
              <>
                <p className="text-sm">
                  Unconfirmed suggestion from page {suggestion.page}, version{' '}
                  {v}: {money(suggestion.grossPayCents)} paid{' '}
                  {suggestion.paidOn}.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={clearSuggestion}
                >
                  Discard suggestion
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            <TextField
              label="Employer verification reference"
              required
              maxLength={200}
              value={reference}
              onChange={e => setReference(e.target.value)}
              hint="Use a case record reference, not a personal identifier."
            />
            <TextField
              label="Employer evidence date"
              type="date"
              required
              value={observedOn}
              onChange={e => setObservedOn(e.target.value)}
            />
          </>
        )}
        <PickField
          label="Verification decision"
          value={outcome}
          onChange={setOutcome}
          options={evidenceOutcomes}
        />
        {outcome === 'confirmed' && (
          <>
            {kind === 'document' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField
                  label="Reviewed gross payment ($)"
                  optional={!suggestion}
                  required={!!suggestion}
                  inputMode="decimal"
                  value={payment}
                  onChange={e => setPayment(e.target.value)}
                />
                <TextField
                  label="Reviewed pay date"
                  type="date"
                  optional={!suggestion}
                  required={!!suggestion}
                  value={paidOn}
                  onChange={e => setPaidOn(e.target.value)}
                />
              </div>
            )}
            <TextField
              label="Confirmed monthly gross earned income ($)"
              inputMode="decimal"
              required
              value={monthly}
              onChange={e => setMonthly(e.target.value)}
              hint={`Enter the entire household total for ${sheet.scope.rulesInForceOn} to ${sheet.periodEnd}, not the amount of one paycheck.`}
            />
          </>
        )}
        <AreaField
          label="Reason for the evidence decision"
          required
          minLength={5}
          maxLength={1200}
          value={reason}
          onChange={e => setReason(e.target.value)}
          hint="Describe what you inspected and what supports the figure, or explain what is missing or conflicts."
        />
        <Button type="submit" disabled={busy}>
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
