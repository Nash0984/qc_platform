// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The case screen: stage tracker, field-work tasks and contact log, the QC income and deduction computation with a waterfall chart, utility-standard check and the disposition of the review (Form FNS-380-1 item 7 for an active case, Form FNS-245 item N for a negative case), the FNS-245 findings of a completed negative review (items H to M) with the SAVE facts of 7 CFR 275.13(c)(2), the reason a negative review is not complete (7 CFR 275.13(e)(1)), error findings with the 7 CFR 275.12(d)(2) variance exclusion each may record, the FNS-380-1 household schedule (item 11 and sections 3 to 5) with its entry panel on the Findings tab, the household's language and interpreter need, narratives, supervisory review (clear or return), reopening a cleared case that is not yet released, and a record preview that shows the schedule items and what is still missing.
 * @module pages/case_page
 * @see 7 CFR 273.9(d)(6)(iii)
 * @see P.L. 119-21
 * @see FNS-380-1 items 11, 12-19 and 20-61
 * @see FNS-245 item N; 7 CFR 275.13(e)
 * @see Handbook steps 211-214
 * @see QC PM 09-02
 * @remarks
 * Data handled: Household head name, address, household size, income and expense amounts, contact outcomes and narratives; the household schedule (age, employment, income, resources and citizenship status by person number, with no name, SSN, date of birth or address). Nothing is stored in the browser except the chosen tab (session storage); date of birth and SSN digits are never shown here.
 * Access: Viewing needs a case read permission. Editing needs case:work:assigned and being the assigned reviewer before supervisory review; clearing or returning needs case:clear with step-up; reopening a cleared, unreleased case needs case:reopen with step-up and a reason; the regional panel needs regional:record; recording a second-party review needs case:second_party_review. The server enforces these.
 */
