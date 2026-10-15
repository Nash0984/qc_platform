// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The reviewer's own task list across their assigned cases, in due-date order.
 * @see DB-9
 * @module pages/MyTasks
 * @remarks
 * Data handled: household head name and review number; nothing is kept in the browser.
 * Access: case:work:assigned, enforced by the server; the menu entry hides without it.
 */
/**
 * The reviewer's own task list: every open review task, missing document and waiting decision across their cases, in due-date order.
 */
import { useApi } from "@/lib/hooks";
import { Chip, Empty, ErrorBox, Loading, PageHead, Panel } from "@/components/app/bits";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

const KIND: Record<string, string> = { review_task: "Review task", document: "Document", decision: "Decision" };

export default function MyTasks({ go }: { go: (t: string) => void }) {
  const { data, error, loading } = useApi<any[]>("/api/my-tasks");
  if (loading) return <Loading />; if (error) return <ErrorBox e={error} />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div>
      <PageHead title="My tasks" sub="Everything still open across the cases assigned to you, soonest first." />
      <Panel className="overflow-x-auto">
        {!data?.length ? <Empty>You have no open tasks.</Empty> : (
          <Table aria-label="My tasks"><TableHeader><TableRow><TableHead>Due</TableHead><TableHead>Case</TableHead><TableHead>Type</TableHead><TableHead>Task</TableHead><TableHead>Status</TableHead></TableRow></TableHeader><TableBody>
            {data.map((t) => (
              <TableRow key={t.key}>
                <TableCell>{t.due} {t.due < today && <Chip tone="bad">Late</Chip>}{t.dueFrom === "case" && <span className="block text-xs text-muted-foreground">case deadline</span>}</TableCell>
                <TableCell><a className="underline" href={`#/case/${t.caseId}`} onClick={(e) => { e.preventDefault(); go(`/case/${t.caseId}`); }}>{t.reviewNo}</a> <span className="text-muted-foreground">{t.head}</span></TableCell>
                <TableCell>{KIND[t.kind]}</TableCell><TableCell>{t.label}</TableCell><TableCell>{t.status}</TableCell>
              </TableRow>))}
          </TableBody></Table>)}
      </Panel>
    </div>
  );
}
