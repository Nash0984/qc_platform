// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Deadline and attention alerts: the user's own inbox (acknowledge, snooze, pass to supervisor), delivery preferences, and the alert rules editor.
 * @module pages/alerts
 * @remarks
 * Data handled: Alert messages with case references and dates; no household names. An email-delivery preference is saved, and email is offered only once the agency has an email service.
 * Access: alert:own or alert:admin to open the page; the Alert rules tab needs alert:admin. Enforced by App and the server.
 */
import { safely } from "@/lib/safely";
import { useState } from "react";
import { toast } from "sonner";
import { api, has, fmtD } from "@/lib/api";
import { useApi, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio_group";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Actions,
  CheckRow,
  Form,
  Group,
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
  SummaryBox,
} from "@/components/app/bits";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";

const TRIGGER: Record<string, string> = {
  days_to_deadline: "Days left before the deadline",
  days_in_stage: "Days a case has sat in one stage",
  item_missing: "A required item is missing",
  federal_return: "The Federal office (FNA) sent a case back",
  returned_mail: "A letter came back undelivered",
  plan_due_soon: "A corrective action plan is nearly due",
  plan_overdue: "A corrective action plan is past its due date",
  office_dollar_error_rate: "An office's dollar error rate exceeds a threshold",
  office_case_error_rate: "An office's case error rate exceeds a threshold",
  hearing_decision_due: "Days left before a hearing decision is due",
  hearing_compliance_due:
    "Days left before a hearing order must be carried out",
  qa_correction_due: "Days left before a QA correction is due",
  dispute_arbitration_due: "Days left before an arbitration request is due",
  regional_records_due:
    "Days left before case records are due to the Regional Office",
  qa_flag_list: "The daily list of flagged cases is ready",
  manual_changed: "A policy manual edition or memo is new or changed",
  ai_governance_action: "An AI governance action needs attention",
};
/** Error-rate lines are typed as percents; the server keeps tenths of a percent. */
const isPct = (t: string) =>
  t === "office_dollar_error_rate" || t === "office_case_error_rate";
const needsNumber = (t: string) =>
  isPct(t) ||
  [
    "days_to_deadline",
    "days_in_stage",
    "plan_due_soon",
    "qa_correction_due",
    "dispute_arbitration_due",
    "regional_records_due",
  ].includes(t);
const toShown = (t: string, n: number | null) =>
  n === null ? "" : isPct(t) ? String(n / 10) : String(n);
const toSent = (t: string, v: string) =>
  isPct(t) ? Math.round(Number(v) * 10) : Number(v);
const unitWord = (t: string) => (isPct(t) ? "percent" : "days");
const WHO: Record<string, string> = {
  reviewer: "The QC reviewer on the case",
  supervisor: "That person's supervisor",
  manager: "Supervisors who get alerts that staff send them",
  owner: "The person who owns the plan or correction",
  qa_lead: "QA leads (who manage the QA sample)",
  decider: "Directors who decide rule changes",
  ai_governance_reviewer: "AI governance reviewers",
  ai_governance_decider: "AI governance decision-makers",
};
/** Email can be chosen only once the agency has connected an email service. */
const useEmailReady = () => {
  const dep = useApi<{ openDecisions: { key: string }[] }>(
    "/api/config/deployment",
  );
  return !dep.data?.openDecisions.some(
    (o) => o.key === "notification_provider",
  );
};
const NO_EMAIL =
  "Email is not set up yet. Alerts show in the app only until your technical team connects an email service.";
const err = (e: unknown) => toast.error((e as Error).message);

