// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The reviewer's task list, grouped by case with the earliest open task first.
 * @see DB-9
 * @module pages/my_tasks
 * @remarks
 * Data handled: household head name and review number; nothing is kept in the browser.
 * Access: case:work:assigned, enforced by the server; the menu entry hides without it.
 */
/**
 * The reviewer's own task list: every open review task, missing document and waiting decision across their cases.
 * Tasks sit under one section per case, so the household and its due date show once.
 */
import {useApi} from '@/lib/hooks';
import {daysLeft, fmtD} from '@/lib/api';
import {
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from '@/components/app/bits';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {daysText} from '@/lib/terms';
import {
  groupReviewerTasks,
  reviewerTaskAction,
  type ReviewerTask,
} from '@/lib/reviewer_tasks';

/** One short status per task: what kind of item it is and where it stands. */
const STATUS = (
  t: ReviewerTask,
): {text: string; tone: 'bad' | 'warn' | 'neutral' | 'info'} => {
  if (t.kind === 'document')
    return t.status === 'Missing'
      ? {text: 'Document missing', tone: 'warn'}
      : {text: 'Document asked for', tone: 'neutral'};
  if (t.kind === 'decision') return {text: 'Decision waiting', tone: 'info'};
  return t.status === 'Scheduled'
    ? {text: 'Scheduled', tone: 'neutral'}
    : {text: 'To do', tone: 'neutral'};
};

export default function MyTasks({go}: {go: (t: string) => void}) {
  const {data, error, loading} = useApi<ReviewerTask[]>('/api/my-tasks');
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const cases = groupReviewerTasks(data ?? []);
  return (
    <div>
      <PageHead
        title="My tasks"
        sub="Open tasks on your assigned cases. The earliest task deadline comes first, even when its case is due later."
      />
      <Panel>
        {!cases.length ? (
          <Empty>
            You have no open tasks. New tasks appear here when a case is
            assigned to you.
          </Empty>
        ) : (
          cases.map(({ts, first, caseDue, nextDue}) => {
            const d = daysLeft(nextDue);
            const when = d < 0 ? daysText(d) : `due ${fmtD(nextDue)}`;
            return (
              <Disclosure
                key={first.caseId}
                summary={`${first.head}, review ${first.reviewNo}: ${ts.length} open ${ts.length === 1 ? 'task' : 'tasks'}, next task ${when}`}
              >
                <p className="mb-2 text-base">
                  <a
                    className="usa-link"
                    href={`#/case/${first.caseId}`}
                    onClick={e => {
                      e.preventDefault();
                      go(`/case/${first.caseId}`);
                    }}
                  >
                    Open the {first.head} case
                  </a>
                  {d < 0 && (
                    <>
                      {' '}
                      <Chip tone="bad">{daysText(d)}</Chip>
                    </>
                  )}
                  <span className="ml-2 text-muted-foreground">
                    Case due {fmtD(caseDue)}
                  </span>
                </p>
                <Table
                  aria-label={`Open tasks for ${first.head}, review ${first.reviewNo}`}
                >
                  <TableHeader>
                    <TableRow>
                      <TableHead>Task</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ts.map(t => {
                      const s = STATUS(t);
                      const action = reviewerTaskAction(t);
                      return (
                        <TableRow key={t.key}>
                          <TableCell>{t.label}</TableCell>
                          <TableCell>
                            <Chip tone={s.tone}>{s.text}</Chip>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {fmtD(t.due)}
                            {t.dueFrom === 'case' && ' (case deadline)'}
                          </TableCell>
                          <TableCell>
                            <a
                              className="usa-link"
                              href={`#${action.to}`}
                              aria-label={`${action.label}: ${t.label}, review ${t.reviewNo}`}
                              onClick={e => {
                                e.preventDefault();
                                go(action.to);
                              }}
                            >
                              {action.label}
                            </a>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Disclosure>
            );
          })
        )}
      </Panel>
    </div>
  );
}
