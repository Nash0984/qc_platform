// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file QA follow-up: errors and corrections, QA error rates, who owes what, and the State's list of causes. Workers see only the corrections they owe.
 * @see X-2.3; X-2.4; X-2.5; X-2.7
 * @module pages/qa_follow_up
 * @remarks
 * Data handled: staff references, finding elements and amounts, correction text; nothing is kept in the browser.
 * Access: sample:manage for the full page and its link to Post-QA audits; finding:read:own or finding:read:team for the worker's own list. The server enforces both.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD, fmtM, errText, money, todayYmd } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  TextField,
  useCheck,
} from "@/components/app/form";
import { MonthField } from "@/components/app/month_field";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const err = (e: unknown) => toast.error(errText(e));
const pct = (r: number | null) =>
  r === null || r === undefined
    ? "No finished reviews"
    : `${(r * 100).toFixed(1)}%`;
const today = () => todayYmd();

interface QaError {
  id: string;
  due: string;
  status: string;
  workerRef: string;
  office: string;
  element: string;
  amountCents: number;
  cause: string;
  correction?: string | null;
}
interface RateRow {
  key: string;
  reviews: number;
  withError: number;
  rate: number | null;
}
interface QaReport {
  trend: RateRow[];
  byOffice: RateRow[];
  byUnit: RateRow[];
  byWorker: RateRow[];
  byCause: { cause: string; n: number }[];
}
interface Accountable {
  corrections: {
    owner: string;
    open: number;
    late: number;
    oldestDays: number;
  }[];
  plans: {
    id: string;
    title: string;
    owner?: string | null;
    status: string;
    due?: string | null;
    late?: boolean;
    ageDays: number;
  }[];
}
interface QaCause {
  id: string;
  name: string;
  active: boolean;
}