export default function Alerts() {
  const admin = has("alert:admin");
  const own = has("alert:own");
  const [tab, setTab] = useUrlTab("inbox", ["inbox", "prefs", "rules"]);
  if (!own)
    return (
      <>
        <PageHead
          title="Alerts"
          sub="Set up the rules that send reminders about deadlines, cases and office error rates to staff."
        />
        {admin ? (
          <Rules />
        ) : (
          <Empty>
            Alerts are not part of your role. Ask your supervisor if you need
            them.
          </Empty>
        )}
      </>
    );
  return (
    <>
      <PageHead
        title="Alerts"
        sub="Reminders from the alert rules your agency sets up. The Notifications page holds deadlines and decisions on your own cases."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          {own && <TabsTrigger value="inbox">My alerts</TabsTrigger>}
          {own && <TabsTrigger value="prefs">How I get alerts</TabsTrigger>}
          {admin && <TabsTrigger value="rules">Alert rules</TabsTrigger>}
        </TabsList>
        {own && (
          <TabsContent value="inbox">
            <Inbox />
          </TabsContent>
        )}
        {own && (
          <TabsContent value="prefs">
            <Prefs />
          </TabsContent>
        )}
        {admin && (
          <TabsContent value="rules">
            <Rules />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}

interface AlertRow {
  id: string;
  message: string;
  status: string;
  snoozedUntil?: string | null;
  subjectKind: string;
  caseRef?: string | null;
  createdAt: string;
}
interface AlertRule {
  id: string;
  name: string;
  trigger: string;
  threshold: number | null;
  enabled: boolean;
  draftsPlan?: boolean;
}

function Inbox() {
  const { data, error, loading, reload } = useApi<AlertRow[]>("/api/alerts");
  const [esc, setEsc] = useState<{ id: string; note: string } | null>(null);
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "snoozed"
  >("all");
  const act = async (id: string, what: string, body: object = {}) => {
    try {
      await api("POST", `/api/alerts/${id}/${what}`, body);
      void reload();
    } catch (e) {
      err(e);
    }
  };
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const all = data ?? [];
  const activeCount = all.filter((a) => a.status !== "snoozed").length;
  const snoozedCount = all.filter((a) => a.status === "snoozed").length;
  const shown = all.filter((a) => {
    if (statusFilter === "active") return a.status !== "snoozed";
    if (statusFilter === "snoozed") return a.status === "snoozed";
    return true;
  });
  return (
    <Panel title="Open alerts">
      {!all.length ? (
        <Empty>You have no open alerts.</Empty>
      ) : (
        <>
          <div
            className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-3"
            role="group"
            aria-label="Filter alerts"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All alerts", all.length],
                  ["active", "Active", activeCount],
                  ["snoozed", "Snoozed", snoozedCount],
                ] as const
              ).map(([key, label, count]) => {
                const active = statusFilter === key;
                return (
                  <Button
                    variant="ghost"
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setStatusFilter(key)}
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
              Showing {shown.length} of {all.length}{" "}
              {all.length === 1 ? "alert" : "alerts"}
            </p>
          </div>
          {!shown.length ? (
            <Empty>
              <div className="space-y-3">
                <p>No alerts match this filter.</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStatusFilter("all")}
                >
                  Show all alerts
                </Button>
              </div>
            </Empty>
          ) : (
            <ul className="divide-y">
              {shown.map((a) => (
                <li
                  key={a.id}
                  className="-mx-2 rounded-md px-2 py-3 transition-colors hover:bg-accent/30"
                >
                  <div className="flex flex-wrap items-center gap-2 font-medium">
                    <span>{a.message}</span>
                    {a.status === "snoozed" && (
                      <Chip tone="warn">
                        Snoozed until {fmtD(a.snoozedUntil!)}
                      </Chip>
                    )}
                  </div>
                  <div className="mt-0.5 text-sm text-muted-foreground">
                    {a.subjectKind === "plan"
                      ? "Plan"
                      : a.subjectKind === "office"
                        ? "Office"
                        : a.subjectKind === "manual"
                          ? "Policy manual"
                          : a.subjectKind === "hearing"
                            ? "Hearing"
                            : a.subjectKind === "dispute"
                              ? "Arbitration"
                              : a.subjectKind === "ai_governance"
                                ? "AI governance"
                                : "Case"}{" "}
                    {a.caseRef} · raised {fmtD(a.createdAt)}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={safely(() => act(a.id, "acknowledge"))}
                    >
                      Acknowledge
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={safely(() => act(a.id, "snooze", { hours: 24 }))}
                    >
                      Remind me tomorrow
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setEsc({ id: a.id, note: "" })}
                    >
                      Send to supervisor
                    </Button>
                  </div>
                  {esc?.id === a.id && (
                    <EscalateForm
                      onSend={safely(async (note) => {
                        await act(a.id, "escalate", { note });
                        setEsc(null);
                      })}
                      onClose={() => setEsc(null)}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </Panel>
  );
}

function EscalateForm({
  onSend,
  onClose,
}: {
  onSend: (note: string) => void;
  onClose: () => void;
}) {
  const [note, setNote] = useState("");
  const chk = useCheck([
    [
      "note",
      note.trim().length >= 3,
      "Write at least 3 characters on why you are passing this on",
    ],
  ]);
  return (
    <Form
      className="mt-3 max-w-md"
      check={chk}
      onSubmit={chk.submit(() => onSend(note.trim()))}
    >
      <TextField
        label="Tell your supervisor why"
        id={chk.id("note")}
        error={chk.err("note")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
      />
      <Actions>
        <Button type="submit" size="sm">
          Send to my supervisor
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onClose}>
          Close without sending
        </Button>
      </Actions>
    </Form>
  );
}

function Prefs() {
  const [mode, setMode] = useState<"individual" | "summary">("individual");
  const emailReady = useEmailReady();
  const [email, setEmail] = useState(true);
  const save = async () => {
    try {
      await api("PUT", "/api/alert-preferences", {
        mode,
        emailEnabled: emailReady && email,
      });
      toast.success("Saved");
    } catch (e) {
      err(e);
    }
  };
  return (
    <Panel title="How I get alerts">
      <Form onSubmit={safely(save)}>
        <Group legend="How often">
          <RadioGroup
            value={mode}
            onValueChange={(v) => setMode(v as "individual" | "summary")}
          >
            <RadioRow value="individual" label="Each alert as it happens" />
            <RadioRow value="summary" label="One summary a day" />
          </RadioGroup>
        </Group>
        {emailReady ? (
          <CheckRow
            label="Also send alerts by email"
            checked={email}
            onChange={setEmail}
          />
        ) : (
          <p className="usa-hint">{NO_EMAIL}</p>
        )}
        <Actions>
          <Button type="submit">Save alert settings</Button>
        </Actions>
      </Form>
    </Panel>
  );
}

function Rules() {
  const { data, error, loading, reload } =
    useApi<AlertRule[]>("/api/alert-rules");
  const emailReady = useEmailReady();
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({
    name: "",
    trigger: "days_to_deadline",
    threshold: "",
    recipients: ["reviewer"] as string[],
    channels: ["in_app"] as string[],
    draftsPlan: false,
  });
  const chk = useCheck([
    [
      "name",
      f.name.trim().length >= 3,
      "Enter a name of at least 3 characters",
    ],
    ["who", f.recipients.length > 0, "Choose who gets it"],
    ["how", f.channels.length > 0, "Choose how it is sent"],
    [
      "n",
      !needsNumber(f.trigger) ||
        (f.threshold !== "" &&
          Number(f.threshold) >= 0 &&
          (!isPct(f.trigger) || Number(f.threshold) <= 40)),
      isPct(f.trigger)
        ? "Enter a percent from 0 to 40"
        : "Enter the number of days",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const needsN = needsNumber(f.trigger);
  const governanceTrigger = f.trigger === "ai_governance_action";
  const recipientOptions = Object.entries(WHO).filter(([key]) =>
    governanceTrigger
      ? key.startsWith("ai_governance_")
      : !key.startsWith("ai_governance_"),
  );
  const tog = (k: "recipients" | "channels", v: string) =>
    setF({
      ...f,
      [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v],
    });
  const add = async () => {
    try {
      await api("POST", "/api/alert-rules", {
        name: f.name.trim(),
        trigger: f.trigger,
        threshold: needsN ? toSent(f.trigger, f.threshold) : null,
        recipients: f.recipients,
        channels: f.channels,
        draftsPlan: isPct(f.trigger) && f.draftsPlan,
      });
      toast.success("Rule added");
      setF({ ...f, name: "", threshold: "" });
      void reload();
    } catch (e) {
      err(e);
    }
  };
  const patch = async (id: string, b: object) => {
    try {
      await api("PATCH", `/api/alert-rules/${id}`, b);
      void reload();
    } catch (e) {
      err(e);
    }
  };
  return (
    <>
      <SummaryBox title="How alert rules work">
        <ul className="usa-list">
          <li>
            Your agency sets each number: days, or the percent an office error
            rate must pass.
          </li>
          <li>Rules start turned off. Turn on each one you want.</li>
          <li>
            The 6%, 8% and 10% lines are the payment error rate levels where the
            jurisdiction's share of benefit costs goes up (cost-share bands).
            Change or add lines to match your agency.
          </li>
        </ul>
      </SummaryBox>
      <Panel title="Alert rules" className="mb-4">
        {!data?.length ? (
          <div className="py-4">
            <p>No alert rules are configured for this agency.</p>
          </div>
        ) : (
          <Table aria-label="Current alert rules">
            <TableCaption className="sr-only">Alert rules</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead>Rule</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Also draft a plan</TableHead>
                <TableHead>On</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>{TRIGGER[r.trigger] ?? r.trigger}</TableCell>
                  <TableCell>
                    {needsNumber(r.trigger) ? (
                      <span className="flex items-center gap-2">
                        <Input
                          aria-label={`Number of ${unitWord(r.trigger)} for ${r.name}`}
                          type="number"
                          min={0}
                          max={isPct(r.trigger) ? 40 : 400}
                          step={isPct(r.trigger) ? 0.1 : 1}
                          className="h-10 w-24"
                          defaultValue={toShown(r.trigger, r.threshold)}
                          onBlur={safely(
                            (e) =>
                              e.target.value !== "" &&
                              toSent(r.trigger, e.target.value) !==
                                r.threshold &&
                              patch(r.id, {
                                threshold: toSent(r.trigger, e.target.value),
                              }),
                          )}
                        />
                        {isPct(r.trigger) ? "%" : "days"}
                      </span>
                    ) : (
                      ""
                    )}
                  </TableCell>
                  <TableCell>
                    {isPct(r.trigger) ? (
                      <CheckRow
                        label={`Also draft a plan for ${r.name}`}
                        checked={!!r.draftsPlan}
                        onChange={safely((v) => patch(r.id, { draftsPlan: v }))}
                      />
                    ) : (
                      ""
                    )}
                  </TableCell>
                  <TableCell>
                    <CheckRow
                      label={`Turn on ${r.name}`}
                      checked={!!r.enabled}
                      onChange={safely((v) => patch(r.id, { enabled: v }))}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      <Panel title="Add a rule">
        {!adding ? (
          <Button variant="outline" onClick={() => setAdding(true)}>
            Add a rule
          </Button>
        ) : (
          <Form check={chk} onSubmit={chk.submit(add)}>
            <TextField
              label="Name"
              id={chk.id("name")}
              error={chk.err("name")}
              value={f.name}
              onChange={(e) => setF({ ...f, name: e.target.value })}
            />
            <PickField
              className="max-w-md"
              label="Send an alert when"
              value={f.trigger}
              onChange={(v) => {
                const trigger = v || "days_to_deadline";
                setF({
                  ...f,
                  trigger,
                  recipients:
                    trigger === "ai_governance_action"
                      ? ["ai_governance_reviewer"]
                      : f.trigger === "ai_governance_action"
                        ? ["reviewer"]
                        : f.recipients,
                });
              }}
              options={Object.entries(TRIGGER).map(([value, label]) => ({
                value,
                label,
              }))}
            />
            {needsN && (
              <TextField
                className="max-w-40"
                label={
                  isPct(f.trigger) ? "Percent (0 to 40)" : "Number of days"
                }
                step={isPct(f.trigger) ? 0.1 : 1}
                id={chk.id("n")}
                error={chk.err("n")}
                type="number"
                min={0}
                max={400}
                value={f.threshold}
                onChange={(e) => setF({ ...f, threshold: e.target.value })}
              />
            )}
            <Group
              legend="Who gets it"
              id={chk.id("who")}
              error={chk.err("who")}
            >
              {recipientOptions.map(([k, l]) => (
                <CheckRow
                  key={k}
                  label={l}
                  checked={f.recipients.includes(k)}
                  onChange={() => tog("recipients", k)}
                />
              ))}
            </Group>
            {isPct(f.trigger) && (
              <CheckRow
                label="Also draft a corrective action plan for the office"
                checked={f.draftsPlan}
                onChange={(v) => setF({ ...f, draftsPlan: v })}
              />
            )}
            <Group legend="How" id={chk.id("how")} error={chk.err("how")}>
              {[
                ["in_app", "In the app"],
                ...(emailReady ? [["email", "Email"]] : []),
              ].map(([k, l]) => (
                <CheckRow
                  key={k}
                  label={l}
                  checked={f.channels.includes(k)}
                  onChange={() => tog("channels", k)}
                />
              ))}
              {!emailReady && <p className="usa-hint">{NO_EMAIL}</p>}
            </Group>
            <Actions>
              <Button type="submit">Add rule</Button>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setAdding(false)}
              >
                Close without adding
              </Button>
            </Actions>
          </Form>
        )}
      </Panel>
    </>
  );
}
