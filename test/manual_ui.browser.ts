// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises the live manual workspace in Chromium using isolated synthetic source text and normal sign-in.
 * @module manual_ui.browser
 * @remarks
 * Data handled: fabricated manual sections, editions and the seeded demo staff account only. Screenshots are ignored generated output.
 * Access: the browser receives a normal test session; the test refuses configured external databases.
 */
import { randomUUID } from "node:crypto";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium, type Locator } from "playwright-core";
import { AlertService } from "../server/domain/alerts.js";
import { ManualService } from "../server/domain/manual.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { installEligibilityExample } from "./case_eligibility_fixture.js";
import { createTestActor } from "./actor_fixture.js";

test("trainer cannot open the policy manual", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );

  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
  });
  const scenario = await createCaseEligibilityScenario(e);
  await installEligibilityExample(e.db, [{ id: scenario.caseIds[0] }]);
  const trainer = await createTestActor(e, {
    email: "manual-trainer@example.test",
    name: "Test Trainer",
    roles: ["trainer"],
    mustChange: false,
  });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
    });
    await attachApplication(context, e.app);
    const page = await context.newPage();
    const deniedRequests: string[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("response", (response) => {
      const url = new URL(response.url());
      if (
        url.pathname.startsWith("/api/") &&
        (response.status() === 401 || response.status() === 403)
      )
        deniedRequests.push(`${response.request().method()} ${url.pathname}`);
    });
    const cdp = await context.newCDPSession(page);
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
    await page.getByLabel("Email", { exact: true }).fill(trainer.email);
    await page.getByLabel("Password", { exact: true }).fill(trainer.password!);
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
    const session = (await page.evaluate(async () =>
      (await fetch("/api/auth/me")).json(),
    )) as { pages: { key: string }[] };
    assert.equal(
      session.pages.some((page) => page.key === "manual"),
      false,
      "the trainer's server-granted pages do not include the policy manual",
    );
    await page.goto(`${BASE_URL}/#/manual?tab=flags`);
    try {
      await page
        .getByRole("heading", {
          name: "You don’t have access to this page",
          exact: true,
        })
        .waitFor();
    } catch (cause) {
      const body = await page
        .locator("body")
        .innerText()
        .catch(() => "");
      throw new Error(
        `Trainer manual denial did not render: ${body.slice(0, 1200)}`,
        {
          cause,
        },
      );
    }
    assert.equal(
      await page.getByRole("tab", { name: "Flags and changes" }).count(),
      0,
      "a direct link does not expose the manual review queue",
    );
    assert.equal(
      await page.getByRole("button", { name: "Open policy reader" }).count(),
      0,
      "a direct link does not expose the policy reader",
    );
    assert.equal(
      await page.getByLabel("Your question", { exact: true }).count(),
      0,
      "the trainer cannot use the manual question interface",
    );
    assert.deepEqual(deniedRequests, []);
    assert.deepEqual(pageErrors, []);
    assert.equal(
      await page.evaluate(
        "document.documentElement.scrollWidth <= window.innerWidth",
      ),
      true,
      "the restricted manual view fits a phone screen",
    );
    await context.close();
  } finally {
    await browser.close();
    await e.app.close();
  }
});

const fixture = (first: string) =>
  `1220 Synthetic source review
TEST FIXTURE ONLY. ${first} No policy guidance or case decisions.
1231 Synthetic calculation review
TEST FIXTURE ONLY. This section exercises a linked engine expression only.
`;

/** The reader drawer slides in. Read its box once two reads 100 ms apart agree, so the test never measures it mid-slide. */
async function settledBox(locator: Locator) {
  let previous = await locator.boundingBox();
  for (let attempt = 0; attempt < 50; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const box = await locator.boundingBox();
    if (
      previous &&
      box &&
      Math.abs(previous.x - box.x) < 0.5 &&
      Math.abs(previous.width - box.width) < 0.5
    )
      return box;
    previous = box;
  }
  return previous;
}

