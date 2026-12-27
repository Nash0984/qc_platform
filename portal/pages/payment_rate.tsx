// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Shows the jurisdiction's own weighted payment error rate, marked as not the official rate, beside the published jurisdiction and national rates; the agency review results by month and county office; how often agency findings match Regional Office results; the cost-share tier; what-if budget scenarios with a spreadsheet download; and the sample plan, with the cases drawn so far, the year's reviews not on the sample list (with a warning that they do not count as drawn) and a warning when the sample list is too far behind the plan (7 CFR 275.11(c)(2)). When the rate is blocked because a month has no active case count, people who manage the sample can enter that count here.
 * @module pages/payment_rate
 * @see 7 CFR 275.23; 7 CFR 275.11(c)(2)
 * @see X-15.1; X-15.2
 * @see P.L. 119-21
 * @remarks
 * Data handled: none - aggregate rates only; scenario figures are typed by the user and sent to the server for calculation, not stored. The active case count is a number of cases per month, with no personal data.
 * Access: analytics:read:state; sample:manage to enter an active case count (the server checks it again).
 */
import { useState } from "react";
import { toast } from "sonner";
import { api, cite, fmtM, has, money, todayYmd } from "@/lib/api";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useApi, useUrlTab } from "@/lib/hooks";
import {
  PageHead,
  Panel,
  Stat,
  Loading,
  ErrorBox,
  Banner,
  Disclosure,
  Empty,
  SummaryBox,
} from "@/components/app/bits";
import {
  Actions,
  Form,
  PickField,
  TextField,
  useCheck,
} from "@/components/app/form";
import { ReviewResults } from "@/components/app/review_results";
import { ErrorRateForecast } from "@/components/app/error_rate_forecast";
import { FederalAgreement } from "@/components/app/federal_agreement";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

/** The federal fiscal year (starts 1 October) on the agency's calendar. */
const fy0 = () => {
  const [y, m] = todayYmd().split("-").map(Number);
  return m >= 10 ? y + 1 : y;
};
const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? "No data" : `${(v * 100).toFixed(2)}%`;

interface Row {
  name: string;
  fiscalYear: string;
  per: string;
  benefits: string;
  admin: string;
}
const blank = (name: string, fy: string): Row => ({
  name,
  fiscalYear: fy,
  per: "",
  benefits: "",
  admin: "",
});
/** One box in the what-if table, with an optional "$" before or "%" after in the USWDS input group. The column header names it on screen; aria-label names it for screen readers. */
const Cell = ({
  label,
  pre,
  suf,
  ...p
}: {
  label: string;
  pre?: string;
  suf?: string;
} & React.ComponentProps<"input">) =>
  pre || suf ? (
    <div className="usa-input-group margin-top-0 min-w-32">
      {pre && (
        <div className="usa-input-prefix" aria-hidden="true">
          {pre}
        </div>
      )}
      <Input aria-label={label} {...p} />
      {suf && (
        <div className="usa-input-suffix" aria-hidden="true">
          {suf}
        </div>
      )}
    </div>
  ) : (
    <Input className="margin-top-0 min-w-24" aria-label={label} {...p} />
  );

/** Lets budget staff try a different error rate or caseload and see the jurisdiction's benefit and administrative share, then download the result as a spreadsheet file. */
type TierResult = { inForce: boolean; sharePct?: number; tier?: string } | null;
interface Scenarios {
  csv: string;
  rows: {
    name: string;
    fiscalYear: number;
    benefitSharePct: number;
    tier: string;
    stateBenefitCost: number;
    stateAdminCost: number;
    stateAdminSharePct: number;
    stateTotal: number;
    changeFromFirst: number;
  }[];
}
interface PaymentRateData {
  fiscalYear: number;
  computed: {
    rate: number | null;
    overRate: number;
    underRate: number;
    completed: number;
    missingFrames?: string[];
  };
  published: {
    state?: { pct: number } | null;
    national?: { pct: number } | null;
  };
  costShare: { computed: TierResult; published: TierResult };
}