import { safely } from "@/lib/safely";
import CaseChatFacts from "@/components/app/case_chat_facts";
import { CaseEligibilityReplay } from "@/components/app/case_eligibility_replay";
import { Fns245ReportingForm } from "@/components/app/fns245_reporting_form";
import { CaseSuggestions } from "@/components/app/case_suggestions";
import {
  TextField,
  AreaField,
  ErrorSummary,
  Form,
  useCheck,
  CheckRow,
} from "@/components/app/form";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, CircleAlert, Info } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import {
  S,
  api,
  canOpen,
  has,
  hasAny,
  money,
  fmtD,
  fmtM,
  marks,
  saveFile,
  errText,
  cite,
  type ApiError,
  pageTitle,
} from "@/lib/api";
import { useApi, useStepUp, useUrlTab } from "@/lib/hooks";
import {
  Banner,
  Chip,
  DueChip,
  ErrorBox,
  Loading,
  Panel,
  PageHead,
} from "@/components/app/bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DialogDescription,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { merge3 } from "@/lib/save_merge";
import {
  gateItemDestination,
  gateItemLabel,
  isOpenTask,
  type CaseTabKey,
} from "@/lib/gate_items";
import { CaseHistory, RegionalPanel } from "@/pages/case_extras";
import RegionalRecordRequests from "@/components/app/case/regional_record_requests";
import SecondPartyReview from "@/components/app/case/second_party_review";
import HouseholdSchedule from "@/components/app/case/household_schedule";
import { LanguagePanel } from "@/pages/case_language";
import { PeoplePanel } from "@/pages/people";
import { SecondLookCasePanel } from "@/pages/second_look_case_panel";
import { CaseDocuments } from "@/components/app/case_documents";
import { toast } from "sonner";
import {
  TERMS,
  supervisoryReviewStage,
  fmtDateTime,
  fmtLong,
  inSentence,
  plural,
} from "@/lib/terms";
import {
  AuthorizedPanel,
  ComparisonTwoPanel,
} from "@/components/app/case/authorized_panel";
import {
  type Calc,
  type CaseRecord,
  type Inputs,
  field,
} from "@/components/app/case/case_data";
import { FindingDialog } from "@/components/app/case/finding_dialog";
import { LocalAgencyCodeField } from "@/components/app/case/local_agency_code_field";
import {
  DispositionPicker,
  NegativeReviewForm,
  NotCompleteReasonPicker,
  SaveExclusionForm,
} from "@/components/app/case/negative_review_form";
import { RecordPreview } from "@/components/app/case/record_preview";
import { UtilityCheck } from "@/components/app/case/utility_check";
import { FIND, INPUTS, Waterfall } from "@/components/app/case/waterfall";
/** Supervisory review decisions as the history shows them. */
const DECISION: Record<string, string> = {
  cleared: "Cleared",
  returned: "Returned to the reviewer",
};
/** The parts of the record a supervisor can change during supervisory review. */
const AMEND: Record<string, string> = {
  narrE: "Case narrative",
  narrF: "Worksheet narrative",
};
export default function CasePage({
  id,
  go,
}: {
  id: string;
  go: (t: string) => void;
}) {
  const from = new URLSearchParams(location.hash.split("?")[1] ?? "").get(
    "from",
  );
  const back =
    from === "review" && canOpen("review")
      ? { to: "/review", label: "Back to supervisory review" }
      : from === "my-tasks" && canOpen("my-tasks")
        ? { to: "/my-tasks", label: "Back to My tasks" }
        : from === "workspace"
          ? { to: "/", label: "Back to Home" }
          : { to: "/cases", label: "Back to all cases" };
  const {
    data: C,
    error,
    loading,
    reload,
  } = useApi<CaseRecord>(`/api/cases/${id}`);
  const stepUp = useStepUp();
  // Saves run one at a time, each on the version the previous save returned. Two saves close together (leaving one narrative box, then switching tabs) would otherwise both send the version on screen, and the server would refuse the second as someone else's change.
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const savedVersion = useRef<{ id: string; version: number } | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useUrlTab("overview", [
    "overview",
    "field",
    "comp",
    "findings",
    "narr",
    "docs",
    "record",
  ]);
  const [addF, setAddF] = useState(false);
  const [savedAt, setSavedAt] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [eligibilityLink, setEligibilityLink] = useState<{
    id: string;
    version: number;
  }>();
  /** The server's refusal of a return with no comment, shown at the comment box. */
  const [commentErr, setCommentErr] = useState<string | undefined>();
  const [am, setAm] = useState({ field: "", text: "", reason: "" });
  const [reopenWhy, setReopenWhy] = useState("");
  const [letter, setLetter] = useState<string | null>(null);
  const [ct, setCt] = useState({
    kind: "Phone call",
    outcome: "",
    source: "",
    infoDate: "",
  });
  const ctChk = useCheck([
    [
      "outcome",
      ct.outcome.trim().length >= 3,
      "Write who was contacted and what came of it",
    ],
  ]);
  const amChk = useCheck([
    ["text", !am.field || am.text.trim().length >= 5, "Write the new text"],
    [
      "reason",
      !am.field || am.reason.trim().length >= 5,
      "Write the reason for the change",
    ],
  ]);
  const reopenChk = useCheck([
    [
      "reason",
      reopenWhy.trim().length >= 5,
      "Write at least 5 characters on why you are reopening this case",
    ],
  ]);
  // Each case gets its own browser tab title, so two open cases can be told apart.
  useEffect(() => {
    if (!C?.summary) return;
    document.title = pageTitle(
      `${C.summary.head}, review ${C.summary.reviewNo}`,
    );
  }, [C]);
  if (loading && !C) return <Loading />;
  if (error && !C) return <ErrorBox e={error} />;
  if (!C) return <Loading />;
  const s = C.summary,
    stages: string[] = S.ref!.stages,
    R = S.ref!,
    V = C.variance,
    copied = C.data.sqCopied ?? [];
  /** Saves a QC figure; entering it, or leaving it as it is, takes it off the copied list. */
  const saveFigure = (k: string, sq: Inputs) =>
    patch({ sq, sqCopied: copied.filter((x) => x !== k) });
  const editable =
    has("case:work:assigned") &&
    s.reviewerId === S.me!.user!.id &&
    s.stage < marks().supervisory_review;
  const canClear = has("case:clear") && s.stage === marks().supervisory_review;
  // A released case is reopened only by a Regional Office return, so the button shows on a cleared case only.
  const canReopen = has("case:reopen") && s.stage === marks().cleared;
  const clearedOn: string | undefined = (C.clearances ?? []).findLast(
    (c) => c.decision === "cleared",
  )?.at;
  /** The newest version this page knows: the last save's answer, or the one on screen. */
  const latestVersion = () => {
    const last = savedVersion.current;
    return last?.id === id && last.version > s.version
      ? last.version
      : s.version;
  };
  /** Runs a write after the writes already waiting, so each sends the newest version. */
  const queued = <T,>(fn: () => Promise<T>): Promise<T> => {
    const run = saving.current.then(fn);
    saving.current = run.catch(() => undefined);
    return run;
  };
  /** Saves a change; true when it was saved. */
  const patchOk = (p: object): Promise<boolean> => {
    // The record the change was made on. A change waiting in the queue is applied to the newest record, not to this one, so an earlier save is never undone.
    const base = C.data as unknown as Record<string, unknown>;
    return queued(async () => {
      try {
        const fresh = await api<CaseRecord>("GET", `/api/cases/${id}`);
        const now = fresh.data as unknown as Record<string, unknown>;
        const send: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(p)) {
          const m = merge3(base[k], v, now[k]);
          if (!m) {
            toast.error(
              "Someone changed this part of the case while you worked. The page now shows the newest version. Make your change again.",
            );
            void reload();
            return false;
          }
          send[k] = m.value;
        }
        const r = await api<{ version: number }>("PATCH", `/api/cases/${id}`, {
          version: fresh.summary.version,
          patch: send,
        });
        savedVersion.current = { id, version: r.version };
        await reload();
        return true;
      } catch (e) {
        savedVersion.current = null;
        toast.error((e as ApiError).message);
        if ((e as ApiError).status === 409) void reload();
        return false;
      }
    });
  };
  const patch = async (p: object) => {
    await patchOk(p);
  };
  const advance = () =>
    queued(async () => {
      try {
        await api("POST", `/api/cases/${id}/advance`, {
          version: latestVersion(),
        });
        savedVersion.current = null;
        await reload();
        toast.success(`Moved to ${stages[s.stage + 1] ?? "the next stage"}`);
      } catch (e) {
        toast.error(
          (e as ApiError).code === "gate_open"
            ? "Finish the items marked To do, then move the case on."
            : (e as ApiError).message,
        );
        void reload();
      }
    });
  const decide = async (decision: "cleared" | "returned") => {
    if (busy) return;
    setBusy(true);
    // A spread object has an index signature, so a field named at run time can be read from it.
    const fieldValues: Record<string, unknown> = { ...C.data };
    const amendments = am.field
      ? [
          {
            field: am.field,
            from: fieldValues[am.field],
            to: am.text,
            reason: am.reason,
          },
        ]
      : [];
    try {
      await stepUp(() =>
        api("POST", `/api/cases/${id}/clearance`, {
          decision,
          comment,
          amendments,
          ...(eligibilityLink
            ? {
                eligibilityExchangeId: eligibilityLink.id,
                eligibilityReviewedVersion: eligibilityLink.version,
              }
            : {}),
        }),
      );
      toast.success(
        decision === "cleared"
          ? `Case cleared. It is ready for the ${TERMS.uploadFile}.`
          : "Case returned to the reviewer",
      );
      go("/review");
    } catch (e) {
      if ((e as ApiError).code === "comment_required")
        setCommentErr((e as ApiError).message);
      else toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const reopen = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await stepUp(() =>
        api<{ withdrawn: string[] }>("POST", `/api/cases/${id}/reopen`, {
          reason: reopenWhy,
        }),
      );
      toast.success(
        r.withdrawn.length
          ? `Case reopened. The draft ${TERMS.uploadFile} that held it was withdrawn. Clear the case again, then make a new one.`
          : `Case reopened. It is back in ${inSentence(supervisoryReviewStage())}.`,
      );
      setReopenWhy("");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const lbl = [
    "Begin review",
    "Complete field investigation",
    "Complete determination",
    `Send to ${inSentence(supervisoryReviewStage())}`,
  ][s.stage];
  const wc = (t: string) =>
    (t || "").trim().split(/\s+/).filter(Boolean).length;
  const jumpToTab = (next: CaseTabKey) => {
    setTab(next);
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  const openFieldTasks = (C.data.tasks ?? []).filter(
    (t) => t.req && t.st !== "Done" && t.st !== "N/A",
  ).length;
  const gateTasks = C.gate.items.filter((i) => !i.note);
  const completedGateTasks = gateTasks.filter((i) => i.ok).length;
  const tabBadges: Partial<
    Record<CaseTabKey, { count: number; warn?: boolean }>
  > = {
    field: openFieldTasks ? { count: openFieldTasks, warn: true } : undefined,
    comp: copied.length ? { count: copied.length, warn: true } : undefined,
    findings: C.data.findings.length
      ? { count: C.data.findings.length }
      : undefined,
    docs: C.data.docs.length ? { count: C.data.docs.length } : undefined,
  };

  return (
    <>
      <Button
        variant="link"
        className="mb-2 min-h-11 px-1"
        onClick={() => go(back.to)}
      >
        {back.label}
      </Button>
      <PageHead
        title={s.head}
        sub={
          <>
            <span className="mono">Review {s.reviewNo}</span> · case{" "}
            <span className="mono">{s.caseNumber}</span> · {s.office} · sample
            month {fmtM(s.sampleMonth!)}
          </>
        }
        actions={
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={safely(() =>
                saveFile(`/api/cases/${id}/file.pdf`, "case-file.pdf").catch(
                  (e: unknown) => toast.error(errText(e)),
                ),
              )}
            >
              Print case file (PDF)
            </Button>
            <span className="text-base">
              Due {fmtLong(s.due)}, {S.ref!.dispositionDays}-day limit
            </span>
            <DueChip due={s.due} stage={s.stage} />
          </>
        }
      />
      <div
        className="usa-step-indicator usa-step-indicator--counters-sm workspace-panel mb-4 rounded-xl border border-border bg-card p-4 sm:p-5"
        aria-label="Review stages"
      >
        <div
          role="region"
          aria-label="All review stages"
          tabIndex={0}
          className="overflow-x-auto pb-1"
        >
          <ol className="usa-step-indicator__segments">
            {stages.map((n, i) => (
              <li
                key={n}
                className={cn(
                  "usa-step-indicator__segment",
                  i < s.stage && "usa-step-indicator__segment--complete",
                  i === s.stage && "usa-step-indicator__segment--current",
                )}
                aria-current={i === s.stage ? "step" : undefined}
              >
                <span className="usa-step-indicator__segment-label">
                  {n}{" "}
                  <span className="usa-sr-only">
                    {i < s.stage
                      ? "completed"
                      : i === s.stage
                        ? "current step"
                        : "not completed"}
                  </span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="usa-step-indicator__header">
          <h2 className="usa-step-indicator__heading">
            <span className="usa-step-indicator__heading-counter">
              <span className="usa-sr-only">Step</span>
              <span className="usa-step-indicator__current-step">
                {s.stage + 1}
              </span>{" "}
              <span className="usa-step-indicator__total-steps">
                of {stages.length}
              </span>
            </span>
            <span className="usa-step-indicator__heading-text">
              {stages[s.stage]}
            </span>
          </h2>
        </div>
      </div>
      {!editable && s.stage < marks().supervisory_review && (
        <Banner>
          {s.reviewerId
            ? "Only the assigned reviewer can change this case. You can read it."
            : "No reviewer is assigned yet, so no one can change this case. A supervisor assigns one on the Cases page."}
        </Banner>
      )}
      {s.stage === marks().supervisory_review && has("case:work:assigned") && (
        <Banner>
          Sent to {inSentence(supervisoryReviewStage())}. The case is locked
          until a supervisor clears it or returns it.
        </Banner>
      )}
      {s.stage > marks().supervisory_review && (
        <Banner>
          {clearedOn
            ? `Cleared on ${fmtLong(clearedOn)}. The case is closed for changes.`
            : "Cleared. The case is closed for changes."}
        </Banner>
      )}
      {(C.flags ?? []).map((f) => (
        <Banner key={f.code} tone="warn">
          <b>
            {f.code === "dormant_ebt"
              ? "Dormant EBT account:"
              : "Frozen decision:"}
          </b>{" "}
          {f.text}
        </Banner>
      ))}
      {C.data.returnComment && s.stage < marks().supervisory_review && (
        <Banner tone="warn">
          <b>Returned by supervisor:</b> {C.data.returnComment}
        </Banner>
      )}

      {(editable ||
        s.stage >= marks().supervisory_review ||
        C.gate.items.some(isOpenTask)) && (
        <Panel
          className="mb-4"
          title={
            s.stage <= marks().supervisory_review
              ? "To finish this step"
              : "Status"
          }
          hint={
            gateTasks.length > 0
              ? `${completedGateTasks} of ${gateTasks.length} ${gateTasks.length === 1 ? "requirement" : "requirements"} complete`
              : undefined
          }
          actions={
            editable && lbl ? (
              <Button
                onClick={() => {
                  if (C.gate.ok) void advance();
                  else
                    toast.error(
                      "Finish the items marked To do, then move the case on.",
                    );
                }}
              >
                {lbl}
              </Button>
            ) : undefined
          }
        >
          {gateTasks.length > 0 && (
            <div className="mb-3">
              <div
                role="progressbar"
                aria-label="Step requirements completed"
                aria-valuemin={0}
                aria-valuemax={gateTasks.length}
                aria-valuenow={completedGateTasks}
                className="h-2 w-full overflow-hidden rounded-full bg-secondary"
              >
                <div
                  className={cn(
                    "h-full rounded-full transition-all",
                    completedGateTasks === gateTasks.length
                      ? "bg-ok"
                      : "bg-primary",
                  )}
                  style={{
                    width: `${Math.round((completedGateTasks / gateTasks.length) * 100)}%`,
                  }}
                />
              </div>
            </div>
          )}
          <ul className="divide-y divide-border/60 text-sm">
            {C.gate.items.map((i) => {
              const dest = editable ? gateItemDestination(i) : null;
              return (
                <li
                  key={i.text}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0",
                    i.ok && !i.note ? "text-ok" : "text-foreground",
                  )}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                    {i.note ? (
                      <Info
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-info"
                      />
                    ) : i.ok ? (
                      <CheckCircle2
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-ok"
                      />
                    ) : (
                      <CircleAlert
                        aria-hidden="true"
                        className="mt-0.5 size-4 shrink-0 text-warn"
                      />
                    )}
                    <span
                      className={cn(
                        "min-w-0",
                        i.note && "text-muted-foreground",
                      )}
                    >
                      {gateItemLabel(i)}
                      {i.text}
                    </span>
                  </div>
                  {dest && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-9 shrink-0 gap-1"
                      onClick={() => jumpToTab(dest.tab)}
                    >
                      {dest.label}
                      <ArrowRight aria-hidden="true" className="size-3.5" />
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      <CaseEligibilityReplay
        caseId={id}
        caseVersion={s.version}
        editable={editable}
        canLink={canClear}
        linkedId={eligibilityLink?.id}
        onLink={(id) =>
          setEligibilityLink(id ? { id, version: s.version } : undefined)
        }
      />
      {(canClear || canReopen || C.clearances.length > 0) && (
        <Panel
          className="mb-4"
          title={supervisoryReviewStage()}
          hint="A supervisor clears or returns the review. FNS-380 Section A records the supervisor and the date cleared."
        >
          {C.clearances.map((c, i) => (
            <div key={i} className="text-xs text-muted-foreground">
              {fmtD(c.at)} · <b>{DECISION[c.decision] ?? c.decision}</b>
              {c.comment ? `: ${c.comment}` : ""}
              {c.amendments.length
                ? ` · ${plural(c.amendments.length, "amendment")}: ${c.amendments.map((a) => `${AMEND[a.field] ?? "Record text"} (${a.reason})`).join(", ")}`
                : ""}
            </div>
          ))}
          {canClear && (
            <div className="mt-3 space-y-3">
              <Banner tone="warn">
                Review every case, whether or not it has an error. When you
                decide, the app asks for your {TERMS.secondStep} again, the same
                one you use to sign in. You cannot clear a case you reviewed
                yourself.
              </Banner>
              <ErrorSummary
                errors={[
                  ...(commentErr
                    ? [{ id: `clear-comment-${id}`, message: commentErr }]
                    : []),
                  ...amChk.errors,
                ]}
              />
              <AreaField
                id={`clear-comment-${id}`}
                label="Comment (required if returning)"
                error={commentErr}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setCommentErr(undefined);
                }}
              />
              <details>
                <summary className="cursor-pointer text-sm">
                  Record an amendment (changes you make must be written into the
                  review record)
                </summary>
                <div className="mt-2 space-y-2">
                  <Label htmlFor={`am-field-${id}`}>
                    Part of the record you changed
                  </Label>
                  <Select
                    value={am.field || "none"}
                    onValueChange={(v) =>
                      setAm({ ...am, field: v === "none" ? "" : v })
                    }
                  >
                    <SelectTrigger
                      id={`am-field-${id}`}
                      className="w-full sm:w-60"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      <SelectItem value="narrE">{AMEND.narrE}</SelectItem>
                      <SelectItem value="narrF">{AMEND.narrF}</SelectItem>
                    </SelectContent>
                  </Select>
                  <AreaField
                    id={amChk.id("text")}
                    label="New text"
                    error={amChk.err("text")}
                    value={am.text}
                    onChange={(e) => setAm({ ...am, text: e.target.value })}
                  />
                  <TextField
                    id={amChk.id("reason")}
                    label="Reason for the change"
                    error={amChk.err("reason")}
                    value={am.reason}
                    onChange={(e) => setAm({ ...am, reason: e.target.value })}
                  />
                </div>
              </details>
              <div className="flex gap-2">
                <Button
                  disabled={busy}
                  onClick={amChk.submit(() => decide("cleared"))}
                >
                  Clear the case
                </Button>
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={amChk.submit(() => decide("returned"))}
                >
                  Return to reviewer
                </Button>
              </div>
            </div>
          )}
          {canReopen && (
            <Form
              className="mt-3"
              check={reopenChk}
              onSubmit={reopenChk.submit(() => void reopen())}
            >
              <Banner tone="warn">
                Reopen this case if its cleared findings need another look
                before it goes to the {TERMS.federal}, the Food and Nutrition
                Administration (FNA, formerly FNS). It goes back to{" "}
                {inSentence(supervisoryReviewStage())}, and it must be cleared
                again. The app asks for your {TERMS.secondStep} again. You
                cannot reopen a case you reviewed yourself.
              </Banner>
              <AreaField
                id={reopenChk.id("reason")}
                label="Why are you reopening this case?"
                hint="Write at least 5 characters. The reason is saved in the case history."
                error={reopenChk.err("reason")}
                value={reopenWhy}
                onChange={(e) => setReopenWhy(e.target.value)}
              />
              <div>
                <Button type="submit" variant="outline" disabled={busy}>
                  Reopen the case
                </Button>
              </div>
            </Form>
          )}
        </Panel>
      )}

      <div ref={tabsRef} className="scroll-mt-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList
            aria-label="Case sections"
            className="workspace-panel mb-3 flex h-auto w-full flex-nowrap items-center justify-start gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1.5"
          >
            {(
              [
                ["overview", "Overview"],
                ["field", "Field investigation"],
                ["comp", "Computation"],
                ["findings", "Findings"],
                ["narr", "Narrative"],
                ["docs", "Documents and income"],
                ["record", "Case record"],
              ] as const
            ).map(([k, l]) => {
              const badge = tabBadges[k];
              return (
                <TabsTrigger
                  key={k}
                  value={k}
                  className="m-0 shrink-0 gap-1.5 rounded-md border-b-0 px-3 text-sm data-[state=active]:bg-accent data-[state=active]:text-accent-foreground"
                >
                  <span>{l}</span>
                  {badge && (
                    <span
                      className={cn(
                        // "relative" keeps the hidden words inside the scrolling tab row; without it they widen the page on a phone.
                        "relative inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold leading-none",
                        badge.warn
                          ? "bg-warn-soft text-warn"
                          : "bg-secondary text-foreground",
                      )}
                    >
                      <span className="sr-only">, </span>
                      {badge.count}
                      {badge.warn && <span className="sr-only"> to do</span>}
                    </span>
                  )}
                </TabsTrigger>
              );
            })}
          </TabsList>

          <TabsContent value="overview" className="space-y-4">
            {editable && (
              <CaseSuggestions
                tasks={C.hitl ?? []}
                onDecided={() => void reload()}
              />
            )}
            <div className="grid gap-4 md:grid-cols-2">
              <Panel title="Result so far">
                {s.stage === 0 ? (
                  <>
                    <div className="serif text-3xl">Not started</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      The result appears after you begin the review and enter
                      the QC figures.
                    </div>
                  </>
                ) : V && copied.length ? (
                  <>
                    <div className="serif text-3xl">No result yet</div>
                    <div className="mt-1 text-xs text-muted-foreground">
                      {plural(copied.length, "QC figure")} still{" "}
                      {copied.length === 1 ? "shows" : "show"} the agency
                      figure. Enter or confirm each one on the Computation tab
                      to see the result.
                    </div>
                  </>
                ) : V ? (
                  <>
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Chip
                        tone={V.over === null ? "warn" : V.over ? "bad" : "ok"}
                      >
                        {V.over === null
                          ? "Threshold unpublished"
                          : V.over
                            ? "Above threshold"
                            : "Within threshold"}
                      </Chip>
                      {(V.authorizedCents === null ||
                        V.authorizedCents === undefined) && (
                        <Chip tone="warn">Recomputed agency figure</Chip>
                      )}
                    </div>
                    <div className="serif text-3xl">
                      {V.over === null
                        ? "Error status not yet determinable"
                        : V.over
                          ? `${FIND[V.item8]} ${money(V.amt)}${V.authorizedCents === null || V.authorizedCents === undefined ? " (recomputed)" : ""}`
                          : `No error above the threshold${V.authorizedCents === null || V.authorizedCents === undefined ? " (recomputed)" : ""}`}
                    </div>
                    <dl className="mt-3 grid grid-cols-1 gap-2 rounded-lg border border-border bg-secondary/40 p-3 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">
                          {TERMS.stateFigure}
                        </dt>
                        <dd className="mt-0.5 font-semibold">
                          {V.authorizedCents === null ||
                          V.authorizedCents === undefined
                            ? "Not recorded"
                            : money(V.authorizedCents)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">
                          {TERMS.qcFigure}
                        </dt>
                        <dd className="mt-0.5 font-semibold">
                          {money(V.b.allot)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs font-medium text-muted-foreground">
                          Error threshold
                        </dt>
                        <dd className="mt-0.5 font-semibold">
                          {C.toleranceCents === null ||
                          C.toleranceCents === undefined
                            ? "Not published"
                            : money(C.toleranceCents)}
                        </dd>
                      </div>
                    </dl>
                    <div className="mt-2 text-xs text-muted-foreground">
                      {TERMS.stateFigure}{" "}
                      {V.authorizedCents === null ||
                      V.authorizedCents === undefined
                        ? "not recorded; this result uses a recomputed amount"
                        : money(V.authorizedCents)}
                      . {TERMS.qcFigure} {money(V.b.allot)}. Error threshold:{" "}
                      {C.toleranceCents === null ||
                      C.toleranceCents === undefined
                        ? "not yet published by the Food and Nutrition Administration (FNA, formerly FNS)"
                        : money(C.toleranceCents)}
                      . See Rules and sources for its status.
                    </div>
                  </>
                ) : (
                  "—"
                )}
              </Panel>
              <Panel title="Case details">
                <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
                  <dt className="text-muted-foreground">Case type</dt>
                  <dd>{s.type}</dd>
                  <dt className="text-muted-foreground">Program</dt>
                  <dd>{C.data.face.program}</dd>
                  <dt className="text-muted-foreground">Household</dt>
                  <dd>
                    {C.data.face.hh}{" "}
                    {C.data.face.hh === 1 ? "person" : "people"} ·{" "}
                    {C.data.face.participation}
                  </dd>
                  <dt className="text-muted-foreground">Address</dt>
                  <dd>{C.data.face.address ?? "Not on file"}</dd>
                </dl>
                <LocalAgencyCodeField id={id} />
              </Panel>
            </div>
            <PeoplePanel id={id} />
            {hasAny(
              "language:manage",
              "letter:send",
              "letter:edit",
              "letter:approve",
              "call:handle",
            ) && <LanguagePanel id={id} />}
            <SecondLookCasePanel id={id} />
            <CaseHistory
              key={`${s.stage}:${s.version}`}
              id={id}
              log={C.data.history}
            />
            {(has("regional:record") ||
              has("case:read:all") ||
              has("case:read:state")) && (
              <RegionalPanel id={id} released={s.stage >= marks().released} />
            )}
            <RegionalRecordRequests id={id} />
            <SecondPartyReview id={id} />
          </TabsContent>

          <TabsContent value="field" className="space-y-4">
            <Panel
              title="Review tasks"
              hint={
                <>
                  {cite("review_steps")} ·{" "}
                  <a className="underline" href={`#/manual/${id}`}>
                    Open the policy manual for this case
                  </a>
                </>
              }
              className="overflow-x-auto"
            >
              <Table aria-label="Review tasks on this case">
                <TableHeader>
                  <TableRow>
                    <TableHead>Task</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {C.data.tasks.map((t, i) => (
                    <TableRow key={i}>
                      <TableCell>
                        {t.label}
                        {!t.req && (
                          <span className="text-xs text-muted-foreground">
                            {" "}
                            (optional)
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        {!editable ? (
                          t.st
                        ) : (
                          <Select
                            value={t.st}
                            onValueChange={(v) =>
                              void patch({
                                tasks: C.data.tasks.map((x, j) =>
                                  j === i ? { ...x, st: v } : x,
                                ),
                              })
                            }
                          >
                            <SelectTrigger
                              className="w-36"
                              aria-label={t.label}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {["Open", "Scheduled", "Done", "N/A"].map((o) => (
                                <SelectItem key={o} value={o}>
                                  {o === "N/A" ? "Not needed" : o}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </TableCell>
                      <TableCell>
                        {editable &&
                          /interview|contact|rent|utilit|verify/i.test(
                            t.label,
                          ) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={safely(async () => {
                                try {
                                  const r = await api<{ body: string }>(
                                    "GET",
                                    `/api/cases/${id}/letters/${t.k}`,
                                  );
                                  setLetter(r.body);
                                } catch (e) {
                                  toast.error((e as ApiError).message);
                                }
                              })}
                            >
                              Draft letter
                            </Button>
                          )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>
            <Panel
              title="Contact log"
              hint="Calls, letters, interviews, collateral contacts, data matches"
            >
              {editable && (
                <Form
                  className="mb-3"
                  check={ctChk}
                  onSubmit={ctChk.submit(async () => {
                    try {
                      await api("POST", `/api/cases/${id}/contacts`, ct);
                      setCt({ ...ct, outcome: "", source: "", infoDate: "" });
                      await reload();
                    } catch (e) {
                      toast.error((e as ApiError).message);
                    }
                  })}
                >
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-2">
                      <Label htmlFor="ct-kind">Type</Label>
                      <Select
                        value={ct.kind}
                        onValueChange={(v) => setCt({ ...ct, kind: v })}
                      >
                        <SelectTrigger id="ct-kind" className="w-44">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {[
                            "Phone call",
                            "Letter drafted",
                            "Email",
                            "Interview",
                            "Collateral contact",
                            "Data match",
                            "Household document",
                            "Agency system record",
                          ].map((o) => (
                            <SelectItem key={o} value={o}>
                              {o}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <TextField
                      id={ctChk.id("outcome")}
                      className="min-w-60 flex-1"
                      label="Who was contacted and what came of it"
                      hint="For example: Employer payroll confirmed 38 hours a week"
                      error={ctChk.err("outcome")}
                      value={ct.outcome}
                      onChange={(e) =>
                        setCt({ ...ct, outcome: e.target.value })
                      }
                    />
                    <TextField
                      className="min-w-48"
                      label="Source"
                      hint="For example: the agency's eligibility system, pay stub, the client"
                      optional
                      value={ct.source}
                      onChange={(e) => setCt({ ...ct, source: e.target.value })}
                    />
                    <TextField
                      className="max-w-48"
                      label="Information is from"
                      type="date"
                      optional
                      value={ct.infoDate}
                      onChange={(e) =>
                        setCt({ ...ct, infoDate: e.target.value })
                      }
                    />
                    <Button type="submit">Record contact</Button>
                  </div>
                </Form>
              )}
              {C.contacts?.length ? (
                <Table aria-label="Contacts recorded on this case">
                  <TableHeader>
                    <TableRow>
                      <TableHead>When</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>By</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead>Information from</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {C.contacts.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="text-xs">
                          {fmtDateTime(c.at)}
                        </TableCell>
                        <TableCell>{c.kind}</TableCell>
                        <TableCell>{c.by}</TableCell>
                        <TableCell>{c.outcome}</TableCell>
                        <TableCell>{c.source ?? ""}</TableCell>
                        <TableCell>
                          {c.infoDate ? fmtD(c.infoDate) : ""}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No contacts recorded yet. Use Record contact to add a call,
                  letter or visit.
                </p>
              )}
              <p className="mt-2 text-xs text-muted-foreground">
                Letters drafted here are not sent. To print and mail letters,
                use the Letters page.
              </p>
            </Panel>
            <CaseChatFacts
              caseId={id}
              canWork={editable}
              members={(C.data.sq.elig?.members ?? []).map((m) => m.id)}
              onApplied={safely(reload)}
            />
            <Dialog
              open={letter !== null}
              onOpenChange={(o) => !o && setLetter(null)}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Draft letter</DialogTitle>
                  <DialogDescription>
                    This is sample wording. Notice language, response deadlines
                    and rights text must come from your agency's approved QC
                    letters. Nothing has been sent.
                  </DialogDescription>
                </DialogHeader>
                <pre
                  tabIndex={0}
                  role="region"
                  aria-label="Scrollable text"
                  className="mono max-h-96 overflow-auto whitespace-pre-wrap rounded bg-secondary p-3 text-xs"
                >
                  {letter}
                </pre>
                <Button
                  onClick={safely(async () => {
                    try {
                      await api("POST", `/api/cases/${id}/contacts`, {
                        kind: "Letter drafted",
                        outcome: "Draft letter prepared; not sent",
                      });
                      setLetter(null);
                      await reload();
                    } catch (e) {
                      toast.error((e as ApiError).message);
                    }
                  })}
                >
                  Record in contact log
                </Button>
              </DialogContent>
            </Dialog>
            <Panel
              title="Verification documents by element number"
              hint="QC PM 09-02 file order"
              className="overflow-x-auto"
            >
              <Table aria-label="Verification documents by element number">
                <TableHeader>
                  <TableRow>
                    <TableHead>Element</TableHead>
                    <TableHead>Document</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {C.data.docs.map((d, i) => (
                    <TableRow key={i}>
                      <TableCell className="mono">{d.elem}</TableCell>
                      <TableCell>{d.label}</TableCell>
                      <TableCell>
                        {!editable ? (
                          d.st
                        ) : (
                          <Select
                            value={d.st}
                            onValueChange={(v) =>
                              void patch({
                                docs: C.data.docs.map((x, j) =>
                                  j === i ? { ...x, st: v } : x,
                                ),
                              })
                            }
                          >
                            <SelectTrigger
                              className="w-36"
                              aria-label={d.label}
                            >
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {["Filed", "Requested", "Missing"].map((o) => (
                                <SelectItem key={o} value={o}>
                                  {o}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>
          </TabsContent>

          <TabsContent value="comp" className="space-y-4">
            {C.calculationBlocked ? (
              <Panel title="Computation needs re-verification">
                <p role="alert" className="text-sm">
                  {C.calculationBlocked}
                </p>
                <Button
                  variant="link"
                  className="px-0"
                  onClick={() => setTab("docs")}
                >
                  Go to Documents and income
                </Button>
              </Panel>
            ) : !V ? (
              <Panel>
                <DispositionPicker
                  type={s.type}
                  value={s.disposition}
                  editable={editable}
                  R={R}
                  onPick={(x) => void patch({ disposition: x })}
                />
                {s.disposition && (editable || C.data.fns245) ? (
                  <Fns245ReportingForm
                    key={id}
                    disposition={s.disposition}
                    value={C.data.fns245}
                    editable={editable}
                    onSave={(v) => patchOk({ fns245: v })}
                  />
                ) : null}
                {s.disposition === "1" ? (
                  <>
                    {!editable && !C.data.fns245 && C.data.negativeReview && (
                      <NegativeReviewForm
                        value={C.data.negativeReview}
                        editable={false}
                        R={R}
                        onChange={() => {}}
                      />
                    )}
                    <SaveExclusionForm
                      value={C.data.negativeReview ?? {}}
                      editable={editable}
                      R={R}
                      onChange={(v) => void patch({ negativeReview: v })}
                    />
                  </>
                ) : null}
                {s.disposition === "3" ? (
                  <NotCompleteReasonPicker
                    value={C.data.negativeReview ?? {}}
                    editable={editable}
                    R={R}
                    onChange={(v) => void patch({ negativeReview: v })}
                  />
                ) : null}
              </Panel>
            ) : (
              <>
                <AuthorizedPanel
                  data={C.data}
                  V={V}
                  editable={editable}
                  patch={(p) => void patch(p)}
                />
                <Panel
                  title="QC findings for the sample month"
                  className="overflow-x-auto"
                >
                  <Table aria-label="QC findings for the sample month">
                    <TableHeader>
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead
                          className="text-right"
                          title="What the eligibility worker authorized"
                        >
                          {TERMS.stateFigure}
                        </TableHead>
                        <TableHead className="text-right">
                          {TERMS.qcFigure}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {INPUTS.map(([k, l, t]) => {
                        const ev = field(C.data.ew, k),
                          sv = field(C.data.sq, k),
                          isCopy = copied.includes(k);
                        return (
                          <TableRow
                            key={k}
                            className={ev !== sv ? "bg-warning-bg" : ""}
                          >
                            <TableCell>
                              {l}
                              {isCopy && (
                                <div className="text-xs text-muted-foreground">
                                  Copied from the agency figure. Enter the QC
                                  figure, or confirm it.{" "}
                                  {editable && (
                                    <Button
                                      size="sm"
                                      variant="link"
                                      className="h-auto p-0 text-xs"
                                      onClick={() =>
                                        void patch({
                                          sqCopied: copied.filter(
                                            (x) => x !== k,
                                          ),
                                        })
                                      }
                                    >
                                      Confirm {l.toLowerCase()}
                                    </Button>
                                  )}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="mono text-right">
                              {t === "n"
                                ? k === "hh"
                                  ? ev
                                  : money(ev)
                                : ev
                                  ? "Yes"
                                  : "No"}
                            </TableCell>
                            <TableCell className="text-right">
                              {t === "n" ? (
                                editable &&
                                !(
                                  k === "earned" && C.data.wageEvidenceReviewId
                                ) ? (
                                  <Input
                                    key={`${k}:${sv}`}
                                    type="number"
                                    min={0}
                                    step={1}
                                    defaultValue={k === "hh" ? sv : sv / 100}
                                    aria-label={l}
                                    className="ml-auto w-28 text-right"
                                    onBlur={(e) => {
                                      const n =
                                        k === "hh"
                                          ? +e.target.value
                                          : Math.round(+e.target.value * 100);
                                      if (n !== sv)
                                        void saveFigure(k, {
                                          ...C.data.sq,
                                          [k]: n,
                                        });
                                    }}
                                  />
                                ) : (
                                  <span className="mono">
                                    {k === "hh" ? sv : money(sv)}
                                  </span>
                                )
                              ) : editable ? (
                                <Checkbox
                                  aria-label={l}
                                  checked={!!sv}
                                  onCheckedChange={(c) =>
                                    void saveFigure(k, {
                                      ...C.data.sq,
                                      [k]: !!c,
                                    })
                                  }
                                />
                              ) : sv ? (
                                "Yes"
                              ) : (
                                "No"
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                  {editable ? (
                    <>
                      <CheckRow
                        className="mt-3 gap-2 text-sm"
                        checked={!!C.data.compReviewed}
                        disabled={copied.length > 0}
                        onChange={(c) => void patch({ compReviewed: c })}
                        label="I have reviewed this computation and accept it"
                      />
                      {copied.length > 0 && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Enter or confirm each QC figure first.{" "}
                          {plural(copied.length, "figure")} still{" "}
                          {copied.length === 1 ? "shows" : "show"} the agency
                          figure.
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Computation{" "}
                      {C.data.compReviewed ? "accepted" : "not yet accepted"} by
                      the reviewer.
                    </p>
                  )}
                  <DispositionPicker
                    type={s.type}
                    value={s.disposition}
                    editable={editable}
                    R={R}
                    onPick={(x) => void patch({ disposition: x })}
                  />
                </Panel>
                <ComparisonTwoPanel
                  data={C.data}
                  V={V}
                  editable={editable}
                  patch={(p) => void patch(p)}
                />
                <UtilityCheck
                  id={id}
                  sq={C.data.sq}
                  editable={editable}
                  version={s.version}
                  patch={patch}
                />
                {copied.length > 0 ? (
                  <Panel title="What that does to the allotment">
                    <p className="text-sm">
                      The comparison shows once every QC figure is entered or
                      confirmed. {plural(copied.length, "figure")} still{" "}
                      {copied.length === 1 ? "shows" : "show"} the agency
                      figure.
                    </p>
                  </Panel>
                ) : (
                  <>
                    <Panel
                      title="From gross income to net income"
                      actions={
                        <div className="flex gap-3 text-xs text-muted-foreground">
                          <span className="inline-flex items-center gap-1">
                            <span
                              aria-hidden="true"
                              className="inline-block h-3 w-3 border-2 border-foreground"
                            />
                            {TERMS.stateFigure}
                          </span>
                          <span className="inline-flex items-center gap-1 text-primary">
                            <span
                              aria-hidden="true"
                              className="inline-block h-3 w-3 bg-primary"
                            />
                            QC total
                          </span>
                          <span className="inline-flex items-center gap-1 text-info">
                            <span
                              aria-hidden="true"
                              className="inline-block h-3 w-3 bg-info"
                            />
                            QC deduction
                          </span>
                        </div>
                      }
                    >
                      <Waterfall V={V} />
                    </Panel>
                    <Panel title="What that does to the allotment">
                      {(
                        [
                          [TERMS.stateFigure, V.a],
                          [TERMS.qcFigure, V.b],
                        ] as [string, Calc][]
                      ).map(([n, r]) => {
                        const mx = Math.max(V.a.L[32], V.b.L[32], 1);
                        return (
                          <div
                            key={n}
                            className="mb-2 grid grid-cols-[96px_1fr_70px] items-center gap-3 text-sm"
                          >
                            <span>{n}</span>
                            <div className="h-2 rounded-sm bg-secondary">
                              <div
                                className={cn(
                                  "h-full rounded-sm",
                                  n === TERMS.qcFigure
                                    ? "bg-primary"
                                    : "bg-muted-foreground/50",
                                )}
                                style={{
                                  width: `${Math.round((100 * r.allot) / mx)}%`,
                                }}
                              />
                            </div>
                            <b className="mono text-right">
                              {r.elig ? money(r.allot) : "$0"}
                            </b>
                          </div>
                        );
                      })}
                      {!V.b.elig && (
                        <p className="text-sm text-bad">
                          QC finds the household ineligible: {V.b.reason}.
                        </p>
                      )}
                      {V.over && V.code !== 4 && (
                        <p className="mt-2 text-xs text-muted-foreground">
                          The difference is over the threshold. Complete the{" "}
                          <b>Comparison II</b> panel on this tab.
                        </p>
                      )}
                    </Panel>
                    <details className="rounded-md border bg-card">
                      <summary className="cursor-pointer px-4 py-3 text-sm font-semibold">
                        Computation sheet lines 1-34
                      </summary>
                      <div className="overflow-x-auto px-4 pb-4">
                        <Table aria-label="Computation sheet lines 1 to 34">
                          <TableHeader>
                            <TableRow>
                              <TableHead>Line</TableHead>
                              <TableHead>Description</TableHead>
                              <TableHead
                                className="text-right"
                                title="What the eligibility worker authorized"
                              >
                                {TERMS.stateFigure}
                              </TableHead>
                              <TableHead className="text-right">
                                {TERMS.qcFigure}
                              </TableHead>
                              <TableHead className="text-right">
                                Difference
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {C.lines.map(([n, l]) => {
                              const x = V.a.L[n],
                                y = V.b.L[n],
                                d = y - x;
                              return (
                                <TableRow key={n}>
                                  <TableCell className="mono">{n}</TableCell>
                                  <TableCell>{l}</TableCell>
                                  <TableCell className="mono text-right">
                                    {money(x)}
                                  </TableCell>
                                  <TableCell className="mono text-right">
                                    {money(y)}
                                  </TableCell>
                                  <TableCell className="mono text-right text-xs">
                                    {d ? (d > 0 ? "+" : "") + money(d) : ""}
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    </details>
                  </>
                )}
              </>
            )}
          </TabsContent>

          <TabsContent value="findings" className="space-y-3">
            <Panel
              title="Error findings (FNS-380-1 items 12-19)"
              hint={
                C.calculationBlocked
                  ? "No current computation is available until the wage evidence is re-verified."
                  : V?.over
                    ? `Computed: ${R.FIND[V.item8]} · ${money(V.amt)}. A single finding carries the full error amount.`
                    : "The computation shows no error above the threshold."
              }
              actions={
                editable ? (
                  <Button size="sm" onClick={() => setAddF(true)}>
                    Add a finding
                  </Button>
                ) : undefined
              }
            >
              <span />
            </Panel>
            {C.data.findings.map((f, i) => (
              <Panel
                key={i}
                title={`Finding ${i + 1}: element ${f.elem} ${R.ELNAME[f.elem] || ""}`}
                actions={
                  editable ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Remove finding ${i + 1}, element ${f.elem}? This cannot be undone.`,
                          )
                        )
                          void patch({
                            findings: C.data.findings.filter((_, j) => j !== i),
                          });
                      }}
                    >
                      Remove finding {i + 1}
                    </Button>
                  ) : undefined
                }
              >
                <div className="text-sm text-muted-foreground">
                  Nature {f.nature}: {R.NAT[f.nature]}
                  <br />
                  Cause {f.cause}: {R.CAUSE[f.cause]}
                  <br />
                  {R.FIND[f.finding]} · {money(f.amount)}
                  <br />
                  Discovery (item 17) {f.discovery}: {R.DISC[f.discovery]}
                  <br />
                  Verified (item 18) {f.verified}: {R.DISC[f.verified]}
                  <br />
                  Occurrence (item 19) {f.occurrence}: {R.OCC[f.occurrence]}
                  {f.exclusion && (
                    <>
                      <br />
                      Left out of the error:{" "}
                      {((x?: { label: string; citation: string }) =>
                        x
                          ? `${x.label} (${x.citation})`
                          : "a variance exclusion")(
                        R.EXCLUSIONS.find((x) => x.rule === f.exclusion!.rule),
                      )}
                    </>
                  )}
                  {f.note && (
                    <>
                      <br />
                      {f.note}
                    </>
                  )}
                </div>
              </Panel>
            ))}
            {!C.data.findings.length && (
              <Panel>
                <span className="text-sm text-muted-foreground">
                  No findings yet. Add one if the review found an error.
                </span>
              </Panel>
            )}
            {addF && (
              <FindingDialog
                C={C}
                onClose={() => setAddF(false)}
                onSave={(f) => {
                  setAddF(false);
                  void patch({ findings: [...C.data.findings, f] });
                }}
              />
            )}
            {s.type === "Active" && (
              <HouseholdSchedule
                key={JSON.stringify(C.data.schedule ?? null)}
                schedule={C.data.schedule}
                figures={{ sq: C.data.sq, copied }}
                item7={s.disposition}
                item8={V?.item8 ?? null}
                editable={editable}
                save={patchOk}
              />
            )}
          </TabsContent>

          <TabsContent value="docs" className="space-y-4">
            {tab === "docs" && (
              <CaseDocuments
                id={id}
                version={s.version}
                reloadCase={() => void reload()}
                calculationBlocked={C.calculationBlocked}
              />
            )}
          </TabsContent>
          <TabsContent value="record" className="space-y-4">
            {tab === "record" && <RecordPreview id={id} />}
          </TabsContent>

          <TabsContent value="narr" className="space-y-4">
            {(
              [
                ["narrE", "Case narrative"],
                ["narrF", "Worksheet narrative"],
              ] as const
            ).map(([k, t]) => (
              <Panel key={k} title={t}>
                <Textarea
                  aria-label={t}
                  key={C.data[k]}
                  defaultValue={C.data[k]}
                  readOnly={!editable}
                  className="min-h-40"
                  onBlur={(e) => {
                    const val = e.target.value;
                    if (editable && val !== C.data[k]) {
                      void patchOk({ [k]: val }).then((ok) => {
                        if (ok)
                          setSavedAt((x) => ({
                            ...x,
                            [k]: new Date().toISOString(),
                          }));
                      });
                    }
                  }}
                />
                <p
                  className="mt-1 text-xs text-muted-foreground"
                  aria-live="polite"
                >
                  {plural(wc(C.data[k]), "word")}
                  {editable && " · Saves when you leave the box."}
                  {savedAt[k] && ` Saved ${fmtDateTime(savedAt[k])}.`}
                </p>
              </Panel>
            ))}
          </TabsContent>
        </Tabs>
      </div>
    </>
  );
}
