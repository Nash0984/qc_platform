// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Measures built workspace startup and navigation over throttled HTTP with real sign-in.
 * @module workspace_performance.browser
 * @remarks Data handled: isolated fictional accounts and records; reports contain timing and asset sizes only.
 * Access: developer benchmark; real application authentication and permissions remain enabled.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  chromium,
  type Page,
  type CDPSession,
  type Route,
} from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { DESIGN_SYSTEMS } from "../shared/design_systems.js";

import {
  evaluateWorkspacePerformance,
  type WorkspaceSample,
} from "./workspace_performance_budget.js";

// Approved comparison conditions, not a claim about a particular agency's hardware.
const profiles = [
  { name: "desktop", width: 1365, height: 900, mbps: 10, latency: 40, cpu: 1 },
  {
    name: "constrained-laptop",
    width: 1365,
    height: 900,
    mbps: 1.6,
    latency: 150,
    cpu: 4,
  },
  { name: "phone", width: 390, height: 844, mbps: 1.6, latency: 150, cpu: 4 },
  { name: "tablet", width: 768, height: 1024, mbps: 1.6, latency: 150, cpu: 4 },
];

async function configure(cdp: CDPSession, profile: (typeof profiles)[number]) {
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: profile.latency,
    downloadThroughput: (profile.mbps * 1_000_000) / 8,
    uploadThroughput: (profile.mbps * 1_000_000) / 8,
    connectionType: "cellular4g",
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: profile.cpu });
}

async function signIn(page: Page, email: string, password: string) {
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
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/auth/login" &&
        r.request().method() === "POST",
    ),
    page.getByRole("button", { name: "Sign in", exact: true }).click(),
  ]);
  assert.equal(response.status(), 200);
  await page
    .getByRole("button", {
      name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
    })
    .click();
  await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
  const me = (await page.evaluate(async () =>
    (await fetch("/api/auth/me")).json(),
  )) as { authenticated: boolean; stage: string };
  assert.equal(me.authenticated, true);
  assert.equal(me.stage, "full");
}

async function painted(page: Page) {
  await page.evaluate(
    "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
  );
}

async function resources(page: Page) {
  await page.waitForLoadState("networkidle");
  return page.evaluate(() =>
    performance.getEntriesByType("resource").map((entry) => {
      const r = entry as PerformanceResourceTiming;
      return {
        path: new URL(r.name).pathname,
        transferBytes: r.transferSize,
        encodedBytes: r.encodedBodySize,
        decodedBytes: r.decodedBodySize,
      };
    }),
  );
}

async function screenEvidence(page: Page, name: string) {
  assert.ok(
    await page.evaluate<boolean>(
      "document.documentElement.scrollWidth <= innerWidth",
    ),
    `${name} fits the viewport`,
  );
  if (process.env.WORKSPACE_PERF_SCREENSHOTS) {
    mkdirSync(process.env.WORKSPACE_PERF_SCREENSHOTS, { recursive: true });
    await page.screenshot({
      path: `${process.env.WORKSPACE_PERF_SCREENSHOTS}/${name}.png`,
      animations: "disabled",
    });
  }
}

