// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The QC supervisor's start page: the next step, "Unit work" (the unit's cases that are unassigned, assigned or returned, with due dates), the cases waiting for supervisory review, the duties of the person's roles, and "More pages" with every page the account can open.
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
  Stat,
} from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { RoleWorkAreas } from "@/components/app/role_work_areas";
import { RoleResponsibilities } from "@/components/app/role_responsibilities";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import { nextStep } from "@/lib/next_step";
import { earliestFirst, firstCases, moreNotShown } from "@/lib/reviewer_start";
import { StartCaseRow } from "@/components/app/start/case_row";
import { UNIT_GROUP_LIMIT, groupUnitWork } from "@/lib/manager_start";

/** One group of the unit's cases: a heading with the number of cases, the first few cases and what to do when there are none. */
function UnitGroup({
  id,
  title,
  cases,
  empty,
  go,
}: {
  id: string;
  title: string;
  cases: Case[];
  empty: string;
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
      {shown.length === 0 ? (
        <p className="m-0 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y divide-border/70">
          {shown.map((c) => (
            <li key={c.id}>
              <StartCaseRow c={c} go={go} />
            </li>
          ))}
        </ul>
      )}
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
  const how = useApi<{
    roles: Record<
      string,
      {
        kind: string;
        label: string;
        duties: { text: string; source: string }[];
      }
    >;
  }>("/api/how-it-works");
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
  const openNote = `of ${plural(unit.open.length, "open case")}`;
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
      <PageHead
        featured
        title="Home"
        sub={`Welcome, ${S.me!.user!.name.split(" ")[0]}`}
      />
      <NextStepCard step={step} go={go} />
      <div className="mb-6">
        <Panel
          title="Unit work"
          hint={`Open cases in your unit, plus cases with no reviewer, which all supervisors share. Earliest due date first. The limit for a final decision is ${S.ref!.dispositionDays} days.`}
          actions={
            <Button variant="outline" size="sm" onClick={() => go("/cases")}>
              See all cases
            </Button>
          }
        >
          <div className="mb-2 grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
            <Stat
              label="Open cases"
              value={unit.open.length}
              note={`${plural(unit.open.length - unit.atReview.length, "case")} listed below, ${plural(unit.atReview.length, "case")} at ${review}`}
            />
            <Stat
              label={`Due within ${plural(dueSoonDays(), "day")}`}
              value={soon}
              tone={soon ? "warn" : undefined}
              note={openNote}
            />
            <Stat
              label={`Past the ${S.ref!.dispositionDays}-day limit`}
              value={late}
              tone={late ? "bad" : undefined}
              note={openNote}
            />
          </div>
          {unit.open.length === 0 ? (
            <Empty>
              Your unit has no open cases. Cases appear here when they come in
              from the sample list.
            </Empty>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-3">
              <UnitGroup
                id="unit-unassigned"
                title="Unassigned"
                cases={unit.unassigned}
                empty="No case waits for a reviewer. New cases appear here until you assign them on the Cases page."
                go={go}
              />
              <UnitGroup
                id="unit-assigned"
                title="Assigned"
                cases={unit.assigned}
                empty="No case is with a reviewer right now. Assign cases on the Cases page to start the work."
                go={go}
              />
              <UnitGroup
                id="unit-returned"
                title="Returned"
                cases={unit.returned}
                empty="No case is returned. A case appears here when you return it to its reviewer with a comment."
                go={go}
              />
            </div>
          )}
        </Panel>
      </div>
      {has("case:clear") && (
        <div className="mb-6">
          <Panel
            title={`Waiting for ${review}`}
            hint="Completed cases from your unit. Clear each case or return it to its reviewer. A case you reviewed yourself is not listed."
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
                {shownWaiting.shown.length === 0 ? (
                  <Empty>
                    Nothing is waiting for you. A case appears here when its
                    reviewer sends it to {review}.
                  </Empty>
                ) : (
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
                )}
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
      <RoleResponsibilities
        roleIds={S.me?.user?.roles}
        definitions={how.data?.roles}
        jobFunctions={S.me?.jobFunctions}
      />
      <RoleWorkAreas kind={S.me?.user?.kind} pages={S.me?.pages} shortMenu />
    </>
  );
}
