// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the QC director start page in the built app: the sections in order, the payment error rate with "No rate yet" and the reason when no count of active cases is loaded, the chart of finished reviews with an error by month with each month's Wilson range and the forecast, the ranked error elements, the corrective action plans by status, the Federal upload file status before and after a file is made, the next step for a file that waits for approval, every chart beside its table with the same values (reachable from the keyboard), the chart colors coming from each design's tokens, and no horizontal scroll on a phone, in the QC Standard and Harbor designs.
 * @module start_director_ui.browser
 * @remarks
 * Data handled: isolated test records only - made-up review counts, months, error elements and plan statuses.
 * Access: normal test sign-in as a QC director; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { chromium, type Locator, type Page } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { stageMarks } from "../server/domain/stages.js";
import { todayYmd } from "../server/domain/deadlines.js";
import { ELNAME } from "../server/domain/codes.js";
import { forecastErrorRate } from "../server/domain/error_rate_forecast.js";
import { NO_COUNT_FORECAST } from "../portal/lib/director_start.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

/** Made-up finished reviews, oldest month first: how many were reviewed and how many had an error. The 8 months end with the month before today. The forecast needs 8 months of at least 20 cases to check full windows two months ahead, and the first 2 months have no error so the 22 error cases below stay the same. */
const COUNTS = [
  { cases: 20, errors: 0 },
  { cases: 20, errors: 0 },
  { cases: 25, errors: 2 },
  { cases: 25, errors: 3 },
  { cases: 30, errors: 3 },
  { cases: 30, errors: 4 },
  { cases: 40, errors: 4 },
  { cases: 40, errors: 6 },
];
/** What the chart's table must say for each month of COUNTS, worked out by hand: the rate, and the 95 percent Wilson range for that many cases. */
const EXPECTED_STATS = [
  ["0.0%", "0.0% to 16.1%"],
  ["0.0%", "0.0% to 16.1%"],
  ["8.0%", "2.2% to 25.0%"],
  ["12.0%", "4.2% to 30.0%"],
  ["10.0%", "3.5% to 25.6%"],
  ["13.3%", "5.3% to 29.7%"],
  ["10.0%", "4.0% to 23.1%"],
  ["15.0%", "7.1% to 29.1%"],
];
const shiftMonth = (ym: string, by: number) => {
  const [y, m] = ym.split("-").map(Number);
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`;
};
const monthLabel = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
};
/** The error element found in each error case, in order: 12 of 311, 5 of 363 and 5 of 520 across the 22 error cases. */
const ELEMENT_CYCLE = [311, 311, 363, 520];
const PLANS = [
  ["draft", null],
  ["submitted", null],
  ["approved", null],
  ["in_progress", "2000-01-01"],
  ["in_progress", "2999-01-01"],
  ["in_progress", "2999-02-01"],
  ["closed", "2000-01-01"],
  ["closed", null],
  ["withdrawn", null],
] as const;

const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

test("the director start page charts the payment error rate, error elements and corrective actions, shows the Federal upload file status and gives every chart a table", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const marks = stageMarks(e.cfg);
  const fiscalYearOf = (ym: string) => {
    const [y, m] = ym.split("-").map(Number);
    return m >= 10 ? y + 1 : y;
  };
  const today = todayYmd(e.cfg.accountManagement.workHours.timeZone);
  const fy = fiscalYearOf(today);
  const thisMonth = today.slice(0, 7);
  const MONTHS = COUNTS.map((c, i) => {
    const month = shiftMonth(thisMonth, i - COUNTS.length);
    return { ...c, month, label: monthLabel(month) };
  });
  const EXPECTED_ROWS = MONTHS.map((m, i) => [
    m.label,
    String(m.cases),
    String(m.errors),
    ...EXPECTED_STATS[i],
  ]);

  // Finished, sent reviews: the case data of the scenario case, copied for each review.
  const fixture = (
    await e.db.query<{ data: string }>(
      "SELECT data FROM cases WHERE agency_id=$1 LIMIT 1",
      [e.cfg.agencyId],
    )
  ).rows[0].data;
  let serial = 0;
  let errorSerial = 0;
  for (const m of MONTHS)
    for (let i = 0; i < m.cases; i++) {
      serial += 1;
      const isError = i < m.errors;
      const data = JSON.parse(fixture) as { findings: unknown[] };
      data.findings = isError
        ? [
            {
              elem: ELEMENT_CYCLE[errorSerial++ % ELEMENT_CYCLE.length],
              nature: 1,
              cause: 1,
              finding: 4,
              amount: 5000,
              discovery: 1,
              verified: 1,
              occurrence: 1,
            },
          ]
        : [];
      await e.db.query(
        `INSERT INTO cases (id, agency_id, review_no, case_number, case_type, sample_month, office, stage, due_date, data, item8, error_amount, disposition, kind)
         VALUES ($1,$2,$3,$4,'Active',$5,'Test County',$6,'2999-01-01',$7,$8,$9,'1','qc')`,
        [
          randomUUID(),
          e.cfg.agencyId,
          String(880000 + serial),
          `TST-DIR-${serial}`,
          m.month,
          marks.released,
          JSON.stringify(data),
          isError ? 4 : 2,
          isError ? 5000 : 0,
        ],
      );
    }
  const total = MONTHS.reduce((t, m) => t + m.cases, 0);
  const errorCases = MONTHS.reduce((t, m) => t + m.errors, 0);
  assert.equal(errorCases, 22);
  for (const [status, due] of PLANS)
    await e.db.query(
      "INSERT INTO corrective_actions (id, agency_id, title, status, due, created_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        randomUUID(),
        e.cfg.agencyId,
        `Test plan ${status}`,
        status,
        due,
        scenario.ids.director,
      ],
    );
  // What the server forecasts from these months: the page must show it unchanged.
  const forecast = forecastErrorRate(
    MONTHS.map((m) => ({ month: m.month, cases: m.cases, errors: m.errors })),
    thisMonth,
  );
  assert.ok(forecast.rate !== null && forecast.range !== null);
  const forecastRow = [
    `${monthLabel(forecast.forMonth!)} (forecast)`,
    NO_COUNT_FORECAST,
    NO_COUNT_FORECAST,
    pct(forecast.rate),
    `${pct(forecast.range.low!)} to ${pct(forecast.range.high!)}`,
  ];

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const jar = await e.signin(scenario.emails.director, scenario.password);
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = jar.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: jar.cookie!.slice(0, cut),
        value: jar.cookie!.slice(cut + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));
    const screenshots = "generated-artifacts/reports/verification";
    mkdirSync(screenshots, { recursive: true });

    const me = (
      await e.app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { cookie: jar.cookie! },
      })
    ).json<{ menu: { start: string } | null }>();
    assert.equal(me.menu?.start, "director");

    const figure = (name: string) =>
      page.getByRole("figure", { name, exact: true });
    const section = (name: string) =>
      page.locator("section.workspace-panel", {
        has: page.getByRole("heading", { name, exact: true, level: 2 }),
      });
    /** The table of a chart, opened from the keyboard: focus "Show as table" and press Enter. Returns its body rows as text. */
    const tableOf = async (chart: Locator) => {
      const summary = chart.locator("summary");
      const table = chart.getByRole("table");
      if (!(await table.isVisible())) {
        await summary.focus();
        await page.keyboard.press("Enter");
      }
      await table.waitFor();
      const rows = chart.locator("tbody tr");
      const out: string[][] = [];
      for (let i = 0; i < (await rows.count()); i++)
        out.push(
          (await rows.nth(i).locator("td").allTextContents()).map((c) =>
            c.trim(),
          ),
        );
      return out;
    };
    /** The values of each element of `list`, read through attributes and text so no browser types are needed. */
    const attr = async (l: Locator, name: string) =>
      (await l.getAttribute(name)) ?? "";
    const noOverflow = async (what: string) =>
      assert.equal(
        await page.evaluate(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `no horizontal overflow: ${what}`,
      );
    const seriesColor = async (p: Page) =>
      await p.evaluate<{ token: string; line: string }>(`(() => {
        const probe = document.createElement('span');
        probe.style.color = 'var(--color-action)';
        document.body.append(probe);
        const token = getComputedStyle(probe).color;
        probe.remove();
        const path = document.querySelector('figure svg path[fill="none"]');
        return {token, line: getComputedStyle(path).stroke};
      })()`);

    const lines = ["Active reviews", "Negative reviews"];
    for (const design of ["qc-standard", "harbor"]) {
      await e.db.query(
        `INSERT INTO agency_design_system (agency_id, design_system_id) VALUES ($1, $2)
         ON CONFLICT (agency_id) DO UPDATE SET design_system_id = EXCLUDED.design_system_id`,
        [e.cfg.agencyId, design],
      );
      for (const [width, height] of [
        [1280, 900],
        [390, 844],
      ]) {
        await page.setViewportSize({ width, height });
        await page.goto(`${BASE_URL}/#/`);
        await page.reload();
        await page.locator(`html[data-design-system="${design}"]`).waitFor();
        const rate = figure("Finished reviews with an error, by month");
        await rate.waitFor();
        await figure("Error elements, most often found first").waitFor();
        await figure("Corrective action plans by status").waitFor();
        await page
          .getByRole("heading", { name: "More pages", exact: true })
          .waitFor();

        // The headings come in the owner's order.
        const headings = await page
          .getByRole("heading", { level: 2 })
          .allInnerTexts();
        const order = [
          "Your next step",
          "Payment error rate",
          "Error elements",
          "Corrective actions",
          "Federal upload file",
          "Responsibilities configured for your roles",
          "More pages",
        ].map((h) => headings.indexOf(h));
        assert.ok(
          order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])),
          `sections in order, found: ${headings.join(" | ")}`,
        );

        // No count of active cases is loaded, so there is no rate and the page says why. It never shows 0%.
        const payment = section("Payment error rate");
        const own = payment.locator(".workspace-stat", {
          hasText: "Jurisdiction's own rate",
        });
        const ownText = (await own.innerText()).replace(/\s+/g, " ");
        assert.match(ownText, /^Jurisdiction's own rate No rate yet /);
        // The server names the months of this fiscal year that have reviews and no count.
        const missing = MONTHS.filter((m) => fiscalYearOf(m.month) === fy).map(
          (m) => m.label,
        );
        assert.equal(
          ownText,
          missing.length
            ? `Jurisdiction's own rate No rate yet The count of active cases is missing for ${missing.join(", ")}. A person who manages the sample can add it on the Payment error rate page.`
            : "Jurisdiction's own rate No rate yet No finished reviews with benefits issued are on file for this fiscal year.",
        );
        assert.doesNotMatch(ownText, /0\.00%/);
        // The sandbox has no published jurisdiction rate in any year looked at. The page names what it looked at and the year of any national rate it found.
        const published = payment.locator(".workspace-stat", {
          hasText: "Published jurisdiction rate",
        });
        await published.getByText("Not published", { exact: true }).waitFor();
        assert.match(
          (await published.innerText()).replace(/\s+/g, " "),
          new RegExp(
            `Published jurisdiction rate Not published None for fiscal year ${fy} or the 3 years before it\\. National (not published|\\d+(\\.\\d+)?% \\(fiscal year \\d{4}\\))$`,
          ),
        );

        // The chart: one mark for each month and one for the forecast, each with its own range.
        const gs = rate.locator("svg g[data-month]");
        const marksOnChart: {
          month: string;
          rate: number;
          low: number;
          high: number;
          forecast: boolean;
        }[] = [];
        for (let i = 0; i < (await gs.count()); i++) {
          const g = gs.nth(i);
          marksOnChart.push({
            month: await attr(g, "data-month"),
            rate: Number(await attr(g, "data-rate")),
            low: Number(await attr(g, "data-low")),
            high: Number(await attr(g, "data-high")),
            forecast: (await attr(g, "data-forecast")) === "true",
          });
        }
        assert.equal(marksOnChart.length, MONTHS.length + 1);
        assert.deepEqual(
          marksOnChart.map((m) => m.month),
          [...MONTHS.map((m) => m.month), forecast.forMonth],
        );
        assert.deepEqual(
          marksOnChart.map((m) => m.forecast),
          [...MONTHS.map(() => false), true],
        );
        // The server's forecast and range reach the chart unchanged.
        const f = marksOnChart[MONTHS.length];
        assert.equal(f.rate, forecast.rate);
        assert.equal(f.low, forecast.range.low);
        assert.equal(f.high, forecast.range.high);

        // The table has the same values as the chart, month for month.
        const rows = await tableOf(rate);
        assert.deepEqual(rows, [...EXPECTED_ROWS, forecastRow]);
        marksOnChart.forEach((m, i) => {
          assert.equal(rows[i][3], pct(m.rate), `rate in row ${i + 1}`);
          assert.equal(
            rows[i][4],
            `${pct(m.low)} to ${pct(m.high)}`,
            `range in row ${i + 1}`,
          );
        });
        // The values written on the chart are the last month and the forecast.
        assert.equal(
          await rate.locator('svg text[data-label="latest"]').textContent(),
          "15.0%",
        );
        assert.equal(
          await rate.locator('svg text[data-label="forecast"]').textContent(),
          pct(forecast.rate),
        );
        // The two value labels do not touch each other and stay inside the chart.
        const boxOf = async (selector: string) => {
          const b = await rate.locator(selector).boundingBox();
          assert.ok(b, `${selector} has a box`);
          return b;
        };
        const latest = await boxOf('svg text[data-label="latest"]');
        const next = await boxOf('svg text[data-label="forecast"]');
        const frame = await boxOf('svg[role="img"]');
        const apart =
          latest.x + latest.width <= next.x ||
          next.x + next.width <= latest.x ||
          latest.y + latest.height <= next.y ||
          next.y + next.height <= latest.y;
        assert.ok(
          apart,
          `value labels overlap at ${width}px in ${design}: ${JSON.stringify([latest, next])}`,
        );
        for (const b of [latest, next])
          assert.ok(
            b.x >= frame.x &&
              b.x + b.width <= frame.x + frame.width &&
              b.y >= frame.y &&
              b.y + b.height <= frame.y + frame.height,
            `a value label sits inside the chart at ${width}px in ${design}`,
          );
        assert.equal(
          await page.evaluate(
            "getComputedStyle(document.querySelector('figure svg text[data-label=\"latest\"]')).fontSize",
          ),
          "14px",
          "chart text is 14px, not shrunk with the chart",
        );
        await rate
          .getByText(
            `was ${pct(0.15)} (6 of 40). ${monthLabel(forecast.forMonth!)} is a forecast of ${pct(forecast.rate)}`,
            { exact: false },
          )
          .waitFor();
        // The forecast says what the existing forecast says: method and range; weak evidence is named.
        await payment
          .getByText(`Method: ${forecast.methodLabel}.`, { exact: false })
          .waitFor();
        await payment
          .getByText(
            `${monthLabel(forecast.forMonth!)}: planning estimate ${pct(forecast.rate)}.`,
            { exact: false },
          )
          .waitFor();
        await payment
          .getByText(`The months in the chart hold ${total} finished reviews`, {
            exact: false,
          })
          .waitFor();
        const box = await rate.locator('svg[role="img"]').boundingBox();
        assert.ok(box && box.x + box.width <= width, "the chart fits the page");

        // Error elements: ranked, with count and share, and the same values in the table.
        const elements = figure("Error elements, most often found first");
        const items = elements.locator("li[data-bar]");
        const bars: (string | number)[][] = [];
        for (let i = 0; i < (await items.count()); i++) {
          const v = items.nth(i).locator("[data-value]");
          bars.push([
            await attr(items.nth(i), "data-bar"),
            Number(await attr(v, "data-value")),
            (await v.textContent()) ?? "",
          ]);
        }
        assert.deepEqual(bars, [
          ["311", 12, "12 (55%)"],
          ["363", 5, "5 (23%)"],
          ["520", 5, "5 (23%)"],
        ]);
        assert.deepEqual(await tableOf(elements), [
          [`311 ${ELNAME["311"]}`, "12", "55%", "$600"],
          [`363 ${ELNAME["363"]}`, "5", "23%", "$250"],
          [`520 ${ELNAME["520"]}`, "5", "23%", "$250"],
        ]);
        await elements
          .getByText(
            `311 ${ELNAME["311"]} was found most often: 12 times, 55% of 22 elements found, in 22 of ${total} finished reviews with an error.`,
            { exact: true },
          )
          .waitFor();

        // Corrective actions: open and past-due counts, bars and table agree.
        const actions = section("Corrective actions");
        assert.equal(
          (await actions.locator(".workspace-stat").allInnerTexts())
            .map((t) => t.replace(/\s+/g, " "))
            .join(" | "),
          "Open plans 6 of 9 plans | Past the due date 1 of 6 open plans",
        );
        const plans = figure("Corrective action plans by status");
        const planItems = plans.locator("li[data-bar]");
        const planBars: string[][] = [];
        for (let i = 0; i < (await planItems.count()); i++)
          planBars.push([
            (await planItems.nth(i).locator("span").first().textContent()) ??
              "",
            (await planItems.nth(i).locator("[data-value]").textContent()) ??
              "",
          ]);
        const planRows = [
          ["Draft", "1"],
          ["Waiting for approval", "1"],
          ["Approved", "1"],
          ["In progress", "3"],
          ["Closed", "2"],
          ["Withdrawn", "1"],
        ];
        assert.deepEqual(planBars, planRows);
        assert.deepEqual(await tableOf(plans), planRows);

        // The Federal upload file: nothing made yet, said plainly.
        const upload = section("Federal upload file");
        const status = upload.getByRole("term");
        assert.deepEqual(await status.allInnerTexts(), lines);
        assert.equal(
          await upload
            .getByText(`No upload file is made for fiscal year ${fy}.`)
            .count(),
          2,
        );
        assert.equal(await upload.getByText("No file yet").count(), 2);

        // The chart colors come from the theme tokens: the line wears the action color the page itself resolves.
        const color = await seriesColor(page);
        assert.ok(color.token.startsWith("rgb"), color.token);
        assert.equal(
          color.line,
          color.token,
          "the line wears the action token",
        );

        await rate.locator('svg[role="img"]').screenshot({
          path: `${screenshots}/start-director-chart-${design}-${width}.png`,
        });
        await noOverflow(`${width}px in ${design}`);
        await page.screenshot({
          path: `${screenshots}/start-director-${design}-${width}.png`,
          fullPage: true,
        });
      }
    }
    // A file made and waiting for approval becomes the next step, and the status line says how many reviews are in it.
    await e.db.query(
      `INSERT INTO transmittals (id, agency_id, fiscal_year, case_type, review_count, file_text, file_hash, status, created_by)
       VALUES ($1,$2,$3,'Active',$4,'test file','test-hash','drafted',$5)`,
      [randomUUID(), e.cfg.agencyId, fy, total, scenario.ids.director],
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    const step = page.getByRole("region", { name: "Your next step" });
    await step
      .getByText("1 Federal upload file is waiting for approval", {
        exact: true,
      })
      .waitFor();
    const upload = section("Federal upload file");
    await upload
      .getByText(`Waiting for approval. ${total} reviews in the file.`, {
        exact: true,
      })
      .waitFor();
    await upload
      .getByText(`No upload file is made for fiscal year ${fy}.`)
      .waitFor();
    await step
      .getByRole("button", { name: "Open Federal upload file", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Federal upload file", exact: true })
      .waitFor();

    // Verify Corrective actions KPI cards, quick filters, and phone responsiveness.
    await page.goto(`${BASE_URL}/#/corrective-actions`);
    const planFilters = page.getByRole("group", { name: "Quick plan filter" });
    await planFilters.waitFor();
    await planFilters.getByRole("button", { name: /^Past due\b/ }).click();
    await page.getByText("Showing 1 of 9 plans", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByText("Showing 9 of 9 plans", { exact: true }).waitFor();
    await page.screenshot({
      path: `${screenshots}/director-corrective-actions-1280.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await noOverflow("Corrective actions at 390px");

    // Verify Payment error rate phone responsiveness.
    await page.goto(`${BASE_URL}/#/payment-error-rate`);
    await page
      .getByRole("heading", { name: "Payment error rate", exact: true })
      .waitFor();
    await noOverflow("Payment error rate at 390px");

    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
