// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Post-QA audits and reviewer feedback: the share of finished reviews each kind of auditor checks, the monthly draw, naming an auditor, recording a result, and feedback on reviewers with a monthly report. Vendors and peers see only the audits assigned to them.
 * @see X-14.2; X-14.3
 * @module pages/qa_audits
 * @remarks
 * Data handled: review numbers, offices, reviewer and auditor names, scores and result text; nothing is kept in the browser.
 * Access: sample:manage for the full page; audit:work:assigned for an auditor's own list. The server enforces both.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtM, errText, todayYmd } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  CheckRow,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { MonthField } from "@/components/app/month_field";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  Panel,
  PageHead,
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
const TYPES: Record<string, string> = {
  state: "State QA lead",
  vendor: "Independent vendor",
  federal: "Federal reviewer",
  peer: "Peer reviewer",
};

interface Audit {
  id: string;
  reviewNo: string;
  office: string;
  reviewer?: string;
  auditorType: string;
  auditor?: string | null;
  status: string;
  score?: number | null;
  escalate?: boolean;
  result?: string | null;
}
interface Person {
  id: string;
  name: string;
}
interface FeedbackReport {
  groups: {
    reviewerId: string;
    reviewer: string;
    month: string;
    count: number;
    averageScore: number;
    escalated: number;
  }[];
}

function Result({ a, done }: { a: Audit; done: () => void }) {
  const [f, setF] = useState({
    score: "",
    result: "",
    escalate: false,
    escalationNote: "",
    auditorName: "",
  });
  const save = async () => {
    try {
      await api("POST", `/api/qa/audits/${a.id}/result`, {
        score: Number(f.score),
        result: f.result,
        escalate: f.escalate,
        ...(f.escalate ? { escalationNote: f.escalationNote } : {}),
        ...(a.auditorType === "federal"
          ? { auditorName: f.auditorName || a.auditor }
          : {}),
      });
      toast.success("Result saved");
      done();
    } catch (e) {
      err(e);
    }
  };
  const score = Number(f.score);
  const chk = useCheck([
    [
      "score",
      f.score.trim() !== "" &&
        Number.isInteger(score) &&
        score >= 0 &&
        score <= 100,
      "Enter a score from 0 to 100",
    ],
    [
      "result",
      f.result.trim().length >= 5,
      "Write the result in at least 5 characters",
    ],
  ]);
  return (
    <Form check={chk} onSubmit={chk.submit(save)}>
      {a.auditorType === "federal" && !a.auditor && (
        <TextField
          label="Federal reviewer's name"
          value={f.auditorName}
          onChange={(e) => setF({ ...f, auditorName: e.target.value })}
        />
      )}
      <TextField
        id={chk.id("score")}
        error={chk.err("score")}
        label="Score, 0 to 100"
        inputMode="numeric"
        value={f.score}
        onChange={(e) => setF({ ...f, score: e.target.value })}
      />
      <AreaField
        id={chk.id("result")}
        error={chk.err("result")}
        label="Result"
        value={f.result}
        onChange={(e) => setF({ ...f, result: e.target.value })}
      />
      <CheckRow
        label="Escalate this review"
        checked={f.escalate}
        onChange={(v) => setF({ ...f, escalate: v })}
      />
      {f.escalate && (
        <AreaField
          label="Why you are escalating"
          value={f.escalationNote}
          onChange={(e) => setF({ ...f, escalationNote: e.target.value })}
        />
      )}
      <Actions>
        <Button type="submit">Save the result</Button>
      </Actions>
    </Form>
  );
}

