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
import { useApi } from "@/lib/hooks";
import { daysLeft, fmtD } from "@/lib/api";
import { Chip, Empty, ErrorBox, PageHead, Panel } from "@/components/app/bits";
import { daysText } from "@/lib/terms";
import {
  groupReviewerTasks,
  reviewerTaskAction,
  type ReviewerTask,
} from "@/lib/reviewer_tasks";

/** One short status per task: what kind of item it is and where it stands. */
const STATUS = (
  t: ReviewerTask,
): { text: string; tone: "bad" | "warn" | "neutral" | "info" } => {
  if (t.kind === "document")
    return t.status === "Missing"
      ? { text: "Document missing", tone: "warn" }
      : { text: "Document asked for", tone: "neutral" };
  if (t.kind === "decision") return { text: "Decision waiting", tone: "info" };
  return t.status === "Scheduled"
    ? { text: "Scheduled", tone: "neutral" }
    : { text: "To do", tone: "neutral" };
};

/** Keep the origin marker on both the native link and the app's hash navigation. */
const fromMyTasks = (to: string) =>
  `${to}${to.includes("?") ? "&" : "?"}from=my-tasks`;

const follow = (
  event: React.MouseEvent<HTMLAnchorElement>,
  go: (t: string) => void,
  to: string,
) => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  go(to);
};

