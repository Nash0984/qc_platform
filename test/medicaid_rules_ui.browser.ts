// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Exercises a pending Medicaid policy proposal in the real review screen.
 * @module medicaid_rules_ui.browser
 * @remarks
 * Data handled: Synthetic test accounts and facts only.
 * Access: Isolated sign-in with software owner and director roles.
 */
import { cpSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { loadRuleFiles } from "../server/rules/load.js";
import { createTestActors } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readJurisdictionFile } from "../server/rules/jurisdictions.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";

test("a director can test a pending Medicaid rule without activating it", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const records = loadRuleFiles(new URL("./fixtures/", import.meta.url));
  const target = records.find((rule) => rule.kind === "test")!;
  const e = await apiEnv((cfg) => {
    cfg.brand.jurisdictionId = "VA";
    cfg.softwareOwnership.soloApproval = true;
  });
  await installRuleFixture(
    e,
    loadRuleFiles(),
    readJurisdictionFile().map((item) => item.id),
  );
  const actors = await createTestActors(e, {
    owner: { name: "Test software owner", roles: ["policy_staff"] },
    director: { name: "Test QC director", roles: ["qc_director"] },
  });
  // The records include a federal rule, which only the software owner may change.
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, actors.owner.email);
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const out = "generated-artifacts/reports/verification";
    mkdirSync(out, { recursive: true });
    const owner = await actors.owner.signIn();
    const director = await actors.director.signIn();
    let proposalId = "";
    for (const record of records) {
      const { snippetHash: _hash, ...source } = record.source;
      const proposal = await e.call(owner, "POST", "/api/rule-changes", {
        record: {
          ...record,
          source: { ...source, verifiedBy: "Test reviewer" },
        },
        reason:
          "Verify how the Virginia activity calculation behaves in review.",
      });
      assert.equal(proposal.status, 200, JSON.stringify(proposal.json));
      const { id } = proposal.json as { id: string };
      if (record.kind === "parameter") {
        const approved = await e.call(
          owner,
          "POST",
          `/api/rule-changes/${id}/decide`,
          {
            approve: true,
            note: "Approve dependency in the isolated test only.",
          },
        );
        assert.equal(approved.status, 200, JSON.stringify(approved.json));
      } else {
        proposalId = id;
      }
    }
    assert.ok(proposalId);
    const live = () =>
      e.call(director, "POST", "/api/rules/evaluate", {
        rulesInForceOn: target.effective.from,
        jurisdiction: "VA",
        targets: [target.id],
        facts: { "m.qualifying_activity_hours": 80 },
      });
    const liveError = async () =>
      ((await live()).json as { error: string }).error;
    assert.equal(await liveError(), "no_rule");
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const cut = director.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: director.cookie!.slice(0, cut),
        value: director.cookie!.slice(cut + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const errors: string[] = [];
    const page = await context.newPage();
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 1440, height: 1050 });
    await page.goto(`${BASE_URL}/#/rules`);
    await page.getByRole("tab", { name: "Changes" }).click();
    const row = page.getByRole("row", { name: new RegExp(target.title) });
    await row.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", { name: "Test proposed rule" }).waitFor();
    assert.equal(await page.getByLabel("Test date").inputValue(), "2027-01-01");
    const run = page.getByRole("button", { name: "Run test" });
    await run.click();
    await page
      .getByText('Input "m.qualifying_activity_hours" was not provided')
      .waitFor();

    const hours = page.getByLabel("Qualifying activity hours");
    await hours.fill("79");
    await page.getByLabel("Education half time").fill("false");
    await page.getByLabel("Qualifying income cents").fill("57999");
    await page.getByLabel("Seasonal worker").fill("false");
    await run.focus();
    await page.keyboard.press("Enter");
    await page
      .getByText("Test result: Condition not met", { exact: true })
      .waitFor();

    await hours.fill("80");
    await run.click();
    await page
      .getByText("Test result: Condition met", { exact: true })
      .waitFor();
    await page.getByText("Rules and citations used").click();
    await page.getByText("Pub. L. 119-21", { exact: false }).last().waitFor();
    await page.getByRole("region", { name: "Test proposed rule" }).screenshot({
      path: `${out}/medicaid-proposal-test.png`,
    });
    for (const width of [390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(
        await page.evaluate<boolean>(
          `(() => {
            const panel = document.querySelector('[role="dialog"]');
            return panel.scrollWidth <= panel.clientWidth + 1 &&
              document.documentElement.scrollWidth <= window.innerWidth + 1;
          })()`,
        ),
        `review panel overflows at ${width}px`,
      );
    }
    assert.equal(await liveError(), "no_rule");
    const pending = await e.call(
      director,
      "GET",
      `/api/rule-changes/${proposalId}`,
    );
    assert.equal((pending.json as { status: string }).status, "proposed");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