function Audits({ lead }: { lead: boolean }) {
  const [period, setPeriod] = useState(todayYmd().slice(0, 7));
  const rows = useApi<Audit[]>(`/api/qa/audits?period=${period}`, [period]);
  const auditors = useApi<Person[]>(lead ? "/api/qa/auditors" : null);
  const [open, setOpen] = useState<string | null>(null);
  const draw = async () => {
    try {
      const r = await api<{ finishedReviews: number }>(
        "POST",
        "/api/qa/audits/draw",
        { period },
      );
      toast.success(`Drawn from ${r.finishedReviews} finished reviews`);
      void rows.reload();
    } catch (e) {
      err(e);
    }
  };
  const assign = async (id: string, userId: string) => {
    try {
      await api("PUT", `/api/qa/audits/${id}/auditor`, { userId });
      toast.success("Auditor named");
      void rows.reload();
    } catch (e) {
      err(e);
    }
  };
  if (rows.loading) return <Loading />;
  if (rows.error) return <ErrorBox e={rows.error} />;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <MonthField
          legend="Month"
          value={period}
          onChange={(v) => v && setPeriod(v)}
        />
        {lead && (
          <Button onClick={safely(draw)}>Draw audits for {fmtM(period)}</Button>
        )}
      </div>
      {!rows.data?.length ? (
        <Empty>
          No audits drawn for {fmtM(period)} yet.
          {lead
            ? " Choose Draw audits to pick finished reviews at random."
            : " Audits assigned to you will show here."}
        </Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Audits for the chosen month">
            <TableHeader>
              <TableRow>
                <TableHead>Review</TableHead>
                <TableHead>Office</TableHead>
                {lead && <TableHead>Reviewer</TableHead>}
                <TableHead>Auditor type</TableHead>
                <TableHead>Auditor</TableHead>
                <TableHead>Result</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.data.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.reviewNo}</TableCell>
                  <TableCell>{a.office}</TableCell>
                  {lead && <TableCell>{a.reviewer}</TableCell>}
                  <TableCell>{TYPES[a.auditorType]}</TableCell>
                  <TableCell>
                    {a.auditor ??
                      (lead && a.auditorType !== "federal" ? (
                        <PickField
                          label="Name an auditor"
                          value=""
                          onChange={safely((v) => assign(a.id, v))}
                          options={(auditors.data ?? []).map((u) => ({
                            value: u.id,
                            label: u.name,
                          }))}
                        />
                      ) : (
                        "Not named"
                      ))}
                  </TableCell>
                  <TableCell>
                    {a.status === "done" ? (
                      <>
                        {a.score}/100{" "}
                        {a.escalate && <Chip tone="bad">Escalated</Chip>}
                        <div className="text-sm">{a.result}</div>
                      </>
                    ) : (
                      "Waiting"
                    )}
                  </TableCell>
                  <TableCell>
                    {a.status === "drawn" &&
                      (open === a.id ? (
                        <Result
                          a={a}
                          done={() => {
                            setOpen(null);
                            void rows.reload();
                          }}
                        />
                      ) : (
                        <Button
                          variant="link"
                          size="sm"
                          onClick={() => setOpen(a.id)}
                        >
                          Record the result
                        </Button>
                      ))}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

function Shares() {
  const s = useApi<{ auditorType: string; percent: number }[]>(
    "/api/qa/audit-settings",
  );
  const [v, setV] = useState<Record<string, string>>({});
  if (s.loading) return <Loading />;
  if (s.error) return <ErrorBox e={s.error} />;
  const save = async (t: string) => {
    try {
      await api("PUT", "/api/qa/audit-settings", {
        auditorType: t,
        percent: Number(v[t]),
      });
      toast.success("Saved. It applies to the next draw.");
      void s.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <p className="mb-3 text-sm text-muted-foreground">
        The percent of each month's finished QC reviews that each kind of
        auditor checks. A change applies to the next draw only.
      </p>
      {s.data!.map((r) => (
        <div
          key={r.auditorType}
          className="mb-2 flex flex-wrap items-end gap-3"
        >
          <TextField
            label={`${TYPES[r.auditorType]}, percent`}
            inputMode="numeric"
            value={v[r.auditorType] ?? String(r.percent)}
            onChange={(e) => setV({ ...v, [r.auditorType]: e.target.value })}
          />
          <Button onClick={safely(() => save(r.auditorType))}>Save</Button>
        </div>
      ))}
    </div>
  );
}

function Feedback() {
  const rep = useApi<FeedbackReport>("/api/qa/feedback/report");
  const people = useApi<Person[]>("/api/coaching");
  const audits = useApi<Audit[]>("/api/qa/audits");
  const [f, setF] = useState({
    reviewerId: "",
    score: "",
    escalate: false,
    note: "",
    auditId: "",
  });
  const score = Number(f.score);
  const chk = useCheck([
    ["reviewer", !!f.reviewerId, "Choose the reviewer"],
    [
      "score",
      f.score.trim() !== "" &&
        Number.isInteger(score) &&
        score >= 0 &&
        score <= 100,
      "Enter an accuracy score from 0 to 100",
    ],
  ]);
  if (rep.loading) return <Loading />;
  if (rep.error) return <ErrorBox e={rep.error} />;
  const save = async () => {
    try {
      await api("POST", "/api/qa/feedback", {
        reviewerId: f.reviewerId,
        score: Number(f.score),
        escalate: f.escalate,
        ...(f.note ? { note: f.note } : {}),
        ...(f.auditId ? { auditId: f.auditId } : {}),
      });
      toast.success("Feedback saved");
      setF({
        reviewerId: "",
        score: "",
        escalate: false,
        note: "",
        auditId: "",
      });
      void rep.reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <div>
      <Form check={chk} onSubmit={chk.submit(save)} className="mb-4">
        <PickField
          id={chk.id("reviewer")}
          error={chk.err("reviewer")}
          label="Reviewer"
          value={f.reviewerId}
          onChange={(v) => setF({ ...f, reviewerId: v })}
          options={(people.data ?? []).map((u) => ({
            value: u.id,
            label: u.name,
          }))}
        />
        <PickField
          label="Audit it came from"
          optional
          hint="Leave empty for feedback that is not tied to an audit."
          value={f.auditId}
          onChange={(v) => setF({ ...f, auditId: v })}
          options={(audits.data ?? [])
            .filter((a) => a.status === "done")
            .map((a) => ({
              value: a.id,
              label: `${a.reviewNo}, ${a.score}/100`,
            }))}
        />
        <TextField
          id={chk.id("score")}
          error={chk.err("score")}
          label="Accuracy score, 0 to 100"
          inputMode="numeric"
          value={f.score}
          onChange={(e) => setF({ ...f, score: e.target.value })}
        />
        <AreaField
          label="Note"
          optional
          value={f.note}
          onChange={(e) => setF({ ...f, note: e.target.value })}
        />
        <CheckRow
          label="Escalate"
          checked={f.escalate}
          onChange={(v) => setF({ ...f, escalate: v })}
        />
        <Actions>
          <Button type="submit">Save the feedback</Button>
        </Actions>
      </Form>
      <h3 className="mb-1 text-lg font-bold">By reviewer and month</h3>
      {!rep.data!.groups.length ? (
        <Empty>No feedback yet.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <Table aria-label="Feedback given, by reviewer and month">
            <TableHeader>
              <TableRow>
                <TableHead>Reviewer</TableHead>
                <TableHead>Month</TableHead>
                <TableHead>Feedback given</TableHead>
                <TableHead>Average score</TableHead>
                <TableHead>Escalated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rep.data!.groups.map((g) => (
                <TableRow key={g.reviewerId + g.month}>
                  <TableCell>{g.reviewer}</TableCell>
                  <TableCell>{fmtM(g.month)}</TableCell>
                  <TableCell>{g.count}</TableCell>
                  <TableCell>{g.averageScore}</TableCell>
                  <TableCell>{g.escalated}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

export default function QaAudits() {
  const lead = has("sample:manage");
  const [tab, setTab] = useUrlTab("audits", ["audits", "shares", "feedback"]);
  return (
    <div>
      <PageHead
        title="Post-QA audits"
        sub="A second check of QC reviews that are already finished. The auditor records a score, a result and any escalation."
      />
      <Panel>
        {lead ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList>
              <TabsTrigger value="audits">Audits</TabsTrigger>
              <TabsTrigger value="shares">How many to audit</TabsTrigger>
              <TabsTrigger value="feedback">Reviewer feedback</TabsTrigger>
            </TabsList>
            <TabsContent value="audits">
              <Audits lead />
            </TabsContent>
            <TabsContent value="shares">
              <Shares />
            </TabsContent>
            <TabsContent value="feedback">
              <Feedback />
            </TabsContent>
          </Tabs>
        ) : (
          <Audits lead={false} />
        )}
      </Panel>
    </div>
  );
}