test(
  "measure startup and first/repeat workspace switches on approved browser profiles",
  { timeout: 900_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
      "Benchmark requires isolated storage",
    );
    const env = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "demo";
    });
    await createCaseEligibilityScenario(env);
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const output =
      process.env.WORKSPACE_PERF_REPORT ??
      "generated-artifacts/workspace-performance/current.json";
    const samples: WorkspaceSample[] = [];
    const errors: string[] = [];
    let status = "running";
    let budgetResults:
      ReturnType<typeof evaluateWorkspacePerformance> | undefined;
    const selectedProfiles =
      process.env.WORKSPACE_PERF_PROFILES?.split(",") ??
      profiles.map((profile) => profile.name);
    assert.ok(
      selectedProfiles.length &&
        selectedProfiles.every((name) =>
          profiles.some((profile) => profile.name === name),
        ),
      "Unknown benchmark profile",
    );
    const save = () => {
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(
        output,
        JSON.stringify(
          {
            browser: browser.version(),
            transport:
              "Real local HTTP, production Vite build, no response interception",
            cache:
              "HTTP cache disabled; repeat switches reuse evaluated JavaScript modules",
            metric:
              "Custom task readiness through a working control and two animation frames; not Lighthouse TTI or field INP",
            profiles,
            selectedProfiles,
            status,
            samples,
            errors,
            budgetResults,
          },
          null,
          2,
        ) + "\n",
      );
    };
    try {
      await env.app.listen({
        port: new URL(BASE_URL).port ? Number(new URL(BASE_URL).port) : 80,
        host: "127.0.0.1",
      });
      for (const profile of profiles) {
        if (!selectedProfiles.includes(profile.name)) continue;
        const actor = await createTestActor(env, {
          email: `performance-${profile.name}@example.test`,
          name: "Performance Test Supervisor",
          roles: ["qc_supervisor"],
          mustChange: false,
        });
        const context = await browser.newContext({ viewport: profile });
        const loginPage = await context.newPage();
        await signIn(loginPage, actor.email, actor.password!);
        await loginPage.close();
        for (let run = 1; run <= 3; run++) {
          const publicContext = await browser.newContext({ viewport: profile });
          const publicPage = await publicContext.newPage();
          publicPage.on("pageerror", (e) => errors.push(e.message));
          publicPage.on("response", (r) => {
            if (r.status() >= 400)
              errors.push(`${r.status()} ${new URL(r.url()).pathname}`);
          });
          await configure(
            await publicContext.newCDPSession(publicPage),
            profile,
          );
          const publicStart = performance.now();
          await publicPage.goto(BASE_URL);
          const email = publicPage.getByRole("textbox", {
            name: "Email",
            exact: true,
          });
          await email.fill("readiness@example.test");
          await painted(publicPage);
          const signinReadyMs = performance.now() - publicStart;
          const signinResources = await resources(publicPage);
          if (run === 1)
            await screenEvidence(publicPage, `${profile.name}-signin`);
          await publicContext.close();

          const page = await context.newPage();
          const contentEncodings = new Map<string, string>();
          page.on("pageerror", (e) => errors.push(e.message));
          page.on("response", (r) => {
            contentEncodings.set(
              new URL(r.url()).pathname,
              r.headers()["content-encoding"] ?? "identity",
            );
            if (r.status() >= 400)
              errors.push(`${r.status()} ${new URL(r.url()).pathname}`);
          });
          await configure(await context.newCDPSession(page), profile);
          const start = performance.now();
          await page.goto(`${BASE_URL}/#/`);
          await page
            .getByRole("heading", { name: "Home", exact: true })
            .waitFor();
          await page
            .getByRole("button", { name: "Find a page, section or case" })
            .click();
          await page
            .getByRole("combobox", { name: "Find a page, section or case" })
            .fill("Cases");
          await page.keyboard.press("Escape");
          await painted(page);
          const startupReadyMs = performance.now() - start;
          const startupResources = await resources(page);
          const startupStyles = startupResources.filter((r) =>
            r.path.endsWith(".css"),
          );
          assert.ok(startupStyles.length > 0);
          for (const sheet of startupStyles) {
            assert.ok(sheet.encodedBytes > 0 && sheet.decodedBytes > 0);
            if (contentEncodings.get(sheet.path) === "identity") {
              assert.equal(sheet.encodedBytes, sheet.decodedBytes);
            } else {
              assert.match(
                contentEncodings.get(sheet.path) ?? "",
                /^(br|gzip)$/,
              );
              assert.ok(sheet.encodedBytes < sheet.decodedBytes);
            }
          }
          if (run === 1) await screenEvidence(page, `${profile.name}-home`);
          const switches: WorkspaceSample["switches"] = [];
          for (const [path, heading, action] of [
            ["/cases", "Cases", "cases-first"],
            ["/account", "My account", "account-first"],
            ["/", "Home", "home-return"],
            ["/cases", "Cases", "cases-repeat"],
          ] as const) {
            await page.evaluate(() => performance.clearResourceTimings());
            const switchStart = performance.now();
            if (!(await page.locator(`a[href="#${path}"]:visible`).count()))
              await page
                .getByRole("button", { name: "Open menu", exact: true })
                .click();
            await page.locator(`a[href="#${path}"]:visible`).first().click();
            await page
              .getByRole("heading", { name: heading, exact: true })
              .waitFor();
            if (path === "/cases") {
              const search = page.getByRole("textbox", { name: "Find a case" });
              await search.fill("readiness");
              assert.equal(await search.inputValue(), "readiness");
              await search.clear();
            }
            await painted(page);
            const readyMs = performance.now() - switchStart;
            const assets = await resources(page);
            if (run === 1)
              await screenEvidence(page, `${profile.name}-${action}`);
            switches.push({ action, readyMs, resources: assets });
          }
          samples.push({
            profile: profile.name,
            run,
            signinReadyMs,
            signinResources,
            startupReadyMs,
            startupResources,
            switches,
          });
          save();
          await page.close();
          console.log(`Measured ${profile.name} run ${run}`);
        }
        await context.close();
      }
      budgetResults = evaluateWorkspacePerformance(samples, selectedProfiles);
      for (const warning of budgetResults.warnings)
        console.warn(`READINESS WARNING: ${warning}`);
      assert.deepEqual(
        budgetResults.failures,
        [],
        "Workspace download budgets",
      );
      assert.deepEqual(errors, []);
      status = "passed";
    } catch (error) {
      status = "failed";
      errors.push(error instanceof Error ? error.message : String(error));
      throw error;
    } finally {
      save();
      await browser.close();
      await env.app.close();
      await env.db.close();
    }
  },
);

