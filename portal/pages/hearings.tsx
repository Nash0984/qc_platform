// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Fair hearings: record a notice by review number or case number, take a hearing request dated the day it was received, schedule, handle continuances and interpreters, mark held, write and approve the decision, and set the deadlines (day counts) the agency uses.
 * @module pages/hearings
 * @remarks
 * Data handled: Case ids, review numbers, notice and hearing dates, officer names, decision text and the held benefit amount. All go to the server; nothing is kept in the browser.
 * Access: hearing:manage or hearing:decide to open the page; hearing:decide to write or approve decisions; hearing:configure to change day counts. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, dollarsToCents, has, fmtD, money, todayYmd } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Actions,
  AreaField,
  Form,
  PickField,
  TextField,
  useCheck,
  RadioRow,
} from "@/components/app/form";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RadioGroup } from "@/components/ui/radio_group";
import { cn } from "@/lib/utils";

const err = (e: unknown) => toast.error((e as Error).message);
const d10 = (v: unknown) =>
  typeof v === "string" && v ? fmtD(v.slice(0, 10)) : "";
const KIND: Record<string, string> = {
  adverse_action: "Notice of change to benefits",
  interview_request: "Interview request",
  verification_request: "Request for documents",
  reminder: "Reminder",
};
const STATUS: Record<string, string> = {
  requested: "Requested",
  scheduled: "Scheduled",
  held: "Held",
  decision_review: "Decision waiting for review",
  decided: "Decided",
  withdrawn: "Withdrawn",
};
const AID: Record<string, string> = {
  none: "",
  active: "Benefit held",
  resolved: "Hold ended",
  opted_out: "Household gave up the hold",
};

export default function Hearings() {
  const [tab, setTab] = useUrlTab("hearings", [
    "hearings",
    "notices",
    "settings",
  ]);
  return (
    <>
      <PageHead
        title="Fair hearings"
        sub="A household can ask for a hearing when they disagree with a change. The time to ask counts from the date on the notice."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="hearings">Hearings</TabsTrigger>
          <TabsTrigger value="notices">Notices</TabsTrigger>
          <TabsTrigger value="settings">Deadlines</TabsTrigger>
        </TabsList>
        <TabsContent value="hearings">
          <List toNotices={() => setTab("notices")} />
        </TabsContent>
        <TabsContent value="notices">
          <Notices />
        </TabsContent>
        <TabsContent value="settings">
          <Settings />
        </TabsContent>
      </Tabs>
    </>
  );
}

interface Hearing {
  id: string;
  reviewNo: string;
  status: string;
  noticeDate: string;
  requestedOn: string;
  finalActionDue: string;
  overdue?: boolean;
  aidPending: string;
  frozenBenefitCents?: number | null;
  scheduledFor?: string | null;
  officer?: string | null;
  continuances?: number;
  outcome?: string | null;
  complianceDue?: string | null;
  compliedOn?: string | null;
  complianceOverdue?: boolean;
  interpreterRequestId?: string | null;
  openContinuances?: { id: string; reason: string }[];
}
interface NoticeRow {
  id: string;
  reviewNo: string;
  kind: string;
  noticeDate: string;
  effectiveDate?: string | null;
  hasHearing?: boolean;
}

