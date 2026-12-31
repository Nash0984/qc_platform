// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Recheck flagged cases: human review of flagged sampled cases and a blind comparison group, run reports, governed model settings and evidence, fairness reporting, model monitoring, and agency-authorized pilot-impact evaluation.
 * @module pages/second_look_list
 * @see docs/SECOND_LOOK_DESIGN.md (slice 8); HG-10
 * @remarks
 * Data handled: Case numbers and decisions on the work list; counts, rates, list names, user ids and reasons elsewhere. Impact-upload files use opaque keys, QC labels, assignments, and operational measures for one request; the server stores digests and aggregates, not case rows.
 * Access: Open the page with second_look:work, second_look:read, second_look:run or second_look:configure. Deciding a case needs second_look:work; starting a run needs second_look:run; proposing a change or preparing evidence needs second_look:configure; approving a change needs the QC director (qc_director) with step-up. The server checks the same permissions.
 */
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ApiError, api, has, fmtD, fmtM, S, roleName } from "@/lib/api";
import { useApi, useStepUp, useUrlTab } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  AreaField,
  CheckRow,
  FileField,
  Form,
  PickField,
  useCheck,
} from "@/components/app/form";
import {
  Banner,
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
} from "@/components/app/bits";
import { listLabel } from "@/pages/second_look_case_panel";
import { MonthField } from "@/components/app/month_field";
import {
  ElementTrainingResults,
  type CandidateReview,
} from "@/components/app/element_training_results";
import type { ElementTrainingResult } from "@/lib/predictive_contracts";
import { ModelMonitoring } from "@/components/app/model_monitoring";
import { PilotImpact } from "@/components/app/pilot_impact";
import { NESTED_DESTINATIONS } from "@/lib/nested_destinations";

interface Interval {
  estimate: number | null;
  low: number | null;
  high: number | null;
  n: number;
}
interface Back {
  nCases: number;
  nScored: number;
  nUnavailable: number;
  nFlagged: number;
  flagRate: Interval;
  baseRate: Interval;
  precision: Interval;
  falseFlagRate?: Interval;
  specificity?: Interval;
  confusion?: {
    truePositive: number;
    falsePositive: number;
    falseNegative: number;
    trueNegative: number;
  };
  recall: Interval;
  lift: number | null;
  liftLow: number | null;
  dollarRecall: number | null;
  errorDirections?: Record<
    "over" | "under" | "ineligible" | "unknown",
    {
      errors: number;
      flaggedErrors: number;
      recall: Interval;
      errorDollars: number;
      flaggedErrorDollars: number;
      dollarRecall: number | null;
    }
  >;
}
interface Fair {
  groupName: string;
  comparable: boolean;
  findings: string[];
  rows: {
    group: string;
    n: number;
    status: string;
    nFlagged: number;
    flagRate: Interval;
    falseFlagRate: Interval;
    recall: Interval;
    burdenShare: number | null;
  }[];
}
interface Evidence {
  id: string;
  listFile: string;
  roles: string;
  nCases: number;
  groupName: string;
  backtest: Back;
  holdout: Back | null;
  fairness: Fair | null;
  preparedBy: string;
  preparedByName: string | null;
  preparedAt: string;
}
interface Gate {
  id: string;
  pass: boolean;
  detail: string;
}
interface Change {
  id: string;
  version: number | null;
  baseVersion: number;
  enabled: boolean;
  listFile: string;
  roles: string;
  reason: string;
  evidenceId: string | null;
  emergency: boolean;
  status: string;
  proposedBy: string;
  proposedByName: string | null;
  proposedAt: string;
  decisionNote: string | null;
  elementCode: string | null;
}
interface SettingsView {
  current: {
    version: number;
    enabled: boolean;
    listFile: string;
    rolesText: string;
  } | null;
  changes: Change[];
  elements: Record<string, NonNullable<SettingsView["current"]>>;
}
interface TrainingMetrics {
  nCases: number;
  nScored: number;
  nUnavailable: number;
  nUnavailableErrors: number;
  nFlagged: number;
  flagRate: Interval;
  baseRate: Interval;
  precision: Interval;
  falseFlagRate: Interval;
  specificity: Interval;
  confusion: {
    truePositive: number;
    falsePositive: number;
    falseNegative: number;
    trueNegative: number;
  };
  recall: Interval;
  lift: number | null;
  liftLow: number | null;
  dollarRecall: number | null;
  dollarsPerFlag: number | null;
  errorDirections: NonNullable<Back["errorDirections"]>;
}
interface CapacityAnalysis {
  method: string;
  population: string;
  denominator: number;
  months: string[];
  unavailable: number;
  baseline: { method: string; errorShare: Interval };
  uncertainty: string;
  sweeps: {
    share: number;
    capacity: number;
    flagged: number;
    errorsFound: number;
    falseFlags: number;
    precision: Interval;
    randomExpectedErrors: number | null;
    missedErrors: number;
    exclusion: {
      cases: number;
      errors: number;
      errorShare: Interval;
      note: string;
    };
  }[];
  calibration: { note: string };
  impact: { note: string };
}
interface TrainingRun {
  id: string;
  status: "candidate" | "no_result" | "evidence_failed";
  createdAt: string;
  candidateFile: string | null;
  candidateSha256: string | null;
  inputSha256: string | null;
  trainingCodeSha256: string | null;
  scoringCodeSha256: string | null;
  evidenceId: string | null;
  evidencePassed: boolean | null;
  training: { year: string[]; nCases: number; nErrors: number };
  validation: { year: string | null; nCases: number; nErrors: number };
  evaluation: {
    year: string | null;
    nCases: number;
    nErrors: number;
    candidate: TrainingMetrics | null;
    approvedBaseline: {
      listFile: string;
      version: number;
      metrics: TrainingMetrics;
    } | null;
    fairness: Fair | null;
    capacity?: CapacityAnalysis | null;
  };
  skipped: Record<string, number>;
  noResultReason: string | null;
  evidenceFailure: string | null;
  elements: ElementTrainingResult[];
  modelCard?: {
    referencePool?: PublicReferenceSource;
    confidenceBound?: { method: string; z: number };
    targetDefinition?: { id: string; definition: string };
  };
}
interface PublicReferenceSource {
  id: string;
  file: string;
  sha256: string;
  datasetSha256: string;
  protocolSha256: string;
  nTemplates: number;
  features: string[];
  scope: string;
  targetLimitations: string;
  use: string;
}
interface Run {
  id: string;
  sampleMonth: string;
  listFile: string;
  budget: string;
  nCases: number;
  nFlagged: number;
  nNotFlagged: number;
  nUnavailable: number;
  nComparison: number;
  runBy: string;
  createdAt: string;
}
interface Item {
  position: number;
  predictionId: string;
  caseId: string;
  caseNumber: string;
  disposition: string | null;
  decidedAt: string | null;
  assignedTo: string | null;
  assignedToName?: string | null;
  arm?: string;
  firedRanks?: number[];
}
interface Arm {
  onList: number;
  decided: number;
  notReviewed: number;
  reviewed: number;
  corrected: number;
}
interface Report {
  sampleMonth: string;
  nCases: number;
  nFlagged: number;
  nNotFlagged: number;
  nUnavailable: number;
  nComparison: number;
  flagged: Arm;
  comparison: Arm;
}

const pct = (x: number | null | undefined, d = 1) =>
  x === null || x === undefined ? "No data" : `${(x * 100).toFixed(d)}%`;
const ci = (i: Interval) =>
  i.estimate === null
    ? "No data"
    : `${pct(i.estimate)} (95% sample interval: ${pct(i.low)}–${pct(i.high)})`;