test(
  "selective styles preserve signed-in controls and agency themes at phone, tablet and desktop widths",
  { timeout: 240_000 },
  async () => {
    for (const key of [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ])
      assert.equal(process.env[key], undefined, "Requires isolated storage");
    const env = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "demo";
    });
    const scenario = await createCaseEligibilityScenario(env);
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      await env.app.listen({
        port: Number(new URL(BASE_URL).port),
        host: "127.0.0.1",
      });
      const actor = await createTestActor(env, {
        name: "Styles Test Supervisor",
        roles: ["qc_supervisor"],
        mustChange: false,
      });
      const admin = await createTestActor(env, {
        name: "Styles Test Administrator",
        roles: ["system_admin"],
        mustChange: false,
      });
      // The supervisor can read the unassigned pool through normal permissions.
      await env.db.query("UPDATE cases SET reviewer_id=NULL WHERE id=$1", [
        scenario.caseIds[0],
      ]);
      const page = await (await browser.newContext()).newPage();
      const adminPage = await (await browser.newContext()).newPage();
      const errors: string[] = [];
      for (const screen of [page, adminPage]) {
        screen.on("pageerror", (error) => errors.push(error.message));
        screen.on("response", (response) => {
          if (response.status() >= 400)
            errors.push(
              `${response.status()} ${new URL(response.url()).pathname}`,
            );
        });
      }
      await signIn(page, actor.email, actor.password!);
      await signIn(adminPage, admin.email, admin.password!);
      for (const { id } of DESIGN_SYSTEMS) {
        await adminPage.setViewportSize({ width: 1365, height: 900 });
        await adminPage.goto(`${BASE_URL}/#/configuration`);
        const design = adminPage.getByLabel("Agency design system");
        await design.waitFor();
        if ((await design.inputValue()) !== id) {
          await design.selectOption(id);
          await adminPage
            .getByRole("button", { name: "Save for this agency" })
            .click();
          await adminPage.getByText("Design saved for this agency.").waitFor();
        }
        for (const width of [390, 768, 1365]) {
          await page.setViewportSize({ width, height: 900 });
          await page.goto(`${BASE_URL}/#/`);
          await page.reload();
          // Theme application precedes React mounting; wait for the live shell.
          await page
            .getByRole("heading", { name: "Home", exact: true })
            .waitFor();
          await page.locator(`html[data-design-system="${id}"]`).waitFor();
          for (const [path, heading] of [
            ["/", "Home"],
            ["/cases", "Cases"],
            ["/account", "My account"],
            [`/case/${scenario.caseIds[0]}?tab=comp`, null],
          ] as const) {
            await page.goto(`${BASE_URL}/#${path}`);
            if (heading)
              await page
                .getByRole("heading", { name: heading, exact: true })
                .waitFor({ timeout: 10_000 })
                .catch(async (error) => {
                  console.error("Screen failure", {
                    path,
                    width,
                    theme: id,
                    errors,
                    body: await page.locator("body").innerText(),
                  });
                  throw error;
                });
            if (path === "/") {
              const finder = page.getByRole("button", {
                name: "Find a page, section or case",
              });
              await finder.focus();
              assert.ok(
                await page.evaluate<boolean>(`(() => {
                  const s = getComputedStyle(document.activeElement);
                  return s.outlineStyle !== 'none' || s.boxShadow !== 'none';
                })()`),
                "Keyboard focus remains visible",
              );
              await page.keyboard.press("Enter");
              await page
                .getByRole("combobox", {
                  name: "Find a page, section or case",
                })
                .fill("Cases");
              await page.keyboard.press("Escape");
            } else if (path === "/cases") {
              const search = page.getByRole("textbox", { name: "Find a case" });
              await search.fill("styles");
              assert.equal(await search.inputValue(), "styles");
              await search.clear();
            } else if (path.startsWith("/case/")) {
              await page
                .getByRole("tab", { name: "Computation", exact: true })
                .waitFor();
              await page
                .getByRole("tab", { name: "Field investigation", exact: true })
                .click();
              await page.waitForURL((url) => url.hash.endsWith("?tab=field"));
            }
            await painted(page);
            await screenEvidence(
              page,
              `${id}-${width}-${path.split("/")[1] || "home"}`,
            );
          }
          await adminPage.setViewportSize({ width, height: 900 });
          await adminPage.goto(`${BASE_URL}/#/manual`);
          await adminPage
            .getByRole("heading", { name: "Living policy manual", exact: true })
            .waitFor();
          await adminPage.locator(".pc-chat").waitFor();
          await screenEvidence(adminPage, `${id}-${width}-manual`);
          await adminPage.goto(`${BASE_URL}/#/configuration`);
          await adminPage.getByLabel("Agency design system").waitFor();
          assert.equal(
            await adminPage.getByLabel("Agency design system").inputValue(),
            id,
          );
          await screenEvidence(adminPage, `${id}-${width}-configuration`);
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
      await env.app.close();
      await env.db.close();
    }
  },
);