function List({ toNotices }: { toNotices: () => void }) {
  const { data, error, loading, reload } = useApi<Hearing[]>("/api/hearings");
  const [filter, setFilter] = useState<"all" | "open" | "overdue" | "decided">(
    "all",
  );
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  if (!data?.length)
    return (
      <Panel title="No hearing requests yet">
        <ol className="usa-process-list">
          <li className="usa-process-list__item">
            <h3 className="usa-process-list__heading">Record the notice</h3>
            <p className="margin-top-05">
              Notices made in Letters are added on their own. Record a notice
              from your agency's system on the Notices tab.
            </p>
          </li>
          <li className="usa-process-list__item">
            <h3 className="usa-process-list__heading">
              Take the hearing request
            </h3>
            <p className="margin-top-05">
              When the household asks for a hearing, choose Take a hearing
              request next to its notice.
            </p>
          </li>
        </ol>
        {has("hearing:manage") && (
          <Actions>
            <Button onClick={toNotices}>Record a notice</Button>
          </Actions>
        )}
      </Panel>
    );
  const openCount = data.filter(
    (h) => h.status !== "decided" && h.status !== "withdrawn",
  ).length;
  const overdueCount = data.filter(
    (h) => h.overdue === true || h.complianceOverdue === true,
  ).length;
  const heldCount = data.filter((h) => h.aidPending === "active").length;
  const complianceCount = data.filter(
    (h) => h.status === "decided" && h.complianceDue && !h.compliedOn,
  ).length;
  const decidedCount = data.filter(
    (h) => h.status === "decided" || h.status === "withdrawn",
  ).length;
  const shown = data.filter((h) => {
    if (filter === "open")
      return h.status !== "decided" && h.status !== "withdrawn";
    if (filter === "overdue")
      return h.overdue === true || h.complianceOverdue === true;
    if (filter === "decided")
      return h.status === "decided" || h.status === "withdrawn";
    return true;
  });
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Open hearings" value={openCount} />
        <Stat
          label="Overdue deadlines"
          value={overdueCount}
          tone={overdueCount > 0 ? "bad" : undefined}
        />
        <Stat
          label="Benefit held (aid pending)"
          value={heldCount}
          tone={heldCount > 0 ? "warn" : undefined}
        />
        <Stat label="Compliance pending" value={complianceCount} />
      </div>
      <div
        className="workspace-panel flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3.5"
        role="group"
        aria-label="Filter hearings"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["all", "All hearings", data.length],
              ["open", "Open", openCount],
              ["overdue", "Overdue", overdueCount],
              ["decided", "Decided or withdrawn", decidedCount],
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
          Showing {shown.length} of {data.length}{" "}
          {data.length === 1 ? "hearing" : "hearings"}
        </p>
      </div>
      {!shown.length ? (
        <Panel>
          <Empty>
            <div className="space-y-3">
              <p>No hearings match this filter.</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => setFilter("all")}
              >
                Show all hearings
              </Button>
            </div>
          </Empty>
        </Panel>
      ) : (
        shown.map((h) => <Row key={h.id} h={h} reload={safely(reload)} />)
      )}
    </div>
  );
}

