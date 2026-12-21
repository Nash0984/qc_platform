// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the policy staff start page in the built app: the sections in order, the rules in force by program with the rules that cite the Code of Federal Regulations first and each citation as the rule record gives it, the counts and what stands behind them, the rules that end soon and the rules that ended with no later version, the rule changes that wait, the next step, "More pages", a read-only account that sees no rule change and makes no request for one, and no horizontal scroll on a phone, in the QC Standard and Harbor designs.
 * @module start_policy_ui.browser
 * @remarks
 * Data handled: invented rule records and isolated test accounts only.
 * Access: normal test sign-in as policy staff (config:read, param:propose) and, in the training agency, as read-only policy staff; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { chromium, type Locator, type Page } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { addDays, todayYmd } from "../server/domain/deadlines.js";
import { readRuleFiles } from "../server/rules/store.js";
import type { RuleRecord } from "../server/rules/types.js";

type Env = Awaited<ReturnType<typeof apiEnv>>;
type Jar = Awaited<ReturnType<Env["signin"]>>;
/** A rule version as /api/rules/:id sends it: the record with the server's own marks, which a proposal leaves out. */
type ServedRule = RuleRecord & {
  inForce: boolean;
  hash: string;
  problems: unknown;
};

const SCREENSHOTS = "generated-artifacts/reports/verification";
/** Dates as the page writes them: "Dec 6, 2026". */
const said = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
/** A long citation with an address that has no spaces, which must wrap on a phone. */
const LONG_CITATION =
  "7 CFR 273.10(c) (Cornell LII mirror, read 2026-10-10: https://www.law.cornell.edu/cfr/text/7/273.10#p-273.10(c)(1)(i)(A)-and-then-a-very-long-unbroken-address-part)";

/** Made-up rule records, their dates counted from today so the test holds on any day. */
function fixture(today: string): RuleRecord[] {
  const base = readRuleFiles().find(
    ({ rule }) => rule.id === "snap.param.shelter_threshold_pct",
  )?.rule;
  assert.ok(base, "the test source record must exist");
  const make = (
    n: string,
    title: string,
    citation: string,
    over: {
      program?: string;
      jurisdiction?: string;
      from?: string;
      to?: string;
    } = {},
  ): RuleRecord => ({
    ...base,
    id: `test.policy.${n}`,
    title,
    program: over.program ?? "Test SNAP",
    jurisdiction: over.jurisdiction ?? "US",
    value: 50,
    effective: {
      from: over.from ?? addDays(today, -400),
      ...(over.to ? { to: over.to } : {}),
    },
    source: { ...base.source, tier: 2, citation },
  });
  return [
    // Seven rules in force with no end: four cite a CFR section.
    make("a", "Standard deduction", "7 CFR 273.9(d)(1)"),
    make("b", "Verification limit", "7 CFR 273.2(f)"),
    make("c", "Income test", "7 CFR 273.10(e)"),
    make("d", "Variance exclusion", "7 CFR 275.12(d)"),
    make(
      "e",
      "Computation sheet line",
      "FNS-380 Quality Control Computation Sheet",
    ),
    make("f", "Broad-based eligibility rule", "FNA chart 2026"),
    make("g", "Handbook rule", "FNS Handbook 310, section 164"),
    // Ends in 5 days, nothing follows: listed under "Ending soon". The citation has a long address.
    make("h", "Shelter limit ends soon", LONG_CITATION, {
      to: addDays(today, 5),
    }),
    // Ends in 10 days but the next version starts the day after: not "ending soon".
    make("i", "Rule that continues", "7 CFR 273.4", { to: addDays(today, 10) }),
    make("i", "Rule that continues, next version", "7 CFR 273.4", {
      from: addDays(today, 11),
    }),
    // Ends in 30 days: outside the 14-day window.
    make("j", "Rule that ends later", "FNA notice 2026", {
      to: addDays(today, 30),
    }),
    // Ended 20 days ago for one jurisdiction and 60 days ago for the Federal one: both lapsed.
    make("k", "Ended twenty days ago", "7 CFR 273.11(a)", {
      jurisdiction: "VA",
      to: addDays(today, -20),
    }),
    make(
      "l",
      "Ended two months ago",
      "FNS State Options Report, 17th Edition",
      {
        to: addDays(today, -60),
      },
    ),
    // Ended 30 days ago but a new version starts in 40 days: waiting, not lapsed.
    make("m", "Waiting for its next version", "7 CFR 273.12", {
      to: addDays(today, -30),
    }),
    make("m", "Waiting for its next version, new", "7 CFR 273.12", {
      from: addDays(today, 40),
    }),
    // Another State's rule that ended: this deployment is Virginia, so the page leaves it out.
    make("p", "Maine rule ended", "7 CFR 273.99", {
      jurisdiction: "ME",
      to: addDays(today, -10),
    }),
    make("n", "Medicaid renewal limit", "42 CFR 435.916(a)(2)", {
      program: "Test Medicaid",
    }),
    make("o", "CHIP renewal limit", "ADPH ALL Kids Monthly Income Guidelines", {
      program: "Test CHIP",
    }),
  ];
}

