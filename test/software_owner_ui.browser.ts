// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises every advertised application screen through an isolated owner sign-in, including a case, plus key phone layouts.
 * @module software_owner_ui.browser
 * @remarks
 * Data handled: isolated test records and software passkeys only.
 * Access: normal password and passkey sign-in; no authentication bypass and no external integrations are invoked.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";
import { contrastRatio } from "../shared/contrast.js";
interface Me {
  user?: { roles: string[] };
  pages?: { key: string; label: string }[];
}

test("every advertised page opens for a hosted-demonstration owner, with usable desktop and phone navigation", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Use isolated test storage for browser checks.",
  );
  const e = await apiEnv(undefined, undefined, "hosted-demonstration");
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 1 });
  const ownerAccount = await createTestActor(e, {
    email: "software-owner@example.test",
    name: "Test Software Owner",
    roles: ["system_admin"],
  });
  const policyStaff = await createTestActor(e, {
    email: "policy-staff@example.test",
    name: "Test Policy Staff",
    roles: ["policy_staff"],
  });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerAccount.email);
    const owner = ownerAccount.id;
    await e.db.query(
      "DELETE FROM user_roles WHERE user_id=$1 AND role_id<>$2",
      [owner, "software_owner"],
    );
    const jar = await e.signin(ownerAccount.email, ownerAccount.password!);
    const me = (await e.call(jar, "GET", "/api/auth/me")).json as Me;
    assert.ok(me.user);
    assert.deepEqual(me.user.roles, ["software_owner"]);
    const fixture = { id: scenario.caseIds[0] };
    assert.ok(fixture);
    await e.svc.assign(
      {
        id: owner,
        kind: "human",
        roles: ["software_owner"],
        aal: 2,
        mfaAt: new Date(),
      },
      fixture.id,
      owner,
      "Test owner assignment",
    );
    const context = await browser.newContext({
      viewport: { width: 1365, height: 900 },
    });
    await attachApplication(context, e.app);
    const cut = jar.cookie!.indexOf("=");
    await context.addCookies([
      {
        name: jar.cookie!.slice(0, cut),
        value: jar.cookie!.slice(cut + 1),
        domain: new URL(BASE_URL).hostname,
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (
        url.pathname.startsWith("/api/") &&
        (response.status() === 401 ||
          response.status() === 403 ||
          response.status() >= 500)
      )
        errors.push(`${response.status()} ${url.pathname}`);
    });
    const pages = me.pages as { key: string; label: string }[];
    assert.ok(pages.length > 35);
    await page.goto(`${BASE_URL}/#/`);
    const mainContent = page.getByRole("main");
    await mainContent
      .getByRole("heading", { name: "Owner workspace" })
      .waitFor({ timeout: 15_000 });
    const mainNav = page.getByRole("navigation", { name: "Main" });
    assert.ok(
      await mainNav.getByText("Owner workspace", { exact: true }).count(),
      "owner navigation has a dedicated workspace group",
    );
    await mainNav.getByRole("button", { name: "Owner workspace" }).click();
    for (const label of [
      "Accounts",
      "Access settings",
      "Security notices",
      "Access reviews",
      "Emergency access",
      "System health",
      "Audit log",
    ]) {
      assert.ok(
        await mainNav.getByRole("link", { name: label }).count(),
        `owner workspace links to ${label}`,
      );
    }
    const ownerStatus = await page
      .locator('[aria-labelledby="owner-workspace-title"] .usa-alert__text')
      .innerText();
    assert.match(
      ownerStatus,
      /^(No privileged-role requests or access changes are pending\.|Pending owner work needs attention\.)$/,
      "the owner dashboard finishes loading a valid work status",
    );
    const queue = mainNav.getByRole("button", { name: "My queue" });
    assert.equal(await queue.getAttribute("aria-expanded"), "true");
    await mainNav.getByRole("button", { name: "Quality control" }).click();
    assert.equal(
      await mainNav
        .getByRole("button", { name: "Quality control" })
        .getAttribute("aria-expanded"),
      "true",
    );
    await mainNav
      .getByRole("button", { name: "Find a page, section or case" })
      .click();
    const finder = page.getByRole("combobox", {
      name: "Find a page, section or case",
    });
    await finder.fill("Rules and sources");
    await page.getByRole("option", { name: /Rules and sources/ }).click();
    await page.waitForURL("**/#/rules");
    await page
      .getByRole("heading", { name: "Rules and sources" })
      .waitFor({ timeout: 15_000 });
    for (const target of pages) {
      const route = target.key === "case" ? `case/${fixture.id}` : target.key;
      await page.goto(`${BASE_URL}/#/${route}`);
      await page
        .getByRole("heading", { level: 1 })
        .first()
        .waitFor({ timeout: 15_000 });
      await page.waitForTimeout(180);
      assert.equal(
        await page.getByText("Something went wrong", { exact: true }).count(),
        0,
        target.key,
      );
      assert.deepEqual(
        errors,
        [],
        `screen ${target.key}: ${errors.join("; ")}`,
      );
    }
    await page.setViewportSize({ width: 402, height: 874 });
    for (const route of [
      "",
      "manual",
      "accounts",
      "access",
      "second-look",
      `case/${fixture.id}`,
    ]) {
      await page.goto(`${BASE_URL}/#/${route}`);
      await page
        .getByRole("heading", { level: 1 })
        .first()
        .waitFor({ timeout: 15_000 });
      assert.deepEqual(errors, [], route);
      assert.ok(
        await page.getByRole("button", { name: /menu/i }).count(),
        "phone navigation is available",
      );
    }
    await page.goto(`${BASE_URL}/#/manual`);
    await page
      .getByRole("heading", { level: 1 })
      .first()
      .waitFor({ timeout: 15_000 });
    const mobileHeader = page
      .locator("header")
      .filter({ has: page.getByRole("button", { name: "Open menu" }) });
    const mobilePageLabel = mobileHeader
      .locator('[aria-current="page"]:visible')
      .filter({ hasText: /^Living policy manual$/ });
    await mobilePageLabel.waitFor({ state: "visible", timeout: 15_000 });
    assert.ok(
      await mobilePageLabel.isVisible(),
      `the phone header identifies the current screen; url=${page.url()}, header=${await mobileHeader.innerText().catch(() => "not found")}`,
    );
    await mobileHeader
      .getByRole("button", { name: "Find a page, section or case" })
      .click();
    const mobileFinder = page.getByRole("combobox", {
      name: "Find a page, section or case",
    });
    await mobileFinder.fill("Accounts");
    await page.getByRole("option", { name: "Accounts", exact: true }).click();
    await page.waitForURL("**/#/accounts");
    const mobileAccountsLabel = mobileHeader
      .locator('[aria-current="page"]:visible')
      .filter({ hasText: /^Accounts$/ });
    await mobileAccountsLabel.waitFor({ state: "visible", timeout: 15_000 });
    assert.ok(
      await mobileAccountsLabel.isVisible(),
      "the phone header follows navigation",
    );
    await page.getByRole("button", { name: "Open menu" }).click();
    const mobileNav = page.getByRole("navigation", { name: "Main" }).last();
    assert.ok(
      await mobileNav.getByRole("link", { name: "Accounts" }).isVisible(),
      "the active owner section opens in the phone menu",
    );
    const mobileRail = await page.evaluate<{
      drawerBackground: string;
      desktopBackground: string;
      groupForeground: string;
      mutedForeground: string;
    }>(`(() => {
      const drawer = document.querySelector('[role="dialog"].workspace-rail');
      const desktop = document.querySelector('nav.workspace-rail');
      const group = drawer?.querySelector('.workspace-nav-group');
      const muted = drawer?.querySelector('.workspace-nav-muted');
      if (!drawer || !desktop || !group || !muted) {
        throw new Error('The mobile navigation surface is incomplete.');
      }
      return {
        drawerBackground: getComputedStyle(drawer).backgroundColor,
        desktopBackground: getComputedStyle(desktop).backgroundColor,
        groupForeground: getComputedStyle(group).color,
        mutedForeground: getComputedStyle(muted).color,
      };
    })()`);
    const toHex = (color: string) => {
      const channels = color.match(/\d+/g);
      assert.ok(
        channels && channels.length >= 3,
        `Expected RGB color: ${color}`,
      );
      return `#${channels
        .slice(0, 3)
        .map((channel) => Number(channel).toString(16).padStart(2, "0"))
        .join("")}`;
    };
    assert.equal(
      mobileRail.drawerBackground,
      mobileRail.desktopBackground,
      "the phone menu keeps the theme rail background",
    );
    for (const [label, foreground] of [
      ["navigation group", mobileRail.groupForeground],
      ["supporting navigation text", mobileRail.mutedForeground],
    ]) {
      assert.ok(
        (contrastRatio(toHex(foreground), toHex(mobileRail.drawerBackground)) ??
          0) >= 4.5,
        `${label} meets WCAG AA contrast on the phone menu`,
      );
    }
    await page.goto(`${BASE_URL}/#/`);
    await page
      .getByRole("button", { name: "Find a page, section or case" })
      .click();
    const phoneFinder = page.getByRole("combobox", {
      name: "Find a page, section or case",
    });
    await phoneFinder.fill("Policy documents");
    await page.getByRole("option", { name: /Policy documents/ }).click();
    await page.waitForURL(
      (url) =>
        new URLSearchParams(url.hash.split("?")[1] ?? "").get("tab") ===
        "documents",
    );
    const phoneLocation = mobileHeader
      .locator('[aria-current="page"]:visible')
      .filter({ hasText: /Rules and sources · Policy documents/ });
    await phoneLocation.waitFor({ state: "visible", timeout: 15_000 });
    assert.ok(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth",
      ),
      "nested policy navigation fits the phone viewport",
    );
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto(`${BASE_URL}/#/rules?tab=documents`);
    await page
      .getByRole("tab", { name: "Policy documents" })
      .waitFor({ timeout: 15_000 });
    assert.ok(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth",
      ),
      "the policy-document workspace fits the tablet viewport",
    );
    e.cfg.softwareOwnership.soloApproval = false;
    await e.db.query(
      "INSERT INTO role_grant_requests (id, agency_id, user_id, roles, roles_at_request, requested_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [
        "00000000-0000-4000-8000-000000000105",
        e.cfg.agencyId,
        policyStaff.id,
        JSON.stringify(["policy_staff", "security_manager"]),
        JSON.stringify(["policy_staff"]),
        owner,
      ],
    );
    await page.goto(`${BASE_URL}/?approval-mode=independent#/`);
    await page
      .getByText(
        "Pending work is available to review. Independent approval applies where required.",
        { exact: true },
      )
      .waitFor({ timeout: 15_000 });
    assert.equal(
      await page
        .getByText(
          /privileged role requests? (?:is|are) waiting for your decision/,
        )
        .count(),
      0,
      "read-only owner queues do not advertise decision authority",
    );
    await page.goto(`${BASE_URL}/?approval-mode=independent#/security-notices`);
    await page
      .getByText(
        "Decision controls are unavailable because independent approval is required.",
        { exact: true },
      )
      .waitFor({ timeout: 15_000 });
    assert.deepEqual(errors, []);
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
    await e.db.close();
  }
});