function Row({ h, reload }: { h: Hearing; reload: () => void }) {
  const [f, setF] = useState({
    date: "",
    officer: "",
    reason: "",
    newDate: "",
    recordRef: "",
    lang: "",
    note: "",
    askedBy: "",
    outcome: "upheld",
    findings: "",
    conclusions: "",
    order: "",
  });
  const act = (fn: () => Promise<unknown>, ok: string) => async () => {
    try {
      await fn();
      toast.success(ok);
      reload();
    } catch (e) {
      err(e);
    }
  };
  const manage = has("hearing:manage"),
    decide = has("hearing:decide");
  const sched = useCheck([
    ["date", !!f.date, "Enter the hearing date"],
    [
      "officer",
      f.officer.trim().length >= 2,
      "Enter the hearing officer's name",
    ],
  ]);
  const heldChk = useCheck([
    [
      "rec",
      f.recordRef.trim().length >= 3,
      "Say where the hearing record is kept",
    ],
  ]);
  const later = useCheck([
    [
      "reason",
      f.reason.trim().length >= 5,
      "Write the reason in at least 5 characters",
    ],
  ]);
  const interp = useCheck([
    [
      "lang",
      f.lang.trim().length >= 2,
      "Enter the language code, for example es",
    ],
  ]);
  const optOut = useCheck([
    [
      "note",
      f.note.trim().length >= 5,
      "Say where the written agreement is kept",
    ],
  ]);
  const dec = useCheck([
    [
      "findings",
      f.findings.trim().length >= 10,
      "Write the findings of fact in at least 10 characters",
    ],
    [
      "conclusions",
      f.conclusions.trim().length >= 10,
      "Write the conclusions of law in at least 10 characters",
    ],
    [
      "order",
      f.order.trim().length >= 5,
      "Write the order in at least 5 characters",
    ],
  ]);
  return (
    <Panel title={`${h.reviewNo} · ${STATUS[h.status]}`} className="text-sm">
      <p>
        Notice {d10(h.noticeDate)} · asked {d10(h.requestedOn)} · decision due{" "}
        {d10(h.finalActionDue)} {h.overdue && <Chip tone="bad">Late</Chip>}{" "}
        {AID[h.aidPending] && (
          <Chip tone={h.aidPending === "active" ? "warn" : "neutral"}>
            {AID[h.aidPending]}
            {h.aidPending === "active"
              ? ` at ${money(h.frozenBenefitCents ?? 0)}`
              : ""}
          </Chip>
        )}
      </p>
      {h.scheduledFor && (
        <p>
          Hearing {d10(h.scheduledFor)} with {h.officer} · {h.continuances}{" "}
          continuance(s) used
        </p>
      )}
      {h.outcome && (
        <p>
          Outcome: <b>{h.outcome}</b>
          {h.complianceDue
            ? ` · carry out by ${d10(h.complianceDue)}`
            : ""}{" "}
          {h.compliedOn ? (
            <Chip tone="ok">Carried out {d10(h.compliedOn)}</Chip>
          ) : (
            h.complianceOverdue && <Chip tone="bad">Late</Chip>
          )}
        </p>
      )}
      {manage && h.status === "decided" && h.complianceDue && !h.compliedOn && (
        <Actions>
          <Button
            size="sm"
            variant="outline"
            onClick={safely(
              act(
                () => api("POST", `/api/hearings/${h.id}/compliance`, {}),
                "Marked as carried out",
              ),
            )}
          >
            Mark the order as carried out
          </Button>
        </Actions>
      )}
      {manage && h.status === "requested" && (
        <Form
          check={sched}
          className="mt-2"
          onSubmit={sched.submit(
            act(
              () =>
                api("POST", `/api/hearings/${h.id}/schedule`, {
                  date: f.date,
                  officer: f.officer,
                }),
              "Scheduled",
            ),
          )}
        >
          <TextField
            id={sched.id("date")}
            error={sched.err("date")}
            className="max-w-48"
            label="Hearing date"
            type="date"
            value={f.date}
            onChange={(e) => setF({ ...f, date: e.target.value })}
          />
          <TextField
            id={sched.id("officer")}
            error={sched.err("officer")}
            className="max-w-sm"
            label="Hearing officer"
            value={f.officer}
            onChange={(e) => setF({ ...f, officer: e.target.value })}
          />
          <Actions>
            <Button type="submit">Schedule the hearing</Button>
          </Actions>
        </Form>
      )}
      {manage && h.status === "scheduled" && (
        <div className="mt-2 space-y-3">
          {h.scheduledFor && todayYmd() < h.scheduledFor.slice(0, 10) && (
            <p>
              You can mark the hearing held on or after {d10(h.scheduledFor)}.
            </p>
          )}
          <Form
            check={heldChk}
            className={
              h.scheduledFor && todayYmd() < h.scheduledFor.slice(0, 10)
                ? "hidden"
                : undefined
            }
            onSubmit={heldChk.submit(
              act(
                () =>
                  api("POST", `/api/hearings/${h.id}/held`, {
                    recordRef: f.recordRef,
                  }),
                "Marked held",
              ),
            )}
          >
            <TextField
              id={heldChk.id("rec")}
              error={heldChk.err("rec")}
              className="max-w-sm"
              label="Where the hearing record is kept"
              value={f.recordRef}
              onChange={(e) => setF({ ...f, recordRef: e.target.value })}
            />
            <Actions>
              <Button type="submit">Mark held</Button>
            </Actions>
          </Form>
          <Form
            check={later}
            onSubmit={later.submit(
              act(
                () =>
                  api("POST", `/api/hearings/${h.id}/continuances`, {
                    reason: f.reason,
                    askedBy: f.askedBy,
                  }),
                "Continuance requested",
              ),
            )}
          >
            <fieldset>
              <legend className="text-base font-medium">
                Who asked for the later date
              </legend>
              <RadioGroup
                className="mt-1"
                value={f.askedBy}
                onValueChange={(v) => setF({ ...f, askedBy: v })}
              >
                <RadioRow
                  value="household"
                  label="The household (a postponement; the decision deadline moves)"
                />
                <RadioRow
                  value="agency"
                  label="The agency (our delay; the decision deadline stays)"
                />
              </RadioGroup>
            </fieldset>
            <TextField
              id={later.id("reason")}
              error={later.err("reason")}
              label="Reason for a later date"
              value={f.reason}
              onChange={(e) => setF({ ...f, reason: e.target.value })}
            />
            <Actions>
              <Button type="submit" variant="outline">
                Ask for a later date
              </Button>
            </Actions>
          </Form>
          {!h.interpreterRequestId && (
            <Form
              check={interp}
              onSubmit={interp.submit(
                act(
                  () =>
                    api("POST", `/api/hearings/${h.id}/interpreter`, {
                      language: f.lang,
                      serviceType: "phone",
                    }),
                  "Interpreter request recorded",
                ),
              )}
            >
              <TextField
                id={interp.id("lang")}
                error={interp.err("lang")}
                className="max-w-40"
                label="Interpreter language code"
                value={f.lang}
                onChange={(e) => setF({ ...f, lang: e.target.value })}
              />
              <Actions>
                <Button type="submit" variant="outline">
                  Request a free interpreter
                </Button>
              </Actions>
            </Form>
          )}
        </div>
      )}
      {manage &&
        (h.openContinuances ?? []).map((k) => (
          <Form
            key={k.id}
            className="mt-2 rounded border p-2"
            onSubmit={safely(
              act(
                () =>
                  api("POST", `/api/hearing-continuances/${k.id}/decide`, {
                    grant: true,
                    newDate: f.newDate,
                  }),
                "Moved",
              ),
            )}
          >
            <p>Later date asked for: {k.reason}</p>
            <TextField
              className="max-w-48"
              label="New hearing date"
              type="date"
              value={f.newDate}
              onChange={(e) => setF({ ...f, newDate: e.target.value })}
            />
            <Actions>
              <Button type="submit" disabled={!f.newDate}>
                Allow
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={safely(
                  act(
                    () =>
                      api("POST", `/api/hearing-continuances/${k.id}/decide`, {
                        grant: false,
                      }),
                    "Refused",
                  ),
                )}
              >
                Refuse
              </Button>
            </Actions>
          </Form>
        ))}
      {manage && h.aidPending === "active" && (
        <Form
          check={optOut}
          className="mt-2"
          onSubmit={optOut.submit(
            act(
              () =>
                api("POST", `/api/hearings/${h.id}/opt-out`, { note: f.note }),
              "Recorded",
            ),
          )}
        >
          <TextField
            id={optOut.id("note")}
            error={optOut.err("note")}
            label="Where the household's written agreement to give up the hold is kept"
            value={f.note}
            onChange={(e) => setF({ ...f, note: e.target.value })}
          />
          <Actions>
            <Button type="submit" variant="outline">
              Record agreement
            </Button>
          </Actions>
        </Form>
      )}
      {decide && h.status === "held" && (
        <Form
          check={dec}
          className="mt-2"
          onSubmit={dec.submit(
            act(
              () =>
                api("POST", `/api/hearings/${h.id}/decision`, {
                  outcome: f.outcome,
                  findings: f.findings,
                  conclusions: f.conclusions,
                  order: f.order,
                }),
              "Decision sent for review",
            ),
          )}
        >
          <PickField
            className="max-w-sm"
            label="Outcome"
            value={f.outcome}
            onChange={(v) => setF({ ...f, outcome: v || "upheld" })}
            options={[
              { value: "upheld", label: "Agency decision upheld" },
              { value: "reversed", label: "Agency decision reversed" },
              { value: "remanded", label: "Sent back to the agency" },
              { value: "dismissed", label: "Dismissed" },
            ]}
          />
          <AreaField
            id={dec.id("findings")}
            error={dec.err("findings")}
            label="Findings of fact"
            rows={4}
            value={f.findings}
            onChange={(e) => setF({ ...f, findings: e.target.value })}
          />
          <AreaField
            id={dec.id("conclusions")}
            error={dec.err("conclusions")}
            label="Conclusions of law"
            rows={4}
            value={f.conclusions}
            onChange={(e) => setF({ ...f, conclusions: e.target.value })}
          />
          <AreaField
            id={dec.id("order")}
            error={dec.err("order")}
            label="Order"
            rows={3}
            value={f.order}
            onChange={(e) => setF({ ...f, order: e.target.value })}
          />
          <Actions>
            <Button type="submit">Send for review</Button>
          </Actions>
        </Form>
      )}
      {decide && h.status === "decision_review" && (
        <Actions>
          <Button
            onClick={safely(
              act(
                () => api("POST", `/api/hearings/${h.id}/decision/approve`, {}),
                "Decision approved",
              ),
            )}
          >
            Approve decision
          </Button>
        </Actions>
      )}
      {manage && !["decided", "withdrawn"].includes(h.status) && (
        <Actions>
          <Button
            variant="outline"
            size="sm"
            onClick={safely(
              act(
                () => api("POST", `/api/hearings/${h.id}/withdraw`, {}),
                "Withdrawn",
              ),
            )}
          >
            Household withdrew the request
          </Button>
        </Actions>
      )}
    </Panel>
  );
}

