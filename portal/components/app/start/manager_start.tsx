// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The QC supervisor's start page: the next step, the cases waiting for supervisory review, and "Unit work" (the unit's cases that are unassigned, returned or assigned, with due dates). A group or section with no cases is left out.
 * @module components/app/start/manager_start
 * @remarks
 * Data handled: household head names, review numbers, due dates and a supervisor's return comment for cases in the signed-in supervisor's unit, reviewer names from the supervisory review list (/api/hitl), and role duty text from /api/how-it-works.
 * Access: shown for a role whose settings menu.start is "manager". It reads GET /api/cases (case:read:unit), /api/how-it-works and, only with the permission, /api/hitl (case:clear) and /api/rule-changes. It adds no permission; the server limits each list and the page list comes from /api/auth/me.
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
} from "@/lib/api";
import { inSentence, plural, supervisoryReviewStage } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  CaseRow,
  DueChip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import { nextStep } from "@/lib/next_step";
import { earliestFirst, firstCases, moreNotShown } from "@/lib/reviewer_start";
import { StartCaseRow } from "@/components/app/start/case_row";
import { UNIT_GROUP_LIMIT, groupUnitWork } from "@/lib/manager_start";

/** One group of the unit's cases: a heading with the number of cases and the first few cases. */
function UnitGroup({
  id,
  title,
  cases,
  go,
}: {
  id: string;
  title: string;
  cases: Case[];
  go: (to: string) => void;
}) {
  const { shown, more } = firstCases(cases, UNIT_GROUP_LIMIT);
  return (
    <section
      aria-labelledby={id}
      className="flex min-w-0 flex-col rounded-lg border border-border bg-background/70 p-3.5"
    >
      <div className="mb-2 flex items-center justify-between gap-2 border-b border-border/70 pb-2">
        <h3 id={id} className="m-0 text-base font-bold">
          {title}{" "}
          <span className="font-normal text-muted-foreground">
            ({plural(cases.length, "case")})
          </span>
        </h3>
      </div>
      <ul className="divide-y divide-border/70">
        {shown.map((c) => (
          <li key={c.id}>
            <StartCaseRow c={c} go={go} />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <p className="mt-2 mb-0 text-sm text-muted-foreground">
          {moreNotShown(more)}.
        </p>
      )}
    </section>
  );
}

export function ManagerStart({ go }: { go: (to: string) => void }) {
  const cases = useApi<Case[]>(canCases() ? "/api/cases" : null);
  const tasks = useApi<HitlTask[]>(has("case:clear") ? "/api/hitl" : null);
  const canRules = hasAny("config:read", "param:propose");
  const changes = useApi<unknown[]>(
    canRules ? "/api/rule-changes?status=proposed" : null,
  );
  if (cases.loading || tasks.loading) return <Loading />;
  if (cases.error) return <ErrorBox e={cases.error} />;
  const all = cases.data ?? [];
  const unit = groupUnitWork(all, marks());
  const review = inSentence(supervisoryReviewStage());
  const waiting = tasks.error
    ? []
    : earliestFirst(supervisoryReviewQueue(tasks.data ?? [], all));
  const shownWaiting = firstCases(waiting, UNIT_GROUP_LIMIT);
  const late = unit.open.filter(isLate).length;
  const soon = unit.open.filter(isDueSoon).length;
  // Cases that need the supervisor come first. A group with no cases is left out.
  const groups = [
    { id: "unit-unassigned", title: "Unassigned", cases: unit.unassigned },
    { id: "unit-returned", title: "Returned", cases: unit.returned },
    { id: "unit-assigned", title: "Assigned", cases: unit.assigned },
  ].filter((g) => g.cases.length > 0);
  const step = nextStep(
    {
      open: unit.open,
      work: [],
      roleRequests: 0,
      isOwner: false,
      waiting: waiting.length,
      canRules,
      canCases: canCases(),
      ruleChanges: changes.data?.length ?? 0,
      unassigned: unit.unassigned.length,
    },
    nextStepEnv(),
  );
  return (
    <>
      <PageHead title="Home" />
      <NextStepCard step={step} go={go} />
      {has("case:clear") && (!!tasks.error || waiting.length > 0) && (
        <div className="mb-6">
          <Panel
            title={`Waiting for ${review}`}
            hint="Clear each case or return it to its reviewer. A case you reviewed yourself is not listed."
            actions={
              <Button variant="outline" size="sm" onClick={() => go("/review")}>
                Open {review}
              </Button>
            }
          >
            {tasks.error ? (
              <ErrorBox
                e={tasks.error}
                what="section"
                retry={() => void tasks.reload()}
              />
            ) : (
              <>
                <p className="mb-2 text-sm font-bold">
                  {plural(waiting.length, "case")} waiting
                </p>
                <ul className="divide-y">
                  {shownWaiting.shown.map((t) => (
                    <li key={t.id}>
                      <CaseRow
                        onOpen={() =>
                          go(
                            t.caseId
                              ? `/case/${t.caseId}?from=workspace`
                              : "/review",
                          )
                        }
                      >
                        <div className="min-w-0 flex-1">
                          <div className="mono font-medium">{t.reviewNo}</div>
                          <div className="text-xs text-muted-foreground">
                            {t.reviewerName
                              ? `Reviewer ${t.reviewerName}`
                              : "No reviewer"}
                            {t.due && (
                              <>
                                {" · "}
                                <span className="whitespace-nowrap">
                                  due {fmtD(t.due)}
                                </span>
                                <div className="mb-6">
                                  <Panel
                                    title="Unit work"
                                    hint={`${plural(unit.open.length, "open case")}: ${soon} due within ${plural(dueSoonDays(), "day")}, ${late} past the ${S.ref!.dispositionDays}-day limit. All supervisors share the unassigned cases.`}
                                    actions={
                                      <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => go("/cases")}
                                      >
                                        See all cases
                                      </Button>
                                    }
                                  >
                                    {unit.open.length === 0 ? (
                                      <Empty>
                                        Your unit has no open cases. Cases
                                        appear here when they come in from the
                                        sample list.
                                      </Empty>
                                    ) : (
                                      <div className="grid gap-4">
                                        {groups.map((g) => (
                                          <UnitGroup
                                            key={g.id}
                                            {...g}
                                            go={go}
                                          />
                                        ))}
                                      </div>
                                    )}
                                  </Panel>
                                </div>
                              </>
                            )}
                          </div>
                          {t.due && (
                            <div className="mt-1">
                              <DueChip
                                due={t.due}
                                stage={marks().supervisory_review}
                              />
                            </div>
                          )}
                        </div>
                      </CaseRow>
                    </li>
                  ))}
                </ul>
                {shownWaiting.more > 0 && (
                  <p className="mt-2 mb-0 text-sm text-muted-foreground">
                    {moreNotShown(shownWaiting.more)}.
                  </p>
                )}
              </>
            )}
          </Panel>
        </div>
      )}
    </>
  );
}
