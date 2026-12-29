// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file The QC director's start page: the next step, the payment error rate (the jurisdiction's own rate, the published rate and a chart of finished reviews with an error by month with each month's range and next month's forecast), the error elements ranked, the corrective action plans by status, the Federal upload file status, the duties of the person's roles, and "More pages". Each chart has a "Show as table" section with the same numbers.
 * @module components/app/start/director_start
 * @see 7 CFR 275.23; 7 CFR 275.16
 * @remarks
 * Data handled: counts, rates and dollar totals by month, error element and plan status; household head names and review numbers only in the next step; role duty text from /api/how-it-works. No household detail is charted.
 * Access: shown for a role whose settings menu.start is "director". It reads GET /api/payment-error-rate, /api/reports/review-results, /api/reports/error-rate-forecast and /api/analytics (analytics:read:state), /api/corrective-actions (ca:read), /api/transmittals (transmit:create), /api/rule-changes?status=proposed and /api/cases (case:read:*). It adds no permission; the server limits each list and the page list comes from /api/auth/me.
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
import { plural } from "@/lib/terms";
import { useApi } from "@/lib/hooks";
import { Button } from "@/components/ui/button";
import {
  Chip,
  Empty,
  ErrorBox,
  Loading,
  PageHead,
  Panel,
  Stat,
} from "@/components/app/bits";
import { canCases } from "@/components/app/shell";
import { RoleWorkAreas } from "@/components/app/role_work_areas";
import { RoleResponsibilities } from "@/components/app/role_responsibilities";
import { NextStepCard, nextStepEnv } from "@/components/app/start/next_step";
import {
  ForecastNotes,
  type Forecast,
} from "@/components/app/error_rate_forecast";
import { ChartFigure } from "@/components/app/charts/chart_frame";
import { RateChartGraphic } from "@/components/app/charts/rate_chart";
import { BarChartGraphic } from "@/components/app/charts/bar_chart";
import { cv } from "@/components/app/charts/chart_colors";
import { nextStep } from "@/lib/next_step";
import { fiscalYearOn } from "@/lib/rates";
import {
  EARLIER_YEARS,
  elementChart,
  forecastPoint,
  monthlyRates,
  needsEarlierRates,
  paymentRateView,
  planChart,
  rateChart,
  shortMonth,
  uploadView,
  type PaymentRateIn,
  type PlanIn,
  type ResultRow,
  type TextEnv,
  type UploadIn,
} from "@/lib/director_start";

const env: TextEnv = { plural, month: fmtM };

type Api<T> = ReturnType<typeof useApi<T>>;

/** Each state of a Federal upload file as a chip tone: only a file recorded as sent is finished. */
const uploadTone = (status: string) =>
  status === "released"
    ? "ok"
    : status === "none"
      ? "neutral"
      : status === "withdrawn"
        ? "bad"
        : "warn";