function Notices() {
  const { data, error, loading, reload } = useApi<NoticeRow[]>("/api/notices");
  const [f, setF] = useState({
    caseId: "",
    kind: "adverse_action",
    noticeDate: "",
    effectiveDate: "",
    priorBenefit: "",
  });
  const adverse = f.kind === "adverse_action";
  const chk = useCheck([
    ["case", !!f.caseId.trim(), "Enter the review number"],
    ["date", !!f.noticeDate, "Enter the notice date"],
    [
      "eff",
      !adverse || !!f.effectiveDate,
      "Enter the date the change takes effect",
    ],
    [
      "prior",
      !adverse || dollarsToCents(f.priorBenefit) !== null,
      "Enter the monthly benefit in dollars, such as 298 or 298.50",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const add = async () => {
    try {
      await api("POST", "/api/notices", {
        caseId: f.caseId.trim(),
        kind: f.kind.trim(),
        noticeDate: f.noticeDate,
        ...(f.effectiveDate ? { effectiveDate: f.effectiveDate } : {}),
        ...(f.priorBenefit
          ? { priorBenefitCents: dollarsToCents(f.priorBenefit) }
          : {}),
      });
      toast.success("Notice recorded");
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const ask = async (anchorId: string, requestedOn: string) => {
    try {
      const r = await api<{ aidPending: string; finalActionDue: string }>(
        "POST",
        "/api/hearings",
        { anchorId, requestedOn },
      );
      toast.success(
        `Request taken. The decision is due ${d10(r.finalActionDue)}.${r.aidPending === "active" ? " The benefit is held." : ""}`,
      );
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <Panel
        title="Notices"
        hint="Notices made in Letters appear here on their own. A notice from your agency's system can be recorded below."
        className="mb-4"
      >
        {!data?.length ? (
          <Empty>No notices recorded.</Empty>
        ) : (
          <ul className="divide-y text-sm">
            {data.map((n) => (
              <li
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span>
                  {n.reviewNo} · {KIND[n.kind] ?? n.kind.replace(/_/g, " ")} ·
                  notice {d10(n.noticeDate)}
                  {n.effectiveDate
                    ? ` · takes effect ${d10(n.effectiveDate)}`
                    : ""}
                </span>
                {n.hasHearing ? (
                  <Chip tone="ok">Hearing requested</Chip>
                ) : (
                  has("hearing:manage") && (
                    <TakeRequest
                      noticeDate={String(n.noticeDate).slice(0, 10)}
                      onTake={(on) => ask(n.id, on)}
                    />
                  )
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
      {has("hearing:manage") && (
        <Panel title="Record a notice">
          <Form check={chk} onSubmit={chk.submit(add)}>
            <TextField
              id={chk.id("case")}
              error={chk.err("case")}
              className="max-w-sm"
              label="Review number"
              hint="Or the agency's case number."
              value={f.caseId}
              onChange={(e) => setF({ ...f, caseId: e.target.value })}
            />
            <PickField
              className="max-w-sm"
              label="Kind of notice"
              value={f.kind}
              onChange={(v) => setF({ ...f, kind: v || "adverse_action" })}
              options={[
                ...new Set([
                  "adverse_action",
                  ...(data ?? []).map((n) => n.kind),
                ]),
              ].map((k) => ({
                value: k,
                label: KIND[k] ?? k.replace(/_/g, " "),
              }))}
            />
            <TextField
              id={chk.id("date")}
              error={chk.err("date")}
              className="max-w-48"
              label="Notice date"
              type="date"
              value={f.noticeDate}
              onChange={(e) => setF({ ...f, noticeDate: e.target.value })}
            />
            <TextField
              id={chk.id("eff")}
              error={chk.err("eff")}
              optional={!adverse}
              className="max-w-48"
              label="Change takes effect on"
              type="date"
              value={f.effectiveDate}
              onChange={(e) => setF({ ...f, effectiveDate: e.target.value })}
            />
            <TextField
              id={chk.id("prior")}
              error={chk.err("prior")}
              optional={!adverse}
              className="max-w-48"
              label="Monthly benefit before the change"
              type="number"
              min={0}
              step="0.01"
              value={f.priorBenefit}
              onChange={(e) => setF({ ...f, priorBenefit: e.target.value })}
            />
            <Actions>
              <Button type="submit">Record notice</Button>
            </Actions>
          </Form>
        </Panel>
      )}
    </>
  );
}

/** Takes a hearing request for one notice, dated the day it was received. A mailed or late-entered request keeps its real date, so the decision clock and the benefit hold count from it. */
function TakeRequest({
  noticeDate,
  onTake,
}: {
  noticeDate: string;
  onTake: (requestedOn: string) => Promise<void>;
}) {
  const [on, setOn] = useState(todayYmd());
  const chk = useCheck([
    [
      "on",
      !!on && on <= todayYmd() && on >= noticeDate,
      "Enter a date from the notice date to today",
    ],
  ]);
  return (
    <Form check={chk} onSubmit={chk.submit(() => onTake(on))}>
      <TextField
        id={chk.id("on")}
        error={chk.err("on")}
        className="max-w-48"
        label="Date the request was received"
        hint="For a mailed request, the day it arrived."
        type="date"
        min={noticeDate}
        max={todayYmd()}
        value={on}
        onChange={(e) => setOn(e.target.value)}
      />
      <Actions>
        <Button type="submit" variant="outline" size="sm">
          Take a hearing request
        </Button>
      </Actions>
    </Form>
  );
}

const LABELS: [string, string, string][] = [
  [
    "appealWindowDays",
    "Days to ask for a hearing",
    "Counted from the notice date.",
  ],
  [
    "aidPendingDays",
    "Days to ask and keep the benefit the same",
    "A request inside this time holds the benefit.",
  ],
  [
    "advanceNoticeDays",
    "Days of notice before a change",
    "A change cannot take effect sooner.",
  ],
  [
    "finalActionDays",
    "Days to decide after a request",
    "Moves later when a hearing is moved.",
  ],
  ["complianceDays", "Days to carry out a reversed decision", ""],
  ["maxContinuances", "Most times a hearing can be moved", ""],
];
function Settings() {
  const { data, error, loading, reload } = useApi<
    Record<string, number | string | null>
  >("/api/notice-settings");
  const [v, setV] = useState<Record<string, string>>({});
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const canEdit = has("hearing:configure");
  const val = (k: string) => v[k] ?? String(data?.[k] ?? "");
  const save = async () => {
    try {
      await api(
        "PUT",
        "/api/notice-settings",
        Object.fromEntries(LABELS.map(([k]) => [k, Number(val(k))])),
      );
      toast.success("Saved");
      setV({});
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel
      title="Deadlines"
      hint="These start as the federal numbers. Your agency changes them to match its own rules. Letters and hearings both use them."
    >
      <Form onSubmit={safely(save)}>
        {LABELS.map(([k, label, hint]) => (
          <TextField
            key={k}
            className="max-w-40"
            label={label}
            hint={hint || undefined}
            type="number"
            min={0}
            step="0.01"
            disabled={!canEdit}
            value={val(k)}
            onChange={(e) => setV({ ...v, [k]: e.target.value })}
          />
        ))}
        {canEdit && (
          <Actions>
            <Button type="submit">Save deadlines</Button>
          </Actions>
        )}
      </Form>
    </Panel>
  );
}
