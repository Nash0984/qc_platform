// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Landing page: the user's next step (first a case a supervisor returned, with the comment), the open, due-soon, late and awaiting-review counts, fair hearing and arbitration deadlines that are late or due soon, the next cases due, and for the role that decides gate HG-14 (from the settings) the privileged role requests that wait.
 * @module pages/home
 * @remarks
 * Data handled: The user's first name, household head names in the due-next list, and a supervisor's return comment.
 * Access: Any signed-in user; the case widgets show only with a case read permission, and the review count only with case:clear; the deadline panel only with hearing:manage, hearing:decide, dispute:decide or dispute:respond. The role request count needs access:notices and the role of gate HG-14; the server checks the list. Start-here links show only pages the server lists for this person.
 */
import {
  dueSoonDays,
  S,
  has,
  hasAny,
  fmtD,
  daysLeft,
  isOpen,
  isLate,
  isDueSoon,
  supervisoryReviewQueue,
  type Case,
  type HitlTask,
} from '@/lib/api';
import {TERMS, supervisoryReviewStage, inSentence, plural} from '@/lib/terms';
import {Button} from '@/components/ui/button';
import {useApi} from '@/lib/hooks';
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  DueChip,
  Empty,
  CaseRow,
} from '@/components/app/bits';
import {canCases} from '@/components/app/shell';
import {OwnerWorkspace} from '@/components/app/owner_workspace';
import {useEffect, useState} from 'react';
import {deadlineNotes, type Note} from '@/pages/notifications';
import {
  prioritizeReviewerTasks,
  reviewerTaskAction,
  type ReviewerTask,
} from '@/lib/reviewer_tasks';

interface OwnerAccessSummary {
  changes: {status: string}[];
}

interface OwnerRoleGrant {
  id: string;
}

