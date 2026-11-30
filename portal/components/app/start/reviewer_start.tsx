// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The QC reviewer's start page: the next step, the reviewer's own open cases with a "Returned" chip and the supervisor's comment, the duties of the person's roles, and "More pages" with every page the account can open.
 * @module components/app/start/reviewer_start
 * @remarks
 * Data handled: household head names, review numbers, due dates and a supervisor's return comment for cases assigned to the signed-in reviewer, and role duty text from /api/how-it-works.
 * Access: shown for a role whose settings menu.start is "reviewer". It reads GET /api/cases (case:read:assigned), GET /api/my-tasks (case:work:assigned), /api/how-it-works and, only with the permission, /api/hitl and /api/rule-changes. It adds no permission; the page list comes from /api/auth/me.
 */
import {
  S,
  has,
  hasAny,
  fmtD,
  marks,
  dueSoonDays,
  isDueSoon,
  isLate,
  supervisoryReviewQueue,
  type Case,
  type HitlTask,
} from '@/lib/api';
import {plural} from '@/lib/terms';
import {useApi} from '@/lib/hooks';
import {Button} from '@/components/ui/button';
import {
  Chip,
  CaseRow,
  DueChip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
} from '@/components/app/bits';
import {canCases} from '@/components/app/shell';
import {RoleWorkAreas} from '@/components/app/role_work_areas';
import {RoleResponsibilities} from '@/components/app/role_responsibilities';
import {NextStepCard} from '@/components/app/start/next_step';
import {nextStep} from '@/lib/next_step';
import type {ReviewerTask} from '@/lib/reviewer_tasks';
import {firstCases, isReturned, myOpenCases} from '@/lib/reviewer_start';

export function ReviewerStart({go}: {go: (to: string) => void}) {
  const cases = useApi<Case[]>(canCases() ? '/api/cases' : null);
  const work = useApi<ReviewerTask[]>(
    has('case:work:assigned') ? '/api/my-tasks' : null,
  );
  const tasks = useApi<HitlTask[]>(has('case:clear') ? '/api/hitl' : null);
  const canRules = hasAny('config:read', 'param:propose');
  const changes = useApi<unknown[]>(
    canRules ? '/api/rule-changes?status=proposed' : null,
  );
  const how = useApi<{
    roles: Record<
      string,
      {
        kind: string;
        label: string;
        duties: {text: string; source: string}[];
      }
    >;
  }>('/api/how-it-works');
  if (cases.loading || work.loading) return <Loading />;
  if (cases.error) return <ErrorBox e={cases.error} />;
  if (work.error) return <ErrorBox e={work.error} />;
  const mine = myOpenCases(cases.data ?? [], S.me?.user?.id, marks().cleared);
  const {shown, more} = firstCases(mine);
  const late = mine.filter(isLate).length;
  const soon = mine.filter(isDueSoon).length;
  const step = nextStep({
    open: mine,
    work: work.data ?? [],
    roleRequests: 0,
    isOwner: false,
    waiting: supervisoryReviewQueue(tasks.data ?? [], cases.data ?? []).length,
    canRules,
    canCases: canCases(),
    ruleChanges: changes.data?.length ?? 0,
  });
  return (
    <>
      <PageHead
        featured
        title="Home"
        sub={`Welcome, ${S.me!.user!.name.split(' ')[0]}`}
      />
      <NextStepCard step={step} go={go} />
      <div className="mb-6">
        <Panel
          title="My cases"
          hint={`Your open cases, earliest due date first. The limit for a final decision is ${S.ref!.dispositionDays} days.`}
          actions={
            <Button variant="outline" size="sm" onClick={() => go('/cases')}>
              See all cases
            </Button>
          }
        >
          <div className="mb-4 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
            <Stat label="Open cases" value={mine.length} />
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
          </div>
          {shown.length === 0 ? (
            <Empty>
              You have no open cases. Cases assigned to you appear here.
            </Empty>
          ) : (
            <ul className="divide-y">
              {shown.map(c => (
                <li key={c.id}>
                  <CaseRow onOpen={() => go(`/case/${c.id}?from=workspace`)}>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-medium">{c.head}</div>
                      <div className="mono text-xs text-muted-foreground">
                        {c.reviewNo} · {c.stageName} ·{' '}
                        <span className="whitespace-nowrap">
                          due {fmtD(c.due)}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2">
                        {isReturned(c) && <Chip tone="warn">Returned</Chip>}
                        <DueChip due={c.due} stage={c.stage} />
                      </div>
                      {isReturned(c) && (
                        <div className="mt-1 text-sm">
                          Supervisor comment: {c.returnComment}
                        </div>
                      )}
                    </div>
                  </CaseRow>
                </li>
              ))}
            </ul>
          )}
          {more > 0 && (
            <p className="mt-3 mb-0 text-sm text-muted-foreground">
              {plural(more, 'more case')} not shown.
            </p>
          )}
        </Panel>
      </div>
      <RoleResponsibilities
        roleIds={S.me?.user?.roles}
        definitions={how.data?.roles}
      />
      <RoleWorkAreas
        kind={S.me?.user?.kind}
        pages={S.me?.pages}
        heading="More pages"
        intro="Every page your account can open."
      />
    </>
  );
}
