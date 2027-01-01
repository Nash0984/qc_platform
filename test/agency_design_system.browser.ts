// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Exercises agency design preview, cancellation, persistence, restoration, isolation, rendered contrast and responsive screens through real password/passkey sign-in.
 * @module agency_design_system.browser
 * @remarks
 * Data handled: none - uses the demo administrator account and no real person's data.
 * Access: none - test; signs in as the demo administrator.
 */
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { chromium, type Locator, type Page } from "playwright-core";
import { contrastRatio } from "../shared/contrast.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { attachApplication } from "./browser_transport.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";

/** The parts of a page element the in-browser callbacks read; the test build has no DOM types. */
interface PageNode {
  scrollWidth: number;
  clientWidth: number;
  ownerDocument: {
    activeElement: unknown;
    defaultView: {
      getComputedStyle: (node: PageNode) => {
        getPropertyValue: (name: string) => string;
      };
    };
  };
}

const computedStyle = (locator: Locator, property: string) =>
  locator.evaluate(
    (node: PageNode, name: string) =>
      node.ownerDocument.defaultView
        .getComputedStyle(node)
        .getPropertyValue(name)
        .trim(),
    property,
  );

function colorHex(color: string) {
  if (/^#[a-f\d]{6}$/i.test(color)) return color;
  if (/^#[a-f\d]{3}$/i.test(color))
    return `#${[...color.slice(1)].map((channel) => channel.repeat(2)).join("")}`;
  const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color);
  assert.ok(rgb, `Expected an opaque RGB color, got ${color}`);
  return `#${rgb
    .slice(1)
    .map((value) => Number(value).toString(16).padStart(2, "0"))
    .join("")}`;
}

async function signIn(
  page: Page,
  actor: { email: string; password: string | null },
) {
  assert.ok(actor.password);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: {
      protocol: "ctap2",
      transport: "internal",
      hasResidentKey: true,
      hasUserVerification: true,
      isUserVerified: true,
      automaticPresenceSimulation: true,
    },
  });
  await page.goto(BASE_URL);
  await page.getByLabel("Email", { exact: true }).fill(actor.email);
  await page.getByLabel("Password", { exact: true }).fill(actor.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page
    .getByRole("button", {
      name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
    })
    .click();
  await page.waitForFunction(async () => {
    const response = await fetch("/api/auth/me");
    const session = (await response.json()) as { stage?: string };
    return response.ok && session.stage === "full";
  });
}

const renderedPairs = [
  ["--color-text", "--color-surface", 4.5],
  ["--color-text-muted", "--color-surface-subtle", 4.5],
  ["--color-action", "--color-surface", 4.5],
  ["--color-action", "--color-surface-subtle", 4.5],
  ["--color-action-on", "--color-action", 4.5],
  ["--color-action-on", "--color-action-hover", 4.5],
  ["--color-nav-footer-text", "--color-nav-footer", 4.5],
  ["--color-nav-muted", "--color-nav-footer", 4.5],
  ["--color-nav-active-text", "--color-nav-active", 4.5],
  ["--color-focus", "--color-surface", 3],
  ["--color-rail-focus", "--color-nav-footer", 3],
] as const;

async function contrastMeasurements(page: Page) {
  const tokens = await page
    .locator("html")
    .evaluate(
      (node: PageNode, names: string[]) =>
        Object.fromEntries(
          names.map((name) => [
            name,
            node.ownerDocument.defaultView
              .getComputedStyle(node)
              .getPropertyValue(name)
              .trim(),
          ]),
        ),
      [...new Set(renderedPairs.flatMap(([fg, bg]) => [fg, bg]))],
    );
  return renderedPairs.map(([fg, bg, minimum]) => {
    const ratio = contrastRatio(colorHex(tokens[fg]), colorHex(tokens[bg]))!;
    assert.ok(
      ratio >= minimum,
      `${page.url()}: ${fg} on ${bg} is ${ratio}:1 < ${minimum}:1`,
    );
    return { fg, bg, minimum, ratio };
  });
}