test(
  "split workspaces preserve direct links, history, permissions and download failure recovery",
  { timeout: 180_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
    );
    const env = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "demo";
    });
    const scenario = await createCaseEligibilityScenario(env);
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      await env.app.listen({
        port: Number(new URL(BASE_URL).port),
        host: "127.0.0.1",
      });
      const actor = await createTestActor(env, {
        name: "Navigation Test Supervisor",
        roles: ["qc_supervisor"],
        mustChange: false,
      });
      await env.db.query("UPDATE cases SET reviewer_id=NULL WHERE id=$1", [
        scenario.caseIds[0],
      ]);
      const context = await browser.newContext();
      const page = await context.newPage();
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await signIn(page, actor.email, actor.password!);
      const caseAddress = `${BASE_URL}/#/case/${scenario.caseIds[0]}?tab=comp`;
      await page.goto(caseAddress);
      assert.equal(
        await page
          .getByRole("tab", { name: "Computation", exact: true })
          .getAttribute("data-state"),
        "active",
      );
      await page
        .getByRole("tab", { name: "Field investigation", exact: true })
        .click();
      await page.waitForURL((url) => url.hash.endsWith("?tab=field"));
      await page.goBack();
      await page.waitForURL((url) => url.hash.endsWith("?tab=comp"));
      assert.equal(
        await page
          .getByRole("tab", { name: "Computation", exact: true })
          .getAttribute("data-state"),
        "active",
      );
      await page.goForward();
      await page.waitForURL((url) => url.hash.endsWith("?tab=field"));
      await page.goto(`${BASE_URL}/#/unit-workload?tab=queue`);
      await page
        .getByRole("heading", { name: "Unit workload", exact: true })
        .waitFor();
      assert.equal(new URL(page.url()).hash, "#/unit-workload?tab=queue");
      await page.goto(`${BASE_URL}/#/not-a-workspace`);
      await page
        .getByRole("heading", { name: "Page not found", exact: true })
        .waitFor();
      await page
        .getByRole("link", { name: "Return to Home", exact: true })
        .click();
      await page.getByRole("heading", { name: "Home", exact: true }).waitFor();

      let release: Route | undefined;
      await page.route("**/assets/reports-*.js", (route) => {
        release = route;
      });
      const pending = page.waitForRequest("**/assets/reports-*.js", {
        timeout: 15_000,
      });
      await page.evaluate('location.hash = "/reports"');
      await pending;
      await page
        .locator("#main")
        .getByRole("status")
        .filter({ hasText: "Loading" })
        .waitFor();
      await page
        .getByRole("button", { name: "Find a page, section or case" })
        .click();
      await page
        .getByRole("combobox", { name: "Find a page, section or case" })
        .fill("Home");
      await page.getByRole("option", { name: /^Home/ }).first().click();
      await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
      assert.ok(release);
      await release.continue();
      await page.waitForLoadState("networkidle");
      assert.equal(new URL(page.url()).hash, "#/");
      assert.deepEqual(errors, []);
      for (const width of [390, 768, 1365]) {
        await page.setViewportSize({ width, height: 900 });
        assert.ok(
          await page.evaluate<boolean>(
            "document.documentElement.scrollWidth <= innerWidth",
          ),
          `Home fits ${width}px`,
        );
      }
      await page.setViewportSize({ width: 1365, height: 900 });
      // Cases has not been opened in this document, so this exercises a real failed import.
      await page.route("**/assets/cases-*.js", (route) =>
        route.abort("failed"),
      );
      await page.goto(`${BASE_URL}/#/cases`);
      await page
        .getByRole("heading", {
          name: "This page could not be shown",
          exact: true,
        })
        .waitFor();
      await page
        .locator("main")
        .getByRole("link", { name: "Go to Home", exact: true })
        .click();
      await page.getByRole("heading", { name: "Home", exact: true }).waitFor();
      await page.unroute("**/assets/cases-*.js");
      await page.goto(`${BASE_URL}/#/cases`);
      await page
        .getByRole("button", { name: "Reload the page", exact: true })
        .click();
      await page
        .getByRole("textbox", { name: "Find a case" })
        .fill("recovered");
      assert.deepEqual(errors, []);
      await context.close();

      const reviewer = await createTestActor(env, {
        name: "Navigation Test Reviewer",
        roles: ["qc_reviewer"],
        mustChange: false,
      });
      const restricted = await browser.newContext();
      const restrictedPage = await restricted.newPage();
      await signIn(restrictedPage, reviewer.email, reviewer.password!);
      const adminRequests: string[] = [];
      restrictedPage.on("request", (r) => {
        if (/\/assets\/accounts-.*\.js$/.test(new URL(r.url()).pathname))
          adminRequests.push(r.url());
      });
      await restrictedPage.goto(`${BASE_URL}/#/accounts`);
      await restrictedPage
        .getByRole("heading", {
          name: "You don’t have access to this page",
          exact: true,
        })
        .waitFor();
      assert.deepEqual(
        adminRequests,
        [],
        "denied routes never request their workspace module",
      );
      const status = await restrictedPage.evaluate(
        async () => (await fetch("/api/admin/users")).status,
      );
      assert.equal(status, 403, "server authorization stays active");
      await restricted.close();
    } finally {
      await browser.close();
      await env.app.close();
      await env.db.close();
    }
  },
);