const WORDS: Record<string, string> = {
  proposed: "Waiting for director approval",
  active: "In force",
  superseded: "No longer in force",
  rejected: "Rejected",
  withdrawn: "Withdrawn",
};
const TONE: Record<string, "ok" | "warn" | "bad" | "neutral"> = {
  proposed: "warn",
  active: "ok",
  superseded: "neutral",
  rejected: "bad",
  withdrawn: "neutral",
};
const DISP: Record<string, string> = {
  reviewed_no_issue: "Checked, no change needed",
  reviewed_corrected: "Checked and fixed",
  not_reviewed: "Not checked",
};
const err = (e: unknown) => toast.error((e as ApiError).message);
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
/** The two choices for which rules a list uses, with what each one means. */
const ROLES: { value: string; label: string; desc: string }[] = [
  {
    value: "core",
    label: "Core rules",
    desc: "Only the main rules. They pick the cases to look at.",
  },
  {
    value: "core,buffer",
    label: "Core and buffer rules",
    desc: "Adds the backup (buffer) rules, which can stand in for a core rule.",
  },
];
const roleWords = (r: string) =>
  r === "core" ? "core rules" : "core and buffer rules";
/** Plain names for the checks a rule list must pass before it can be turned on. */
const GATE: Record<string, string> = {
  sample: "Enough cases",
  accuracy: "Finds more errors than chance",
  availability: "Most cases could be scored",
  holdout: "Tested on a year it was not built on",
  health: "The live list is working",
  separation: "A different person approves",
};
/** The hint under every reason box: the rule and a running count, so the person sees how far they are. */
const reasonHint = (s: string) =>
  `At least 10 characters. This goes in the audit trail. ${s.trim().length} typed.`;
/** A sample of the past-cases file, so the director can see the format. Every value is made up. */
const SAMPLE_CASES = JSON.stringify(
  [
    {
      key: "case-001",
      month: "2025-03",
      error: true,
      errorDollars: 42,
      features: { HH_size_n: { ok: true, value: 3 } },
      groups: { household: "With children" },
    },
    {
      key: "case-002",
      month: "2025-03",
      error: false,
      errorDollars: 0,
      features: { HH_size_n: { ok: false, needs: ["household size"] } },
      groups: { household: "No children" },
    },
  ],
  null,
  2,
);
const sampleHref = `data:application/json;charset=utf-8,${encodeURIComponent(SAMPLE_CASES)}`;

/** Advisory guidance for reviewers, shown wherever people act on the list. */
function ReviewerGuidance() {
  return (
    <Banner tone="info">
      <b>Reviewer guidance.</b> Consult the evidence for the list used when
      considering a flag. A flag is a prompt for extra review, not a finding
      about a household. It does not change which cases are sampled or what a
      household receives. Some cases join a blinded comparison by chance so the
      QC team can check whether the list finds more problems. You will not learn
      which cases are in it until you record your decision.
    </Banner>
  );
}