function WhatIf({ fy }: { fy: string }) {
  // The year this rate sets the benefit share for: 3 fiscal years later (7 USC 2013(a)(2)(B)(ii)).
  const paid = String(Number(fy) + 3);
  const [rows, setRows] = useState<Row[]>([
    blank("Current", paid),
    blank("What if", paid),
  ]);
  const [out, setOut] = useState<Scenarios | null>(null);
  const set = (i: number, k: keyof Row, v: string) =>
    setRows(rows.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const ready = rows.every(
    (r) =>
      r.name.trim() &&
      /^\d{4}$/.test(r.fiscalYear) &&
      r.per !== "" &&
      r.benefits !== "" &&
      r.admin !== "",
  );
  const chk = useCheck([
    [
      "rows",
      ready,
      "Fill in every box for each scenario. The fiscal year has 4 digits, for example 2027",
    ],
  ]);
  const run = chk.submit(async () => {
    try {
      const scenarios = rows.map((r) => ({
        name: r.name.trim(),
        fiscalYear: Number(r.fiscalYear),
        perPercent: Number(r.per),
        benefitCosts: Math.round(Number(r.benefits) * 100),
        adminCosts: Math.round(Number(r.admin) * 100),
      }));
      setOut(
        await api<Scenarios>("POST", "/api/cost-share/scenarios", {
          scenarios,
        }),
      );
    } catch (e) {
      toast.error((e as Error).message);
    }
  });
  const download = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([out!.csv], { type: "text/csv" }));
    a.download = "cost-share-scenarios.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <Panel
      title="What-if scenarios"
      hint="Try a different error rate or caseload. Benefit sharing starts with fiscal year 2030. Each year uses the error rate from 3 fiscal years before. The jurisdiction pays 75% of administrative costs from fiscal year 2027. Type costs in dollars for the whole year."
      className="mb-4"
    >
      <Form onSubmit={run} check={chk}>
        <div
          id={chk.id("rows")}
          tabIndex={-1}
          className={
            chk.err("rows")
              ? "usa-form-group usa-form-group--error margin-top-0 min-w-0"
              : "min-w-0"
          }
        >
          {chk.err("rows") && (
            <span className="usa-error-message">Error: {chk.err("rows")}</span>
          )}
          <div className="overflow-x-auto">
            <Table aria-label="What-if scenarios to work out">
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Fiscal year</TableHead>
                  <TableHead>Error rate</TableHead>
                  <TableHead>Benefit costs</TableHead>
                  <TableHead>Administrative costs</TableHead>
                  <TableHead>
                    <span className="sr-only">Remove</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    <TableCell>
                      <Cell
                        label={`Name, scenario ${i + 1}`}
                        value={r.name}
                        onChange={(e) => set(i, "name", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Cell
                        label={`Fiscal year, scenario ${i + 1}`}
                        inputMode="numeric"
                        value={r.fiscalYear}
                        onChange={(e) => set(i, "fiscalYear", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Cell
                        label={`Error rate in percent, scenario ${i + 1}`}
                        suf="%"
                        type="number"
                        min={0}
                        step="0.01"
                        value={r.per}
                        onChange={(e) => set(i, "per", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Cell
                        label={`Benefit costs in dollars, scenario ${i + 1}`}
                        pre="$"
                        type="number"
                        min={0}
                        value={r.benefits}
                        onChange={(e) => set(i, "benefits", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      <Cell
                        label={`Administrative costs in dollars, scenario ${i + 1}`}
                        pre="$"
                        type="number"
                        min={0}
                        value={r.admin}
                        onChange={(e) => set(i, "admin", e.target.value)}
                      />
                    </TableCell>
                    <TableCell>
                      {rows.length > 1 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          aria-label={`Remove scenario ${i + 1}`}
                          onClick={() =>
                            setRows(rows.filter((_, j) => j !== i))
                          }
                        >
                          Remove
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
        <Actions>
          {rows.length < 8 && (
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                setRows([
                  ...rows,
                  blank(`What if ${rows.length}`, rows[0].fiscalYear),
                ])
              }
            >
              Add a scenario
            </Button>
          )}
          <Button type="submit">Work it out</Button>
        </Actions>
      </Form>
      {out && (
        <div className="mt-4">
          <div className="overflow-x-auto">
            <Table aria-label="What-if results">
              <TableHeader>
                <TableRow>
                  {[
                    "Scenario",
                    "Benefit share",
                    "Jurisdiction benefit cost",
                    "Jurisdiction administrative cost",
                    "Jurisdiction total",
                    "Change from first",
                  ].map((h) => (
                    <TableHead key={h}>{h}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {out.rows.map((r) => (
                  <TableRow key={r.name}>
                    <TableCell>
                      {r.name} ({r.fiscalYear})
                    </TableCell>
                    <TableCell>
                      {r.benefitSharePct}% ({r.tier})
                    </TableCell>
                    <TableCell>{money(r.stateBenefitCost)}</TableCell>
                    <TableCell>
                      {money(r.stateAdminCost)} ({r.stateAdminSharePct}%)
                    </TableCell>
                    <TableCell>
                      <b>{money(r.stateTotal)}</b>
                    </TableCell>
                    <TableCell>
                      {r.changeFromFirst === 0
                        ? "None"
                        : `${r.changeFromFirst > 0 ? "+" : "-"}${money(Math.abs(r.changeFromFirst))}`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <Actions>
            <Button type="button" variant="outline" onClick={download}>
              Download spreadsheet file
            </Button>
          </Actions>
        </div>
      )}
    </Panel>
  );
}

/** The number of active cases in a sample month. The rate weights each month's finished reviews by it, so a month without it blocks the rate. Shown to people who manage the sample, under the message that names the months. The server checks the permission again. */
function ActiveCaseCount({
  months,
  onSaved,
}: {
  months: string[];
  onSaved: () => void;
}) {
  const [month, setMonth] = useState("");
  const [count, setCount] = useState("");
  const chosen = months.includes(month) ? month : months[0];
  const size = Number(count.trim());
  const chk = useCheck([
    [
      "count",
      /^\d+$/.test(count.trim()) && size >= 1 && size <= 5_000_000,
      "Enter the number of active cases as a whole number from 1 to 5,000,000",
    ],
  ]);
  const save = chk.submit(async () => {
    try {
      await api("PUT", "/api/sample/frames", {
        sampleMonth: chosen,
        caseType: "Active",
        universeSize: size,
      });
      toast.success(`Saved the count for ${fmtM(chosen)}.`);
      setCount("");
      onSaved();
    } catch (e) {
      toast.error((e as Error).message);
    }
  });
  return (
    <Panel
      title="Add the number of active cases"
      hint="The rate needs this number for each month with finished reviews. Enter one month at a time."
      className="mb-4"
    >
      <Form onSubmit={save} check={chk}>
        <PickField
          label="Sample month"
          value={chosen}
          onChange={setMonth}
          options={months.map((m) => ({ value: m, label: fmtM(m) }))}
          placeholder={null}
          className="w-full sm:w-64"
        />
        <TextField
          id={chk.id("count")}
          label="Active cases that month"
          hint="The count of active cases the jurisdiction had that month, as a whole number."
          value={count}
          onChange={(e) => setCount(e.target.value)}
          inputMode="numeric"
          error={chk.err("count")}
          className="w-full sm:w-64"
        />
        <Actions>
          <Button type="submit" aria-disabled={chk.busy}>
            Save the count
          </Button>
        </Actions>
      </Form>
    </Panel>
  );
}

/** Turns a sample plan field name such as "sampleSize" into "Sample size". */
const planLabel = (k: string) => {
  const t = k
    .replace(/([A-Z])/g, " $1")
    .replace(/_/g, " ")
    .trim()
    .toLowerCase();
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** One line for a cost-share result: no rate yet, not in force, or the jurisdiction's share and tier. */
const tierText = (t: TierResult) =>
  t === null
    ? "No rate yet, so no tier applies."
    : !t.inForce
      ? "Cost sharing is not in force this year."
      : `A rate at this level means a ${t.sharePct}% share of benefit costs (tier ${t.tier}).`;
/** Why no rate is shown: the months with no count of active cases, named, or no finished reviews at all. People who manage the sample are pointed to the form below; others are told who to ask. */
const noRate = (missing: string[], canEnter: boolean) =>
  missing.length
    ? `No rate is shown. ${missing.map(fmtM).join(", ")} ${missing.length === 1 ? "has" : "have"} finished reviews but no count of active cases. ${canEnter ? "Enter the count below." : `Ask a person who manages the sample to add the count for ${missing.length === 1 ? "that month" : "those months"}.`} A rate built on a guessed count would look right and be wrong.`
    : "No rate is shown. No finished reviews with benefits issued are on file for this year yet.";

/** The jurisdiction's own weighted payment error rate beside the published jurisdiction and national rates, the review results, the cost-share tier, what-if scenarios and the sample plan. */
export default function PaymentRate() {
  const [tab, setTab] = useUrlTab("results", ["results", "agreement"]);
  const [fy, setFy] = useState(String(fy0()));
  const ok = /^\d{4}$/.test(fy);
  const rate = useApi<PaymentRateData>(
    ok ? `/api/payment-error-rate?fy=${fy}` : null,
    [fy],
  );
  const plan = useApi<Record<string, unknown>>(
    ok ? `/api/sample/plan?fy=${fy}&caseType=Active` : null,
    [fy],
  );
  return (
    <>
      <PageHead
        title="Payment error rate"
        sub={`The jurisdiction's own error rate from its QC sample (${cite("payment_error_rate")}). The Food and Nutrition Administration (FNA, formerly FNS) sets the official rate.`}
      />
      <TextField
        label="Federal fiscal year"
        hint="October to September. For example 2026."
        value={fy}
        onChange={(e) => setFy(e.target.value)}
        className="mb-4 w-full sm:w-48"
        inputMode="numeric"
        error={
          ok ? undefined : "Enter the fiscal year as 4 digits, for example 2026"
        }
      />
      {rate.loading ? (
        <Loading />
      ) : rate.error ? (
        <ErrorBox e={rate.error} />
      ) : (
        rate.data &&
        (() => {
          const r = rate.data;
          const c = r.computed;
          return (
            <>
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <Stat
                  label="Jurisdiction's own rate (overissued plus underissued)"
                  value={c.rate === null ? "No rate yet" : pct(c.rate)}
                  tone={c.rate === null ? "warn" : undefined}
                  note={
                    c.rate === null
                      ? "Reason below"
                      : `${c.completed} finished ${c.completed === 1 ? "review" : "reviews"}`
                  }
                />
                {c.rate !== null && (
                  <>
                    <Stat label="Overissuance" value={pct(c.overRate)} />
                    <Stat label="Underissuance" value={pct(c.underRate)} />
                  </>
                )}
                <Stat
                  label="Published jurisdiction rate"
                  value={
                    r.published.state
                      ? `${r.published.state.pct}%`
                      : "Not published"
                  }
                  note={
                    r.published.national
                      ? `National ${r.published.national.pct}%`
                      : "National not published"
                  }
                />
              </div>
              {c.rate === null && (
                <Banner tone="warn">
                  {noRate(c.missingFrames ?? [], has("sample:manage"))}
                </Banner>
              )}
              {c.rate === null &&
                (c.missingFrames?.length ?? 0) > 0 &&
                has("sample:manage") && (
                  <ActiveCaseCount
                    months={c.missingFrames!}
                    onSaved={() => void rate.reload()}
                  />
                )}
              <SummaryBox title="Not the official rate">
                <p>
                  This is the jurisdiction's own rate from its sample. FNA sets
                  the official payment error rate after its own re-review (
                  {cite("payment_error_rate")}(b)(2)).
                </p>
              </SummaryBox>
              <Disclosure
                summary="How this rate is worked out"
                className="mb-4"
              >
                <p className="text-base">
                  Each finished review stands for the cases it was drawn from in
                  its sample month. The count of active cases that month sets
                  that weight. The rate is the weighted error dollars over the
                  weighted dollars issued.
                </p>
                <p className="mt-2 text-base">
                  FNA then adjusts the jurisdiction's rate using its own
                  re-review findings ({cite("payment_error_rate")}(b)(2)). This
                  platform does not hold those findings, so it shows the
                  jurisdiction's rate before that adjustment.
                </p>
              </Disclosure>
            </>
          );
        })()
      )}
      <Tabs value={tab} onValueChange={setTab} className="mb-4">
        <TabsList className="mb-3 flex h-auto flex-wrap justify-start">
          <TabsTrigger value="results">Agency review results</TabsTrigger>
          <TabsTrigger value="agreement">
            Agency and Regional Office agreement
          </TabsTrigger>
        </TabsList>
        <TabsContent value="results">
          <ReviewResults />
          <div className="mt-6">
            <ErrorRateForecast />
          </div>
        </TabsContent>
        <TabsContent value="agreement">
          <FederalAgreement />
        </TabsContent>
      </Tabs>
      {rate.data && (
        <Panel
          title="Cost-share tier"
          hint="Jurisdiction cost sharing of benefits starts in fiscal year 2030 (October 1, 2029). Each year uses the error rate from 3 fiscal years before."
          className="mb-4"
        >
          {rate.data.costShare.computed?.inForce === false ? (
            <p className="text-base">
              Not in force for fiscal year {rate.data.fiscalYear}.
            </p>
          ) : (
            <dl className="grid grid-cols-1 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
              <dt className="text-muted-foreground">
                The jurisdiction's own rate
              </dt>
              <dd>{tierText(rate.data.costShare.computed)}</dd>
              <dt className="text-muted-foreground">Published rate</dt>
              <dd>{tierText(rate.data.costShare.published)}</dd>
            </dl>
          )}
        </Panel>
      )}
      {ok && <WhatIf key={fy} fy={fy} />}
      <Panel title="Sample plan (Active cases)">
        {plan.loading ? (
          <Loading />
        ) : plan.error ? (
          <Empty>{plan.error.message}</Empty>
        ) : !plan.data ? (
          <Empty>No sample plan has been set for this year yet.</Empty>
        ) : (
          <>
            {typeof plan.data.undersampleNotice === "string" && (
              <Banner tone="warn">{plan.data.undersampleNotice}</Banner>
            )}
            {typeof plan.data.offListNotice === "string" && (
              <Banner tone="warn">{plan.data.offListNotice}</Banner>
            )}
            <dl
              aria-label="Sample plan for Active cases"
              className="grid grid-cols-1 gap-y-1 text-sm sm:grid-cols-[14rem_1fr]"
            >
              {Object.entries(plan.data)
                .filter(
                  ([k, v]) => typeof v !== "object" && !k.endsWith("Notice"),
                )
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted-foreground">{planLabel(k)}</dt>
                    <dd>{String(v)}</dd>
                  </div>
                ))}
            </dl>
          </>
        )}
      </Panel>
    </>
  );
}