test("the agency design can be previewed, saved, used while signed out, and restored", async () => {
  for (const key of [
    "DATABASE_URL",
    "DATABASE_URL_DIRECT",
    "TEST_DATABASE_URL",
    "TEST_DATABASE_URL_DIRECT",
  ])
    assert.equal(
      process.env[key],
      undefined,
      "Browser checks require isolated storage.",
    );
  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
    cfg.brand.accent = "#0081a1";
  });
  const other = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
    cfg.agencyId = "other-design-agency";
  });
  await createCaseEligibilityScenario(e);
  await createCaseEligibilityScenario(other);
  const admin = await createTestActor(e, {
    name: "Test agency administrator",
    roles: ["system_admin"],
  });
  const otherAdmin = await createTestActor(other, {
    name: "Other agency administrator",
    roles: ["system_admin"],
  });
  const out = "generated-artifacts/reports/agency-design";
  mkdirSync(out, { recursive: true });
  const measurements: object[] = [];
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 820 },
    });
    await attachApplication(context, e.app);
    const otherContext = await browser.newContext();
    await attachApplication(otherContext, other.app);
    const otherPage = await otherContext.newPage();
    await signIn(otherPage, otherAdmin);
    await otherPage.goto(`${BASE_URL}/#/configuration`);
    await otherPage
      .getByLabel("Agency design system")
      .waitFor()
      .catch(async (error) => {
        await otherPage.screenshot({
          path: `${out}/other-agency-failure.png`,
          fullPage: true,
        });
        console.error(await otherPage.locator("body").innerText());
        throw error;
      });
    const visitor = await browser.newContext();
    await attachApplication(visitor, e.app);
    const signedOut = await visitor.newPage();
    const page = await context.newPage();
    const fetchedDesignPackages = new Set<string>();
    page.on("request", (request) => {
      if (/\/assets\/harbor-[^/]+\.css$/.test(request.url()))
        fetchedDesignPackages.add(request.url());
    });
    await signIn(page, admin);
    await page.goto(`${BASE_URL}/#/configuration`);
    const design = page.getByLabel("Agency design system");
    await design.waitFor();
    assert.equal(await design.inputValue(), "qc-standard");
    assert.equal(
      fetchedDesignPackages.size,
      0,
      "The default page does not load Harbor.",
    );
    await design.focus();
    assert.equal(
      await design.evaluate(
        (node: PageNode) =>
          node === node.ownerDocument.activeElement &&
          node.ownerDocument.defaultView
            .getComputedStyle(node)
            .getPropertyValue("outline-style") !== "none",
      ),
      true,
    );
    await design.selectOption("harbor");
    await page.locator('html[data-design-system="harbor"]').waitFor();
    const save = page.getByRole("button", { name: "Save for this agency" });
    await save.click({ trial: true });
    const buttonRatio = contrastRatio(
      colorHex(await computedStyle(save, "color")),
      colorHex(await computedStyle(save, "background-color")),
    )!;
    assert.ok(buttonRatio >= 4.5, `Rendered save button: ${buttonRatio}:1`);
    await save.focus();
    assert.equal(await computedStyle(save, "outline-style"), "solid");
    const focusRatio = contrastRatio(
      colorHex(await computedStyle(save, "outline-color")),
      colorHex(await computedStyle(page.locator("html"), "--color-surface")),
    )!;
    assert.ok(focusRatio >= 3, `Harbor button focus: ${focusRatio}:1`);
    await save.hover();
    const hoverRatio = contrastRatio(
      colorHex(await computedStyle(save, "color")),
      colorHex(await computedStyle(save, "background-color")),
    )!;
    assert.ok(hoverRatio >= 4.5, `Harbor button hover: ${hoverRatio}:1`);
    measurements.push({
      screen: "save-control",
      buttonRatio,
      focusRatio,
      hoverRatio,
    });
    assert.equal(
      fetchedDesignPackages.size,
      1,
      "Preview loads the selected package.",
    );
    assert.notEqual(
      await computedStyle(
        page.locator('[data-testid="design-system-specimen"] h3'),
        "font-family",
      ),
      "Public Sans Web, Helvetica Neue, Helvetica, Roboto, Arial, sans-serif",
      "Preview changes the sample heading font.",
    );
    assert.equal(
      await page.evaluate(
        async () =>
          (
            (await (await fetch("/api/config/design-system")).json()) as {
              active: string;
            }
          ).active,
      ),
      "qc-standard",
      "Preview does not change the saved agency design.",
    );
    await page
      .getByRole("navigation", { name: "Main", exact: true })
      .getByRole("link", { name: "Policy", exact: true })
      .click();
    await page
      .getByRole("navigation", { name: "Policy pages", exact: true })
      .getByRole("link", { name: "Living policy manual", exact: true })
      .click();
    await page.getByRole("heading", { name: "Living policy manual" }).waitFor();
    await page.locator(".pm-manual").waitFor();
    await page.locator(".pc-chat").waitFor();
    const previewScreen = await page.evaluate<{
      workspaceBackground: string;
      manualText: string;
      manualHeadingFont: string;
      chatText: string;
      activeDesign: string;
      previewNotice: boolean;
    }>(`(() => {
      const shell = document.querySelector('.workspace-shell');
      const manual = document.querySelector('.pm-manual');
      const chat = document.querySelector('.pc-chat');
      const get = (element, property) =>
        getComputedStyle(element).getPropertyValue(property).trim();
      return {
        workspaceBackground: get(shell, 'background-color'),
        manualText: get(manual, 'color'),
        manualHeadingFont: get(manual.querySelector('h1'), 'font-family'),
        chatText: get(chat, 'color'),
        activeDesign: document.documentElement.dataset.designSystem,
        previewNotice: !!document.querySelector(
          '[data-testid="design-system-preview-notice"]',
        ),
      };
    })()`);
    assert.equal(previewScreen.activeDesign, "harbor");
    assert.equal(previewScreen.previewNotice, true);
    assert.equal(previewScreen.workspaceBackground, "rgb(230, 238, 233)");
    assert.equal(previewScreen.manualText, "rgb(25, 56, 58)");
    assert.match(previewScreen.manualHeadingFont, /Georgia/);
    assert.equal(previewScreen.chatText, "rgb(25, 56, 58)");
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      measurements.push({
        screen: "manual-preview",
        width,
        pairs: await contrastMeasurements(page),
      });
      await page.screenshot({
        path: `${out}/harbor-manual-${width}.png`,
        fullPage: true,
      });
      assert.equal(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth",
        ),
        true,
        `The live manual and chat preview fits at ${width}px`,
      );
    }
    await page.setViewportSize({ width: 1280, height: 820 });
    if (process.env.QCP_DESIGN_SYSTEM_SCREENSHOTS)
      await page.screenshot({
        path: `${out}/harbor-manual-preview.png`,
        fullPage: true,
      });
    await page.getByRole("button", { name: "End preview" }).click();
    await page.locator('html[data-design-system="qc-standard"]').waitFor();
    assert.equal(
      await page
        .locator('[data-testid="design-system-preview-notice"]')
        .count(),
      0,
      "Ending the preview restores the saved package and removes the notice.",
    );
    await signedOut.goto(`${BASE_URL}/benefits-glossary`);
    await signedOut
      .getByRole("heading", { name: "Public benefits glossary" })
      .waitFor();
    await signedOut.locator('html[data-design-system="qc-standard"]').waitFor();

    await page.goto(`${BASE_URL}/#/configuration`);
    await design.waitFor();
    for (const width of [390, 768, 1280]) {
      await page.setViewportSize({ width, height: 820 });
      await design.scrollIntoViewIfNeeded();
      measurements.push({
        screen: "configuration",
        width,
        pairs: await contrastMeasurements(page),
      });
      assert.equal(
        await page
          .locator("html")
          .evaluate((node: PageNode) => node.scrollWidth <= node.clientWidth),
        true,
        `No horizontal overflow at ${width}px`,
      );
    }
    await design.selectOption("harbor");
    await page.getByRole("button", { name: "Save for this agency" }).click();
    await page.getByText("Design saved for this agency.").waitFor();
    await page.reload();
    await design.waitFor();
    assert.equal(await design.inputValue(), "harbor");
    for (const width of [390, 768, 1280]) {
      await otherPage.setViewportSize({ width, height: 820 });
      await otherPage.reload();
      const otherDesign = otherPage.getByLabel("Agency design system");
      await otherDesign.waitFor();
      assert.equal(
        await otherDesign.inputValue(),
        "qc-standard",
        "Saving another agency does not change this agency.",
      );
      await otherPage
        .locator('html[data-design-system="qc-standard"]')
        .waitFor();
      measurements.push({
        screen: "other-agency",
        width,
        pairs: await contrastMeasurements(otherPage),
      });
    }
    await page.goto(`${BASE_URL}/#/manual`);
    await page.getByRole("heading", { name: "Living policy manual" }).waitFor();
    const savedManual = await page.evaluate<{
      activeDesign: string;
      workspaceBackground: string;
      chatText: string;
      previewNotice: boolean;
    }>(`(() => ({
      activeDesign: document.documentElement.dataset.designSystem,
      workspaceBackground: getComputedStyle(
        document.querySelector('.workspace-shell'),
      ).backgroundColor,
      chatText: getComputedStyle(document.querySelector('.pc-chat')).color,
      previewNotice: !!document.querySelector(
        '[data-testid="design-system-preview-notice"]',
      ),
    }))()`);
    assert.equal(savedManual.activeDesign, "harbor");
    assert.equal(savedManual.workspaceBackground, "rgb(230, 238, 233)");
    assert.equal(savedManual.chatText, "rgb(25, 56, 58)");
    assert.equal(savedManual.previewNotice, false);
    if (process.env.QCP_DESIGN_SYSTEM_SCREENSHOTS)
      await page.screenshot({
        path: `${out}/harbor-manual-saved.png`,
        fullPage: true,
      });
    await signedOut.reload();
    await signedOut.locator('html[data-design-system="harbor"]').waitFor();
    const masthead = signedOut.locator(".glossary-entry__topbar");
    await masthead.waitFor();
    assert.equal(
      await computedStyle(masthead, "background-color"),
      "rgb(0, 106, 132)",
    );
    for (const width of [390, 768, 1280]) {
      await signedOut.setViewportSize({ width, height: 820 });
      measurements.push({
        screen: "glossary",
        width,
        pairs: await contrastMeasurements(signedOut),
      });
      await signedOut.screenshot({
        path: `${out}/harbor-glossary-${width}.png`,
        fullPage: true,
      });
      assert.equal(
        await signedOut.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth",
        ),
        true,
        `The selected public design fits at ${width}px`,
      );
    }
    await signedOut.goto(BASE_URL);
    const authFrame = signedOut.locator(".auth-frame");
    await authFrame.waitFor();
    await signedOut.locator('html[data-design-system="harbor"]').waitFor();
    assert.equal(
      await computedStyle(
        signedOut.locator(".auth-frame__rail"),
        "background-color",
      ),
      "rgb(0, 106, 132)",
    );
    for (const width of [390, 768, 1280]) {
      await signedOut.setViewportSize({ width, height: 820 });
      measurements.push({
        screen: "sign-in",
        width,
        pairs: await contrastMeasurements(signedOut),
      });
      await signedOut.screenshot({
        path: `${out}/harbor-sign-in-${width}.png`,
        fullPage: true,
      });
      assert.equal(
        await signedOut.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth",
        ),
        true,
        `The selected sign-in design fits at ${width}px`,
      );
    }

    await page.goto(`${BASE_URL}/#/configuration`);
    await design.waitFor();
    await design.selectOption("qc-standard");
    await page.getByRole("button", { name: "Save for this agency" }).click();
    await page.getByText("Design saved for this agency.").waitFor();
    await signedOut.goto(BASE_URL);
    await signedOut.locator('html[data-design-system="qc-standard"]').waitFor();
    await signedOut.locator(".auth-frame").waitFor();
    measurements.push({
      screen: "restored-standard",
      pairs: await contrastMeasurements(signedOut),
    });
    writeFileSync(
      `${out}/contrast-measurements.json`,
      JSON.stringify(measurements, null, 2),
    );
  } finally {
    await browser.close();
  }
});