function Backtest({ b, label }: { b: Back; label: string }) {
  return (
    <div className="mt-2">
      <div className="text-sm font-semibold">{label}</div>
      <dl className="mt-1 grid min-w-0 gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
        <div className="flex justify-between gap-3">
          <dt>Cases scored</dt>
          <dd>
            {b.nScored} of {b.nCases} ({b.nUnavailable} could not be scored)
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Flagged</dt>
          <dd>{b.nFlagged}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>How often a scored case had an error</dt>
          <dd>{ci(b.baseRate)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>How often a flagged case had an error</dt>
          <dd>{ci(b.precision)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Share of all errors that were flagged</dt>
          <dd>{ci(b.recall)}</dd>
        </div>
        {b.falseFlagRate && (
          <div className="flex justify-between gap-3">
            <dt>False flags among non-error cases</dt>
            <dd>
              {b.confusion?.falsePositive ?? "Not recorded"} ·{" "}
              {ci(b.falseFlagRate)}
            </dd>
          </div>
        )}
        {b.specificity && (
          <div className="flex justify-between gap-3">
            <dt>Non-error cases not flagged</dt>
            <dd>{ci(b.specificity)}</dd>
          </div>
        )}
        <div className="flex justify-between gap-3">
          <dt>How much more often flagged cases had errors</dt>
          <dd>
            {b.lift === null
              ? "No data"
              : `${b.lift.toFixed(1)} times as often as all scored cases${b.liftLow === null ? "" : ` (probably at least ${b.liftLow.toFixed(1)} times)`}`}
          </dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>Share of error dollars caught</dt>
          <dd>{pct(b.dollarRecall)}</dd>
        </div>
        {b.errorDirections && (
          <div className="sm:col-span-2">
            <dt className="font-semibold">Error direction and dollars</dt>
            <dd className="mt-1">
              <Table
                aria-label="Error direction and dollars"
                className="whitespace-nowrap text-left text-xs"
              >
                <TableHeader>
                  <TableRow>
                    <TableHead className="py-1 pr-3">Direction</TableHead>
                    <TableHead className="pr-3">Errors flagged</TableHead>
                    <TableHead className="pr-3">Error dollars</TableHead>
                    <TableHead>Share of dollars caught</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Object.entries(b.errorDirections).map(([direction, row]) => (
                    <TableRow key={direction} className="border-t">
                      <TableCell className="py-1 pr-3 capitalize">
                        {direction}
                      </TableCell>
                      <TableCell className="pr-3">
                        {row.flaggedErrors} / {row.errors}
                      </TableCell>
                      <TableCell className="pr-3">
                        ${row.flaggedErrorDollars.toLocaleString()} / $
                        {row.errorDollars.toLocaleString()}
                      </TableCell>
                      <TableCell>{pct(row.dollarRecall)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

function EvidenceCard({ e }: { e: Evidence }) {
  return (
    <li className="min-w-0 py-3 text-sm wrap-anywhere">
      <div className="font-semibold wrap-anywhere">
        {listLabel(e.listFile)}{" "}
        <span className="font-normal text-muted-foreground">
          · {roleWords(e.roles)}
        </span>
      </div>
      <div className="text-xs text-muted-foreground">
        {e.nCases} past cases · prepared {fmtD(e.preparedAt)} by{" "}
        {e.preparedByName ?? e.preparedBy}
      </div>
      <details className="mt-1">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">
          Back-test and fairness
        </summary>
        <Backtest b={e.backtest} label="All cases" />
        {e.holdout ? (
          <Backtest b={e.holdout} label="Latest year, held out" />
        ) : (
          <p className="mt-2 text-warn">
            No year was held back for testing: the data covers one year or less.
          </p>
        )}
        {e.fairness && <FairnessSummary fair={e.fairness} />}
      </details>
    </li>
  );
}

function FairnessSummary({ fair }: { fair: Fair }) {
  return (
    <div className="mt-3">
      <div className="font-semibold">Groups by {fair.groupName}</div>
      {!fair.comparable && (
        <p className="text-warn">
          Fewer than two groups had enough cases to compare.
        </p>
      )}
      <div className="mt-1">
        <Table
          aria-label={`Groups by ${fair.groupName}: error-free cases flagged, errors found, flags and share of flags`}
          className="whitespace-nowrap text-left text-xs"
        >
          <TableHeader>
            <TableRow>
              <TableHead className="py-1 pr-3">Group</TableHead>
              <TableHead className="pr-3">Cases</TableHead>
              <TableHead className="pr-3">Flagged with no error</TableHead>
              <TableHead className="pr-3">Errors found</TableHead>
              <TableHead className="pr-3">Flagged</TableHead>
              <TableHead>Share of flags</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {fair.rows.map((r) => (
              <TableRow key={r.group} className="border-t">
                <TableCell className="py-1 pr-3">
                  {r.group}
                  {r.status === "insufficient_data"
                    ? " (too few to compare)"
                    : ""}
                </TableCell>
                <TableCell className="pr-3">{r.n}</TableCell>
                <TableCell className="pr-3">{ci(r.falseFlagRate)}</TableCell>
                <TableCell className="pr-3">{ci(r.recall)}</TableCell>
                <TableCell className="pr-3">
                  {r.nFlagged} ({pct(r.flagRate.estimate)})
                </TableCell>
                <TableCell>{pct(r.burdenShare)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {fair.findings.map((f) => (
        <p key={f} className="mt-1 text-xs">
          {f}
        </p>
      ))}
    </div>
  );
}

function ReviewCapacityAnalysis({ analysis }: { analysis: CapacityAnalysis }) {
  return (
    <details className="mt-3 rounded border p-3">
      <summary className="min-h-11 cursor-pointer py-2 font-semibold">
        Review-capacity analysis
      </summary>
      <p className="mt-2 text-sm">
        Aggregate analysis of a modeled review workload. It does not change QC
        sampling, required review, or benefit decisions.
      </p>
      <dl className="mt-3 grid min-w-0 gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-semibold">Method</dt>
          <dd className="break-words">{analysis.method}</dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">Population</dt>
          <dd className="break-words">{analysis.population}</dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">Source months</dt>
          <dd className="break-words">
            {analysis.months.length
              ? analysis.months.join(", ")
              : "Not recorded"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">Denominator</dt>
          <dd>{analysis.denominator} records</dd>
        </div>
        <div className="min-w-0">
          <dt className="font-semibold">Unavailable</dt>
          <dd>
            {analysis.unavailable} of {analysis.denominator} records
          </dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-semibold">Random-review baseline</dt>
          <dd className="break-words">
            {analysis.baseline.method}; error share{" "}
            {ci(analysis.baseline.errorShare)}
          </dd>
        </div>
        <div className="min-w-0 sm:col-span-2">
          <dt className="font-semibold">Uncertainty</dt>
          <dd className="break-words">{analysis.uncertainty}</dd>
        </div>
      </dl>
      <Table
        className="mt-3 min-w-[68rem] text-xs"
        aria-label="Review-capacity shares and aggregate counts"
      >
        <TableCaption className="sr-only">
          Aggregate workload counts and intervals at each review-capacity share
        </TableCaption>
        <TableHeader>
          <TableRow>
            <TableHead scope="col" className="py-2 pr-3">
              Capacity share
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Available slots
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Flagged
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Unused slots
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Errors found; precision interval
            </TableHead>
            <TableHead scope="col" className="pr-3">
              False flags
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Missed errors
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Random expected errors
            </TableHead>
            <TableHead scope="col" className="pr-3">
              Excluded cases
            </TableHead>
            <TableHead scope="col">Excluded errors; interval</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {analysis.sweeps.map((sweep) => (
            <TableRow key={sweep.share}>
              <TableCell className="py-2 pr-3">{pct(sweep.share)}</TableCell>
              <TableCell className="pr-3">{sweep.capacity}</TableCell>
              <TableCell className="pr-3">{sweep.flagged}</TableCell>
              <TableCell className="pr-3">
                {sweep.capacity - sweep.flagged}
              </TableCell>
              <TableCell className="pr-3">
                {sweep.errorsFound}; {ci(sweep.precision)}
              </TableCell>
              <TableCell className="pr-3">{sweep.falseFlags}</TableCell>
              <TableCell className="pr-3">{sweep.missedErrors}</TableCell>
              <TableCell className="pr-3">
                {sweep.randomExpectedErrors === null
                  ? "No data"
                  : sweep.randomExpectedErrors.toLocaleString("en-US", {
                      maximumFractionDigits: 1,
                    })}
              </TableCell>
              <TableCell className="pr-3">{sweep.exclusion.cases}</TableCell>
              <TableCell>
                {sweep.exclusion.errors}; {ci(sweep.exclusion.errorShare)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="mt-3 text-sm">
        <b>Excluded-workload note:</b>{" "}
        {analysis.sweeps[0]?.exclusion.note ??
          "No capacity shares were recorded."}
      </p>
      <div className="mt-3 space-y-2 text-sm">
        <p className="break-words">
          <b>Calibration:</b> {analysis.calibration.note}
        </p>
        <p className="break-words">
          <b>Impact:</b> {analysis.impact.note}
        </p>
      </div>
    </details>
  );
}

function WorkTab() {
  const runs = useApi<Run[]>("/api/second-look/runs");
  const [runId, setRunId] = useState("");
  const [month, setMonth] = useState("");
  const [reason, setReason] = useState<Record<string, string>>({});
  const [pick, setPick] = useState<Record<string, string>>({});
  const canAssign = has("second_look:work") && has("case:assign");
  const canReadSettings =
    has("second_look:run") &&
    (has("second_look:read") || has("second_look:configure"));
  const settings = useApi<SettingsView>(
    canReadSettings ? "/api/second-look/settings" : null,
  );
  const listOff = Boolean(settings.data && !settings.data.current?.enabled);
  const reviewers = useApi<{ id: string; name: string }[]>(
    canAssign ? "/api/second-look/reviewers" : null,
  );
  const id = runId || (runs.data?.[0]?.id ?? "");
  const work = useApi<Item[]>(id ? `/api/second-look/runs/${id}/work` : null, [
    id,
  ]);
  const report = useApi<Report>(
    id && has("second_look:read") ? `/api/second-look/runs/${id}/report` : null,
    [id],
  );
  const rchk = useCheck([
    [
      "month",
      MONTH.test(month.trim()),
      "Choose the sample month and enter its 4-digit year",
    ],
  ]);
  if (runs.loading) return <Loading />;
  if (runs.error) return <ErrorBox e={runs.error} />;
  const start = rchk.submit(async () => {
    try {
      await api("POST", "/api/second-look/runs", { sampleMonth: month.trim() });
      toast.success("Run finished");
      setRunId("");
      void runs.reload();
    } catch (e) {
      err(e);
    }
  });
  const decide = async (it: Item, disposition: string) => {
    const why = (reason[it.predictionId] ?? "").trim();
    if (disposition === "not_reviewed" && why.length < 10) {
      toast.error("Say why the case was not reviewed (at least 10 characters)");
      return;
    }
    try {
      await api(
        "POST",
        `/api/second-look/runs/${id}/work/${it.predictionId}/decision`,
        { disposition, reason: why },
      );
      toast.success("Decision recorded");
      void work.reload();
      void report.reload();
    } catch (e) {
      err(e);
    }
  };
  const assign = async (it: Item) => {
    const to = pick[it.predictionId];
    if (!to) {
      toast.error("Choose a reviewer first");
      return;
    }
    try {
      await api(
        "POST",
        `/api/second-look/runs/${id}/work/${it.predictionId}/assign`,
        { assigneeId: to },
      );
      toast.success("Case assigned");
      void work.reload();
    } catch (e) {
      err(e);
    }
  };
  const nameOf = (uid: string | null) =>
    uid
      ? (reviewers.data?.find((r) => r.id === uid)?.name ?? "a reviewer")
      : null;
  const run = runs.data?.find((r) => r.id === id);
  const arm = (a: Arm | undefined) =>
    a ? `${a.corrected} of ${a.reviewed} reviewed cases corrected` : "";
  return (
    <>
      <ReviewerGuidance />
      {has("second_look:run") && (
        <Panel
          title="Start a run"
          hint="Scores every sampled case in the month under the approved settings. It does nothing while the list is off."
          className="mb-4"
        >
          <Form onSubmit={start} check={rchk}>
            <MonthField
              id={rchk.id("month")}
              error={rchk.err("month")}
              legend="Sample month"
              hint="For example, September 2026."
              value={month}
              onChange={setMonth}
            />
            <Actions>
              <Button type="submit" disabled={listOff}>
                Start the run
              </Button>
              {listOff && (
                <span className="text-sm text-muted-foreground">
                  The list is off. Turn it on in Settings first.
                </span>
              )}
            </Actions>
          </Form>
        </Panel>
      )}
      {!runs.data?.length ? (
        <Panel>
          <Empty>
            No run yet. When the list is switched on and a run is made, the
            cases to look at again appear here.
          </Empty>
        </Panel>
      ) : (
        <>
          <PickField
            label="Run"
            value={id}
            onChange={setRunId}
            className="mb-4 max-w-md"
            options={runs.data.map((r) => ({
              value: r.id,
              label: `${fmtM(r.sampleMonth)} · run ${fmtD(r.createdAt)}`,
            }))}
          />
          {run && (
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Cases in the month" value={run.nCases} />
              <Stat label="Flagged" value={run.nFlagged} />
              <Stat label="Could not be scored" value={run.nUnavailable} />
              <Stat label="Chance comparison" value={run.nComparison} />
            </div>
          )}
          {report.data && (
            <Panel
              title="How the run is going"
              hint="Share of reviewed cases that needed a correction. If flagged cases are not corrected more often than the comparison, the list is not helping."
              className="mb-4"
            >
              <ul className="space-y-1 text-sm">
                <li>
                  <b>Flagged:</b> {report.data.flagged.decided} of{" "}
                  {report.data.flagged.onList} decided;{" "}
                  {arm(report.data.flagged)}
                </li>
                <li>
                  <b>Comparison:</b> {report.data.comparison.decided} of{" "}
                  {report.data.comparison.onList} decided;{" "}
                  {arm(report.data.comparison)}
                </li>
              </ul>
            </Panel>
          )}
          <Panel
            title="Cases to look at again"
            hint="In random order. Position means nothing about risk."
          >
            {work.loading ? (
              <Loading />
            ) : work.error ? (
              <ErrorBox e={work.error} />
            ) : !work.data?.length ? (
              <Empty>No cases on this list for you.</Empty>
            ) : (
              <ul className="divide-y text-sm">
                {work.data.map((it) => (
                  <li key={it.predictionId} className="py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        className="font-semibold underline"
                        href={`#/case/${it.caseId}`}
                      >
                        {it.caseNumber}
                      </a>
                      {it.disposition ? (
                        <Chip
                          tone={
                            it.disposition === "reviewed_corrected"
                              ? "warn"
                              : "neutral"
                          }
                        >
                          {DISP[it.disposition]}
                        </Chip>
                      ) : (
                        <Chip tone="info">Waiting for your decision</Chip>
                      )}
                      {it.arm && (
                        <span className="text-xs text-muted-foreground">
                          {it.arm === "flagged"
                            ? "Flagged"
                            : "Chance comparison"}
                          {it.firedRanks?.length
                            ? ` · rules ${it.firedRanks.join(", ")}`
                            : ""}
                        </span>
                      )}
                    </div>
                    {canAssign && !it.disposition && (
                      <div className="mt-2 flex flex-wrap items-end gap-2">
                        <PickField
                          label={
                            it.assignedTo
                              ? `Assigned to ${nameOf(it.assignedTo)}. Reassign to`
                              : "Assign to"
                          }
                          value={pick[it.predictionId] ?? ""}
                          onChange={(v) =>
                            setPick({ ...pick, [it.predictionId]: v })
                          }
                          className="min-w-0 max-w-xs flex-1"
                          options={(reviewers.data ?? []).map((r) => ({
                            value: r.id,
                            label: r.name,
                          }))}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          className="mb-3 min-h-11"
                          onClick={() => void assign(it)}
                        >
                          Assign
                        </Button>
                      </div>
                    )}
                    {has("second_look:work") && !it.disposition && (
                      <div className="mt-2">
                        <AreaField
                          label="Why was it not reviewed?"
                          optional
                          hint="Only if you choose Not reviewed. At least 10 characters."
                          rows={2}
                          className="max-w-xl"
                          value={reason[it.predictionId] ?? ""}
                          onChange={(e) =>
                            setReason({
                              ...reason,
                              [it.predictionId]: e.target.value,
                            })
                          }
                        />
                        <div className="mt-2 flex flex-wrap gap-2">
                          <Button
                            size="sm"
                            onClick={() => void decide(it, "reviewed_no_issue")}
                          >
                            Reviewed, no issue
                          </Button>
                          <Button
                            size="sm"
                            onClick={() =>
                              void decide(it, "reviewed_corrected")
                            }
                          >
                            Reviewed and corrected
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void decide(it, "not_reviewed")}
                          >
                            Not reviewed
                          </Button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </>
      )}
    </>
  );
}

/** Which rules a list uses, as USWDS radio tiles with one line on what each choice means. */
function RolePick({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <fieldset className="usa-fieldset">
      <legend className="usa-legend margin-top-0">Rules used</legend>
      {ROLES.map((r) => (
        <div key={r.value} className="usa-radio">
          <input
            className="usa-radio__input usa-radio__input--tile"
            type="radio"
            id={`roles-${r.value}`}
            name="second-look-roles"
            value={r.value}
            checked={value === r.value}
            onChange={() => onChange(r.value)}
          />
          <label className="usa-radio__label" htmlFor={`roles-${r.value}`}>
            {r.label}
            <span className="usa-radio__label-description">{r.desc}</span>
          </label>
        </div>
      ))}
    </fieldset>
  );
}

function SettingsTab({
  trainingPreset,
}: {
  trainingPreset: CandidateReview | null;
}) {
  const view = useApi<SettingsView>("/api/second-look/settings");
  const lists = useApi<{
    lists: string[];
    elementScopes: Record<string, string | null>;
  }>("/api/second-look/lists");
  const ev = useApi<Evidence[]>("/api/second-look/evidence");
  const stepUp = useStepUp();
  const [listFile, setListFile] = useState("");
  const [elementCode, setElementCode] = useState("");
  const [roles, setRoles] = useState("core");
  const [enabled, setEnabled] = useState("on");
  const [evidenceId, setEvidenceId] = useState("");
  const [reason, setReason] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [offReason, setOffReason] = useState("");
  const [groupName, setGroupName] = useState("");
  const [attest, setAttest] = useState(false);
  const [gates, setGates] = useState<Gate[] | null>(null);
  const [warns, setWarns] = useState<string[]>([]);
  const [warnSummary, setWarnSummary] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // The chosen file is read once when it is picked, so the group choices can come from it.
  const [cases, setCases] = useState<unknown[] | null>(null);
  const [fileErr, setFileErr] = useState("");
  const [groups, setGroups] = useState<string[]>([]);
  const presetId = trainingPreset?.id ?? null;
  const [appliedPresetId, setAppliedPresetId] = useState<string | null>(null);
  if (appliedPresetId !== presetId) {
    setAppliedPresetId(presetId);
    if (trainingPreset) {
      setListFile(trainingPreset.candidateFile);
      setEvidenceId(trainingPreset.evidenceId);
      setElementCode(trainingPreset.elementCode ?? "");
      setRoles(trainingPreset.elementCode ? "core,buffer" : "core");
      setEnabled("on");
      setReason(
        `Review trained candidate ${trainingPreset.id} with its held-out evidence.`,
      );
    }
  }
  const echk = useCheck([
    ["list", !!listFile, "Choose a rule list"],
    ["file", !!cases, fileErr || "Choose the file of past cases"],
    ["group", !groups.length || !!groupName, "Choose the group to compare"],
    ["attest", attest, "Confirm every case came from the random QC sample"],
  ]);
  const chk = useCheck([
    ["list", !!listFile, "Choose a rule list in step 1"],
    [
      "reason",
      reason.trim().length >= 10,
      "Write at least 10 characters on why you are making this change",
    ],
    [
      "evidence",
      enabled === "off" || !!evidenceId,
      "Choose the evidence this rests on",
    ],
  ]);
  const ochk = useCheck([
    [
      "why",
      offReason.trim().length >= 10,
      "Write at least 10 characters on why the list is being turned off",
    ],
  ]);
  const mine = S.me?.user?.id;
  const fits = useMemo(
    () =>
      (ev.data ?? []).filter(
        (e) => e.listFile === listFile && e.roles === roles,
      ),
    [ev.data, listFile, roles],
  );
  if (view.loading || ev.loading || lists.loading) return <Loading />;
  if (view.error) return <ErrorBox e={view.error} />;
  if (!view.data) return null;
  const cur = elementCode ? view.data.elements[elementCode] : view.data.current;
  const listOpts = (lists.data?.lists ?? [])
    .filter((file) => (lists.data?.elementScopes[file] ?? "") === elementCode)
    .map((l) => ({
      value: l,
      label: listLabel(l),
    }));

  const pickFile = async (f: File | null) => {
    setCases(null);
    setGroups([]);
    setGroupName("");
    setFileErr("");
    if (!f) return;
    try {
      const data: unknown = JSON.parse(await f.text());
      if (!Array.isArray(data) || !data.length) {
        setFileErr(
          "The file must hold a list of past cases. Download the sample file to see the format",
        );
        return;
      }
      const names = [
        ...new Set(
          data.flatMap((c: { groups?: Record<string, unknown> } | null) =>
            c && typeof c.groups === "object" && c.groups
              ? Object.keys(c.groups)
              : [],
          ),
        ),
      ].sort((a, b) => a.localeCompare(b));
      setCases(data);
      setGroups(names);
      setGroupName(
        names.includes("household") ? "household" : (names[0] ?? ""),
      );
    } catch {
      setFileErr(
        "This file is not in the right format. Download the sample file to see the format",
      );
    }
  };
  const propose = chk.submit(async () => {
    try {
      await api("POST", "/api/second-look/settings/changes", {
        enabled: enabled === "on",
        listFile,
        roles,
        reason: reason.trim(),
        elementCode: elementCode || null,
        ...(enabled === "on" ? { evidenceId } : {}),
      });
      toast.success(`Proposed. Next, the ${roleName("qc_director")} approves.`);
      setReason("");
      void view.reload();
    } catch (e) {
      err(e);
    }
  });
  const decide = async (c: Change, approve: boolean) => {
    const note = (notes[c.id] ?? "").trim();
    if (note.length < 10) {
      toast.error("Write at least 10 characters in the note for your decision");
      return;
    }
    try {
      await stepUp(() =>
        api("POST", `/api/second-look/settings/changes/${c.id}/decision`, {
          approve,
          note,
        }),
      );
      toast.success(approve ? "Approved" : "Rejected");
      setNotes({ ...notes, [c.id]: "" });
      void view.reload();
    } catch (e) {
      err(e);
    }
  };
  const isDirector =
    S.me?.softwareOwner?.enabled === true ||
    S.me?.user?.roles?.includes("qc_director") === true;
  const emergencyOff = ochk.submit(async () => {
    try {
      await stepUp(() =>
        api("POST", "/api/second-look/settings/emergency-off", {
          reason: offReason.trim(),
          elementCode: elementCode || null,
        }),
      );
      toast.success("Recheck flagged cases is off");
      setOffReason("");
      void view.reload();
    } catch (e) {
      err(e);
    }
  });
  const withdraw = async (c: Change) => {
    try {
      await api("POST", `/api/second-look/settings/changes/${c.id}/withdraw`);
      toast.success("Withdrawn");
      void view.reload();
    } catch (e) {
      err(e);
    }
  };
  const upload = echk.submit(async () => {
    setBusy(true);
    setGates(null);
    try {
      const r = await api<{
        id: string;
        pass: boolean;
        gates: Gate[];
        warnings: string[];
        summary?: string[];
      }>("POST", "/api/second-look/evidence", {
        listFile,
        roles,
        cases,
        groupName: groupName || "household",
        attestRandomSample: attest,
      });
      setGates(r.gates);
      setWarns(r.warnings ?? []);
      setWarnSummary(r.summary ?? []);
      toast.success(
        r.pass
          ? "Evidence prepared. It passes every check."
          : "Evidence prepared, but it does not pass every check.",
      );
      void ev.reload();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  });

  return (
    <>
      <PickField
        label="Model scope"
        value={elementCode}
        onChange={(code) => {
          setElementCode(code);
          setListFile("");
          setEvidenceId("");
          setRoles(code ? "core,buffer" : "core");
        }}
        options={[
          { value: "", label: "General QC model" },
          ...[
            ...new Set([
              ...Object.keys(view.data.elements),
              ...Object.values(lists.data?.elementScopes ?? {}).filter(
                (c): c is string => !!c,
              ),
            ]),
          ]
            .sort((a, b) => a.localeCompare(b))
            .map((code) => ({ value: code, label: `Element ${code}` })),
        ]}
      />
      <Banner tone={cur?.enabled ? "ok" : "warn"}>
        {cur?.enabled ? (
          <>
            Recheck flagged cases is <b>on</b> (version {cur.version}) using{" "}
            <span className="wrap-anywhere">{listLabel(cur.listFile)}</span>.
          </>
        ) : (
          <>
            Recheck flagged cases is <b>off</b>.{" "}
            {cur
              ? `Version ${cur.version} switched it off.`
              : "Nothing has been approved yet."}
          </>
        )}
      </Banner>
      {cur?.enabled && isDirector && (
        <Panel
          title="Switch off now"
          hint="For a fault or a harm you cannot wait to fix. One director, a reason and a recent second sign-in step. No evidence or second approver is needed. Turning the list back on takes the full path."
          className="mb-4"
        >
          <Form onSubmit={emergencyOff} check={ochk}>
            <AreaField
              id={ochk.id("why")}
              error={ochk.err("why")}
              label="Why are you making this change?"
              hint={reasonHint(offReason)}
              rows={2}
              className="max-w-xl"
              value={offReason}
              onChange={(e) => setOffReason(e.target.value)}
            />
            <Actions>
              <Button type="submit" variant="destructive">
                Switch the list off now
              </Button>
            </Actions>
          </Form>
        </Panel>
      )}
      {has("second_look:configure") && (
        <Panel
          title="Change the rule list"
          hint={`Two steps. Nothing changes until the ${roleName("qc_director")} approves.`}
          className="mb-4"
        >
          <ol className="usa-process-list">
            <li className="usa-process-list__item">
              <h3 className="usa-process-list__heading">
                Test a rule list on past cases
              </h3>
              <p className="margin-top-05 text-base">
                Test a rule list on past cases with known results. Only the
                counts and rates are saved. The file is not.
              </p>
              <Form onSubmit={upload} check={echk} className="mt-3">
                <PickField
                  id={echk.id("list")}
                  error={echk.err("list")}
                  label="Rule list"
                  value={listFile}
                  onChange={setListFile}
                  options={listOpts}
                />
                {elementCode ? (
                  <p>Element rule roles: core and buffer.</p>
                ) : (
                  <RolePick value={roles} onChange={setRoles} />
                )}
                <FileField
                  id={echk.id("file")}
                  error={echk.err("file")}
                  label="Past cases file"
                  hint={
                    <>
                      Past cases with their final QC result.{" "}
                      <a
                        className="usa-link"
                        href={sampleHref}
                        download="past-cases-sample.json"
                      >
                        Download a sample file
                      </a>{" "}
                      to see the format.
                    </>
                  }
                  accept="application/json,.json"
                  onFile={(file) => void pickFile(file)}
                />
                {groups.length > 0 && (
                  <PickField
                    id={echk.id("group")}
                    error={echk.err("group")}
                    label="Group to compare"
                    hint="The groups to compare for fairness. These come from your file."
                    className="max-w-sm"
                    value={groupName}
                    onChange={setGroupName}
                    options={groups.map((g) => ({ value: g, label: g }))}
                  />
                )}
                {cases && !groups.length && (
                  <p className="text-base">
                    This file has no groups, so no fairness comparison can be
                    made.
                  </p>
                )}
                <div
                  id={echk.id("attest")}
                  tabIndex={-1}
                  className={
                    echk.err("attest")
                      ? "usa-form-group usa-form-group--error margin-top-0"
                      : undefined
                  }
                >
                  {echk.err("attest") && (
                    <span className="usa-error-message">
                      Error: {echk.err("attest")}
                    </span>
                  )}
                  <CheckRow
                    label="I confirm every case came from the random QC sample"
                    checked={attest}
                    onChange={setAttest}
                  />
                  <p className="usa-hint margin-top-0">
                    No case was sent for extra review because the recheck list
                    flagged it.
                  </p>
                </div>
                <Actions>
                  <Button type="submit" disabled={busy}>
                    {busy ? "Scoring…" : "Score and keep the results"}
                  </Button>
                </Actions>
              </Form>
              {warns.length > 0 && (
                <div
                  role="status"
                  className="mt-3 rounded border border-warn p-3 text-sm"
                >
                  <b>Check before you trust these numbers</b>
                  {warnSummary.map((l) => (
                    <p key={l} className="mt-1">
                      {l}
                    </p>
                  ))}
                </div>
              )}
              {gates && (
                <ul className="mt-3 space-y-1 text-sm" aria-label="Checks">
                  {gates.map((g) => (
                    <li key={g.id}>
                      <Chip tone={g.pass ? "ok" : "bad"}>
                        {g.pass ? "Pass" : "Fails"}
                      </Chip>{" "}
                      <b>
                        {g.id === "separation" &&
                        S.me?.softwareOwner?.soloApproval
                          ? "Solo software-owner authorization"
                          : (GATE[g.id] ?? g.id)}
                      </b>
                      : {g.detail}
                    </li>
                  ))}
                </ul>
              )}
            </li>
            <li className="usa-process-list__item">
              <h3 className="usa-process-list__heading">Send for approval</h3>
              <Form onSubmit={propose} check={chk} className="mt-3">
                <div
                  id={chk.id("list")}
                  tabIndex={-1}
                  className={
                    chk.err("list")
                      ? "usa-form-group usa-form-group--error margin-top-0"
                      : "margin-top-0"
                  }
                >
                  {chk.err("list") && (
                    <span className="usa-error-message">
                      Error: {chk.err("list")}
                    </span>
                  )}
                  <p className="text-base">
                    <b>Rule list:</b>{" "}
                    {listFile ? listLabel(listFile) : "none chosen yet"}.{" "}
                    <b>Rules used:</b> {roleWords(roles)}. Change these in step
                    1.
                  </p>
                </div>
                <PickField
                  label="Recheck flagged cases"
                  value={enabled}
                  onChange={setEnabled}
                  className="max-w-xs"
                  options={[
                    { value: "on", label: "Turn on" },
                    { value: "off", label: "Turn off" },
                  ]}
                />
                {enabled === "on" && (
                  <PickField
                    id={chk.id("evidence")}
                    error={chk.err("evidence")}
                    label="Evidence"
                    hint={
                      listFile && !fits.length
                        ? "None prepared for this list and these rules yet. Do step 1 first."
                        : "Turning the list on needs evidence that passes every check."
                    }
                    value={evidenceId}
                    onChange={setEvidenceId}
                    options={fits.map((e) => ({
                      value: e.id,
                      label: `${fmtD(e.preparedAt)} · ${e.nCases} cases`,
                    }))}
                  />
                )}
                <AreaField
                  id={chk.id("reason")}
                  error={chk.err("reason")}
                  label="Why are you making this change?"
                  hint={reasonHint(reason)}
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
                <Actions>
                  <Button type="submit">Send for approval</Button>
                </Actions>
              </Form>
            </li>
          </ol>
        </Panel>
      )}
      {!view.data.changes.length ? (
        <p className="mb-4 text-base">
          <b>Changes:</b> none yet. The list stays off until one is approved.
        </p>
      ) : (
        <Panel
          title="Changes"
          hint="Newest first. Every step is in the audit trail."
          className="mb-4"
        >
          <ul className="divide-y text-sm">
            {view.data.changes
              .filter((c) => (c.elementCode ?? "") === elementCode)
              .map((c) => (
                <li key={c.id} className="py-3">
                  <Chip tone={TONE[c.status] ?? "neutral"}>
                    {WORDS[c.status] ?? c.status}
                  </Chip>
                  {c.version !== null && c.version !== undefined && (
                    <span className="ml-2 text-xs">Version {c.version}</span>
                  )}
                  <div className="mt-1 wrap-anywhere">
                    <b>
                      {c.emergency
                        ? "Emergency switch-off"
                        : c.enabled
                          ? "Turn on"
                          : "Turn off"}
                    </b>{" "}
                    · {listLabel(c.listFile)} · {roleWords(c.roles)}
                  </div>
                  <div className="mt-1">{c.reason}</div>
                  <div className="text-xs text-muted-foreground">
                    {c.emergency ? "Turned off" : "Proposed"}{" "}
                    {fmtD(c.proposedAt)} by {c.proposedByName ?? c.proposedBy}
                    {c.evidenceId ? " · rests on stored evidence" : ""}
                    {c.decisionNote ? ` · Note: ${c.decisionNote}` : ""}
                  </div>
                  {c.status === "proposed" &&
                    isDirector &&
                    (c.proposedBy !== mine ||
                      S.me?.softwareOwner?.soloApproval) && (
                      <AreaField
                        label="Note for your decision"
                        hint="At least 10 characters."
                        rows={2}
                        className="mt-2 max-w-xl"
                        value={notes[c.id] ?? ""}
                        onChange={(e) =>
                          setNotes({ ...notes, [c.id]: e.target.value })
                        }
                      />
                    )}
                  <div className="mt-2 flex flex-wrap gap-2">
                    {c.status === "proposed" &&
                      isDirector &&
                      (c.proposedBy !== mine ||
                        S.me?.softwareOwner?.soloApproval) && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => void decide(c, true)}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void decide(c, false)}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    {c.status === "proposed" && c.proposedBy === mine && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void withdraw(c)}
                      >
                        Withdraw
                      </Button>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </Panel>
      )}
      {!ev.data?.length ? (
        <p className="text-base">
          <b>Evidence on file:</b> none yet.
          {has("second_look:configure")
            ? " Test a rule list in step 1 above."
            : ""}
        </p>
      ) : (
        <Panel
          title="Evidence on file"
          hint="Back-test and fairness results for each rule list that was scored."
        >
          <ul className="divide-y">
            {ev.data
              .filter(
                (e) =>
                  (lists.data?.elementScopes[e.listFile] ?? "") === elementCode,
              )
              .map((e) => (
                <EvidenceCard key={e.id} e={e} />
              ))}
          </ul>
        </Panel>
      )}
    </>
  );
}

/** The tab and the menu show one name, read from the menu list. */
const TRAINING_LABEL = NESTED_DESTINATIONS.find(
  (d) => d.key === "second-look-training",
)!.label;

function TrainingTab({
  onUseCandidate,
}: {
  onUseCandidate: (run: CandidateReview) => void;
}) {
  const runs = useApi<TrainingRun[]>("/api/second-look/training");
  const readiness = useApi<{
    ready: boolean;
    missingRequirements: string[];
    totalEligibleCases: number;
    totalErrors: number;
    years: { year: string; nCases: number; nErrors: number }[];
    elementsTotal: number;
    elementsWithKnownErrors: number;
  }>("/api/second-look/training/readiness");
  const reference = useApi<PublicReferenceSource>(
    has("second_look:train") || has("second_look:configure")
      ? "/api/second-look/training/reference"
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [includePublicReference, setIncludePublicReference] = useState(false);
  const request = async () => {
    setBusy(true);
    try {
      const result = await api<TrainingRun>(
        "POST",
        "/api/second-look/training",
        includePublicReference ? { includePublicReference: true } : {},
      );
      if (result.status === "evidence_failed")
        toast.error(
          result.candidateFile
            ? "The draft list did not pass its checks, so it is off. Open its results to see why."
            : "Training failed, and no list was made. Check the reason below, then train again.",
        );
      else
        toast.success(
          result.status === "no_result"
            ? "No draft list was made for all errors. Open Element outcomes to see each one."
            : "Your draft list and test results are ready. The list is not turned on.",
        );
      void runs.reload();
    } catch (e) {
      err(e);
    } finally {
      setBusy(false);
    }
  };
  if (runs.loading) return <Loading />;
  if (runs.error) return <ErrorBox e={runs.error} />;
  const mayTrain = has("second_look:train") || has("second_look:configure");
  return (
    <div className="space-y-4">
      <Banner tone="info">
        Training uses only your agency’s closed, random SNAP QC reviews. It
        never turns on a new list. A person must approve it first.
      </Banner>
      {readiness.data && (
        <Panel
          title="Can you train now?"
          hint="Checks eligible closed random SNAP QC reviews by sample year and error element before starting a training run."
        >
          <p className="text-sm">
            <b>Status:</b>{" "}
            {readiness.data.ready
              ? "You can train a draft list now."
              : "Not enough reviews yet to train a list for all errors."}{" "}
            {readiness.data.totalEligibleCases} eligible closed reviews (
            {readiness.data.totalErrors} errors) across{" "}
            {readiness.data.years.length} sample
            {readiness.data.years.length === 1 ? " year" : " years"};{" "}
            {readiness.data.elementsWithKnownErrors} of{" "}
            {readiness.data.elementsTotal} FNS-380-1 elements have recorded
            errors.
          </p>
          {readiness.data.missingRequirements.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm text-muted-foreground">
              {readiness.data.missingRequirements.map((req) => (
                <li key={req}>{req}</li>
              ))}
            </ul>
          )}
        </Panel>
      )}
      {mayTrain && (
        <Panel
          title="Train from closed reviews"
          hint="The request uses frozen QC findings as labels and excludes cases previously flagged by the list. Only aggregate run details are retained."
        >
          <div className="mb-4 max-w-3xl space-y-3">
            <CheckRow
              label="Also use public SNAP data to suggest patterns to check (optional)"
              checked={includePublicReference}
              onChange={setIncludePublicReference}
            />
            <p className="text-sm text-muted-foreground">
              Off by default. Public conditions only suggest hypotheses to
              explore. Public rows never enter training, validation, or
              evaluation, and public results are not agency evidence. Training
              remains limited to eligible local, closed random SNAP QC records.
            </p>
            {reference.loading ? (
              <p className="text-sm text-muted-foreground" role="status">
                Checking the optional public reference. Local-only training
                remains available.
              </p>
            ) : reference.error ? (
              <div className="rounded-md border border-warn p-3 text-sm">
                <p>
                  The optional reference could not be loaded. You can still
                  request local-only training.
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  variant="outline"
                  onClick={() => void reference.reload()}
                >
                  Retry reference
                </Button>
              </div>
            ) : reference.data ? (
              <div className="rounded-md border p-3 text-sm">
                <h3 className="font-semibold">Available public reference</h3>
                <p className="mt-2">
                  These conditions come from edited public data and may not
                  represent this agency’s cases or target. Any draft list needs
                  its own check using local QC records and the existing evidence
                  and approval process.
                </p>
                {/* One block that only some users need: a details disclosure (GOV.UK Design System, "Details"). */}
                <details className="mt-2">
                  <summary className="cursor-pointer py-2 font-semibold">
                    Technical details
                  </summary>
                  <dl className="mt-2 grid min-w-0 gap-x-5 gap-y-2 sm:grid-cols-2">
                    <div className="min-w-0">
                      <dt className="font-semibold">Source version</dt>
                      <dd className="break-words">{reference.data.id}</dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">Source file</dt>
                      <dd className="break-all font-mono text-xs">
                        {reference.data.file}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">
                        Reference artifact SHA-256
                      </dt>
                      <dd className="break-all font-mono text-xs">
                        {reference.data.sha256}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">Dataset SHA-256</dt>
                      <dd className="break-all font-mono text-xs">
                        {reference.data.datasetSha256}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">Protocol SHA-256</dt>
                      <dd className="break-all font-mono text-xs">
                        {reference.data.protocolSha256}
                      </dd>
                    </div>
                    <div className="min-w-0">
                      <dt className="font-semibold">Condition templates</dt>
                      <dd>{reference.data.nTemplates}</dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-semibold">Features</dt>
                      <dd className="break-words">
                        {reference.data.features.join(", ") || "Not recorded"}
                      </dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-semibold">Scope and use</dt>
                      <dd className="break-words">
                        {reference.data.scope} {reference.data.use}
                      </dd>
                    </div>
                    <div className="min-w-0 sm:col-span-2">
                      <dt className="font-semibold">Target limitations</dt>
                      <dd className="break-words">
                        {reference.data.targetLimitations}
                      </dd>
                    </div>
                  </dl>
                </details>
              </div>
            ) : null}
          </div>
          <Button disabled={busy} onClick={() => void request()}>
            {busy ? "Training…" : "Train a draft list"}
          </Button>
        </Panel>
      )}
      {runs.data?.length ? (
        runs.data.map((run) => (
          <Panel
            key={run.id}
            title={
              !run.candidateFile
                ? run.status === "evidence_failed"
                  ? "Training failed; no draft list"
                  : "No draft list was made"
                : "Draft list for all errors"
            }
            hint={`${fmtD(run.createdAt)} · ${run.status === "candidate" ? "Not active" : run.status === "evidence_failed" ? "Checks failed; not active" : "No result"}`}
          >
            {!run.candidateFile ? (
              <Banner tone="warn">
                {run.noResultReason ??
                  "There were too few reviews to make a reliable draft list."}
              </Banner>
            ) : (
              <div className="space-y-3">
                <p className="break-all text-xs font-mono">
                  {run.candidateFile}
                </p>
                <p className="text-sm">
                  Training: {run.training.nCases} cases ({run.training.nErrors}{" "}
                  errors) in {run.training.year.join(", ") || "no years"}.
                  Validation: {run.validation.nCases} cases in{" "}
                  {run.validation.year ?? "not available"}. Untouched
                  evaluation: {run.evaluation.nCases} cases in{" "}
                  {run.evaluation.year ?? "not available"}.
                </p>
                {run.evaluation.candidate && (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <Stat
                      label="Evaluation precision"
                      value={ci(run.evaluation.candidate.precision)}
                    />
                    <Stat
                      label="Evaluation recall"
                      value={ci(run.evaluation.candidate.recall)}
                    />
                    <Stat
                      label="Cases flagged"
                      value={`${run.evaluation.candidate.nFlagged} / ${run.evaluation.candidate.nScored}`}
                    />
                    <Stat
                      label="Unscorable cases"
                      value={`${run.evaluation.candidate.nUnavailable} (${run.evaluation.candidate.nUnavailableErrors} errors)`}
                    />
                    <Stat
                      label="False flags"
                      value={`${run.evaluation.candidate.confusion.falsePositive} · ${ci(run.evaluation.candidate.falseFlagRate)}`}
                    />
                    <Stat
                      label="Specificity"
                      value={ci(run.evaluation.candidate.specificity)}
                    />
                  </div>
                )}
                {run.evaluation.fairness && (
                  <FairnessSummary fair={run.evaluation.fairness} />
                )}
                <p className="text-sm">
                  Random-baseline error rate:{" "}
                  {pct(run.evaluation.candidate?.baseRate.estimate)}.
                  {run.evaluation.approvedBaseline
                    ? ` Approved list ${listLabel(run.evaluation.approvedBaseline.listFile)} (version ${run.evaluation.approvedBaseline.version}) precision: ${ci(run.evaluation.approvedBaseline.metrics.precision)}; recall: ${ci(run.evaluation.approvedBaseline.metrics.recall)}.`
                    : " No active approved list was available for a same-year comparison."}
                </p>
                <p className="text-sm">
                  Evidence:{" "}
                  {run.evidencePassed === true
                    ? "all existing promotion checks passed"
                    : run.evidencePassed === false
                      ? "one or more promotion checks did not pass"
                      : "not available"}
                  {run.evidenceId ? ` · ${run.evidenceId}` : ""}
                </p>
                {run.evidenceFailure && (
                  <Banner tone="warn">{run.evidenceFailure}</Banner>
                )}
                {run.evidencePassed && run.candidateFile && run.evidenceId && (
                  <Button
                    onClick={() =>
                      onUseCandidate({
                        id: run.id,
                        candidateFile: run.candidateFile!,
                        evidenceId: run.evidenceId!,
                      })
                    }
                  >
                    Review in settings
                  </Button>
                )}
                <p className="text-xs text-muted-foreground">
                  This evaluation is evidence about these agency reviews only;
                  it is not an official SNAP payment error rate or a claim of
                  national accuracy. False-flag rates and group differences are
                  included in the saved fairness evidence.
                </p>
              </div>
            )}
            {run.evaluation.capacity && (
              <ReviewCapacityAnalysis analysis={run.evaluation.capacity} />
            )}
            {(run.modelCard?.referencePool ??
              run.modelCard?.targetDefinition ??
              run.modelCard?.confidenceBound) && (
              <details className="mt-3 rounded border p-3">
                <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                  Recorded model-card provenance
                </summary>
                {run.modelCard.referencePool && (
                  <div className="mt-2">
                    <h3 className="font-semibold">
                      Public reference recorded for this run
                    </h3>
                    <p className="text-sm">
                      {run.modelCard.referencePool.id} ·{" "}
                      {run.modelCard.referencePool.nTemplates} condition
                      templates
                    </p>
                    <dl className="mt-2 grid min-w-0 gap-2 text-xs sm:grid-cols-2">
                      {[
                        ["Source file", run.modelCard.referencePool.file],
                        [
                          "Artifact SHA-256",
                          run.modelCard.referencePool.sha256,
                        ],
                        [
                          "Dataset SHA-256",
                          run.modelCard.referencePool.datasetSha256,
                        ],
                        [
                          "Protocol SHA-256",
                          run.modelCard.referencePool.protocolSha256,
                        ],
                      ].map(([label, value]) => (
                        <div key={label} className="min-w-0">
                          <dt className="font-semibold">{label}</dt>
                          <dd className="break-all font-mono">{value}</dd>
                        </div>
                      ))}
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="font-semibold">Scope and use</dt>
                        <dd className="break-words">
                          {run.modelCard.referencePool.scope}{" "}
                          {run.modelCard.referencePool.use}
                        </dd>
                      </div>
                      <div className="min-w-0 sm:col-span-2">
                        <dt className="font-semibold">Target limitations</dt>
                        <dd className="break-words">
                          {run.modelCard.referencePool.targetLimitations}
                        </dd>
                      </div>
                    </dl>
                  </div>
                )}
                {run.modelCard.targetDefinition && (
                  <p className="mt-3 break-words text-sm">
                    <b>Recorded target:</b> {run.modelCard.targetDefinition.id}{" "}
                    — {run.modelCard.targetDefinition.definition}
                  </p>
                )}
                {run.modelCard.confidenceBound && (
                  <p className="mt-2 break-words text-sm">
                    <b>Recorded confidence bound:</b>{" "}
                    {run.modelCard.confidenceBound.method}; z ={" "}
                    {run.modelCard.confidenceBound.z}
                  </p>
                )}
              </details>
            )}
            <ElementTrainingResults
              id={run.id}
              results={run.elements}
              onReview={onUseCandidate}
            />
            <p className="mt-3 text-sm">
              Excluded reviews:{" "}
              {Object.entries(run.skipped)
                .map(([reason, n]) => `${reason.replaceAll("_", " ")}: ${n}`)
                .join("; ")}
              .
            </p>
            <details className="mt-3 rounded border p-3">
              <summary className="min-h-11 cursor-pointer py-2 font-semibold">
                Reproducibility fingerprints
              </summary>
              <p className="mb-2 text-xs text-muted-foreground">
                These hashes identify the in-memory training inputs and code
                versions without saving case identifiers or feature rows.
              </p>
              <dl className="grid gap-2 text-xs sm:grid-cols-2">
                <div className="min-w-0">
                  <dt className="font-semibold">Input data</dt>
                  <dd className="break-all font-mono">
                    {run.inputSha256 ?? "Not recorded for this earlier run"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-semibold">
                    Training and evaluation code
                  </dt>
                  <dd className="break-all font-mono">
                    {run.trainingCodeSha256 ??
                      "Not recorded for this earlier run"}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="font-semibold">Draft list scoring code</dt>
                  <dd className="break-all font-mono">
                    {run.scoringCodeSha256 ??
                      "Not recorded for this earlier run"}
                  </dd>
                </div>
                {run.candidateSha256 && (
                  <div className="min-w-0">
                    <dt className="font-semibold">Draft list</dt>
                    <dd className="break-all font-mono">
                      {run.candidateSha256}
                    </dd>
                  </div>
                )}
              </dl>
            </details>
          </Panel>
        ))
      ) : (
        <Empty>
          No training runs yet. Choose “Train a draft list” to start one.
        </Empty>
      )}
    </div>
  );
}

/** Recheck flagged cases: the review list for staff, plus the settings and evidence for its approvers. */
export default function SecondLookList() {
  const mayWork =
    has("second_look:work") ||
    has("second_look:read") ||
    has("second_look:run");
  const mayGovern = has("second_look:configure") || has("second_look:read");
  const mayTrain = has("second_look:train") || has("second_look:configure");
  const [trainingPreset, setTrainingPreset] = useState<CandidateReview | null>(
    null,
  );
  const [tab, setTab] = useUrlTab(mayWork ? "work" : "settings", [
    ...(mayWork ? ["work"] : []),
    ...(mayGovern ? ["settings", "monitoring", "impact"] : []),
    ...(mayTrain ? ["training"] : []),
  ]);
  return (
    <>
      <PageHead
        title="Recheck flagged cases"
        sub="Applies approved rules to cases already selected in the random SNAP QC sample. The work list contains every flagged case plus an equal-sized blind random comparison group for human review. It does not change sample selection, eligibility, benefits, or official payment-error rates."
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-3 flex h-auto flex-wrap justify-start">
          {mayWork && <TabsTrigger value="work">Work list</TabsTrigger>}
          {mayGovern && (
            <TabsTrigger value="settings">Settings and evidence</TabsTrigger>
          )}
          {mayTrain && (
            <TabsTrigger value="training">{TRAINING_LABEL}</TabsTrigger>
          )}
          {mayGovern && (
            <TabsTrigger value="monitoring">Model monitoring</TabsTrigger>
          )}
          {mayGovern && (
            <TabsTrigger value="impact">Pilot impact studies</TabsTrigger>
          )}
        </TabsList>
        {mayWork && (
          <TabsContent value="work">
            <WorkTab />
          </TabsContent>
        )}
        {mayGovern && (
          <TabsContent value="settings">
            <SettingsTab trainingPreset={trainingPreset} />
          </TabsContent>
        )}
        {mayTrain && (
          <TabsContent value="training">
            <TrainingTab
              onUseCandidate={(run) => {
                if (!run.candidateFile || !run.evidenceId) return;
                setTrainingPreset({
                  id: run.id,
                  candidateFile: run.candidateFile,
                  evidenceId: run.evidenceId,
                  elementCode: run.elementCode,
                });
                setTab("settings");
              }}
            />
          </TabsContent>
        )}
        {mayGovern && (
          <TabsContent value="monitoring">
            <ModelMonitoring />
          </TabsContent>
        )}
        {mayGovern && (
          <TabsContent value="impact">
            <PilotImpact canConfigure={has("second_look:configure")} />
          </TabsContent>
        )}
      </Tabs>
    </>
  );
}
