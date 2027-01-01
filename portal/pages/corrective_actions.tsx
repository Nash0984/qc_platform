// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Corrective action plans: add a plan with what it will do, see its description, status, due date and history, and move it through draft, submitted, approved, in progress and closed, or withdraw it with a reason. Late plans are marked, and a chart counts the plans by status.
 * @module pages/corrective_actions
 * @see X-18
 * @remarks
 * Data handled: plan details and, for SNAP payment corrections, agency evidence references and payment amounts.
 * Access: Viewing needs ca:read; adding and moving need ca:write. The server enforces both, including that a plan's writer cannot approve it.
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, dollarsToCents, has, fmtD, fmtM, money, S } from "@/lib/api";
import { ChartFigure } from "@/components/app/charts/chart_frame";
import { BarChartGraphic } from "@/components/app/charts/bar_chart";
import { planChart } from "@/lib/director_start";
import { useApi } from "@/lib/hooks";
import {
  TextField,
  AreaField,
  ErrorSummary,
  Field,
  Form,
  PickField,
  Actions as FormActions,
  useCheck,
} from "@/components/app/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  Empty,
  Chip,
} from "@/components/app/bits";
import { cn } from "@/lib/utils";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { daysText, plural } from "@/lib/terms";
import { PLAN_STATUS } from "@/lib/status_labels";
import type {
  SnapPaymentEvidence,
  SnapPaymentReview,
} from "../../shared/snap_payment_evidence.js";

interface Plan {
  id: string;
  title: string;
  description?: string | null;
  office?: string | null;
  element?: string | null;
  owner?: string | null;
  due?: string | null;
  caseId?: string | null;
  reviewNo?: string | null;
  tracksSnapPayment: boolean;
  paymentReview: SnapPaymentReview | null;
  paymentEvidence: SnapPaymentEvidence | null;
  status: string;
  daysLeft: number | null;
  flag: "overdue" | "due_soon" | null;
  moves: string[];
}
const MOVE: Record<string, string> = {
  submitted: "Send for approval",
  approved: "Approve",
  draft: "Return to draft",
  in_progress: "Start work",
  closed: "Close",
  withdrawn: "Withdraw",
};
const NEEDS_NOTE = ["draft", "withdrawn"];
const RECOVERY_METHODS = [
  { value: "collection", label: "Agency collection" },
  { value: "offset", label: "Benefit offset" },
];

function paymentStatus(p: Plan) {
  const recovery = p.paymentReview?.kind === "overpayment";
  if (p.status === "closed" && p.paymentEvidence)
    return recovery
      ? "Agency recovery verified for sampled month"
      : "Payment correction confirmed";
  return recovery ? "SNAP overpayment recovery" : "SNAP payment correction";
}

const EMPTY_PLAN = {
  title: "",
  office: "",
  element: "",
  owner: "",
  due: "",
  review: "",
  description: "",
  trackSnapPayment: false,
};

type PlanFilter = "all" | "open" | "overdue" | "submitted" | "closed";

const planStatusTone = (status: string): "ok" | "warn" | "info" | "neutral" => {
  if (status === "closed") return "ok";
  if (status === "submitted" || status === "approved") return "info";
  if (status === "draft") return "warn";
  return "neutral";
};

