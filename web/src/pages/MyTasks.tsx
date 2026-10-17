// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The reviewer's own task list, grouped by case with the case due soonest first.
 * @see DB-9
 * @module pages/MyTasks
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
import {
  Chip,
  Disclosure,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { daysText } from "@/lib/terms";

type Task = {
  key: string;
  caseId: string;
  reviewNo: string;
  head: string;
  kind: string;
  label: string;
  status: string;
  due: string;
  dueFrom: "task" | "case";
};

/** One short status per task: what kind of item it is and where it stands. */
const STATUS = (
  t: Task,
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

export default function MyTasks({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<Task[]>("/api/my-tasks");
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const groups = new Map<string, Task[]>();
  for (const t of data ?? [])
    groups.set(t.caseId, [...(groups.get(t.caseId) ?? []), t]);
  const cases = [...groups.values()]
    .map((ts) => ({
      ts,
      first: ts[0],
      caseDue: ts.find((t) => t.dueFrom === "case")?.due ?? ts[0].due,
    }))
    .sort(
      (a, b) =>
        a.caseDue.localeCompare(b.caseDue) ||
        a.first.reviewNo.localeCompare(b.first.reviewNo),
    );
  return (
    <div>
      <PageHead
        title="My tasks"
        sub="Open tasks on the cases assigned to you, grouped by case. The case due soonest is first."
      />
      <Panel>
        {!cases.length ? (
          <Empty>
            You have no open tasks. New tasks appear here when a case is
            assigned to you.
          </Empty>
        ) : (
          cases.map(({ ts, first, caseDue }) => {
            const d = daysLeft(caseDue);
            const when = d < 0 ? daysText(d) : `due ${fmtD(caseDue)}`;
            return (
              <Disclosure
                key={first.caseId}
                summary={`${first.head}, review ${first.reviewNo}: ${ts.length} open ${ts.length === 1 ? "task" : "tasks"}, ${when}`}
              >
                <p className="mb-2 text-base">
                  <a
                    className="usa-link"
                    href={`#/case/${first.caseId}`}
                    onClick={(e) => {
                      e.preventDefault();
                      go(`/case/${first.caseId}`);
                    }}
                  >
                    Open the {first.head} case
                  </a>
                  {d < 0 && (
                    <>
                      {" "}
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
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {ts.map((t) => {
                      const s = STATUS(t);
                      return (
                        <TableRow key={t.key}>
                          <TableCell>{t.label}</TableCell>
                          <TableCell>
                            <Chip tone={s.tone}>{s.text}</Chip>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {t.dueFrom === "task"
                              ? fmtD(t.due)
                              : "With the case"}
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
