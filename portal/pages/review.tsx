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
import { useState } from "react";
import { useApi } from "@/lib/hooks";
import {
  S,
  dueSoonDays,
  fmtD,
  isDueSoon,
  isLate,
  money,
  marks,
  supervisoryReviewQueue,
  type Case,
  type HitlTask,
} from "@/lib/api";
import { supervisoryReviewStage, inSentence, plural } from "@/lib/terms";
import { canCases } from "@/components/app/shell";
import {
  Banner,
  Chip,
  DueChip,
  Empty,
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  Disclosure,
} from "@/components/app/bits";
import { Field } from "@/components/app/form";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableCaption,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const FIND = ["", "", "Overissuance", "Underissuance", "Ineligible"];
type QueueFilter = "all" | "urgent" | "reopened" | "error";

export default function Review({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<HitlTask[]>("/api/hitl");
  const cs = useApi<Case[]>(canCases() ? "/api/cases" : null);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<QueueFilter>("all");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const rv = [...supervisoryReviewQueue(data ?? [], cs.data ?? [])].sort(
    (a, b) => (a.due ?? "9999-12-31").localeCompare(b.due ?? "9999-12-31"),
  );
  const own = (data ?? []).filter(
    (t) => t.gate === "HG-3" && t.independentReviewRequired,
  ).length;
  const title =
    S.me?.pages?.find((x: { key: string }) => x.key === "review")?.label ??
    supervisoryReviewStage();
  const near = cs.data
    ? cs.data.filter((c) => c.stage === marks().supervisory_review - 1).length
    : null;
  const isUrgent = (t: HitlTask) =>
    Boolean(t.due && (isLate({ due: t.due }) || isDueSoon({ due: t.due })));
  const isErrorFinding = (t: HitlTask) =>
    t.caseType !== "Negative" && (t.payload?.item8 ?? 0) > 1;
  const urgentCount = rv.filter(isUrgent).length;
  const lateCount = rv.filter((t) =>
    Boolean(t.due && isLate({ due: t.due })),
  ).length;
  const reopenedCount = rv.filter((t) => Boolean(t.payload?.reopened)).length;
  const errorCount = rv.filter(isErrorFinding).length;
  const query = q.trim().toLowerCase();
  const searched = rv.filter(
    (t) =>
      !query ||
      `${t.reviewNo} ${t.caseNumber} ${t.office} ${t.reviewerName ?? ""}`
        .toLowerCase()
        .includes(query),
  );
  const shown = searched.filter((t) => {
    if (filter === "urgent") return isUrgent(t);
    if (filter === "reopened") return Boolean(t.payload?.reopened);
    if (filter === "error") return isErrorFinding(t);
    return true;
  });
  const hasFilters = q.trim() !== "" || filter !== "all";
  const clearFilters = () => {
    setQ("");
    setFilter("all");
  };
  return (
    <>
      <PageHead
        title={title}
        sub="Review completed cases for your unit, including cases reopened for another review. Clear each case or return it to its reviewer."
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Waiting for review" value={rv.length} />
        <Stat
          label={`Past due or due within ${plural(dueSoonDays(), "day")}`}
          value={urgentCount}
          tone={lateCount > 0 ? "bad" : urgentCount > 0 ? "warn" : undefined}
          note={
            lateCount > 0 ? `${plural(lateCount, "case")} past due` : undefined
          }
        />
        <Stat
          label="Reopened"
          value={reopenedCount}
          tone={reopenedCount > 0 ? "warn" : undefined}
        />
        {near !== null && near !== undefined && (
          <Stat
            label={`At ${S.ref!.stages[marks().supervisory_review - 1]}`}
            value={near}
            note="Next in line for review"
          />
        )}
      </div>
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
            ? "1 case you reviewed yourself is not listed."
            : `${own} cases you reviewed yourself are not listed.`}{" "}
          Another supervisor must clear {own === 1 ? "it" : "them"}.
        </p>
      )}
      {rv.length === 0 ? (
        <Banner slim className="mb-0">
          Nothing is waiting for you. A case appears here when its reviewer
          sends it to {inSentence(supervisoryReviewStage())}.
          {near !== null && near !== undefined && (
            <>
              {" "}
              {near} {near === 1 ? "case is" : "cases are"} at{" "}
              {S.ref!.stages[marks().supervisory_review - 1]} now.
            </>
          )}{" "}
          <a
            className="usa-link"
            href="#/cases"
            onClick={(e) => {
              e.preventDefault();
              go("/cases");
            }}
          >
            See all cases
          </a>
        </Banner>
      ) : (
        <>
          <div
            role="group"
            aria-label="Filter review queue"
            className="workspace-panel mb-4 space-y-3 rounded-xl border border-border bg-card p-4"
          >
            <div className="flex flex-wrap items-end gap-3">
              <Field
                label="Search queue"
                hint="Review number, case number, reviewer, or office"
                className="w-full sm:w-80"
              >
                {(a) => (
                  <Input
                    {...a}
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                  />
                )}
              </Field>
              {hasFilters && (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={clearFilters}
                >
                  Clear filters
                </Button>
              )}
            </div>
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3"
              role="group"
              aria-label="Quick queue filter"
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ["all", "All waiting", searched.length],
                    ["urgent", "Urgent", searched.filter(isUrgent).length],
                    [
                      "reopened",
                      "Reopened",
                      searched.filter((t) => Boolean(t.payload?.reopened))
                        .length,
                    ],
                    [
                      "error",
                      "With error finding",
                      searched.filter(isErrorFinding).length,
                    ],
                  ] as const
                ).map(([key, label, count]) => {
                  const active = filter === key;
                  return (
                    <Button
                      variant="ghost"
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setFilter(key)}
                      className={cn(
                        "inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-background text-foreground hover:bg-accent/60",
                      )}
                    >
                      <span>{label}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                          active
                            ? "bg-primary-foreground/20 text-primary-foreground"
                            : "bg-secondary text-muted-foreground",
                        )}
                      >
                        {count}
                      </span>
                    </Button>
                  );
                })}
              </div>
              <p className="text-sm text-muted-foreground" role="status">
                Showing {shown.length} of {rv.length}{" "}
                {rv.length === 1 ? "case" : "cases"}
                {errorCount > 0 && filter === "all" && !query
                  ? ` · ${plural(errorCount, "case")} with error findings`
                  : ""}
              </p>
            </div>
          </div>
          <Panel className="overflow-x-auto p-0">
            {shown.length === 0 ? (
              <Empty>
                <div className="space-y-3">
                  <p>No waiting cases match these filters.</p>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={clearFilters}
                  >
                    Clear all filters
                  </Button>
                </div>
              </Empty>
            ) : (
              <Table
                aria-label={`Cases waiting for ${inSentence(supervisoryReviewStage())}`}
              >
                <TableCaption className="sr-only">
                  Completed cases waiting for{" "}
                  {inSentence(supervisoryReviewStage())}
                </TableCaption>
                <TableHeader>
                  <TableRow>
                    <TableHead>Review</TableHead>
                    <TableHead className="hidden md:table-cell">
                      Assigned reviewer
                    </TableHead>
                    <TableHead className="hidden md:table-cell">
                      Due date
                    </TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden lg:table-cell">
                      Result
                    </TableHead>
                    <TableHead className="text-right">
                      <span className="sr-only">Action</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((t) => (
                    <TableRow key={t.id} className="hover:bg-accent/30">
                      <TableCell>
                        <div className="mono font-medium">{t.reviewNo}</div>
                        <div className="mono text-xs text-muted-foreground">
                          {t.caseNumber}
                        </div>
                        <div className="mt-1 whitespace-normal text-xs text-muted-foreground md:hidden">
                          {t.reviewerName ?? "Unassigned"} · {t.office}
                          {t.due ? ` · Due ${fmtD(t.due)}` : ""}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        <div>{t.reviewerName ?? "Unassigned"}</div>
                        <div className="text-xs text-muted-foreground">
                          {t.office}
                        </div>
                      </TableCell>
                      <TableCell className="hidden md:table-cell">
                        {t.due ? (
                          <div className="flex flex-col items-start gap-1">
                            <span className="whitespace-nowrap">
                              {fmtD(t.due)}
                            </span>
                            <DueChip
                              due={t.due}
                              stage={marks().supervisory_review}
                            />
                          </div>
                        ) : (
                          "Not set"
                        )}
                      </TableCell>
                      <TableCell>
                        <Chip tone={t.payload?.reopened ? "warn" : "info"}>
                          {t.payload?.reopened
                            ? "Reopened"
                            : "Ready for review"}
                        </Chip>
                      </TableCell>
                      <TableCell className="hidden lg:table-cell">
                        {t.caseType === "Negative" ? (
                          <Chip>Negative action review</Chip>
                        ) : t.payload?.item8 > 1 ? (
                          <Chip tone="bad">
                            {FIND[t.payload.item8]} {money(t.payload.amount)}
                          </Chip>
                        ) : t.payload?.item8 === 1 ? (
                          <Chip tone="ok">No error</Chip>
                        ) : (
                          "See case findings"
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          size="sm"
                          className="whitespace-nowrap"
                          onClick={() => go(`/case/${t.caseId}?from=review`)}
                        >
                          Review case
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </>
      )}
    </>
  );
}
