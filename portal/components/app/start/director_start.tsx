// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file The QC director's start page: the next step (with the active case count form in place when a missing count blocks the error rate), then four facts that each open their page: the payment error rate, the most common error, corrective action plans and the Federal upload file.
 * @module components/app/start/director_start
 * @see 7 CFR 275.23; 7 CFR 275.16
 * @remarks
 * Data handled: counts, rates and totals; household head names and review numbers only in the next step.
 * Access: shown for a role whose settings menu.start is "director". It reads GET /api/payment-error-rate and /api/analytics (analytics:read:state), /api/corrective-actions (ca:read), /api/transmittals (transmit:create), /api/rule-changes?status=proposed and /api/cases (case:read:*). The count form shows with sample:manage and sends PUT /api/sample/frames. It adds no permission; the server limits each list.
 */
import {
  S,
  has,
  hasAny,
  isOpen,
  fmtM,
  money,
  todayYmd,
  type Analytics,
  type Case,
} from "@/lib/api";
import { inSentence, plural } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { ErrorBox, Loading, PageHead } from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { ActiveCaseCount } from "@/components/app/active_case_count";
import { FactLink } from "@/components/app/start/fact_link";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import { ENTER_ACTIVE_CASES, nextStep } from "@/lib/next_step";
import { fiscalYearOn } from "@/lib/rates";
import {
  elementChart,
  needsEarlierRates,
  paymentRateView,
  planChart,
  uploadView,
  type PaymentRateIn,
  type PlanIn,
  type TextEnv,
  type UploadIn,
} from "@/lib/director_start";

const env: TextEnv = { plural, month: fmtM };

/** The payment error rate for the year, with the newest published rates. FNA publishes a year's rate after the year ends, so earlier years are read one at a time until both are found. */
function RateFact({ rate, fy }: { rate: PaymentRateIn; fy: number }) {
  const url = (back: number, have: (PaymentRateIn | null)[]) => {
    const read = have.filter((r): r is PaymentRateIn => r !== null);
    return read.length === have.length && needsEarlierRates(read)
      ? `/api/payment-error-rate?fy=${fy - back}`
      : null;
  };
  const back1 = useApi<PaymentRateIn>(url(1, [rate]), [fy]);
  const back2 = useApi<PaymentRateIn>(
    back1.loading ? null : url(2, [rate, back1.data]),
    [fy],
  );
  const back3 = useApi<PaymentRateIn>(
    back1.loading || back2.loading
      ? null
      : url(3, [rate, back1.data, back2.data]),
    [fy],
  );
  const view = paymentRateView(
    rate,
    env,
    [back1.data, back2.data, back3.data].filter(
      (r): r is PaymentRateIn => r !== null,
    ),
  );
  return (
    <FactLink
      label="Payment error rate"
      to="/payment-error-rate"
      note={`${rate.computed.missingFrames?.length ? `Needs the number of active cases for ${rate.computed.missingFrames.map(fmtM).join(", ")}.` : view.note} ${view.publishedShort}`}
    >
      {view.value}
    </FactLink>
  );
}

export function DirectorStart({ go }: { go: (to: string) => void }) {
  const fy = fiscalYearOn(todayYmd());
  const seesRates = has("analytics:read:state");
  const cases = useApi<Case[]>(canCases() ? "/api/cases" : null);
  const rate = useApi<PaymentRateIn>(
    seesRates ? `/api/payment-error-rate?fy=${fy}` : null,
    [fy],
  );
  const results = useApi<Analytics>(seesRates ? "/api/analytics" : null);
  const plans = useApi<PlanIn[]>(
    has("ca:read") ? "/api/corrective-actions" : null,
  );
  const files = useApi<UploadIn[]>(
    has("transmit:create") ? "/api/transmittals" : null,
  );
  const canRules = hasAny("config:read", "param:propose");
  const changes = useApi<unknown[]>(
    canRules ? "/api/rule-changes?status=proposed" : null,
  );
  const reads = [cases, rate, results, plans, files];
  if (reads.some((r) => r.loading)) return <Loading />;
  const missing = rate.data?.computed.missingFrames ?? [];
  const upload = files.data ? uploadView(files.data, fy, env) : null;
  const step = nextStep(
    {
      open: (cases.data ?? []).filter(isOpen),
      work: [],
      roleRequests: 0,
      isOwner: false,
      waiting: 0,
      canRules,
      canCases: canCases(),
      ruleChanges: changes.data?.length ?? 0,
      uploadWaiting: upload?.waiting,
      countsMissing: missing.map(fmtM),
    },
    nextStepEnv(),
  );
  const top = results.data
    ? elementChart(
        results.data.byElem,
        new Map(Object.entries(S.ref!.ELNAME)),
        { errorCases: results.data.errors, cases: results.data.cases },
        money,
        env,
      )
    : null;
  const plan = plans.data ? planChart(plans.data, env) : null;
  return (
    <>
      <PageHead title="Home" />
      {reads
        .filter((r) => r.error)
        .map((r, i) => (
          <div key={i} className="mb-6">
            <ErrorBox
              e={r.error!}
              what="section"
              retry={() => void r.reload()}
            />
          </div>
        ))}
      {step?.to === ENTER_ACTIVE_CASES ? (
        <ActiveCaseCount months={missing} onSaved={() => void rate.reload()} />
      ) : (
        <NextStepCard step={step} go={go} />
      )}
      <ul
        aria-label="Results at a glance"
        className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-2"
      >
        {rate.data && <RateFact rate={rate.data} fy={fy} />}
        {top && (
          <FactLink
            label="Most common error"
            to="/results"
            note={
              top.bars[0]
                ? `${top.bars[0].valueText} of the errors found`
                : undefined
            }
          >
            {top.bars[0]
              ? (S.ref!.ELNAME[top.bars[0].key] ?? top.bars[0].label)
              : "No errors found yet"}
          </FactLink>
        )}
        {plan && (
          <FactLink
            label="Corrective action plans"
            to="/corrective-actions"
            note={`${plan.overdue || "None"} past the due date`}
          >
            {plan.open} open
          </FactLink>
        )}
        {upload && (
          <FactLink label="Federal upload file" to="/transmittal">
            {upload.lines.map((l) => (
              <span
                key={l.caseType}
                className="block text-base text-foreground"
              >
                {l.label}: {inSentence(l.short)}
              </span>
            ))}
          </FactLink>
        )}
      </ul>
    </>
  );
}
