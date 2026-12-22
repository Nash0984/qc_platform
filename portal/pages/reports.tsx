// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reviewer reports for a chosen period: activity, cycle times, Regional Office outcomes, monthly review time with CSV download, and error types by reviewer.
 * @module pages/reports
 * @remarks
 * Data handled: Reviewer names with their workload and timing figures; error types are shown by element and cause counts.
 * Access: coaching:read:unit or coaching:read:state; the Error types tab needs coaching:errors:unit.
 */
import { useState } from "react";
import { fmtM, has, todayYmd } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import {
  PageHead,
  Panel,
  Loading,
  ErrorBox,
  Empty,
  Banner,
  Chip,
  Stat,
} from "@/components/app/bits";
import { TextField } from "@/components/app/form";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const iso = (d: Date) => todayYmd(d);
const num = (v: number | null | undefined, d = 1, none = "None") =>
  v === null || v === undefined ? none : v.toFixed(d);
/** True when every figure in the table would be zero or blank, so a one-line note can stand in for it. */
const allZero = (vals: (number | null | undefined)[]) => vals.every((v) => !v);

interface ReviewerRow {
  reviewerId: string;
  name: string;
  open: number;
  submitted: number;
  cleared: number;
  returnedForRework: number;
  submittedLate: number;
  overdueOpen: number;
  avgCycleDays: number | null;
  avgHoursInStage: Record<string, number | null>;
  regionalOutcomes: Record<string, number | undefined>;
}
interface MonthRow {
  month: string;
  submitted: number;
  returned: number;
  avgReviewDays: number | null;
  returnedRate: number | null;
}
interface ErrorTypeRow {
  reviewerId: string;
  name: string;
  reviews: number;
  byElement: Record<string, { n: number; dollars: number }>;
  byCause: Record<string, number>;
}