/**
 * The rules the app needs to start: the delivered rules that have no end date. The server reads them from the database once a fixture is installed.
 * None of them ends, so none ends soon or lapses, and the page counts the ones already in force with the made-up rules.
 */
function appRules(): RuleRecord[] {
  const rules = readRuleFiles()
    .map(({ rule }) => rule)
    .filter((r) => !r.effective.to);
  assert.ok(rules.length > 0);
  return rules;
}
/** The rules of this deployment (Virginia) and the Federal ones. The page leaves the other States out. */
const here = (rules: RuleRecord[]) =>
  rules.filter((r) => r.jurisdiction === "VA" || r.jurisdiction === "US");
/** How many of the delivered rules are in force on a date, and how many of those cite a CFR section (by the words of the citation). */
const appCounts = (rules: RuleRecord[], today: string) => {
  const live = here(rules).filter(
    (r) => r.status === "active" && r.effective.from <= today,
  );
  return {
    inForce: live.length,
    cfr: live.filter((r) => /\bCFR\b/.test(r.source.citation)).length,
  };
};

/** The text of every list item under a heading: its title line, citation line and dates line. */
const itemsOf = async (region: Locator) =>
  (await region.locator("li").allInnerTexts()).map((t) =>
    t.split("\n").filter(Boolean),
  );

async function openPage(
  e: Env,
  jar: Jar,
): Promise<{ page: Page; close: () => Promise<void>; errors: string[] }> {
  const browser = await chromium.launch(pdfBrowserOptions());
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
  return { page, errors, close: () => browser.close() };
}

