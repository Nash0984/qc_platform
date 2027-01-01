// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The QC reviewer's start page: the next step, then the reviewer's own open cases with what each one needs, a "Returned" chip and the supervisor's comment.
 * @module components/app/start/reviewer_start
 * @remarks
 * Data handled: household head names, review numbers, due dates and a supervisor's return comment for cases assigned to the signed-in reviewer.
 * Access: shown for a role whose settings menu.start is "reviewer". It reads GET /api/cases (case:read:assigned), GET /api/my-tasks (case:work:assigned) and, only with the permission, /api/hitl and /api/rule-changes. It adds no permission.
 */
import {
  S,
  has,
  hasAny,
  marks,
  supervisoryReviewQueue,
  type Case,
  type HitlTask,
} from "@/lib/api";
import { plural } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import { nextStep } from "@/lib/next_step";
import { caseNeed, type ReviewerTask } from "@/lib/reviewer_tasks";
import { firstCases, moreNotShown, myOpenCases } from "@/lib/reviewer_start";
import { StartCaseRow } from "@/components/app/start/case_row";

export function ReviewerStart({ go }: { go: (to: string) => void }) {
  const cases = useApi<Case[]>(canCases() ? "/api/cases" : null);
  const work = useApi<ReviewerTask[]>(
    has("case:work:assigned") ? "/api/my-tasks" : null,
  );
  const tasks = useApi<HitlTask[]>(has("case:clear") ? "/api/hitl" : null);
  const canRules = hasAny("config:read", "param:propose");
  const changes = useApi<unknown[]>(
    canRules ? "/api/rule-changes?status=proposed" : null,
  );
  if (cases.loading || work.loading) return <Loading />;
  if (cases.error) return <ErrorBox e={cases.error} />;
  if (work.error) return <ErrorBox e={work.error} />;
  const mine = myOpenCases(cases.data ?? [], S.me?.user?.id, marks().cleared);
  const { shown, more } = firstCases(mine);
  const step = nextStep(
    {
      open: mine,
      work: work.data ?? [],
      roleRequests: 0,
      isOwner: false,
      waiting: supervisoryReviewQueue(tasks.data ?? [], cases.data ?? [])
        .length,
      canRules,
      canCases: canCases(),
      ruleChanges: changes.data?.length ?? 0,
    },
    nextStepEnv(),
  );
  return (
    <>
      <PageHead title="Home" />
      <NextStepCard step={step} go={go} />
      <div className="mb-6">
        <Panel
          title="My cases"
          hint={`${plural(mine.length, "open case")}, earliest due date first.`}
          actions={
            <Button variant="outline" size="sm" onClick={() => go("/cases")}>
              See all cases
            </Button>
          }
        >
          {shown.length === 0 ? (
            <Empty>
              You have no open cases. Cases assigned to you appear here.
            </Empty>
          ) : (
            <ul className="divide-y">
              {shown.map((c) => (
                <li key={c.id}>
                  <StartCaseRow
                    c={c}
                    need={caseNeed(c.id, work.data ?? [])}
                    go={go}
                  />
                </li>
              ))}
            </ul>
          )}
          {more > 0 && (
            <p className="mt-3 mb-0 text-sm text-muted-foreground">
              {moreNotShown(more)}.
            </p>
          )}
        </Panel>
      </div>
    </>
  );
}
