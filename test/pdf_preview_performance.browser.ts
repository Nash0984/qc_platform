// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Measures authenticated short and multi-page letter transfer, first-page readiness, and viewer controls under approved network profiles.
 * @module pdf_preview_performance.browser
 * @remarks Data handled: isolated letter fixtures; reports contain timing and asset sizes only.
 * Access: developer benchmark using the application's real sign-in and PDF route.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { PDFDocument } from "pdf-lib";
import { chromium, type CDPSession, type Page } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import {
  verifyCloseDuringPdfLoad,
  verifyRepeatPdfPreviews,
} from "./pdf_preview_repeat.js";
import { LanguageAccessService } from "../server/domain/language_access.js";
import { LetterService } from "../server/domain/letters.js";
import {
  closePdfBrowser,
  pdfBrowserOptions,
} from "../server/domain/letters_pdf.js";
import { NoticeClockService } from "../server/domain/notice_clocks.js";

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

const shortBody =
  "Dear {{household_head}}, please send your pay stubs by {{response_due}}.";
const letterFixtures = [
  { name: "short", body: shortBody },
  {
    name: "multi-page",
    body: [
      shortBody,
      ...Array.from(
        { length: 18 },
        (_, index) =>
          `Document group ${index + 1}: Records for the review\n` +
          "Keep the pages for each record together. Include the date, the name of the person the record is for, and all pages that explain the amount shown. " +
          "If a page is hard to read, send a clearer copy. Keep your original records and a copy of what you send. " +
          "Tell the reviewer which records you have sent so the reviewer can match each page to the request.",
      ),
      "End of the longer letter checklist.",
    ].join("\n\n"),
  },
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

async function twoFrames(page: Page) {
  await page.evaluate(
    "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
  );
}

test(
  "measure authenticated short and multi-page PDF previews on approved browser profiles",
  { timeout: 900_000 },
  async () => {
    for (const key of [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ])
      assert.equal(process.env[key], undefined, "Requires isolated storage");
    assert.ok(
      process.env.QCP_BROWSER_BUILD_DIR,
      "Select a retained browser build with QCP_BROWSER_BUILD_DIR",
    );

    const env = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "demo";
    });
    const scenario = await createCaseEligibilityScenario(env, {
      caseCount: letterFixtures.length,
    });
    const actor = await createTestActor(env, {
      email: "pdf-preview-performance@example.test",
      name: "PDF Preview Performance Reviewer",
      roles: ["qc_reviewer"],
      office: "Test County",
      supervisorId: scenario.ids.supervisor,
      mustChange: false,
    });
    const supervisor = await env.auth.principalOf(
      scenario.ids.supervisor,
      2,
      new Date(),
    );
    for (const caseId of scenario.caseIds)
      await env.svc.assign(
        supervisor,
        caseId,
        actor.id,
        "Assign the isolated PDF preview fixture.",
      );

    const language = new LanguageAccessService(env.db, env.cfg, env.audit);
    const letters = new LetterService(
      env.db,
      env.cfg,
      env.audit,
      language,
      new NoticeClockService(env.db, env.cfg, env.audit),
    );
    await language.setLanguage(supervisor, "en", {
      label: "English",
      tagline: "Free help is available in other languages.",
      enabled: true,
    });
    await language.setSection(supervisor, "en", "fair_hearing", {
      title: "Your right to a fair hearing",
      content: "You may ask for a hearing.",
      source: "Performance fixture",
      sortOrder: 1,
      enabled: true,
    });
    const writer = await createTestActor(env, {
      name: "PDF Preview Performance Writer",
      roles: ["policy_staff"],
      mustChange: false,
    });
    const fixtures: {
      name: string;
      letterId: string;
      household: string;
      reviewNo: string;
      pageCount: number;
      bytes: Buffer;
    }[] = [];
    for (const [index, fixture] of letterFixtures.entries()) {
      const template = await letters.createTemplate(writer.principal, {
        kind: "verification_request",
        language: "en",
        title: "Verification request",
        summary: "We need papers from you for review {{review_no}}.",
        body: fixture.body,
      });
      await letters.approveTemplate(supervisor, template.id);
      const prepared = await letters.generate(actor.principal, {
        items: [
          { caseId: scenario.caseIds[index], kind: "verification_request" },
        ],
      });
      assert.equal(prepared.letterIds.length, 1);
      await letters.createBatch(actor.principal, prepared.letterIds);
      const bytes = Buffer.from(
        await letters.letterPdf(actor.principal, prepared.letterIds[0]),
      );
      const pageCount = (await PDFDocument.load(bytes)).getPageCount();
      if (fixture.name === "short") assert.equal(pageCount, 1);
      else {
        assert.ok(pageCount > 1, "The longer fixture must span multiple pages");
        assert.ok(bytes.length > fixtures[0].bytes.length);
      }
      fixtures.push({
        name: fixture.name,
        letterId: prepared.letterIds[0],
        household: `Test household ${index + 1}`,
        reviewNo: String(990001 + index),
        pageCount,
        bytes,
      });
    }

    cpSync(process.env.QCP_BROWSER_BUILD_DIR, WEB_ROOT, { recursive: true });
    const browser = await chromium.launch(pdfBrowserOptions());
    const output =
      process.env.PDF_PREVIEW_PERF_REPORT ??
      "generated-artifacts/pdf-preview-performance/current.json";
    const selectedProfiles =
      process.env.PDF_PREVIEW_PERF_PROFILES?.split(",") ??
      profiles
        .filter((profile) => profile.mbps < 10)
        .map((profile) => profile.name);
    assert.ok(
      selectedProfiles.length &&
        selectedProfiles.every((name) => profiles.some((p) => p.name === name)),
      "Unknown PDF preview profile",
    );
    const samples: {
      profile: string;
      document: string;
      run: number;
      firstPageReadyMs: number;
      encodedBodyBytes: number;
      transferBytes: number;
      [key: string]: unknown;
    }[] = [];
    const errors: string[] = [];
    let repeatPreview: Awaited<
      ReturnType<typeof verifyRepeatPdfPreviews>
    > | null = null;
    let closeDuringLoad: Awaited<
      ReturnType<typeof verifyCloseDuringPdfLoad>
    > | null = null;
    let complete = false;
    const median = (values: number[]) =>
      [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const save = () => {
      mkdirSync(dirname(output), { recursive: true });
      writeFileSync(
        output,
        JSON.stringify(
          {
            browser: browser.version(),
            build: process.env.QCP_BROWSER_BUILD_DIR,
            transport: "Real local HTTP, no response interception",
            cache:
              "Disabled for every timed preview; enabled for separate sequential-preview verification",
            readiness:
              "Visible first-page PDF canvas and selectable household text, followed by two animation frames; control actions excluded",
            complete,
            selectedProfiles,
            profiles,
            documents: fixtures.map(({ name, pageCount, bytes }) => ({
              name,
              pageCount,
              pdfBodyBytes: bytes.length,
            })),
            medians: profiles
              .filter((profile) => selectedProfiles.includes(profile.name))
              .flatMap((profile) =>
                fixtures.map((fixture) => {
                  const runs = samples.filter(
                    (sample) =>
                      sample.profile === profile.name &&
                      sample.document === fixture.name,
                  );
                  return {
                    profile: profile.name,
                    document: fixture.name,
                    runs: runs.length,
                    firstPageReadyMs: runs.length
                      ? median(runs.map((run) => run.firstPageReadyMs))
                      : null,
                    encodedBodyBytes: runs.length
                      ? median(runs.map((run) => run.encodedBodyBytes))
                      : null,
                    transferBytes: runs.length
                      ? median(runs.map((run) => run.transferBytes))
                      : null,
                  };
                }),
              ),
            samples: [
              ...samples,
              ...(repeatPreview ? [{ repeatPreview }] : []),
              ...(closeDuringLoad ? [{ closeDuringLoad }] : []),
            ],
            errors,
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
      const context = await browser.newContext({
        viewport: { width: 1365, height: 900 },
      });
      const loginPage = await context.newPage();
      await signIn(loginPage, actor.email, actor.password!);
      await loginPage.close();
      for (const profile of profiles) {
        if (!selectedProfiles.includes(profile.name)) continue;
        for (let run = 1; run <= 3; run++) {
          for (const fixture of fixtures) {
            const page = await context.newPage();
            await page.setViewportSize({
              width: profile.width,
              height: profile.height,
            });
            page.on("pageerror", (error) => errors.push(error.message));
            page.on("response", (response) => {
              if (response.status() >= 400)
                errors.push(
                  `${response.status()} ${new URL(response.url()).pathname}`,
                );
            });
            await configure(await context.newCDPSession(page), profile);
            await page.goto(`${BASE_URL}/#/letters`);
            await page
              .getByRole("heading", { name: "Letters", exact: true })
              .waitFor();
            await page.getByRole("tab", { name: "Mailed letters" }).click();
            const preview = page.getByRole("button", {
              name: `View the Request for documents for case ${fixture.reviewNo} (PDF)`,
              exact: true,
            });
            await preview.waitFor();
            await page.evaluate(() => performance.clearResourceTimings());
            const startedAt = await page.evaluate(() => performance.now());
            await preview.click();
            await page
              .getByRole("heading", {
                name: `Request for documents for case ${fixture.reviewNo}`,
                exact: true,
              })
              .waitFor();
            await page.locator(".react-pdf__Page__canvas").waitFor({
              state: "visible",
            });
            const textLayer = page.locator(".react-pdf__Page__textContent");
            // The layer shows before its text is in place.
            await textLayer
              .filter({ hasText: fixture.household })
              .waitFor({ state: "visible" });
            assert.ok(
              (await textLayer.innerText()).includes(fixture.household),
            );
            const selectedText = await page.evaluate<string>(`(() => {
              const layer = document.querySelector('.react-pdf__Page__textContent');
              if (!layer) throw new Error('PDF text layer is missing');
              const range = document.createRange();
              range.selectNodeContents(layer);
              const selection = window.getSelection();
              if (!selection) throw new Error('Browser text selection is unavailable');
              selection.removeAllRanges();
              selection.addRange(range);
              const text = selection.toString();
              selection.removeAllRanges();
              return text;
            })()`);
            assert.ok(selectedText.includes(fixture.household));
            const toolbar = page.getByRole("toolbar");
            for (const name of [
              "Go to the previous page",
              "Go to the next page",
              "Make it smaller",
              "Make it larger",
              "Download the PDF",
              "Print the PDF",
            ])
              await toolbar.getByRole("button", { name }).waitFor();
            assert.equal(
              await toolbar
                .getByRole("button", { name: "Download the PDF" })
                .isEnabled(),
              true,
            );
            assert.equal(
              await toolbar
                .getByRole("button", { name: "Print the PDF" })
                .isEnabled(),
              true,
            );
            await page
              .getByText(`Page 1 of ${fixture.pageCount}`, { exact: true })
              .waitFor();
            await twoFrames(page);
            const readyAt = await page.evaluate(() => performance.now());
            await page.waitForLoadState("networkidle");
            const resources = await page.evaluate(() =>
              performance.getEntriesByType("resource").map((entry) => {
                const resource = entry as PerformanceResourceTiming;
                return {
                  path: new URL(resource.name).pathname,
                  transferBytes: resource.transferSize,
                  encodedBytes: resource.encodedBodySize,
                  decodedBytes: resource.decodedBodySize,
                };
              }),
            );
            const pdfResources = resources.filter(
              (resource) =>
                resource.path === `/api/letters/${fixture.letterId}/letter.pdf`,
            );
            const pdf =
              pdfResources.find(
                (resource) => resource.encodedBytes === fixture.bytes.length,
              ) ?? pdfResources[0];
            assert.ok(
              pdf,
              `Authenticated letter PDF was requested; timing entries: ${JSON.stringify(pdfResources)}`,
            );
            assert.equal(
              pdf.encodedBytes,
              fixture.bytes.length,
              `PDF resource timing entries: ${JSON.stringify(pdfResources)}`,
            );
            assert.equal(
              pdf.encodedBytes,
              pdf.decodedBytes,
              "PDF route remains outside static-asset compression",
            );
            const viewerResources = resources.filter(
              (resource) =>
                /\.(js|mjs)$/.test(resource.path) &&
                resource.encodedBytes > 100_000,
            );
            assert.ok(
              viewerResources.some((resource) => resource.path.endsWith(".js")),
            );
            assert.ok(
              viewerResources.some((resource) =>
                resource.path.endsWith(".mjs"),
              ),
            );
            for (const resource of viewerResources)
              assert.ok(
                resource.encodedBytes < resource.decodedBytes,
                `${resource.path} is transferred compressed`,
              );
            // Functional actions happen after the timing/resource snapshot.
            const previous = toolbar.getByRole("button", {
              name: "Go to the previous page",
            });
            const next = toolbar.getByRole("button", {
              name: "Go to the next page",
            });
            assert.equal(await previous.isDisabled(), true);
            assert.equal(await next.isEnabled(), fixture.pageCount > 1);
            for (let number = 2; number <= fixture.pageCount; number++) {
              await next.click();
              await page
                .locator(
                  `.react-pdf__Page[data-page-number="${number}"] .react-pdf__Page__canvas`,
                )
                .waitFor({ state: "visible" });
              await page
                .getByText(`Page ${number} of ${fixture.pageCount}`, {
                  exact: true,
                })
                .waitFor();
              await page.waitForFunction(
                "() => Boolean(document.querySelector('.react-pdf__Page__textContent')?.textContent?.trim())",
              );
              assert.ok((await textLayer.innerText()).trim().length);
            }
            if (fixture.pageCount > 1) {
              assert.match(
                await textLayer.innerText(),
                /End of the longer letter checklist/,
              );
              assert.equal(await next.isDisabled(), true);
              await previous.click();
              await page
                .locator(
                  `.react-pdf__Page[data-page-number="${fixture.pageCount - 1}"] .react-pdf__Page__canvas`,
                )
                .waitFor({ state: "visible" });
            }
            const canvas = page.locator(".react-pdf__Page__canvas");
            const originalWidth = await canvas.evaluate(
              (el: { clientWidth: number }) => el.clientWidth,
            );
            await toolbar
              .getByRole("button", { name: "Make it smaller" })
              .click();
            await page.waitForFunction(
              "width => document.querySelector('canvas').clientWidth < width",
              originalWidth,
            );
            await toolbar
              .getByRole("button", { name: "Make it larger" })
              .click();
            await page.waitForFunction(
              "width => document.querySelector('canvas').clientWidth === width",
              originalWidth,
            );
            const [download] = await Promise.all([
              page.waitForEvent("download"),
              toolbar.getByRole("button", { name: "Download the PDF" }).click(),
            ]);
            assert.equal(
              download.suggestedFilename(),
              `letter-${fixture.reviewNo}.pdf`,
            );
            assert.deepEqual(
              readFileSync(await download.path()),
              fixture.bytes,
            );
            samples.push({
              profile: profile.name,
              document: fixture.name,
              pageCount: fixture.pageCount,
              run,
              firstPageReadyMs: readyAt - startedAt,
              encodedBodyBytes: resources.reduce(
                (sum, resource) => sum + resource.encodedBytes,
                0,
              ),
              transferBytes: resources.reduce(
                (sum, resource) => sum + resource.transferBytes,
                0,
              ),
              viewerChecks: {
                firstPageTextSelectable: true,
                allPagesRendered: true,
                pageNavigation: true,
                zoom: true,
                downloadedSavedPdf: true,
                printButtonEnabled: true,
              },
              pdf,
              viewerResources,
              resources,
            });
            save();
            await page.close();
            console.log(
              `Measured ${profile.name} ${fixture.name} PDF preview run ${run}`,
            );
          }
        }
      }
      repeatPreview = await verifyRepeatPdfPreviews(context, fixtures);
      save();
      closeDuringLoad = await verifyCloseDuringPdfLoad(context, fixtures);
      save();
      await context.close();
      assert.deepEqual(errors, []);
      assert.equal(
        samples.length,
        selectedProfiles.length * fixtures.length * 3,
      );
      complete = true;
    } finally {
      save();
      await browser.close();
      await closePdfBrowser();
      await env.app.close();
      await env.db.close();
    }
  },
);