function Corrections({ url, empty }: { url: string; empty: React.ReactNode }) {
  const rows = useApi<QaError[]>(url);
  const [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState("");
  const chk = useCheck([
    [
      "text",
      text.trim().length >= 5,
      "Write what was done, in at least 5 characters",
    ],
  ]);
  if (rows.loading) return <Loading />;
  if (rows.error) return <ErrorBox e={rows.error} />;
  const save = async (id: string) => {
    try {
      await api("POST", `/api/qa/errors/${id}/correction`, { text });
      toast.success("Correction logged");
      setOpen(null);
      setText("");
      void rows.reload();
    } catch (e) {
      err(e);
    }
  };
  if (!rows.data?.length) return <>{empty}</>;
  return (
    <div className="overflow-x-auto">
      <Table aria-label="QA errors waiting for a correction">
        <TableHeader>
          <TableRow>
            <TableHead>Due</TableHead>
            <TableHead>Worker</TableHead>
            <TableHead>Office</TableHead>
            <TableHead>Element</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Cause</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>
              <span className="sr-only">Action</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.data.map((e) => (
            <TableRow key={e.id} className="hover:bg-accent/30">
              <TableCell className="whitespace-nowrap">
                {fmtD(e.due)}{" "}
                {e.status === "open" && e.due < today() && (
                  <Chip tone="bad">Late</Chip>
                )}
              </TableCell>
              <TableCell>{e.workerRef}</TableCell>
              <TableCell>{e.office}</TableCell>
              <TableCell>{e.element}</TableCell>
              <TableCell className="whitespace-nowrap">
                {money(e.amountCents)}
              </TableCell>
              <TableCell>{e.cause}</TableCell>
              <TableCell>
                {e.status === "open" ? (
                  <Chip tone={e.due < today() ? "bad" : "warn"}>Open</Chip>
                ) : (
                  <div className="space-y-1">
                    <Chip tone="ok">Corrected</Chip>
                    {e.correction && (
                      <p className="text-xs text-muted-foreground">
                        {e.correction}
                      </p>
                    )}
                  </div>
                )}
              </TableCell>
              <TableCell>
                {e.status === "open" &&
                  (open === e.id ? (
                    <Form check={chk} onSubmit={chk.submit(() => save(e.id))}>
                      <AreaField
                        id={chk.id("text")}
                        error={chk.err("text")}
                        label="What was done to correct it"
                        value={text}
                        onChange={(x) => setText(x.target.value)}
                      />
                      <Actions>
                        <Button type="submit" size="sm">
                          Log correction
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setOpen(null)}
                        >
                          Close without saving
                        </Button>
                      </Actions>
                    </Form>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setOpen(e.id)}
                    >
                      Log correction
                    </Button>
                  ))}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RateTable({
  title,
  rows,
}: {
  title: string;
  rows: RateRow[] | undefined;
}) {
  return (
    <div className="mb-4 overflow-x-auto">
      <h3 className="mb-1 text-lg font-bold">{title}</h3>
      {!rows?.length ? (
        <Empty>No finished QA reviews.</Empty>
      ) : (
        <Table aria-label="Finished QA reviews and error rates by group">
          <TableHeader>
            <TableRow>
              <TableHead>Group</TableHead>
              <TableHead>Finished reviews</TableHead>
              <TableHead>With an error</TableHead>
              <TableHead>Error rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.key}>
                <TableCell>{fmtM(r.key)}</TableCell>
                <TableCell>{r.reviews}</TableCell>
                <TableCell>{r.withError}</TableCell>
                <TableCell>{pct(r.rate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function Rates() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const r = useApi<QaReport>(
    `/api/qa/report?${from ? `from=${from}&` : ""}${to ? `to=${to}` : ""}`,
    [from, to],
  );
  if (r.loading) return <Loading />;
  if (r.error) return <ErrorBox e={r.error} />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-6">
        <MonthField
          legend="From month"
          hint="Leave empty to start at the first review."
          value={from}
          onChange={setFrom}
        />
        <MonthField
          legend="To month"
          hint="Leave empty to end at the latest review."
          value={to}
          onChange={setTo}
        />
      </div>
      <p className="mb-3 text-sm text-muted-foreground">
        An error rate is finished QA reviews with at least one recorded error,
        over all finished QA reviews. Office stands in for locality.
      </p>
      <RateTable title="By month" rows={r.data!.trend} />
      <RateTable title="By office" rows={r.data!.byOffice} />
      <RateTable title="By unit" rows={r.data!.byUnit} />
      <RateTable title="By worker" rows={r.data!.byWorker} />
      <h3 className="mb-1 text-lg font-bold">Errors by cause</h3>
      {!r.data!.byCause.length ? (
        <Empty>No errors recorded.</Empty>
      ) : (
        <ul className="list-disc pl-5">
          {r.data!.byCause.map((c) => (
            <li key={c.cause}>
              {c.cause}: {c.n}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Accountability() {
  const a = useApi<Accountable>("/api/qa/accountability");
  if (a.loading) return <Loading />;
  if (a.error) return <ErrorBox e={a.error} />;
  return (
    <div>
      <h3 className="mb-1 text-lg font-bold">Corrections owed, by person</h3>
      {!a.data!.corrections.length ? (
        <Empty>No open QA corrections.</Empty>
      ) : (
        <div className="mb-4 overflow-x-auto">
          <Table aria-label="Open QA corrections by worker">
            <TableHeader>
              <TableRow>
                <TableHead>Owner</TableHead>
                <TableHead>Open</TableHead>
                <TableHead>Late</TableHead>
                <TableHead>Oldest (days)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.data!.corrections.map((c) => (
                <TableRow key={c.owner}>
                  <TableCell>{c.owner}</TableCell>
                  <TableCell>{c.open}</TableCell>
                  <TableCell>{c.late}</TableCell>
                  <TableCell>{c.oldestDays}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <h3 className="mb-1 text-lg font-bold">
        Corrective action plans not yet closed
      </h3>
      {!a.data!.plans.length ? (
        <Empty>No open plans.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Corrective action plans not yet closed">
            <TableHeader>
              <TableRow>
                <TableHead>Plan</TableHead>
                <TableHead>Owner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Due</TableHead>
                <TableHead>Age (days)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {a.data!.plans.map((x) => (
                <TableRow key={x.id}>
                  <TableCell>{x.title}</TableCell>
                  <TableCell>{x.owner ?? "No owner named"}</TableCell>
                  <TableCell>{x.status}</TableCell>
                  <TableCell>
                    {x.due ? fmtD(x.due) : "None"}{" "}
                    {x.late && <Chip tone="bad">Late</Chip>}
                  </TableCell>
                  <TableCell>{x.ageDays}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function Causes() {
  const c = useApi<QaCause[]>("/api/qa/causes?all=1");
  const [name, setName] = useState("");
  const chk = useCheck([
    ["name", name.trim().length >= 2, "Enter a cause of at least 2 characters"],
  ]);
  if (c.loading) return <Loading />;
  if (c.error) return <ErrorBox e={c.error} />;
  const add = async () => {
    try {
      await api("POST", "/api/qa/causes", { name });
      setName("");
      void c.reload();
    } catch (e) {
      err(e);
    }
  };
  const flip = async (x: QaCause) => {
    try {
      await api("PUT", `/api/qa/causes/${x.id}`, { active: !x.active });
      void c.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        The causes a QA error can be tagged with. A cause that is no longer used
        is retired, not deleted, so past reports still group by it.
      </p>
      <ul className="mb-3">
        {c.data?.map((x) => (
          <li key={x.id} className="flex items-center gap-3 py-1">
            <span>
              {x.name}
              {!x.active && " (retired)"}
            </span>
            <Button variant="link" size="sm" onClick={safely(() => flip(x))}>
              {x.active ? "Retire" : "Use again"}
            </Button>
          </li>
        ))}
      </ul>
      <Form check={chk} onSubmit={chk.submit(add)}>
        <TextField
          id={chk.id("name")}
          error={chk.err("name")}
          className="max-w-md"
          label="New cause"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Actions>
          <Button type="submit">Add the cause</Button>
        </Actions>
      </Form>
    </div>
  );
}

export default function QaFollowUp({ go }: { go?: (to: string) => void }) {
  const manage = has("sample:manage");
  // While no QA error exists, the rate and accountability tabs would only repeat "nothing yet", so they stay hidden.
  const any = useApi<QaError[]>(manage ? "/api/qa/errors" : null);
  const none = manage && !any.loading && !any.error && !any.data?.length;
  const [tab, setTab] = useUrlTab(
    "errors",
    none ? ["errors", "causes"] : ["errors", "rates", "who", "causes"],
  );
  const empty = (
    <div className="px-2 py-6 text-center">
      <p className="text-muted-foreground">
        QA errors appear here after a QA review or a Post-QA audit finds one.
      </p>
      {manage && go && (
        <Button
          className="mt-3"
          variant="outline"
          onClick={() => go("/qa-audits")}
        >
          Go to Post-QA audits
        </Button>
      )}
    </div>
  );
  return (
    <div>
      <PageHead
        title="QA follow-up"
        sub="Errors that quality assurance (QA) found, who must fix them, and how often they happen."
      />
      <Panel title={!manage ? "Corrections you owe" : undefined}>
        {!manage ? (
          <Corrections
            url="/api/qa/errors/mine"
            empty={<Empty>You owe no QA corrections right now.</Empty>}
          />
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="errors">Errors and corrections</TabsTrigger>
              {!none && <TabsTrigger value="rates">Error rates</TabsTrigger>}
              {!none && <TabsTrigger value="who">Corrections due</TabsTrigger>}
              <TabsTrigger value="causes">Causes</TabsTrigger>
            </TabsList>
            <TabsContent value="errors">
              <Corrections url="/api/qa/errors" empty={empty} />
            </TabsContent>
            {!none && (
              <TabsContent value="rates">
                <Rates />
              </TabsContent>
            )}
            {!none && (
              <TabsContent value="who">
                <Accountability />
              </TabsContent>
            )}
            <TabsContent value="causes">
              <Causes />
            </TabsContent>
          </Tabs>
        )}
      </Panel>
    </div>
  );
}