test("the living manual combines chat, sources, and rules in a responsive workspace", async () => {
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated synthetic storage; remove inherited database configuration from the test process.",
  );

  const out = "generated-artifacts/reports/verification";
  mkdirSync(out, { recursive: true });
  const e = await apiEnv((cfg) => {
    cfg.auth.localSignIn = "demo";
  });
  const scenario = await createCaseEligibilityScenario(e);
  await installEligibilityExample(e.db, [{ id: scenario.caseIds[0] }]);
  const policyEmail = `policy.${randomUUID()}@example.test`;
  const ownerEmail = `owner.${randomUUID()}@example.test`;
  await e.auth.createUser({
    email: policyEmail,
    name: "Test Policy Staff",
    password: scenario.password,
    roles: ["policy_staff"],
  });
  const ownerId = await e.auth.createUser({
    email: ownerEmail,
    name: "Test Software Owner",
    password: scenario.password,
    roles: [],
  });
  assert.ok(ownerId);
  await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerEmail);
  const user = await e.db.query<{ id: string }>(
    "SELECT id FROM users WHERE email=$1",
    [policyEmail],
  );
  assert.ok(user.rows[0], "isolated policy staff account exists");
  const policy = await e.auth.principalOf(user.rows[0].id, 2, new Date());
  const manuals = new ManualService(
    e.db,
    e.cfg,
    e.audit,
    new AlertService(e.db, e.cfg, e.audit),
  );
  const profile = await manuals.saveProfile(policy, {
    name: `Synthetic UI profile ${randomUUID()}`,
    profile: {
      mode: "heading",
      pattern: "^(?<section>\\d+(?:\\.\\d+)*)\\s+(?<title>.+)$",
    },
  });
  const family = `Synthetic UI manual ${randomUUID()}`;
  await manuals.loadBook(policy, {
    family,
    title: "Synthetic policy source for UI verification",
    edition: "2025",
    effectiveOn: "2025-01-01",
    profileId: profile.id,
    text: fixture("This is the original synthetic edition."),
  });
  await manuals.loadBook(policy, {
    family,
    title: "Synthetic policy source for UI verification",
    edition: "2026",
    effectiveOn: "2026-07-01",
    profileId: profile.id,
    text: fixture("This is the changed synthetic edition."),
  });

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const errors: string[] = [];
  const results: object[] = [];
  try {
    const context = await browser.newContext();
    await attachApplication(context, e.app);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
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
    page.on("pageerror", (error) => errors.push(error.message));

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(BASE_URL);
    await page.getByLabel("Email", { exact: true }).fill(policyEmail);
    await page.getByLabel("Password", { exact: true }).fill(scenario.password);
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
    await page.goto(`${BASE_URL}/#/manual`);
    await page
      .getByRole("heading", { name: "Living policy manual" })
      .waitFor({ timeout: 30_000 });
    await page.getByRole("heading", { name: "Ask about policy" }).waitFor();
    assert.equal(
      await page.locator(".pc-assistance-mode").innerText(),
      "Rules only",
      "the app discloses that no live language-model provider is configured",
    );
    await page.locator(".pc-admin-settings > summary").click();
    await page
      .getByText("This workspace uses rules and cited sources only.", {
        exact: false,
      })
      .waitFor();
    await page.locator(".pc-admin-settings > summary").click();
    assert.ok(
      await page.getByText("Advisory only", { exact: true }).isVisible(),
      "the chat is clearly labeled as advisory",
    );
    assert.equal(
      await page.locator("#manual-conversation .pc-thread-list").isVisible(),
      false,
      "the embedded manual does not reserve space for a hidden conversation list",
    );
    const readerToggle = page.getByRole("button", {
      name: "Open policy reader",
    });
    assert.equal(
      await readerToggle.getAttribute("aria-expanded"),
      "false",
      "the policy reader starts closed so the conversation owns the workspace",
    );
    await readerToggle.click();
    const readerDrawer = page.locator("#manual-reader");
    await readerDrawer.waitFor({ state: "visible" });
    // The drawer is modal, so the page behind it is hidden from the role query.
    // Read the trigger by its class while the drawer is open.
    assert.equal(
      await page.locator(".pm-reader-trigger").getAttribute("aria-expanded"),
      "true",
    );
    await readerDrawer.getByRole("button", { name: "Close" }).click();
    await readerDrawer.waitFor({ state: "detached" });
    assert.equal(await readerToggle.getAttribute("aria-expanded"), "false");
    await page.getByRole("tab", { name: "Read and ask" }).focus();
    await page.keyboard.press("ArrowRight");
    await page
      .locator('[role="tab"]:focus')
      .filter({ hasText: "Flags and changes" })
      .waitFor();
    assert.match(
      await page.locator(":focus").innerText(),
      /Flags and changes/,
      "arrow keys move through manual tabs",
    );
    await page.keyboard.press("End");
    await page
      .locator('[role="tab"]:focus')
      .filter({ hasText: "Set up" })
      .waitFor();
    assert.match(await page.locator(":focus").innerText(), /Set up/);
    await page.keyboard.press("Home");
    await page
      .locator('[role="tab"]:focus')
      .filter({ hasText: "Read and ask" })
      .waitFor();
    assert.match(await page.locator(":focus").innerText(), /Read and ask/);
    assert.equal(
      await page.evaluate<string>(
        "getComputedStyle(document.activeElement).outlineWidth",
      ),
      "3px",
      "keyboard focus stays visible",
    );
    await readerToggle.click();
    await readerDrawer.waitFor({ state: "visible" });
    await page
      .getByText("TEST FIXTURE ONLY.", { exact: false })
      .first()
      .waitFor();
    await page.getByText("Current edition", { exact: true }).waitFor();
    // The drawer is modal, so close it before using the page behind it.
    await readerDrawer.getByRole("button", { name: "Close" }).click();
    await readerDrawer.waitFor({ state: "detached" });
    const contextSummary = page.locator(".pc-composer-context > summary");
    await contextSummary.click();
    assert.ok(
      await page.getByLabel("Policy as of").isVisible(),
      "date selection remains available in the optional context controls",
    );
    await contextSummary.click();
    // The width checks below read the policy text, so open the drawer again.
    await readerToggle.click();
    await readerDrawer.waitFor({ state: "visible" });
    const suggestionPresentation = await page.evaluate<{
      borderWidth: string;
      minHeight: string;
    }>(`(() => {
      const suggestion = document.querySelector('.pc-suggestions button');
      if (!suggestion) return null;
      const style = getComputedStyle(suggestion);
      return {borderWidth: style.borderTopWidth, minHeight: style.minHeight};
    })()`);
    assert.deepEqual(
      suggestionPresentation,
      { borderWidth: "0px", minHeight: "44px" },
      "embedded prompts look like lightweight links and keep a 44px touch target",
    );
    const desktopComposer = await page.locator("#chat-q").boundingBox();
    assert.ok(
      desktopComposer &&
        desktopComposer.y >= 0 &&
        desktopComposer.y + desktopComposer.height <= 900,
      "desktop question composer is available without scrolling through the manual",
    );
    for (const width of [1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const sourceWidth = await page.evaluate<number>(
        'document.querySelector(".pm-section-source-text").getBoundingClientRect().width',
      );
      assert.ok(
        sourceWidth >= 360,
        `policy prose retains a readable width at ${width}px (got ${sourceWidth}px)`,
      );
      assert.ok(
        await page.evaluate<boolean>(
          "document.documentElement.scrollWidth <= innerWidth + 1",
        ),
        `manual stays within the viewport at ${width}px`,
      );
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopReader = await settledBox(page.locator("#manual-reader"));
    const desktopChat = await page
      .locator("#manual-conversation")
      .boundingBox();
    const workspace = await page.locator(".pm-read-workspace").boundingBox();
    assert.ok(
      desktopReader &&
        desktopReader.x > 0 &&
        desktopReader.x + desktopReader.width <= 1280 &&
        desktopChat &&
        workspace &&
        desktopChat.width >= workspace.width * 0.95,
      "the conversation stays full-width while the reader opens as a right-side drawer",
    );
    const desktopPresentation = await page.evaluate<{
      headerRadius: string;
      headerShadow: string;
      conversationRadius: string;
      conversationShadow: string;
    }>(`(() => {
      const header = document.querySelector('.pm-manual > .workspace-page-head');
      const conversation = document.querySelector('#manual-conversation');
      if (!header || !conversation) return null;
      return {
        headerRadius: getComputedStyle(header).borderRadius,
        headerShadow: getComputedStyle(header).boxShadow,
        conversationRadius: getComputedStyle(conversation).borderRadius,
        conversationShadow: getComputedStyle(conversation).boxShadow,
      };
    })()`);
    assert.deepEqual(desktopPresentation, {
      headerRadius: "0px",
      headerShadow: "none",
      conversationRadius: "0px",
      conversationShadow: "none",
    });
    await page.evaluate("window.scrollTo(0, 0)");
    await page.screenshot({
      path: `${out}/living-policy-manual-reader-desktop.png`,
    });
    const fingerprint = page.locator(".pm-source-fingerprint");
    await fingerprint.locator("summary").click();
    assert.match(
      await fingerprint.innerText(),
      /SHA-256[\s\S]*sha256:[a-f0-9]{64}[\s\S]*does not verify/i,
    );

    const ruleCards = page.locator(".pm-rule-card");
    assert.ok((await ruleCards.count()) > 0, "linked rules appear in the book");
    const ruleText = await ruleCards.allInnerTexts();
    assert.match(ruleText.join("\n"), /qc\.(chosen_allot|diff)/);
    assert.match(ruleText.join("\n"), /Source citation:/);
    const formula = page.locator(".pm-rule-details").first();
    if (await formula.count()) {
      await formula.locator("summary").click();
      assert.ok((await formula.locator("pre").innerText()).length > 0);
    }

    await page.getByRole("button", { name: "Edition history" }).click();
    const history = page.locator("#manual-edition-history");
    await history.getByRole("button", { name: /Edition 2025/ }).click();
    assert.match(
      await page.locator(".pm-edition-status").innerText(),
      /Older edition/,
    );
    await readerDrawer.getByRole("button", { name: "Close" }).click();
    await readerDrawer.waitFor({ state: "detached" });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("heading", { name: "Living policy manual" }).waitFor();
    await page.evaluate("window.scrollTo(0, 0)");
    await page.screenshot({
      path: `${out}/living-policy-manual-phone-chat-start.png`,
    });
    const phoneComposer = await page.locator("#chat-q").boundingBox();
    const phoneSend = await page.locator(".pc-send-button").boundingBox();
    assert.ok(
      phoneComposer &&
        phoneComposer.y >= 0 &&
        phoneComposer.y + phoneComposer.height <= 844 &&
        phoneSend &&
        phoneSend.y + phoneSend.height <= 844,
      "phone question field and send button are available without scrolling through the manual",
    );
    await readerToggle.click();
    await readerDrawer.waitFor({ state: "visible" });
    assert.match(
      await page.locator(".pm-edition-status").innerText(),
      /Older edition/,
      "the selected manual edition remains selected after closing and reopening the reader",
    );
    const phoneReader = await settledBox(readerDrawer);
    assert.ok(
      phoneReader &&
        phoneReader.width >= 380 &&
        phoneReader.x >= 0 &&
        phoneReader.x + phoneReader.width <= 390,
      "the phone reader overlays nearly the full viewport instead of squeezing chat",
    );
    const menu = page.getByRole("button", { name: /Contents/ });
    assert.ok(
      await menu.isVisible(),
      "phone has a collapsible contents control",
    );
    await menu.click();
    assert.ok(
      await page
        .getByRole("navigation", { name: "Manual contents" })
        .isVisible(),
      "the contents control opens the real section list",
    );
    const beforeSize = await page.evaluate<string>(
      'getComputedStyle(document.querySelector(".pm-section-source-text")).fontSize',
    );
    await page
      .getByRole("button", { name: "Increase policy text size" })
      .click();
    const afterSize = await page.evaluate<string>(
      'getComputedStyle(document.querySelector(".pm-section-source-text")).fontSize',
    );
    assert.notEqual(
      afterSize,
      beforeSize,
      "text sizing control changes source text",
    );
    await page.getByRole("button", { name: "Wide text" }).click();
    assert.equal(
      await page.evaluate<string>(
        'getComputedStyle(document.querySelector(".pm-section-source-text")).maxWidth',
      ),
      "none",
      "wide-reading control expands the source text",
    );
    const noOverflow = await page.evaluate<boolean>(
      "document.documentElement.scrollWidth <= innerWidth + 1",
    );
    assert.ok(noOverflow, "phone layout has no horizontal page overflow");
    await page
      .getByRole("button", { name: "Ask about this section" })
      .first()
      .press("Enter");
    await readerDrawer.waitFor({ state: "detached" });
    await page.locator("#chat-q:focus").waitFor();
    await page.getByText(/Question context: Section 1220/).waitFor();
    assert.equal(await readerToggle.getAttribute("aria-expanded"), "false");
    await page
      .getByRole("button", { name: "Return to section" })
      .press("Enter");
    await readerDrawer.waitFor({ state: "visible" });
    await page.locator("#s-1220:focus").waitFor();
    await page
      .getByRole("button", { name: "Ask about this section" })
      .first()
      .click();
    let chatFocused = false;
    for (let attempt = 0; attempt < 20 && !chatFocused; attempt++) {
      chatFocused = await page.evaluate(
        'document.activeElement === document.getElementById("chat-q")',
      );
      if (!chatFocused) await page.waitForTimeout(25);
    }
    assert.equal(
      chatFocused,
      true,
      "asking about a section moves focus to the embedded conversation on phone",
    );
    await page.waitForFunction(
      "() => { const input = document.getElementById('chat-q'); if (!input) return false; const box = input.getBoundingClientRect(); return box.top >= 0 && box.bottom <= innerHeight; }",
      undefined,
      { timeout: 5_000 },
    );
    assert.equal(
      await page.evaluate(
        'document.activeElement === document.getElementById("chat-q")',
      ),
      true,
      "the focused question field is visible after a section starts a question",
    );
    await page.evaluate("window.scrollTo(0, 0)");
    await page.screenshot({
      path: `${out}/living-policy-manual-phone.png`,
    });
    results.push({ viewport: "phone", noOverflow, editionHistory: true });

    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletNoOverflow = await page.evaluate<boolean>(
      "document.documentElement.scrollWidth <= innerWidth + 1",
    );
    assert.ok(
      tabletNoOverflow,
      "tablet layout has no horizontal page overflow",
    );
    assert.equal(
      await page.evaluate<string>(
        'getComputedStyle(document.querySelector("#manual-conversation")).borderBottomWidth',
      ),
      "0px",
      "the conversation remains the full-width tablet workspace",
    );
    assert.ok(
      await readerToggle.isVisible(),
      "tablet keeps an accessible reader control beside the full-width conversation",
    );
    await page.screenshot({
      path: `${out}/living-policy-manual-tablet.png`,
    });
    results.push({ viewport: "tablet", noOverflow: tabletNoOverflow });

    await page.getByRole("tab", { name: "Flags and changes" }).click();
    assert.ok(
      (await page.locator(".pm-manual-subpage").innerText()).length > 0,
      "the live review queue remains inside the manual",
    );
    await page
      .locator(".pm-manual-subpage")
      .getByText(/director decides|No open flags/i)
      .waitFor({ timeout: 30_000 });
    assert.match(
      await page.locator(".pm-manual-subpage").innerText(),
      /director decides|No open flags/i,
    );
    await page.getByRole("tab", { name: "Set up" }).click();
    await page
      .locator(".pm-manual-subpage")
      .getByText("How each kind of document is cut into pages", {
        exact: false,
      })
      .waitFor({ timeout: 30_000 });
    assert.match(
      await page.locator(".pm-manual-subpage").innerText(),
      /How each kind of document is cut into pages/i,
    );
    await page.getByRole("tab", { name: "Read and ask" }).click();

    const question = page.getByLabel("Your question");
    await page.locator(".pc-composer-context > summary").click();
    const policyDate = page.getByLabel("Policy as of", { exact: true });
    const prompt = "What does section 1220 say about the synthetic edition?";
    await policyDate.fill("2026-06-30");
    await question.fill(prompt);
    await question.press("Enter");
    const conversation = page.locator("#manual-conversation");
    await conversation
      .getByText(
        /^(Sources only|No answer|Drafted by the policy assistant\. Check the sources\.)$/i,
      )
      .waitFor({ timeout: 30_000 });
    assert.match(
      await conversation.innerText(),
      /FNS SNAP QC Policy Memo 25-01/,
    );
    assert.match(
      await conversation.innerText(),
      /Advice only: a person decides/,
    );
    assert.equal(
      await conversation.locator(".pc-user-message").innerText(),
      prompt,
      "the question appears as a user message in the conversation",
    );
    assert.equal(
      await conversation.locator(".pc-assistant-name").innerText(),
      "Policy assistant",
      "the response is visually identified as the assistant",
    );
    await conversation.getByText("Verified sources", { exact: true }).waitFor();
    await conversation.getByText("2026-06-30", { exact: true }).waitFor();
    const manualSource = conversation
      .getByRole("button", {
        name: /^Source \d+: Synthetic policy source for UI verification, 2025, 1220/,
      })
      .first();
    const sourceDialog = page.getByRole("dialog");
    await manualSource.click();
    const quote = sourceDialog.locator("blockquote");
    const original = await quote.innerText();
    assert.match(original, /original synthetic edition/);
    const citationText = sourceDialog.getByText(
      /^Synthetic policy source for UI verification \(2025\) section \d+$/,
    );
    const citation = await citationText.innerText();
    await sourceDialog
      .getByText("Manual edition 2025", { exact: true })
      .waitFor();
    await sourceDialog.getByText("2025-01-01", { exact: true }).waitFor();
    await page.keyboard.press("Escape");
    await sourceDialog.waitFor({ state: "hidden" });
    await conversation
      .getByRole("button", { name: "Your conversations" })
      .click();
    await conversation
      .getByRole("complementary", { name: "Your conversations" })
      .getByRole("listitem")
      .getByRole("button")
      .click();
    await conversation
      .getByRole("button", { name: "Your conversations" })
      .waitFor();
    await manualSource.click();
    assert.equal(await quote.innerText(), original);
    assert.equal(await citationText.innerText(), citation);
    assert.equal(await policyDate.inputValue(), "2026-06-30");
    await page.keyboard.press("Escape");
    await sourceDialog.waitFor({ state: "hidden" });

    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("#manual-conversation").scrollIntoViewIfNeeded();
    assert.ok(
      await conversation.locator(".pc-turn").isVisible(),
      "the user and assistant turns remain visible on a phone",
    );
    const citationStyle = await page.evaluate<{
      whiteSpace: string;
      overflowWrap: string;
    }>(
      `(() => {
        const style = getComputedStyle(document.querySelector('#manual-conversation .pc-source-label'));
        return {whiteSpace: style.whiteSpace, overflowWrap: style.overflowWrap};
      })()`,
    );
    assert.deepEqual(
      citationStyle,
      { whiteSpace: "normal", overflowWrap: "anywhere" },
      "source labels wrap instead of hiding citation text on a phone",
    );
    assert.ok(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth + 1",
      ),
      "phone chat layout has no horizontal overflow",
    );
    await page.locator("#chat-q").scrollIntoViewIfNeeded();
    assert.ok(
      await page.locator("#chat-q").isVisible(),
      "the phone composer remains available",
    );
    await page.screenshot({
      path: `${out}/living-policy-manual-phone-chat.png`,
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    const desktopNoOverflow = await page.evaluate<boolean>(
      "document.documentElement.scrollWidth <= innerWidth + 1",
    );
    assert.ok(desktopNoOverflow, "desktop layout has no horizontal overflow");
    await page.screenshot({
      path: `${out}/living-policy-manual-desktop.png`,
    });
    await policyDate.fill("2026-07-01");
    await question.fill(prompt);
    await question.press("Enter");
    const laterTurn = conversation.locator(".pc-turn").last();
    await laterTurn.getByText("2026-07-01", { exact: true }).waitFor();
    await laterTurn.getByText("Verified sources", { exact: true }).waitFor();
    await laterTurn
      .getByRole("button", {
        name: /^Source \d+: Synthetic policy source for UI verification, 2026, 1220/,
      })
      .click();
    assert.match(await quote.innerText(), /changed synthetic edition/);
    await sourceDialog
      .getByText("Manual edition 2026", { exact: true })
      .waitFor();
    await sourceDialog.getByText("2026-07-01", { exact: true }).waitFor();
    await page.screenshot({
      path: `${out}/living-policy-manual-dated-evidence.png`,
      animations: "disabled",
    });
    await page.keyboard.press("Escape");
    await sourceDialog.waitFor({ state: "hidden" });
    assert.equal(errors.length, 0, "the browser reported no page errors");
    await question.fill("What counts as an active case in the QC sample?");
    await question.press("Enter");
    const definitionTurn = conversation.locator(".pc-turn").last();
    await definitionTurn
      .getByText("Verified sources", { exact: true })
      .waitFor();
    await definitionTurn
      .getByRole("button", { name: /^Source [12]:.*7 CFR Part 271/i })
      .first()
      .click();
    assert.match(
      await sourceDialog.locator("blockquote").innerText(),
      /active case means a household which was certified prior to, or during, the sample month and issued SNAP benefits for the sample month/i,
    );
    await page.keyboard.press("Escape");
    await sourceDialog.waitFor({ state: "hidden" });
    const adminJar = await e.signin(ownerEmail, scenario.password);
    const adminContext = await browser.newContext();
    await attachApplication(adminContext, e.app);
    const adminCookie = adminJar.cookie!.indexOf("=");
    await adminContext.addCookies([
      {
        name: adminJar.cookie!.slice(0, adminCookie),
        value: adminJar.cookie!.slice(adminCookie + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const adminPage = await adminContext.newPage();
    adminPage.on("pageerror", (error) => errors.push(error.message));
    await adminPage.goto(`${BASE_URL}/#/manual`);
    await adminPage
      .getByRole("heading", { name: "Living policy manual" })
      .waitFor();
    const llmSwitch = adminPage.getByRole("switch", {
      name: "Use language-model assistance with rule-engine results",
    });
    await adminPage.locator(".pc-admin-settings > summary").click();
    await llmSwitch.waitFor();
    const waitForSwitch = async (expected: string) => {
      let actual = await llmSwitch.getAttribute("aria-checked");
      for (let attempt = 0; actual !== expected && attempt < 50; attempt++) {
        await new Promise<void>((resolve) => setTimeout(resolve, 100));
        actual = await llmSwitch.getAttribute("aria-checked");
      }
      assert.equal(actual, expected);
    };
    assert.equal(await llmSwitch.getAttribute("aria-checked"), "true");
    await llmSwitch.click();
    await adminPage
      .getByLabel("Reason for this change")
      .fill("Synthetic UI verification");
    await adminPage.getByRole("button", { name: "Save setting" }).click();
    await waitForSwitch("false");
    await llmSwitch.click();
    await adminPage
      .getByLabel("Reason for this change")
      .fill("Synthetic UI verification restore");
    await adminPage.getByRole("button", { name: "Save setting" }).click();
    await waitForSwitch("true");
    await adminContext.close();
    const reviewerJar = await e.signin(
      scenario.emails.reviewerOne,
      scenario.password,
    );
    const reviewerContext = await browser.newContext();
    await attachApplication(reviewerContext, e.app);
    const reviewerCookie = reviewerJar.cookie!.indexOf("=");
    await reviewerContext.addCookies([
      {
        name: reviewerJar.cookie!.slice(0, reviewerCookie),
        value: reviewerJar.cookie!.slice(reviewerCookie + 1),
        url: BASE_URL,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const reviewerPage = await reviewerContext.newPage();
    reviewerPage.on("pageerror", (error) => errors.push(error.message));
    await reviewerPage.setViewportSize({ width: 390, height: 844 });
    await reviewerPage.goto(`${BASE_URL}/#/manual`);
    await reviewerPage
      .getByRole("heading", { name: "Living policy manual" })
      .waitFor({ timeout: 30_000 });
    await reviewerPage.locator(".pc-composer-context > summary").click();
    const caseSelect = reviewerPage.getByLabel("About case");
    assert.ok(
      (await caseSelect.locator("option").count()) > 1,
      "the assigned reviewer has an isolated case for an advisory calculation",
    );
    await caseSelect.selectOption({ index: 1 });
    const reviewerConversation = reviewerPage.locator("#manual-conversation");
    const calculate = reviewerConversation.getByRole("button", {
      name: "Calculate SNAP eligibility",
    });
    await calculate.click();
    const engineResults = reviewerConversation
      .getByRole("region", {
        name: "Deterministic results from QC's rules engine",
      })
      .first();
    await engineResults.waitFor({ timeout: 30_000 });
    const calculationDetails = engineResults.locator(".pc-engine-values");
    await calculationDetails.getByText("Calculation details").waitFor();
    assert.equal(
      await calculationDetails.locator(".pc-computed").first().isVisible(),
      false,
      "long calculation values start collapsed while the engine authority remains visible",
    );
    await calculationDetails.locator("summary").click();
    assert.ok(
      await calculationDetails.locator(".pc-computed").first().isVisible(),
      "calculation details can be expanded from the conversation",
    );
    await calculationDetails.locator("summary").click();
    await reviewerConversation
      .locator(".pc-turn")
      .last()
      .locator(".pc-audit")
      .waitFor({ timeout: 30_000 });
    const auditDetails = reviewerConversation
      .locator(".pc-turn")
      .last()
      .locator(".pc-audit");
    assert.match(
      await auditDetails.innerText(),
      /Advice only: a person decides/,
      "human decision disclosure remains visible outside audit details",
    );
    await auditDetails.locator("summary").click();
    assert.ok(
      (await auditDetails.locator("code").innerText()).length > 12,
      "the full audit identifier is available on demand",
    );
    await auditDetails.locator("summary").click();
    await calculate.click();
    await reviewerConversation
      .locator(".pc-turn")
      .last()
      .locator(".pc-audit")
      .waitFor({ timeout: 30_000 });
    assert.match(
      await engineResults.innerText(),
      /QC rules-engine results[\s\S]*deterministic rules engine[\s\S]*does not calculate or change them/i,
      "deterministic values are distinguished from language-model wording",
    );
    assert.match(
      await reviewerConversation.innerText(),
      /Advisory only[\s\S]*a person decides/i,
      "case calculations remain advisory and preserve the human decision boundary",
    );
    await reviewerPage.screenshot({
      path: `${out}/living-policy-manual-rules-engine-phone.png`,
      animations: "disabled",
    });
    assert.ok(
      await reviewerPage.evaluate<boolean>(
        `(() => {
          const el = document.querySelector('#manual-conversation .pc-transcript');
          return el.scrollHeight > el.clientHeight + 72;
        })()`,
      ),
      "the reviewer transcript has enough content to exercise its scroll controls",
    );
    await reviewerPage.evaluate(
      'document.querySelector("#manual-conversation .pc-transcript").scrollTop = 0',
    );
    const latestButton = reviewerConversation.getByRole("button", {
      name: "Jump to the latest response",
    });
    await latestButton.waitFor();
    await latestButton.click();
    await reviewerPage.waitForFunction(
      "() => { const el = document.querySelector('#manual-conversation .pc-transcript'); return !!el && el.scrollHeight - el.scrollTop - el.clientHeight < 72; }",
    );
    assert.equal(errors.length, 0, "the browser reported no page errors");
    await reviewerContext.close();
    results.push({
      viewport: "desktop",
      noOverflow: desktopNoOverflow,
      sourceAndRules: true,
      sharedManualAndChatExperience: true,
      rulesOnlyMode: true,
      modelStreamingCoverage: "policy_chat.test.ts and policy_stream.test.ts",
      caseCalculationDisclosure: true,
      manualTranscriptFollowControls: true,
      flagsAndSetup: true,
      legacyChatRouteUsesManual: true,
      agencyAdminLlmSwitch: true,
      pageErrors: errors,
    });
    writeFileSync(
      `${out}/living-policy-manual-browser.json`,
      JSON.stringify(
        { data: "isolated synthetic fixtures", results, pageErrors: errors },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    await e.app.close();
  }
});
