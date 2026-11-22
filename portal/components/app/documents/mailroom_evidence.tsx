// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows received mail in case Evidence Review with its exact handed-off version.
 * @module components/app/documents/mailroom_evidence
 * @remarks Data handled: authorized receipt evidence and the selected case document version.
 * Access: the existing case and document permissions gate all reads.
 */
import {toast} from 'sonner';
import {errText, type CaseDocument} from '@/lib/api';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {ErrorBox, Panel} from '@/components/app/bits';
import {SnapTimeline} from '@/components/app/mailroom/mailroom_review';
import {
  dateTime,
  downloadScan,
  type Receipt,
  type Screening,
} from '@/components/app/mailroom/mailroom_types';

export function MailroomEvidence({
  caseId,
  documents,
}: {
  caseId: string;
  documents: CaseDocument[];
}) {
  const a = useApi<
    {
      documentId: string;
      version: number;
      receipt: Receipt;
      intakeAt: string;
      screening: Screening | null;
    }[]
  >(`/api/cases/${caseId}/mailroom-evidence`);
  const target = new URLSearchParams(location.hash.split('?')[1] ?? '').get(
    'document',
  );
  if (a.error) return <ErrorBox e={a.error} />;
  if (!a.data?.length) return null;
  return (
    <Panel title="Evidence Review: mailroom scans">
      <ul className="divide-y">
        {[...a.data]
          .sort(
            (x, y) =>
              Number(y.documentId === target) - Number(x.documentId === target),
          )
          .map(e => {
            const doc = documents.find(d => d.id === e.documentId);
            const version = doc?.versions.find(v => v.version === e.version);
            if (!doc || !version) return null;
            return (
              <li key={e.documentId} className="space-y-2 py-3">
                <h3 className="font-semibold">
                  {doc.title}
                  {e.documentId === target ? ' — selected scan' : ''}
                </h3>
                <p>
                  Source receipt:{' '}
                  {e.receipt.kind === 'agency'
                    ? 'Agency receipt'
                    : e.receipt.kind === 'carrier'
                      ? 'Carrier event only'
                      : 'Not established'}{' '}
                  {e.receipt.receivedAt && dateTime(e.receipt.receivedAt)}.{' '}
                  {e.receipt.evidence}
                </p>
                <p>
                  Software intake: {dateTime(e.intakeAt)}.{' '}
                  {e.receipt.postmark && `Postmark: ${e.receipt.postmark}.`}
                </p>
                <SnapTimeline screening={e.screening} />
                <Button
                  variant="outline"
                  disabled={version.disposed}
                  onClick={() =>
                    void downloadScan(
                      `/api/documents/${e.documentId}/content?version=${e.version}`,
                    ).catch(error => toast.error(errText(error)))
                  }
                >
                  {version.disposed
                    ? 'Scan disposed of'
                    : 'Download the handed-off scan'}
                </Button>
              </li>
            );
          })}
      </ul>
    </Panel>
  );
}