test("the policy staff start page lists rules by program with CFR citations first, the rules that end soon or ended, and the rule changes that wait", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  mkdirSync(SCREENSHOTS, { recursive: true });
  const e = await apiEnv((c) => {
    c.brand.jurisdictionId = "VA";
  });
  const today = todayYmd(e.cfg.accountManagement.workHours.timeZone);
  assert.equal(e.cfg.workflow.dueSoonDays, 14);
  const app = appRules();
  const base = appCounts(app, today);
  await installRuleFixture(e, [...app, ...fixture(today)], ["VA"]);
  const policy = await createTestActor(e, {
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  const jar = await policy.signIn();
  // One change waits for a decision, proposed by this person.
  const versions = await e.call(jar, "GET", "/api/rules/test.policy.a");
  assert.equal(versions.status, 200);
  const {
    inForce: _i,
    hash: _h,
    problems: _p,
    ...current
  } = (versions.json as { versions: ServedRule[] }).versions[0];
  const proposed = await e.call(jar, "POST", "/api/rule-changes", {
    record: { ...current, value: 55 },
    reason: "FNA published a new value for the year",
  });
  assert.equal(proposed.status, 200);
  const changeId = (proposed.json as { id: string }).id;

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const { page, errors, close } = await openPage(e, jar);
  try {
    const me = (
      await e.app.inject({
        method: "GET",
        url: "/api/auth/me",
        headers: { cookie: jar.cookie! },
      })
    ).json<{ menu: { start: string; main: string[] } | null }>();
    assert.equal(me.menu?.start, "policy");
    assert.deepEqual(me.menu?.main, ["rules", "manual", "ai-governance"]);

    const panel = page.locator("section.workspace-panel", {
      has: page.getByRole("heading", { name: "Rules and sources", level: 2 }),
    });
    const tile = async (label: RegExp) =>
      (await panel.locator(".workspace-stat", { hasText: label }).innerText())
        .replace(/\s+/g, " ")
        .trim();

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
        await page
          .getByRole("heading", { name: "More pages", exact: true })
          .waitFor();
        // The sections come in the owner's order: the rules first, then the duties, then the other pages.
        const headings = await page
          .getByRole("heading", { level: 2 })
          .allInnerTexts();
        const order = [
          "Your next step",
          "Rules and sources",
          "Responsibilities configured for your roles",
          "More pages",
        ].map((h) => headings.indexOf(h));
        assert.ok(
          order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1])),
          `sections in order, found: ${headings.join(" | ")}`,
        );

        // Counts, and what stands behind each one.
        assert.equal(
          await tile(/^Rules in force/),
          `Rules in force ${12 + base.inForce} On ${said(today)}. ${7 + base.cfr} cite a CFR section. ${17 + here(app).length} rule versions in all.`,
        );
        assert.equal(
          await tile(/^Ending soon/),
          "Ending soon 1 Within 14 days, with no later version.",
        );
        assert.equal(
          await tile(/^No version in force/),
          "No version in force 2 Ended, and no later version has started.",
        );
        assert.equal(
          await tile(/^Rule changes waiting/),
          "Rule changes waiting 1 Proposed, not yet decided.",
        );

        // SNAP: ten rules, six cite a CFR section. The five shown are CFR citations in section order (273.2 before 273.10).
        const snap = panel.getByRole("region", {
          name: "Test SNAP (10 rules in force, 6 cite a CFR section)",
        });
        const shown = await itemsOf(snap);
        assert.deepEqual(
          shown.map((l) => [l[0], l[1]]),
          [
            ["Verification limit", "7 CFR 273.2(f)"],
            ["Rule that continues", "7 CFR 273.4"],
            ["Standard deduction", "7 CFR 273.9(d)(1)"],
            ["Shelter limit ends soon", LONG_CITATION],
            ["Income test", "7 CFR 273.10(e)"],
          ],
        );
        assert.equal(
          shown[0][2],
          `Federal, ${said(addDays(today, -400))} to no end date`,
        );
        assert.equal(
          shown[3][2],
          `Federal, ${said(addDays(today, -400))} to ${said(addDays(today, 5))}`,
        );
        await snap
          .getByText("5 more rules not shown.", { exact: true })
          .waitFor();
        // The programs follow in order of size, then name.
        const programs = (
          await panel.getByRole("heading", { level: 4 }).allInnerTexts()
        ).filter((h) => h.startsWith("Test "));
        assert.deepEqual(programs, [
          "Test SNAP (10 rules in force, 6 cite a CFR section)",
          "Test CHIP (1 rule in force, 0 cite a CFR section)",
          "Test Medicaid (1 rule in force, 1 cite a CFR section)",
        ]);
        const medicaid = panel.getByRole("region", { name: /^Test Medicaid / });
        assert.deepEqual(
          (await itemsOf(medicaid)).map((l) => l[1]),
          ["42 CFR 435.916(a)(2)"],
        );

        // The rule that ends in 5 days is listed, the one that continues and the one that ends in 30 days are not.
        const ending = panel.getByRole("region", { name: "Ending soon (1)" });
        const endingItem = (await itemsOf(ending))[0];
        assert.ok(endingItem.includes("Shelter limit ends soon"));
        // The tag is set in capitals by the design, so the text is compared in lower case.
        assert.ok(
          endingItem.map((t) => t.toLowerCase()).includes("ends in 5 days"),
        );
        assert.ok(endingItem.includes(LONG_CITATION));
        assert.equal(await ending.locator("li").count(), 1);

        // Two rules ended with nothing after them, the most recent first. The one with a later version is not listed.
        const lapsed = panel.getByRole("region", {
          name: "No version in force (2)",
        });
        const gone = await itemsOf(lapsed);
        assert.equal(gone.length, 2);
        assert.deepEqual(
          gone.map((l) => [l[0], l[1].toLowerCase(), l[2], l[3]]),
          [
            [
              "Ended twenty days ago",
              `Ended ${said(addDays(today, -20))}`.toLowerCase(),
              "7 CFR 273.11(a)",
              `Virginia, ${said(addDays(today, -400))} to ${said(addDays(today, -20))}`,
            ],
            [
              "Ended two months ago",
              `Ended ${said(addDays(today, -60))}`.toLowerCase(),
              "FNS State Options Report, 17th Edition",
              `Federal, ${said(addDays(today, -400))} to ${said(addDays(today, -60))}`,
            ],
          ],
        );
        assert.equal(
          await panel.getByText("Waiting for its next version").count(),
          0,
        );
        assert.equal(await panel.getByText("Maine rule ended").count(), 0);

        // The rule change that waits, with who proposed it and why.
        const change = panel.getByRole("region", {
          name: "Rule changes waiting (1)",
        });
        const [line] = await itemsOf(change);
        assert.equal(line[0], "Standard deduction");
        assert.match(
          line[1],
          new RegExp(
            `^Proposed by Test Policy Staff on ${said(today)}\\. Waiting for a decision by the State QC director\\.$`,
          ),
        );
        assert.equal(line[2], "Reason: FNA published a new value for the year");

        // The next step is the rule change, which opens the Changes tab.
        const step = page.getByRole("region", { name: "Your next step" });
        // Policy staff cannot decide a rule change, so the step is the rules that ended, not the change.
        await step
          .getByText("2 rules ended with no later version", { exact: true })
          .waitFor();
        await step
          .getByRole("button", { name: "Open rules and sources", exact: true })
          .waitFor();
        const more = page.getByRole("region", { name: "More pages" });
        await more.getByRole("link", { name: "Rules and sources" }).waitFor();
        await more.getByRole("link", { name: "How it works" }).waitFor();
        assert.equal(
          await page.evaluate(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          true,
          `no horizontal overflow at ${width}px in ${design}`,
        );
        await page.screenshot({
          path: `${SCREENSHOTS}/start-policy-${design}-${width}.png`,
          fullPage: true,
        });
      }
    }

    // With the change withdrawn, no change waits and the next step is the rules that ended.
    assert.equal(
      (await e.call(jar, "POST", `/api/rule-changes/${changeId}/withdraw`, {}))
        .status,
      200,
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.reload();
    const step = page.getByRole("region", { name: "Your next step" });
    await step
      .getByText("2 rules ended with no later version", { exact: true })
      .waitFor();
    assert.equal(
      await panel
        .locator(".workspace-stat", { hasText: /^Rule changes waiting/ })
        .count(),
      1,
    );
    assert.match(
      await panel
        .locator(".workspace-stat", { hasText: /^Rule changes waiting/ })
        .innerText(),
      /\n0\n/,
    );
    await panel
      .getByText("No rule change is waiting.", { exact: false })
      .waitFor();
    await step
      .getByRole("button", { name: "Open rules and sources", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "Rules and sources", level: 1 })
      .waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await close();
    await e.app.close();
  }
});