export default function Home({go}: {go: (t: string) => void}) {
  const {data, error, loading} = useApi<Case[]>(
    canCases() ? '/api/cases' : null,
  );
  const tasks = useApi<HitlTask[]>(has('case:clear') ? '/api/hitl' : null);
  const work = useApi<ReviewerTask[]>(
    has('case:work:assigned') ? '/api/my-tasks' : null,
  );
  const canRules = hasAny('config:read', 'param:propose');
  const changes = useApi<unknown[]>(
    canRules ? '/api/rule-changes?status=proposed' : null,
  );
  const seesDeadlines = hasAny(
    'hearing:manage',
    'hearing:decide',
    'dispute:decide',
    'dispute:respond',
  );
  const [deadlines, setDeadlines] = useState<Note[]>([]);
  useEffect(() => {
    if (!seesDeadlines) return;
    deadlineNotes()
      .then(setDeadlines)
      .catch(() => setDeadlines([]));
  }, [seesDeadlines]);
  // Privileged role requests wait for the required role of gate HG-14, read from the settings.
  const how = useApi<{gates: {id: string; requiredRole: string}[]}>(
    has('access:notices') ? '/api/how-it-works' : null,
  );
  const decider = how.data?.gates.find(g => g.id === 'HG-14')?.requiredRole;
  const grants = useApi<OwnerRoleGrant[]>(
    decider &&
      (S.me?.softwareOwner?.enabled || S.me?.user?.roles.includes(decider))
      ? '/api/admin/role-grants'
      : null,
  );
  const isOwner = S.me?.softwareOwner?.enabled === true;
  const ownerAccess = useApi<OwnerAccessSummary>(
    isOwner ? '/api/access' : null,
  );
  const ownerStatus: 'loading' | 'ready' | 'error' =
    how.error || ownerAccess.error || grants.error || (how.data && !decider)
      ? 'error'
      : !how.data || !decider || ownerAccess.loading || grants.loading
        ? 'loading'
        : 'ready';
  if (loading || work.loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (work.error) return <ErrorBox e={work.error} />;
  const open = (data ?? []).filter(isOpen);
  const next = [...open].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6);
  const late = open.filter(isLate).length;
  const soon = open.filter(isDueSoon).length;
  const waiting = supervisoryReviewQueue(tasks.data ?? [], data ?? []).length;
  const mine = open
    .filter(c => c.reviewerId === S.me!.user!.id)
    .sort((a, b) => a.due.localeCompare(b.due));
  const step = nextStep();
  function nextStep(): {
    text: string;
    why: string;
    label: string;
    to: string;
  } | null {
    const back = mine.find(c => c.returnComment);
    if (has('case:work:assigned') && back)
      return {
        text: `A supervisor returned ${back.head} to you`,
        why: `${back.reviewNo}. The supervisor wrote: "${back.returnComment}" Make the changes, then send it to ${inSentence(supervisoryReviewStage())} again.`,
        label: 'Open the case',
        to: `/case/${back.id}`,
      };
    const task = prioritizeReviewerTasks(work.data ?? [])[0];
    if (task) {
      const d = daysLeft(task.due);
      return {
        text: `${task.label} — ${task.head}`,
        why: `${task.reviewNo}. ${task.status}. ${task.dueFrom === 'task' ? 'Task' : 'Case'} due ${fmtD(task.due)}. ${d < 0 ? `${plural(-d, 'day')} overdue.` : d === 0 ? 'Due today.' : `Due in ${plural(d, 'day')}.`}`,
        ...reviewerTaskAction(task),
      };
    }
    if (has('case:work:assigned') && mine[0]) {
      const d = daysLeft(mine[0].due);
      return {
        text: `Continue ${mine[0].head}`,
        why: `${mine[0].reviewNo} is at ${mine[0].stageName}. ${d < 0 ? `It is ${plural(-d, 'day')} past the limit.` : d === 0 ? 'It is due today.' : `It is due in ${plural(d, 'day')}.`}`,
        label: 'Open the case',
        to: `/case/${mine[0].id}`,
      };
    }
    const asks = grants.data?.length ?? 0;
    if (asks)
      return {
        text:
          isOwner && !S.me?.softwareOwner?.soloApproval
            ? `${asks} privileged role ${asks === 1 ? 'request awaits' : 'requests await'} independent approval`
            : `${asks} privileged role ${asks === 1 ? 'request is' : 'requests are'} waiting for your decision`,
        why:
          isOwner && !S.me?.softwareOwner?.soloApproval
            ? 'You can review request status. The required independent approver must decide; solo approval is not enabled.'
            : 'An administrator asked for a privileged role, or to turn an account back on. Approve or refuse each one with a reason.',
        label: 'Open security notices',
        to: '/security-notices',
      };
    if (has('case:clear') && waiting)
      return {
        text: `${waiting} ${waiting === 1 ? 'case is' : 'cases are'} waiting for ${inSentence(supervisoryReviewStage())}`,
        why: `A supervisor must clear each case before it goes in the ${TERMS.uploadFile}.`,
        label: `Open ${inSentence(supervisoryReviewStage())}`,
        to: '/review',
      };
    if (late)
      return {
        text: `${late} ${late === 1 ? 'case is' : 'cases are'} past the ${S.ref!.dispositionDays}-day limit`,
        why: 'Late cases are counted against timeliness.',
        label: 'See late cases',
        to: '/timeliness',
      };
    if (hasAny('sample:manage'))
      return {
        text: 'Check the QA reviews',
        why: 'QA reviews check cases that were not drawn for the QC sample.',
        label: 'Open QA reviews',
        to: '/qa-reviews',
      };
    if (canRules && changes.data?.length)
      return {
        text: `${changes.data.length} rule ${changes.data.length === 1 ? 'change is' : 'changes are'} waiting for a decision`,
        why: 'Each change needs a reason and a source before it takes effect.',
        label: 'Open rule changes',
        to: '/rules',
      };
    if (canCases() && soon)
      return {
        text: `${soon} ${soon === 1 ? 'case is' : 'cases are'} due within ${plural(dueSoonDays(), 'day')}`,
        why: 'Start with the earliest due date.',
        label: 'See open cases',
        to: '/cases',
      };
    return null;
  }
  /** Pages to start from when nothing is waiting: the first three this person can open, with the page's own menu name. */
  function shortcuts(): {to: string; label: string; what: string}[] {
    const pages: {key: string; label: string}[] = S.me!.pages ?? [];
    const what: [string, string][] = [
      ['accounts', 'Add people and change their roles.'],
      ['access-reviews', 'Confirm who still needs access.'],
      ['audit', 'See who did what, and when.'],
      ['my-findings', 'Findings on cases you worked.'],
      ['pre-approval', 'Cases to check before approval.'],
      ['results', 'Error results for your area.'],
      ['corrective-actions', 'Plans to fix the causes of errors.'],
      ['training', 'Lessons and practice cases.'],
      ['rules', 'The rules the platform uses, with their sources.'],
      ['chat', 'Ask a policy question.'],
    ];
    return what
      .flatMap(([k, w]) => {
        const pg = pages.find(x => x.key === k);
        return pg ? [{to: `/${k}`, label: pg.label, what: w}] : [];
      })
      .slice(0, 3);
  }
  return (
    <>
      <PageHead
        title="Home"
        sub={`Welcome, ${S.me!.user!.name.split(' ')[0]}`}
      />
      {isOwner && (
        <OwnerWorkspace
          soloApproval={S.me?.softwareOwner?.soloApproval === true}
          status={ownerStatus}
          pendingRoleRequests={grants.data?.length}
          pendingAccessChanges={
            ownerAccess.data?.changes.filter(change =>
              ['proposed', 'approved'].includes(change.status),
            ).length
          }
          onNavigate={go}
        />
      )}
      {step ? (
        <section aria-labelledby="next-step" className="usa-summary-box mb-6">
          <div className="usa-summary-box__body">
            <h2 id="next-step" className="usa-summary-box__heading">
              Your next step
            </h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="m-0 font-medium">{step.text}</p>
                <p className="m-0 text-sm text-muted-foreground">{step.why}</p>
              </div>
              <Button onClick={() => go(step.to)}>{step.label}</Button>
            </div>
          </div>
        </section>
      ) : (
        <>
          <p className="mb-4 text-base">
            Nothing needs you right now. New work appears here when it arrives.
          </p>
          {shortcuts().length > 0 && (
            <section aria-labelledby="start-here" className="mb-6">
              <h2 id="start-here" className="mb-3 text-xl font-bold">
                Start here
              </h2>
              <ul className="grid gap-3 sm:grid-cols-3">
                {shortcuts().map(x => (
                  <li
                    key={x.to}
                    className="flex flex-col border-2 border-border bg-card p-4"
                  >
                    <h3 className="text-lg font-bold">{x.label}</h3>
                    <p className="mb-3 mt-1 flex-1 text-base text-muted-foreground">
                      {x.what}
                    </p>
                    <Button
                      variant="outline"
                      className="self-start"
                      onClick={() => go(x.to)}
                    >
                      Open {x.label.charAt(0).toLowerCase() + x.label.slice(1)}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {canCases() && (
        <div className="mb-6 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
          <Stat label="Open cases" value={open.length} />
          <Stat
            label={`Due within ${plural(dueSoonDays(), 'day')}`}
            value={soon}
            tone={soon ? 'warn' : undefined}
          />
          <Stat
            label={`Past the ${S.ref!.dispositionDays}-day limit`}
            value={late}
            tone={late ? 'bad' : undefined}
          />
          {has('case:clear') && (
            <Stat
              label={`Waiting for ${inSentence(supervisoryReviewStage())}`}
              value={waiting}
            />
          )}
        </div>
      )}
      <div className="grid gap-4">
        {seesDeadlines && (
          <Panel
            title="Hearing and arbitration deadlines"
            hint={`Late ones and ones due within ${plural(dueSoonDays(), 'day')}.`}
          >
            {deadlines.length === 0 ? (
              <Empty>
                No hearing decision, hearing order or arbitration request is due
                within {plural(dueSoonDays(), 'day')}.
              </Empty>
            ) : (
              <ul className="divide-y">
                {[...deadlines]
                  .sort((a, b) => a.when.localeCompare(b.when))
                  .map(n => (
                    <li
                      key={n.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <div className="font-medium">{n.title}</div>
                        <div className="text-sm text-muted-foreground">
                          {n.body}
                        </div>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => go(n.to)}
                      >
                        {n.to === '/hearings'
                          ? 'Open fair hearings'
                          : 'Open disputes'}
                      </Button>
                    </li>
                  ))}
              </ul>
            )}
          </Panel>
        )}
        {canCases() && (
          <Panel
            title="Due next"
            hint={`Cases with the earliest due dates first. The limit for a final decision is ${S.ref!.dispositionDays} days.`}
          >
            {next.length === 0 ? (
              <Empty>
                No open cases right now. Cases appear here when they are open
                and due.
              </Empty>
            ) : (
              <ul className="divide-y">
                {next.map(c => (
                  <li key={c.id}>
                    <CaseRow onOpen={() => go(`/case/${c.id}`)}>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{c.head}</div>
                        <div className="mono text-xs text-muted-foreground">
                          {c.reviewNo} · {c.office} · {c.stageName} ·{' '}
                          <span className="whitespace-nowrap">
                            due {fmtD(c.due)}
                          </span>
                        </div>
                      </div>
                      <DueChip due={c.due} stage={c.stage} />
                    </CaseRow>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
