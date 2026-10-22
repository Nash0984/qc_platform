// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Supervisory review queue: completed cases waiting for a supervisor to clear or return them, less the cases the supervisor reviewed.
 * @module pages/review
 * @see QC Policy Memo 16-02
 * @remarks
 * Data handled: Review and case numbers, office, and the result amount; no household names. Counts cases one stage before review from the case list.
 * Access: case:clear. The count of cases close to review needs a case read permission.
 */
import {useApi} from '@/lib/hooks';
import {
  S,
  money,
  marks,
  supervisoryReviewQueue,
  type Case,
  type HitlTask,
} from '@/lib/api';
import {supervisoryReviewStage, inSentence} from '@/lib/terms';
import {canCases} from '@/components/app/shell';
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Disclosure,
} from '@/components/app/bits';
import {
  Table,
  TableCaption,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {Button} from '@/components/ui/button';

const FIND = ['', '', 'Overissuance', 'Underissuance', 'Ineligible'];
export default function Review({go}: {go: (t: string) => void}) {
  const {data, error, loading} = useApi<HitlTask[]>('/api/hitl');
  const cs = useApi<Case[]>(canCases() ? '/api/cases' : null);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const rv = supervisoryReviewQueue(data ?? [], cs.data ?? []);
  const own = (data ?? []).filter(t => t.gate === 'HG-3').length - rv.length;
  const title =
    S.me?.pages?.find((x: {key: string}) => x.key === 'review')?.label ??
    supervisoryReviewStage();
  const near = cs.data
    ? cs.data.filter(c => c.stage === marks().supervisory_review - 1).length
    : null;
  return (
    <>
      <PageHead
        title={title}
        sub="A supervisor checks each completed case, whether or not it has an error, then clears it or returns it."
      />
      <Disclosure summary="Rule and record for this review" className="mb-4">
        <p className="text-base">
          QC Policy Memo 16-02 asks a supervisor to look at every completed
          case. When you clear a case, form FNS-380-1 records you as the
          supervisor, with the date.
        </p>
      </Disclosure>
      {own > 0 && (
        <p className="mb-4 text-base">
          {own === 1
            ? '1 case you reviewed yourself is not listed.'
            : `${own} cases you reviewed yourself are not listed.`}{' '}
          Another supervisor must clear {own === 1 ? 'it' : 'them'}.
        </p>
      )}
      {rv.length === 0 ? (
        <div className="usa-alert usa-alert--info usa-alert--slim">
          <div className="usa-alert__body">
            <p className="usa-alert__text">
              Nothing is waiting for you. A case appears here when its reviewer
              sends it to {inSentence(supervisoryReviewStage())}.
              {near !== null && near !== undefined && (
                <>
                  {' '}
                  {near} {near === 1 ? 'case is' : 'cases are'} at{' '}
                  {S.ref!.stages[marks().supervisory_review - 1]} now.
                </>
              )}{' '}
              <a
                className="usa-link"
                href="#/cases"
                onClick={e => {
                  e.preventDefault();
                  go('/cases');
                }}
              >
                See all cases
              </a>
            </p>
          </div>
        </div>
      ) : (
        <Panel className="overflow-x-auto p-0">
          <Table
            aria-label={`Cases waiting for ${inSentence(supervisoryReviewStage())}`}
          >
            <TableCaption className="sr-only">
              Completed cases waiting for {inSentence(supervisoryReviewStage())}
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Review number</TableHead>
                <TableHead>Case number</TableHead>
                <TableHead>Office</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rv.map(t => (
                <TableRow key={t.id}>
                  <TableCell className="mono">{t.reviewNo}</TableCell>
                  <TableCell className="mono">{t.caseNumber}</TableCell>
                  <TableCell>{t.office}</TableCell>
                  <TableCell>
                    {t.payload?.item8 > 1
                      ? `${FIND[t.payload.item8]} ${money(t.payload.amount)}`
                      : 'No error'}
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" onClick={() => go(`/case/${t.caseId}`)}>
                      Review case
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </>
  );
}