/** The payment error rate: two numbers, then the chart by month with the forecast and what stands behind it. */
function PaymentRateSection({
  fy,
  go,
}: {
  fy: number;
  go: (to: string) => void;
}) {
  const rate = useApi<PaymentRateIn>(`/api/payment-error-rate?fy=${fy}`, [fy]);
  const results = useApi<{ rows: ResultRow[] }>("/api/reports/review-results");
  const forecast = useApi<Forecast>("/api/reports/error-rate-forecast");
  // FNA publishes a year's rate after the year ends, so look back for the newest published year, one year at a time.
  const earlierUrl = (k: number, have: (PaymentRateIn | null)[]) => {
    const read = have.filter((r): r is PaymentRateIn => r !== null);
    return read.length === have.length &&
      k <= EARLIER_YEARS &&
      needsEarlierRates(read)
      ? `/api/payment-error-rate?fy=${fy - k}`
      : null;
  };
  const back1 = useApi<PaymentRateIn>(earlierUrl(1, [rate.data]), [fy]);
  const back2 = useApi<PaymentRateIn>(
    back1.loading ? null : earlierUrl(2, [rate.data, back1.data]),
    [fy],
  );
  const back3 = useApi<PaymentRateIn>(
    back1.loading || back2.loading
      ? null
      : earlierUrl(3, [rate.data, back1.data, back2.data]),
    [fy],
  );
  const earlier = [back1.data, back2.data, back3.data].filter(
    (r): r is PaymentRateIn => r !== null,
  );
  const view = rate.data ? paymentRateView(rate.data, env, earlier) : null;
  const chart =
    results.data && !forecast.loading
      ? rateChart(
          monthlyRates(results.data.rows),
          forecastPoint(forecast.error ? null : (forecast.data ?? null)),
          env,
        )
      : null;
  const f = forecast.data;
  return (
    <div className="mb-6">
      <Panel
        title="Payment error rate"
        hint={`Fiscal year ${fy}. The jurisdiction's own rate from its QC sample, not the official rate. The Food and Nutrition Administration (FNA, formerly FNS) sets the official rate.`}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("/payment-error-rate")}
          >
            Open payment error rate
          </Button>
        }
      >
        {rate.loading ? (
          <Loading />
        ) : rate.error ? (
          <ErrorBox
            e={rate.error}
            what="section"
            retry={() => void rate.reload()}
          />
        ) : (
          view && (
            <div className="grid grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] gap-3">
              <Stat
                label="Jurisdiction's own rate"
                value={view.value}
                tone={view.hasRate ? undefined : "warn"}
                note={view.note}
              />
              <Stat
                label={view.publishedLabel}
                value={view.published}
                note={view.publishedNote}
              />
            </div>
          )
        )}
        {results.loading || forecast.loading ? (
          <Loading />
        ) : results.error ? (
          <ErrorBox
            e={results.error}
            what="section"
            retry={() => void results.reload()}
          />
        ) : (
          chart &&
          (chart.observed === 0 ? (
            <div className="mt-4">
              <Empty>
                No month has a rate yet. A month appears here after its finished
                reviews are recorded as sent to the Federal office.
              </Empty>
            </div>
          ) : (
            <ChartFigure
              title="Finished reviews with an error, by month"
              summary={chart.summary}
              note="This counts finished reviews with an error. The rate above counts dollars, so the two numbers differ. The range is where the true rate probably is, because only some cases are reviewed."
              legend={
                <ul
                  aria-label="Key"
                  className="m-0 mt-2 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm"
                >
                  <li className="flex items-center gap-2">
                    <svg width="22" height="14" aria-hidden>
                      <line
                        x1="0"
                        x2="22"
                        y1="7"
                        y2="7"
                        strokeWidth="2"
                        style={{ stroke: cv("series") }}
                      />
                      <circle
                        cx="11"
                        cy="7"
                        r="4"
                        style={{ fill: cv("series") }}
                      />
                    </svg>
                    Finished reviews with an error
                  </li>
                  <li className="flex items-center gap-2">
                    <svg width="22" height="14" aria-hidden>
                      <line
                        x1="11"
                        x2="11"
                        y1="0"
                        y2="14"
                        strokeWidth="2"
                        style={{ stroke: cv("series") }}
                      />
                    </svg>
                    Range for the month
                  </li>
                  {chart.forecast && (
                    <li className="flex items-center gap-2">
                      <svg width="22" height="14" aria-hidden>
                        <circle
                          cx="11"
                          cy="7"
                          r="4"
                          strokeWidth="2"
                          style={{ fill: cv("surface"), stroke: cv("series") }}
                        />
                      </svg>
                      Forecast and its range
                    </li>
                  )}
                </ul>
              }
              table={chart.table}
            >
              <RateChartGraphic
                chart={chart}
                label="Finished reviews with an error, by month. The same values are in the table below."
                month={fmtM}
                shortMonth={shortMonth}
              />
            </ChartFigure>
          ))
        )}
        {!forecast.loading && (
          <div className="mt-4 border-t border-border pt-3">
            <h3 className="m-0 mb-1 text-base font-bold">
              Next month: forecast
            </h3>
            {forecast.error ? (
              <ErrorBox
                e={forecast.error}
                what="section"
                retry={() => void forecast.reload()}
              />
            ) : typeof f?.rate !== "number" ? (
              <Empty>
                {f?.evidenceNote ?? "Not enough finished months to estimate."}
              </Empty>
            ) : (
              <>
                <ForecastNotes data={f} />
                {chart && chart.cases > 0 && (
                  <p className="mt-2 mb-0 text-sm text-muted-foreground">
                    The months in the chart hold{" "}
                    {plural(chart.cases, "finished review")}. The method uses
                    the latest of them.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </Panel>
    </div>
  );
}

/** The error elements ranked, with the number of reviews behind them. */
function ElementSection({ go }: { go: (to: string) => void }) {
  const an = useApi<Analytics>("/api/analytics");
  const names = new Map(
    S.ref!.ELEMS.flatMap((g) => g[1]).map(([code, name]) => [
      String(code),
      name,
    ]),
  );
  const chart = an.data
    ? elementChart(
        an.data.byElem,
        names,
        { errorCases: an.data.errors, cases: an.data.cases },
        money,
        env,
      )
    : null;
  return (
    <div className="mb-6">
      <Panel
        title="Error elements"
        hint="Which parts of a case were wrong most often (FNS-380-1 item 12). Counts finished active-case reviews from every fiscal year, including reviews not yet recorded as sent to the Federal office. The monthly chart above counts only reviews recorded as sent."
        actions={
          <Button variant="outline" size="sm" onClick={() => go("/results")}>
            Open results
          </Button>
        }
      >
        {an.loading ? (
          <Loading />
        ) : an.error ? (
          <ErrorBox
            e={an.error}
            what="section"
            retry={() => void an.reload()}
          />
        ) : !chart || chart.bars.length === 0 ? (
          <Empty>
            No error element is on file yet. Elements appear here when a
            finished review has an error.
          </Empty>
        ) : (
          <>
            <ChartFigure
              title="Error elements, most often found first"
              summary={chart.summary}
              note={chart.note}
              table={chart.table}
            >
              <BarChartGraphic
                rows={chart.bars}
                max={chart.max}
                label="Error elements, most often found first. The same values are in the table below."
              />
            </ChartFigure>
            {chart.more > 0 && (
              <p className="mt-2 mb-0 text-sm text-muted-foreground">
                {chart.more} more {chart.more === 1 ? "element" : "elements"}{" "}
                not shown.
              </p>
            )}
          </>
        )}
      </Panel>
    </div>
  );
}

/** The corrective action plans by status. */
function PlanSection({
  plans,
  go,
}: {
  plans: Api<PlanIn[]>;
  go: (to: string) => void;
}) {
  const chart = plans.data ? planChart(plans.data, env) : null;
  return (
    <div className="mb-6">
      <Panel
        title="Corrective actions"
        hint="Plans to fix the causes of error. A plan is open until it is closed or withdrawn."
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("/corrective-actions")}
          >
            Open corrective actions
          </Button>
        }
      >
        {plans.loading ? (
          <Loading />
        ) : plans.error ? (
          <ErrorBox
            e={plans.error}
            what="section"
            retry={() => void plans.reload()}
          />
        ) : !chart || chart.total === 0 ? (
          <Empty>
            No corrective action plan is on file yet. Add one on the Corrective
            actions page.
          </Empty>
        ) : (
          <>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-3">
              <Stat
                label="Open plans"
                value={chart.open}
                note={`of ${plural(chart.total, "plan")}`}
              />
              <Stat
                label="Past the due date"
                value={chart.overdue}
                tone={chart.overdue ? "bad" : undefined}
                note={`of ${plural(chart.open, "open plan")}`}
              />
            </div>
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
          </>
        )}
      </Panel>
    </div>
  );
}

/** The Federal upload file for the fiscal year, one line for each case type. */
function UploadSection({
  files,
  fy,
  go,
}: {
  files: Api<UploadIn[]>;
  fy: number;
  go: (to: string) => void;
}) {
  const view = files.data ? uploadView(files.data, fy, env) : null;
  return (
    <div className="mb-6">
      <Panel
        title="Federal upload file"
        hint={`Fiscal year ${fy}. This app makes and approves the file. It does not send it or check that the Federal office accepted it. Staff send it in SNAP-QCS.`}
        actions={
          <Button
            variant="outline"
            size="sm"
            onClick={() => go("/transmittal")}
          >
            Open Federal upload file
          </Button>
        }
      >
        {files.loading ? (
          <Loading />
        ) : files.error ? (
          <ErrorBox
            e={files.error}
            what="section"
            retry={() => void files.reload()}
          />
        ) : (
          view && (
            <dl
              aria-label={`Federal upload file status, fiscal year ${fy}`}
              className="m-0 grid grid-cols-1 gap-3 sm:grid-cols-2"
            >
              {view.lines.map((l) => (
                <div
                  key={l.caseType}
                  className="rounded-lg border border-border bg-background/70 p-3.5"
                >
                  <dt className="mb-1.5 font-bold">{l.label}</dt>
                  <dd className="m-0 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    <Chip tone={uploadTone(l.status)}>
                      {l.status === "none" ? "No file yet" : "File made"}
                    </Chip>
                    <span>{l.text}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )
        )}
      </Panel>
    </div>
  );
}

export function DirectorStart({ go }: { go: (to: string) => void }) {
  const fy = fiscalYearOn(todayYmd());
  const cases = useApi<Case[]>(canCases() ? "/api/cases" : null);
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
  const how = useApi<{
    roles: Record<
      string,
      {
        kind: string;
        label: string;
        duties: { text: string; source: string }[];
      }
    >;
  }>("/api/how-it-works");
  if (cases.loading || files.loading) return <Loading />;
  const open = (cases.data ?? []).filter(isOpen);
  const step = nextStep(
    {
      open,
      work: [],
      roleRequests: 0,
      isOwner: false,
      waiting: 0,
      canRules,
      canCases: canCases(),
      ruleChanges: changes.data?.length ?? 0,
      uploadWaiting: files.data
        ? uploadView(files.data, fy, env).waiting
        : undefined,
    },
    nextStepEnv(),
  );
  return (
    <>
      <PageHead
        featured
        title="Home"
        sub={`Welcome, ${S.me!.user!.name.split(" ")[0]}`}
      />
      {cases.error && (
        <div className="mb-6">
          <ErrorBox
            e={cases.error}
            what="section"
            retry={() => void cases.reload()}
          />
        </div>
      )}
      <NextStepCard step={step} go={go} />
      {has("analytics:read:state") && <PaymentRateSection fy={fy} go={go} />}
      {(has("analytics:read:state") || has("ca:read")) && (
        <div
          className={
            has("analytics:read:state") && has("ca:read")
              ? "grid gap-6 xl:grid-cols-2"
              : undefined
          }
        >
          {has("analytics:read:state") && <ElementSection go={go} />}
          {has("ca:read") && <PlanSection plans={plans} go={go} />}
        </div>
      )}
      {has("transmit:create") && (
        <UploadSection files={files} fy={fy} go={go} />
      )}
      <RoleResponsibilities
        roleIds={S.me?.user?.roles}
        definitions={how.data?.roles}
        jobFunctions={S.me?.jobFunctions}
      />
      <RoleWorkAreas kind={S.me?.user?.kind} pages={S.me?.pages} shortMenu />
    </>
  );
}
