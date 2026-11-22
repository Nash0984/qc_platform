// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

import {useApi} from '@/lib/hooks';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {ErrorBox, Loading} from '@/components/app/bits';

interface Finding {
  review: string;
  caseNumber: string;
  month: string;
  reference: string;
  regionalReturn: boolean;
}

export function TransmittalFollowUp({id}: {id: string}) {
  const {data, error, loading, reload} = useApi<{
    ready: boolean;
    destination: string | null;
    findings: Finding[];
  }>(`/api/transmittals/${id}/eligibility-follow-up`);
  const [message, setMessage] = useState('');
  const copy = async (finding: Finding) => {
    try {
      await navigator.clipboard.writeText(finding.reference);
      setMessage(
        `Copied the follow-up reference for review ${finding.review}.`,
      );
    } catch {
      setMessage(
        'Could not copy automatically. Select and copy the reference shown below.',
      );
    }
  };
  return (
    <section className="space-y-3" aria-label="Eligibility follow-up">
      {loading && <Loading />}
      {error && (
        <ErrorBox e={error} what="section" retry={() => void reload()} />
      )}
      {data && !data.ready && (
        <p>
          Record the upload as sent before using its findings for eligibility
          follow-up.
        </p>
      )}
      {data?.ready && (
        <>
          <p>
            Give a designated release operator the reference and QC case number
            through your agency’s approved process. The operator links them to
            the existing SNAP case. Check progress in the eligibility system
            rather than recording the payment in both places.
          </p>
          {data.destination && (
            <a className="underline" href={data.destination} rel="noreferrer">
              Open the eligibility follow-up screen
            </a>
          )}
          <div role="status">{message}</div>
          {data.findings.length === 0 ? (
            <p>
              No frozen underpayment findings in this file need eligibility
              linking.
            </p>
          ) : (
            <ul className="space-y-3">
              {data.findings.map(finding => (
                <li
                  key={finding.reference}
                  className="space-y-2 rounded border p-3"
                >
                  <p>
                    <b>Review {finding.review}</b> · Sample month{' '}
                    {finding.month} · QC case {finding.caseNumber}
                  </p>
                  <p className="break-all font-mono text-sm">
                    {finding.reference}
                  </p>
                  {finding.regionalReturn && (
                    <p>
                      Returned by the Regional Office. Do not start another
                      follow-up from this upload. Use this reference to find any
                      existing follow-up and reconcile it with the eligibility
                      office.
                    </p>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void copy(finding)}
                    aria-label={`Copy reference for review ${finding.review}`}
                  >
                    Copy follow-up reference
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