test("read-only policy staff in the training agency see the rules and no rule change, and the page asks for none", async () => {
  const e = await apiEnv(
    (c) => {
      c.brand.jurisdictionId = "VA";
    },
    undefined,
    "training",
  );
  const today = todayYmd(e.cfg.accountManagement.workHours.timeZone);
  await installRuleFixture(
    e,
    [...appRules(), ...fixture(today).slice(0, 8)],
    ["VA"],
  );
  const policy = await createTestActor(e, {
    name: "Training Policy Staff",
    roles: ["policy_staff"],
  });
  const jar = await policy.signIn();
  // The training settings take away config:read and param:propose; the server refuses the list.
  assert.equal((await e.call(jar, "GET", "/api/rule-changes")).status, 403);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const { page, errors, close } = await openPage(e, jar);
  try {
    const asked: string[] = [];
    page.on("request", (r) => asked.push(new URL(r.url()).pathname));
    for (const [width, height] of [
      [1280, 900],
      [390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto(`${BASE_URL}/#/`);
      await page.reload();
      await page
        .getByRole("heading", { name: "More pages", exact: true })
        .waitFor();
      const panel = page.locator("section.workspace-panel", {
        has: page.getByRole("heading", { name: "Rules and sources", level: 2 }),
      });
      await panel
        .locator(".workspace-stat", { hasText: /^Rules in force/ })
        .waitFor();
      await panel
        .getByRole("region", { name: /^Test SNAP \(/ })
        .getByText("7 CFR 273.2(f)")
        .waitFor();
      assert.equal(await panel.getByText("Rule changes waiting").count(), 0);
      assert.equal(
        await page.getByRole("region", { name: "Your next step" }).count(),
        0,
        "no permission holds a policy task, so no next step shows",
      );
      assert.equal(
        await panel.getByRole("button", { name: "Open rule changes" }).count(),
        0,
      );
      assert.equal(
        await page.evaluate(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        true,
        `no horizontal overflow at ${width}px`,
      );
    }
    assert.ok(asked.includes("/api/rules"));
    assert.deepEqual(
      asked.filter((p) => p.startsWith("/api/rule-changes")),
      [],
      "the page does not ask for rule changes without the permission",
    );
    assert.deepEqual(errors, []);
  } finally {
    await close();
    await e.app.close();
  }
});