function Activity({ q }: { q: string }) {
  const {
    data: raw,
    error,
    loading,
  } = useApi<{ reviewers: ReviewerRow[] }>(`/api/reports/reviewers?${q}`, [q]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const data = raw!;
  const stages = [
    ...new Set(data.reviewers.flatMap((r) => Object.keys(r.avgHoursInStage))),
  ];
  const totalOpen = data.reviewers.reduce((sum, r) => sum + r.open, 0);
  const totalSubmitted = data.reviewers.reduce(
    (sum, r) => sum + r.submitted,
    0,
  );
  const totalCleared = data.reviewers.reduce((sum, r) => sum + r.cleared, 0);
  const totalOverdue = data.reviewers.reduce(
    (sum, r) => sum + r.overdueOpen,
    0,
  );
  return (
    <>
      {data.reviewers.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Open cases" value={totalOpen} />
          <Stat label="Submitted in period" value={totalSubmitted} />
          <Stat label="Cleared in period" value={totalCleared} />
          <Stat
            label="Overdue now"
            value={totalOverdue}
            tone={totalOverdue > 0 ? "bad" : undefined}
          />
        </div>
      )}
      <Panel className="mb-4 overflow-x-auto" title="Cases by reviewer">
        {!data.reviewers.length ? (
          <Empty>No reviewers in your view.</Empty>
        ) : (
          <Table aria-label="Open, submitted and returned cases by reviewer">
            <TableCaption className="text-left">
              "Days to submit" is the average from assignment to submission.
              "None submitted" means the reviewer submitted no case in these
              dates.
            </TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Reviewer</TableHead>
                <TableHead className="text-right">Open</TableHead>
                <TableHead className="text-right">Submitted</TableHead>
                <TableHead className="text-right">Cleared</TableHead>
                <TableHead className="text-right">Returned</TableHead>
                <TableHead className="text-right">Late</TableHead>
                <TableHead className="text-right">Overdue now</TableHead>
                <TableHead className="text-right">Days to submit</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.reviewers.map((r) => (
                <TableRow key={r.reviewerId} className="hover:bg-accent/30">
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-right">{r.open}</TableCell>
                  <TableCell className="text-right">{r.submitted}</TableCell>
                  <TableCell className="text-right">{r.cleared}</TableCell>
                  <TableCell className="text-right">
                    {r.returnedForRework}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.submittedLate ? (
                      <Chip tone="warn">{r.submittedLate} late</Chip>
                    ) : (
                      0
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {r.overdueOpen ? (
                      <Chip tone="bad">{r.overdueOpen} overdue</Chip>
                    ) : (
                      0
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {num(r.avgCycleDays, 1, "None submitted")}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {stages.length > 0 &&
        (allZero(
          data.reviewers.flatMap((r) =>
            stages.map((s) => r.avgHoursInStage[s]),
          ),
        ) ? (
          <p className="mb-4 text-base">
            <b>Average hours in each stage:</b> no case left a stage in these
            dates.
          </p>
        ) : (
          <Panel
            title="Average hours in each stage"
            hint="Counted when a case left the stage during the period."
            className="mb-4"
          >
            <Table aria-label="Average hours in each stage, by reviewer">
              <TableHeader>
                <TableRow>
                  <TableHead>Reviewer</TableHead>
                  {stages.map((s) => (
                    <TableHead key={s} className="text-right">
                      {s}
                    </TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.reviewers.map((r) => (
                  <TableRow key={r.reviewerId}>
                    <TableCell>{r.name}</TableCell>
                    {stages.map((s) => (
                      <TableCell key={s} className="text-right">
                        {num(r.avgHoursInStage[s])}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Panel>
        ))}
      {allZero(
        data.reviewers.flatMap((r) =>
          ["approved", "returned", "disagreement"].map(
            (k) => r.regionalOutcomes[k],
          ),
        ),
      ) ? (
        <p className="text-base">
          <b>Regional Office outcomes:</b> no Regional Office result came back
          in these dates.
        </p>
      ) : (
        <Panel title="Regional Office outcomes">
          <Table aria-label="Regional Office outcomes by reviewer">
            <TableHeader>
              <TableRow>
                <TableHead>Reviewer</TableHead>
                <TableHead className="text-right">Approved</TableHead>
                <TableHead className="text-right">Returned</TableHead>
                <TableHead className="text-right">Disagreement</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.reviewers.map((r) => (
                <TableRow key={r.reviewerId}>
                  <TableCell>{r.name}</TableCell>
                  {["approved", "returned", "disagreement"].map((k) => (
                    <TableCell key={k} className="text-right">
                      {r.regionalOutcomes[k] ?? 0}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Panel>
      )}
    </>
  );
}
function Monthly({ q }: { q: string }) {
  const {
    data: raw,
    error,
    loading,
  } = useApi<{ months: MonthRow[] }>(`/api/reports/monthly?${q}`, [q]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const data = raw!;
  return (
    <Panel
      title="Review time and returns by month"
      actions={
        <a
          className="usa-button usa-button--outline"
          href={`/api/reports/monthly?${q}&format=csv`}
        >
          Download spreadsheet (CSV)
        </a>
      }
    >
      {!data.months.length ? (
        <Empty>No reviews were submitted in this period.</Empty>
      ) : (
        <Table aria-label="Review time and returns by month">
          <TableHeader>
            <TableRow>
              <TableHead>Month</TableHead>
              <TableHead className="text-right">Submitted</TableHead>
              <TableHead className="text-right">Returned</TableHead>
              <TableHead className="text-right">Days to submit</TableHead>
              <TableHead className="text-right">Returned rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.months.map((m) => (
              <TableRow key={m.month}>
                <TableCell>{fmtM(m.month)}</TableCell>
                <TableCell className="text-right">{m.submitted}</TableCell>
                <TableCell className="text-right">{m.returned}</TableCell>
                <TableCell className="text-right">
                  {num(m.avgReviewDays, 1, "None submitted")}
                </TableCell>
                <TableCell className="text-right">
                  {m.returnedRate === null
                    ? "None submitted"
                    : `${(m.returnedRate * 100).toFixed(1)}%`}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}
function ErrorTypes({ q }: { q: string }) {
  const {
    data: raw,
    error,
    loading,
  } = useApi<{ notice: string; reviewers: ErrorTypeRow[] }>(
    `/api/reports/error-types?${q}`,
    [q],
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const data = raw!;
  return (
    <>
      <Banner tone="warn">{data.notice}</Banner>
      <div className="mt-4 space-y-3">
        {data.reviewers.map((r) => (
          <Panel
            key={r.reviewerId}
            title={r.name}
            hint={`${r.reviews} ${r.reviews === 1 ? "review" : "reviews"} submitted in the period`}
          >
            {!Object.keys(r.byElement).length ? (
              <Empty>No errors found in these reviews.</Empty>
            ) : (
              <Table aria-label="Error findings by element for one reviewer">
                <TableHeader>
                  <TableRow>
                    <TableHead>Element</TableHead>
                    <TableHead className="text-right">Findings</TableHead>
                    <TableHead className="text-right">Dollars</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.entries(r.byElement).map(([k, v]) => (
                    <TableRow key={k}>
                      <TableCell>{k}</TableCell>
                      <TableCell className="text-right">{v.n}</TableCell>
                      <TableCell className="text-right">
                        ${(v.dollars / 100).toFixed(0)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {Object.keys(r.byCause).length > 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                Causes:{" "}
                {Object.entries(r.byCause)
                  .map(([k, n]) => `${k} (${n})`)
                  .join(", ")}
              </p>
            )}
          </Panel>
        ))}
      </div>
    </>
  );
}
export default function Reports() {
  const [tab, setTab] = useUrlTab("activity", [
    "activity",
    "monthly",
    ...(has("coaching:errors:unit") ? ["errors"] : []),
  ]);
  const [from, setFrom] = useState(() =>
    iso(new Date(Date.now() - 90 * 864e5)),
  );
  const [to, setTo] = useState(() => iso(new Date()));
  const q = `from=${from}&to=${to}`;
  return (
    <>
      <PageHead
        title="Reviewer reports"
        sub={`Reviewer work for the dates you choose. ${has("coaching:read:state") ? "You see all reviewers." : "You see your own reviewers."}`}
      />
      <Panel className="mb-4">
        <div className="flex flex-wrap items-end gap-3">
          <TextField
            label="From"
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="w-44"
          />
          <TextField
            label="To"
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="w-44"
          />
          <Button
            variant="outline"
            onClick={() => {
              setFrom(iso(new Date(Date.now() - 90 * 864e5)));
              setTo(iso(new Date()));
            }}
          >
            Last 90 days
          </Button>
        </div>
      </Panel>
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-3 flex h-auto flex-wrap justify-start">
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="monthly">By month</TabsTrigger>
          {has("coaching:errors:unit") && (
            <TabsTrigger value="errors">Error types (coaching)</TabsTrigger>
          )}
        </TabsList>
        <TabsContent value="activity">
          <Activity q={q} />
        </TabsContent>
        <TabsContent value="monthly">
          <Monthly q={q} />
        </TabsContent>
        {has("coaching:errors:unit") && (
          <TabsContent value="errors">
            <ErrorTypes q={q} />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