export default function MyTasks({ go }: { go: (t: string) => void }) {
  const { data, error, loading, reload } =
    useApi<ReviewerTask[]>("/api/my-tasks");
  const cases = groupReviewerTasks(data ?? []);
  const taskCount = data?.length ?? 0;
  return (
    <div className="mx-auto w-full max-w-6xl">
      <PageHead
        title="My tasks"
        sub="Open tasks on your assigned cases. The earliest task deadline comes first, even when its case is due later."
      />
      {loading ? (
        <section
          aria-label="Loading your tasks"
          aria-busy="true"
          className="space-y-3"
        >
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="animate-pulse border border-border bg-card p-4 motion-reduce:animate-none"
            >
              <div className="h-5 w-2/5 rounded-sm bg-secondary" />
              <div className="mt-4 h-4 w-3/4 rounded-sm bg-secondary" />
              <div className="mt-3 h-10 w-full rounded-sm bg-secondary" />
            </div>
          ))}
        </section>
      ) : error ? (
        <div className="border border-border bg-card p-4">
          <ErrorBox
            e={error}
            what="section"
            retry={() => {
              void reload();
            }}
          />
        </div>
      ) : !cases.length ? (
        <Panel title="Your work queue">
          <Empty>
            You have no open tasks. New tasks appear here when a case is
            assigned to you.
          </Empty>
        </Panel>
      ) : (
        <section
          aria-label="Assigned cases and open tasks"
          className="space-y-4"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border pb-3">
            <h2 className="text-lg font-bold">Your work queue</h2>
            <p className="text-sm text-muted-foreground">
              {cases.length} {cases.length === 1 ? "case" : "cases"} ·{" "}
              {taskCount} open {taskCount === 1 ? "task" : "tasks"}
            </p>
          </div>
          {cases.map(({ ts, first, caseDue, nextDue }) => {
            const d = daysLeft(nextDue);
            const dueText = d < 0 ? daysText(d) : `Due ${fmtD(nextDue)}`;
            const status = STATUS(first);
            const casePath = fromMyTasks(
              `/case/${encodeURIComponent(first.caseId)}`,
            );
            return (
              <article
                key={first.caseId}
                aria-label={`${first.head}, review ${first.reviewNo}`}
                className="overflow-hidden border border-border bg-card shadow-sm transition-colors duration-150 hover:border-primary/60 motion-reduce:transition-none"
              >
                <header className="flex flex-col gap-3 border-b border-border bg-secondary/60 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="min-w-0">
                    <h3 className="break-words text-lg font-bold">
                      {first.head}
                      <span className="ml-2 text-base font-normal text-muted-foreground">
                        Review {first.reviewNo}
                      </span>
                    </h3>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {ts.length} open {ts.length === 1 ? "task" : "tasks"}
                      <span aria-hidden="true"> · </span>
                      Case due {fmtD(caseDue)}
                    </p>
                  </div>
                </header>

                <div className="p-4 sm:p-5">
                  <div
                    className={`border-l-4 p-4 ${
                      d < 0
                        ? "border-bad bg-bad-soft/50"
                        : "border-primary bg-accent/40"
                    }`}
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        Next task
                      </span>
                      <Chip tone={d < 0 ? "bad" : "neutral"}>{dueText}</Chip>
                    </div>
                    <p className="mt-2 break-words text-base font-bold">
                      {first.label}
                    </p>
                    <div className="mt-3 flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2">
                        <Chip tone={status.tone}>{status.text}</Chip>
                        {(d < 0 || first.dueFrom === "case") && (
                          <span className="text-sm text-muted-foreground">
                            {d < 0
                              ? `Task due ${fmtD(first.due)}`
                              : "Uses the case deadline"}
                            {d < 0 &&
                              first.dueFrom === "case" &&
                              " (case deadline)"}
                          </span>
                        )}
                      </div>
                      <div className="flex w-full flex-col items-start gap-2 sm:w-auto sm:flex-row sm:items-center">
                        <TaskAction task={first} go={go} prominent />
                        <a
                          className="usa-link inline-flex min-h-11 items-center rounded-sm px-2 font-semibold underline-offset-4 transition-colors duration-150 hover:bg-accent/60 motion-reduce:transition-none"
                          href={`#${casePath}`}
                          onClick={(e) => follow(e, go, casePath)}
                        >
                          Open the {first.head} case
                        </a>
                      </div>
                    </div>
                  </div>

                  {ts.length > 1 && (
                    <section
                      aria-label={`Other open tasks for ${first.head}, review ${first.reviewNo}`}
                      className="mt-5"
                    >
                      <h4 className="mb-2 text-sm font-bold">
                        Other open tasks
                      </h4>
                      <ul className="divide-y divide-border border-y border-border">
                        {ts.slice(1).map((task) => (
                          <TaskRow key={task.key} task={task} go={go} />
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}
    </div>
  );
}

function TaskAction({
  task,
  go,
  prominent = false,
}: {
  task: ReviewerTask;
  go: (t: string) => void;
  prominent?: boolean;
}) {
  const action = reviewerTaskAction(task);
  const target = fromMyTasks(action.to);
  return (
    <a
      className={
        prominent
          ? "inline-flex min-h-11 w-full items-center justify-center rounded-sm bg-primary px-4 py-2 text-center font-bold text-primary-foreground underline-offset-4 transition-colors duration-150 hover:bg-primary/90 focus-visible:outline-offset-2 sm:w-auto motion-reduce:transition-none"
          : "usa-link inline-flex min-h-11 items-center rounded-sm px-2 py-2 font-semibold underline-offset-4 transition-colors duration-150 hover:bg-accent/60 motion-reduce:transition-none"
      }
      href={`#${target}`}
      aria-label={`${action.label}: ${task.label}, review ${task.reviewNo}`}
      onClick={(e) => follow(e, go, target)}
    >
      {action.label}
    </a>
  );
}

function TaskRow({
  task,
  go,
}: {
  task: ReviewerTask;
  go: (t: string) => void;
}) {
  const status = STATUS(task);
  const d = daysLeft(task.due);
  return (
    <li className="grid gap-x-4 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <p className="break-words font-semibold">{task.label}</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Chip tone={status.tone}>{status.text}</Chip>
          <span className="text-sm text-muted-foreground">
            {d < 0 ? `${daysText(d)} · ` : ""}
            Due {fmtD(task.due)}
            {task.dueFrom === "case" && " (case deadline)"}
          </span>
        </div>
      </div>
      <TaskAction task={task} go={go} />
    </li>
  );
}