/** Corrective action plans. */
export default function CorrectiveActions() {
  const { data, error, loading, reload } = useApi<Plan[]>(
    "/api/corrective-actions",
  );
  const [f, setF] = useState(EMPTY_PLAN);
  const [showNew, setShowNew] = useState(false);
  const [moving, setMoving] = useState<Plan | null>(null);
  const [seeing, setSeeing] = useState<Plan | null>(null);
  const [q, setQ] = useState("");
  const [planFilter, setPlanFilter] = useState<PlanFilter>("all");
  const chk = useCheck([
    [
      "title",
      f.title.trim().length >= 3,
      "Enter a title of at least 3 characters",
    ],
    [
      "review",
      !f.trackSnapPayment || !!f.review.trim(),
      "Enter the review number for this SNAP payment correction",
    ],
  ]);
  if (loading) return <Loading />;
  if (error) return <ErrorBox e={error} />;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setF({ ...f, [k]: e.target.value });
  // Element codes come from FNS Handbook 310; each is listed with its plain name so nobody has to know the number.
  const elOpts = (S.ref?.ELEMS ?? []).flatMap((g) =>
    g[1].map((e) => ({ value: String(e[0]), label: `${e[0]} ${e[1]}` })),
  );
  const elName = (code?: string | null) =>
    code ? `${code} ${S.ref?.ELNAME?.[code] ?? ""}`.trim() : "";
  const allPlans = data ?? [];
  const chart = planChart(allPlans, { plural, month: fmtM });
  const isOpenPlan = (p: Plan) =>
    p.status !== "closed" && p.status !== "withdrawn";
  const openCount = allPlans.filter(isOpenPlan).length;
  const late = allPlans.filter((p) => p.flag === "overdue").length;
  const dueSoonCount = allPlans.filter((p) => p.flag === "due_soon").length;
  const awaitingApproval = allPlans.filter(
    (p) => p.status === "submitted",
  ).length;
  const query = q.trim().toLowerCase();
  const searchedPlans = allPlans.filter(
    (p) =>
      !query ||
      `${p.title} ${p.office ?? ""} ${p.owner ?? ""} ${elName(p.element)} ${p.reviewNo ?? ""}`
        .toLowerCase()
        .includes(query),
  );
  const shownPlans = searchedPlans.filter((p) => {
    if (planFilter === "open") return isOpenPlan(p);
    if (planFilter === "overdue") return p.flag === "overdue";
    if (planFilter === "submitted") return p.status === "submitted";
    if (planFilter === "closed") return !isOpenPlan(p);
    return true;
  });
  const hasFilters = q.trim() !== "" || planFilter !== "all";
  const clearFilters = () => {
    setQ("");
    setPlanFilter("all");
  };
  return (
    <>
      <PageHead
        title="Corrective actions"
        sub="Plans that come from finalized results. They cannot change a finding."
        actions={
          has("ca:write") ? (
            <Button
              type="button"
              variant={showNew ? "outline" : "default"}
              onClick={() => setShowNew((v) => !v)}
            >
              {showNew ? "Close new plan" : "New plan"}
            </Button>
          ) : undefined
        }
      />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Open plans"
          value={openCount}
          note={`of ${allPlans.length} ${allPlans.length === 1 ? "plan" : "plans"}`}
        />
        <Stat
          label="Past the due date"
          value={late}
          tone={late > 0 ? "bad" : undefined}
        />
        <Stat
          label="Due soon"
          value={dueSoonCount}
          tone={dueSoonCount > 0 ? "warn" : undefined}
        />
        <Stat
          label="Awaiting approval"
          value={awaitingApproval}
          tone={awaitingApproval > 0 ? "info" : undefined}
        />
      </div>
      {late > 0 && (
        <p role="status" className="mb-4 border-2 border-bad p-3 font-bold">
          {late} {late === 1 ? "plan is" : "plans are"} past the due date.
        </p>
      )}
      {has("ca:write") && showNew && (
        <Panel title="New plan" className="mb-4">
          <Form
            check={chk}
            onSubmit={chk.submit(async () => {
              try {
                const b: Record<string, string | boolean> = {
                  title: f.title.trim(),
                };
                (
                  ["office", "element", "owner", "due", "description"] as const
                ).forEach((k) => f[k] && (b[k] = f[k].trim()));
                if (f.review.trim()) b.reviewNo = f.review.trim();
                if (f.trackSnapPayment) b.trackSnapPayment = true;
                await api("POST", "/api/corrective-actions", b);
                setF(EMPTY_PLAN);
                setShowNew(false);
                toast.success("Plan added as a draft");
                void reload();
              } catch (e) {
                toast.error((e as Error).message);
              }
            })}
          >
            <TextField
              id={chk.id("title")}
              className="max-w-xl"
              label="Title"
              value={f.title}
              onChange={set("title")}
              error={chk.err("title")}
            />
            <TextField
              className="max-w-md"
              label="Office"
              optional
              value={f.office}
              onChange={set("office")}
            />
            <PickField
              className="max-w-xl"
              label="Element"
              optional
              hint="The part of a case the plan fixes, such as wages or shelter costs (FNS Handbook 310 element)."
              value={f.element}
              onChange={(v) => setF({ ...f, element: v })}
              placeholder="Choose an element"
              options={elOpts}
            />
            <TextField
              id={chk.id("review")}
              className="max-w-48"
              label="Review number"
              optional={!f.trackSnapPayment}
              hint="The review this plan answers, from the case sheet. The plan links to that case."
              value={f.review}
              onChange={set("review")}
              error={chk.err("review")}
            />
            <div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="snap-payment-plan-check"
                  aria-describedby="snap-payment-plan-hint"
                  checked={f.trackSnapPayment}
                  onCheckedChange={(v) => setF({ ...f, trackSnapPayment: v })}
                />
                <Label
                  htmlFor="snap-payment-plan-check"
                  className="text-sm font-medium"
                >
                  Verify a SNAP payment correction or recovery
                </Label>
              </div>
              <p
                id="snap-payment-plan-hint"
                className="text-sm text-muted-foreground"
              >
                Use a complete, released active review. Authorized staff must
                check the agency record for a supplemental payment or a posted
                recovery before closing the plan.
              </p>
            </div>
            <TextField
              className="max-w-md"
              label="Owner"
              optional
              hint="You can add it later. A plan needs one before you submit it for approval."
              value={f.owner}
              onChange={set("owner")}
            />
            <TextField
              className="max-w-48"
              label="Due date"
              optional
              hint="You can add it later. A plan needs one before you submit it for approval."
              type="date"
              value={f.due}
              onChange={set("due")}
            />
            <AreaField
              className="max-w-xl"
              label="What the plan will do"
              optional
              hint="The actions, such as training on wage checks, and the finding or review the plan answers."
              rows={4}
              maxLength={2000}
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
            <FormActions>
              <Button type="submit">Add plan</Button>
            </FormActions>
          </Form>
        </Panel>
      )}
      {allPlans.length > 0 && (
        <div
          role="group"
          aria-label="Filter corrective action plans"
          className="workspace-panel mb-4 space-y-3 rounded-xl border border-border bg-card p-4"
        >
          <div className="flex flex-wrap items-end gap-3">
            <Field
              label="Search plans"
              hint="Title, office, owner, element, or review number"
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
            aria-label="Quick plan filter"
          >
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ["all", "All plans", searchedPlans.length],
                  ["open", "Open", searchedPlans.filter(isOpenPlan).length],
                  [
                    "overdue",
                    "Past due",
                    searchedPlans.filter((p) => p.flag === "overdue").length,
                  ],
                  [
                    "submitted",
                    "Awaiting approval",
                    searchedPlans.filter((p) => p.status === "submitted")
                      .length,
                  ],
                  [
                    "closed",
                    "Closed or withdrawn",
                    searchedPlans.filter((p) => !isOpenPlan(p)).length,
                  ],
                ] as const
              ).map(([key, label, count]) => {
                const active = planFilter === key;
                return (
                  <Button
                    variant="ghost"
                    key={key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlanFilter(key)}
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
              Showing {shownPlans.length} of {allPlans.length}{" "}
              {allPlans.length === 1 ? "plan" : "plans"}
            </p>
          </div>
        </div>
      )}
      <Panel title="Plans" className="overflow-x-auto [&>div]:p-0">
        {!allPlans.length ? (
          <Empty>
            {has("ca:write")
              ? "No plans yet. Add the first one with the form above."
              : "No plans yet. A person who can write plans adds them here."}
          </Empty>
        ) : shownPlans.length === 0 ? (
          <Empty>
            <div className="space-y-3">
              <p>No corrective action plans match these filters.</p>
              <Button type="button" variant="outline" onClick={clearFilters}>
                Clear all filters
              </Button>
            </div>
          </Empty>
        ) : (
          <Table aria-label="Corrective action plans">
            <TableHeader>
              <TableRow>
                {[
                  "Plan",
                  "Office",
                  "Element",
                  "Owner",
                  "Due",
                  "Status",
                  "Actions",
                ].map((h) => (
                  <TableHead key={h}>{h}</TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {shownPlans.map((p) => (
                <TableRow key={p.id} className="hover:bg-accent/30">
                  <TableCell>
                    <div className="font-medium">{p.title}</div>
                    {p.reviewNo && p.caseId && (
                      <div className="text-sm">
                        <a className="underline" href={`#/case/${p.caseId}`}>
                          Review {p.reviewNo}
                        </a>
                      </div>
                    )}
                    {p.description && (
                      <div className="whitespace-pre-line text-sm text-muted-foreground">
                        {p.description}
                      </div>
                    )}
                    {p.tracksSnapPayment && (
                      <div className="text-sm">{paymentStatus(p)}</div>
                    )}
                  </TableCell>
                  <TableCell>{p.office}</TableCell>
                  <TableCell>{elName(p.element)}</TableCell>
                  <TableCell>
                    {p.owner?.length ? p.owner : "No owner named"}
                  </TableCell>
                  <TableCell>
                    {p.due ? fmtD(p.due) : ""}{" "}
                    {p.flag === "overdue" && (
                      <Chip tone="bad">{daysText(p.daysLeft ?? 0)}</Chip>
                    )}
                    {p.flag === "due_soon" && (
                      <Chip tone="warn">{daysText(p.daysLeft ?? 0)}</Chip>
                    )}
                  </TableCell>
                  <TableCell>
                    <Chip tone={planStatusTone(p.status)}>
                      {PLAN_STATUS[p.status] ?? p.status}
                    </Chip>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {p.moves.map((m) => (
                        <Button
                          key={m}
                          size="sm"
                          variant="outline"
                          onClick={() => setMoving({ ...p, moves: [m] })}
                        >
                          {m === "closed" && p.tracksSnapPayment
                            ? p.paymentReview?.kind === "overpayment"
                              ? "Verify recovery"
                              : "Verify payment"
                            : MOVE[m]}
                          <span className="sr-only"> {p.title}</span>
                        </Button>
                      ))}
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSeeing(p)}
                      >
                        History<span className="sr-only"> of {p.title}</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
      {moving && (
        <MovePlan
          p={moving}
          onClose={(done) => {
            setMoving(null);
            if (done) void reload();
          }}
        />
      )}
      {seeing && <History p={seeing} onClose={() => setSeeing(null)} />}
      {chart.total > 0 && (
        <Panel title="Plans by status" className="mt-6">
          <ChartFigure
            title="Corrective action plans by status"
            summary={chart.summary}
            table={chart.table}
          >
            <BarChartGraphic
              rows={chart.bars}
              max={chart.max}
              label="Corrective action plans by status. The same values are in the table below."
            />
          </ChartFigure>
        </Panel>
      )}
    </>
  );
}

function MovePlan({
  p,
  onClose,
}: {
  p: Plan;
  onClose: (done: boolean) => void;
}) {
  const to = p.moves[0];
  const [note, setNote] = useState("");
  const [due, setDue] = useState(p.due ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const need = NEEDS_NOTE.includes(to);
  const askDue = to === "submitted";
  // A plan needs an owner before it goes for approval (X-2.7).
  const askOwner = askDue && !p.owner;
  const [owner, setOwner] = useState("");
  const verifyPayment = to === "closed" && p.tracksSnapPayment;
  const recovery = verifyPayment && p.paymentReview?.kind === "overpayment";
  const [original, setOriginal] = useState("");
  const [adjustment, setAdjustment] = useState("");
  const [reference, setReference] = useState("");
  const [method, setMethod] = useState("");
  const [caseNumber, setCaseNumber] = useState("");
  const [sampleMonth, setSampleMonth] = useState("");
  const [claimReference, setClaimReference] = useState("");
  const [posted, setPosted] = useState(false);
  const originalCents = dollarsToCents(original);
  const adjustmentCents = dollarsToCents(adjustment);
  const action = recovery
    ? "Confirm recovery and close"
    : verifyPayment
      ? "Confirm payment and close"
      : MOVE[to];
  const chk = useCheck([
    ["note", !need || note.trim().length >= 5, "Write at least 5 characters"],
    ["due", !askDue || due !== "", "Enter a due date"],
    ["owner", !askOwner || owner.trim() !== "", "Enter who owns the plan"],
    [
      "original",
      !verifyPayment || originalCents !== null,
      "Enter the original payment in dollars and cents",
    ],
    [
      "adjustment",
      !verifyPayment || (adjustmentCents !== null && adjustmentCents > 0),
      recovery
        ? "Enter a posted recovery greater than $0"
        : "Enter a supplemental payment greater than $0",
    ],
    [
      "reference",
      !verifyPayment || !!reference.trim(),
      recovery
        ? "Enter the posted recovery record reference"
        : "Enter the agency payment record reference",
    ],
    ["method", !recovery || !!method, "Choose how the agency recovered it"],
    [
      "caseNumber",
      !recovery || !!caseNumber.trim(),
      "Enter the case number on the agency record",
    ],
    [
      "sampleMonth",
      !recovery || !!sampleMonth,
      "Enter the benefit month the recovery applies to",
    ],
    [
      "claimReference",
      !recovery || !!claimReference.trim(),
      "Enter the agency claim reference",
    ],
    ["posted", !recovery || posted, "Confirm that the recovery was posted"],
  ]);
  const go = async () => {
    setBusy(true);
    try {
      await api("POST", `/api/corrective-actions/${p.id}/move`, {
        to,
        note: note.trim() || undefined,
        due: askDue ? due : undefined,
        owner: askOwner ? owner.trim() : undefined,
        paymentEvidence: verifyPayment
          ? recovery
            ? {
                method,
                postingStatus: posted ? "posted" : undefined,
                caseNumber: caseNumber.trim(),
                sampleMonth,
                claimReference: claimReference.trim(),
                originalIssuedCents: originalCents,
                recoveredCents: adjustmentCents,
                reference: reference.trim(),
              }
            : {
                originalIssuedCents: originalCents,
                supplementalIssuedCents: adjustmentCents,
                reference: reference.trim(),
              }
          : undefined,
      });
      toast.success(`${p.title}: ${PLAN_STATUS[to].toLowerCase()}`);
      onClose(true);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{action}</DialogTitle>
          <DialogDescription>
            {p.title}. This is recorded in the plan history.
          </DialogDescription>
        </DialogHeader>
        <ErrorSummary errors={chk.errors} />
        {err && (
          <p role="alert" className="border-2 border-bad p-2 font-bold">
            {err}
          </p>
        )}
        {askDue && (
          <TextField
            id={chk.id("due")}
            label="Due date"
            type="date"
            value={due}
            onChange={(e) => setDue(e.target.value)}
            error={chk.err("due")}
          />
        )}
        {askOwner && (
          <TextField
            id={chk.id("owner")}
            label="Owner"
            hint="The person who answers for this plan."
            value={owner}
            onChange={(e) => setOwner(e.target.value)}
            error={chk.err("owner")}
          />
        )}
        {verifyPayment && (
          <>
            {p.paymentReview ? (
              <PaymentBaseline review={p.paymentReview} />
            ) : (
              <p role="alert">
                The frozen payment review is unavailable. This plan cannot be
                confirmed.
              </p>
            )}
            <TextField
              id={chk.id("original")}
              label="Original payment ($)"
              hint="Enter what the agency actually issued for the sampled month."
              inputMode="decimal"
              value={original}
              onChange={(e) => setOriginal(e.target.value)}
              error={chk.err("original")}
            />
            <TextField
              id={chk.id("adjustment")}
              label={
                recovery ? "Amount recovered ($)" : "Supplemental payment ($)"
              }
              hint={
                recovery
                  ? "Enter only the posted amount applied to this sampled month."
                  : undefined
              }
              inputMode="decimal"
              value={adjustment}
              onChange={(e) => setAdjustment(e.target.value)}
              error={chk.err("adjustment")}
            />
            {recovery && (
              <>
                <PickField
                  id={chk.id("method")}
                  label="Recovery method"
                  value={method}
                  onChange={setMethod}
                  options={RECOVERY_METHODS}
                  placeholder="Choose a method"
                  error={chk.err("method")}
                />
                <TextField
                  id={chk.id("caseNumber")}
                  label="Case number on agency record"
                  maxLength={80}
                  value={caseNumber}
                  onChange={(e) => setCaseNumber(e.target.value)}
                  error={chk.err("caseNumber")}
                />
                <TextField
                  id={chk.id("sampleMonth")}
                  label="Benefit month the recovery applies to"
                  type="month"
                  value={sampleMonth}
                  onChange={(e) => setSampleMonth(e.target.value)}
                  error={chk.err("sampleMonth")}
                />
                <TextField
                  id={chk.id("claimReference")}
                  label="Agency claim reference"
                  maxLength={120}
                  value={claimReference}
                  onChange={(e) => setClaimReference(e.target.value)}
                  error={chk.err("claimReference")}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id={chk.id("posted")}
                      checked={posted}
                      onCheckedChange={setPosted}
                      aria-invalid={!!chk.err("posted")}
                      aria-describedby={
                        chk.err("posted")
                          ? `${chk.id("posted")}-error`
                          : undefined
                      }
                    />
                    <Label
                      htmlFor={chk.id("posted")}
                      className="text-sm font-medium"
                    >
                      I verified that the agency posted this recovery
                    </Label>
                  </div>
                  {chk.err("posted") && (
                    <p
                      id={`${chk.id("posted")}-error`}
                      className="text-sm text-bad"
                    >
                      {chk.err("posted")}
                    </p>
                  )}
                </div>
              </>
            )}
            <TextField
              id={chk.id("reference")}
              label={
                recovery
                  ? "Posted recovery record reference"
                  : "Agency payment record reference"
              }
              hint={
                recovery
                  ? "Use the agency posting reference, not personal information. This does not collect benefits or close the agency claim."
                  : "Use a reference you checked, not a household name, card number, or other personal information. This does not issue a payment."
              }
              maxLength={120}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              error={chk.err("reference")}
            />
          </>
        )}
        <AreaField
          label={need ? "Reason" : "Note"}
          optional={!need}
          id={chk.id("note")}
          error={chk.err("note")}
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <DialogFooter>
          <Button
            disabled={busy || (verifyPayment && !p.paymentReview)}
            onClick={chk.submit(go)}
          >
            {action}
          </Button>
          <Button variant="outline" onClick={() => onClose(false)}>
            Close without saving
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PaymentBaseline({
  review,
}: {
  review: NonNullable<Plan["paymentReview"]>;
}) {
  return (
    <div className="grid gap-1 text-sm">
      <div>
        Sample month {review.sampleMonth} · Frozen review round {review.round}
      </div>
      {review.kind === "overpayment" && (
        <div>Case number: {review.caseNumber}</div>
      )}
      <div>Original agency authorization: {money(review.authorizedCents)}</div>
      <div>Expected QC amount: {money(review.expectedCents)}</div>
      <div className="text-muted-foreground">{review.citation}</div>
    </div>
  );
}

function PaymentRecord({ evidence }: { evidence: SnapPaymentEvidence }) {
  const recovery = "method" in evidence;
  return (
    <div className="grid gap-1 text-sm">
      <b>
        {recovery
          ? "Agency recovery verified for sampled month"
          : "Payment correction confirmed"}
      </b>
      <div>Original payment: {money(evidence.originalIssuedCents)}</div>
      {recovery ? (
        <>
          <div>
            {evidence.method === "offset"
              ? "Posted benefit offset"
              : "Posted agency collection"}
            : {money(evidence.recoveredCents)}
          </div>
          <div className="break-all">
            Agency claim: {evidence.claimReference}
          </div>
        </>
      ) : (
        <>
          <div>
            Supplemental payment: {money(evidence.supplementalIssuedCents)}
          </div>
          <div>
            Confirmed total:{" "}
            {money(
              evidence.originalIssuedCents + evidence.supplementalIssuedCents,
            )}
          </div>
        </>
      )}
      <div className="break-all">
        {recovery ? "Posted recovery record" : "Agency payment record"}:{" "}
        {evidence.reference}
      </div>
    </div>
  );
}

function History({ p, onClose }: { p: Plan; onClose: () => void }) {
  const { data, error, loading } = useApi<
    {
      from: string | null;
      to: string;
      note: string | null;
      byName: string | null;
      at: string;
    }[]
  >(`/api/corrective-actions/${p.id}/history`, [p.id]);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>History</DialogTitle>
          <DialogDescription>{p.title}</DialogDescription>
        </DialogHeader>
        {p.paymentReview && <PaymentBaseline review={p.paymentReview} />}
        {p.status === "closed" && p.paymentEvidence && (
          <PaymentRecord evidence={p.paymentEvidence} />
        )}
        {loading ? (
          <Loading />
        ) : error ? (
          <ErrorBox e={error} />
        ) : (
          <ol className="grid gap-2">
            {(data ?? []).map((e, i) => (
              <li key={i} className="border-2 border-border p-2 text-sm">
                <b>{PLAN_STATUS[e.to] ?? e.to}</b>
                {e.from
                  ? ` (from ${(PLAN_STATUS[e.from] ?? e.from).toLowerCase()})`
                  : ""}
                , {e.byName ?? "someone"}, {fmtD(e.at)}
                {e.note ? `. ${e.note}` : ""}
              </li>
            ))}
          </ol>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
