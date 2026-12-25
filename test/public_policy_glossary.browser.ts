// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies the signed-out glossary in Chromium against a real HTTP server.
 * @module public_policy_glossary.browser
 * @remarks
 * Data handled: disposable sample records in a temporary inventory and test DB.
 * Access: verifies the record through staff sign-in, then checks a separate
 * browser context with no session.
 */
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { chromium } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import {
  buildRulesInventory,
  type CapturedRuleSourceDetail,
} from "../server/rules/inventory.js";
import {
  inventoryTermDefinition,
  inventoryTermKey,
} from "../server/rules/inventory_glossary.js";
import {
  PUBLIC_POLICY_GLOSSARY_API,
  PUBLIC_POLICY_GLOSSARY_PATH,
  type PublicPolicyGlossary,
} from "../shared/public_policy_glossary.js";
import { DESIGN_SYSTEMS_PATH } from "../shared/design_systems.js";
import { apiEnv, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";

const privatePath = "research/rules-mining/private-glossary-fixture.json";
const record = {
  id: "private-glossary-rule-id",
  program: "private-glossary-program-label",
  jurisdiction: "private-glossary-jurisdiction-label",
  kind: "Expedited_Service", // A private spelling of an allowlisted term.
  status: "private-glossary-review-state",
  effective: { from: "2020-01-01" },
  logic: "private-glossary-logic-value",
  citation: "https://private-glossary.example/staff-citation",
};
const note = "private-glossary-document-note";

async function captureFixture(root: string) {
  const mining = join(root, "research/rules-mining");
  await mkdir(join(mining, "recovered-jawnarch"), { recursive: true });
  const observedAt = "2025-01-01T00:00:00.000Z";
  const files = {
    "neon-catalog.json": {
      schemaVersion: 1,
      observedAt,
      projects: 0,
      branches: 0,
      databases: 0,
      entries: [],
    },
    "recovered-jawnarch/findings.json": {
      date: "2025-01-01",
      completion: "Fixture",
      sourceFamilies: [],
      findings: [],
      decisionEvidence: [],
      unresolved: [],
    },
    "github-census-summary.json": { observedAt, repositories: [] },
    "drive-census-summary.json": {
      observedAt,
      pages: 0,
      count: 0,
      censusComplete: true,
      contentInspection: "Fixture",
      types: {},
    },
  };
  await Promise.all([
    writeFile(
      join(root, privatePath),
      JSON.stringify({ note, rules: [record] }),
    ),
    ...Object.entries(files).map(([path, contents]) =>
      writeFile(join(mining, path), JSON.stringify(contents)),
    ),
  ]);
  const inventory = await buildRulesInventory([], root);
  const captured = inventory.captured.records.find(
    (item) => item.id === record.id,
  );
  assert.ok(captured, "the isolated record was captured");
  const term = inventory.glossary.find(
    (entry) => entry.key === captured.termKeys.kind,
  );
  assert.ok(
    term?.aliases.includes(record.kind),
    "the staff glossary preserves the spelling",
  );
  return captured;
}

test("signed-out visitors can read public definitions without receiving private inventory metadata", async (t) => {
  for (const name of [
    "DATABASE_URL",
    "DATABASE_URL_DIRECT",
    "TEST_DATABASE_URL",
    "TEST_DATABASE_URL_DIRECT",
  ])
    assert.ok(!process.env[name], `Remove ${name} before running this test.`);

  const root = await mkdtemp(join(tmpdir(), "qcp-glossary-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const productName = "Benefits Quality Control System";
  const e = await apiEnv((cfg) => {
    cfg.brand.product = productName;
  });
  t.after(() => e.app.close());
  const captured = await captureFixture(root);
  const detailPath = `/api/rules/inventory/records/${captured.occurrenceId}`;
  const directorActor = await createTestActor(e, {
    name: "Test Director",
    roles: ["qc_director"],
  });
  const director = await directorActor.signIn();
  const staffResponse = await e.call(director, "GET", detailPath);
  assert.equal(staffResponse.status, 200);
  const staffDetail = staffResponse.json as CapturedRuleSourceDetail;
  assert.deepEqual(staffDetail.sourceRecord, record);
  assert.equal(staffDetail.sourceDocumentMetadata?.note, note);
  assert.equal(staffDetail.locator, privatePath);
  const reviewerActor = await createTestActor(e, {
    name: "Test Reviewer",
    roles: ["qc_reviewer"],
  });
  const reviewer = await reviewerActor.signIn();
  assert.equal((await e.call(reviewer, "GET", detailPath)).status, 403);

  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const address = await e.app.listen({ host: "127.0.0.1", port: 0 });
  const browser = await chromium.launch(pdfBrowserOptions());
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(address);
  const glossaryLink = page.getByRole("link", {
    name: "Public benefits glossary",
  });
  await glossaryLink.waitFor();
  assert.equal(
    await glossaryLink.getAttribute("href"),
    PUBLIC_POLICY_GLOSSARY_PATH,
  );

  const observedApis = new Set<string>();
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith("/api/")) observedApis.add(path);
  });
  const loaded = page.waitForResponse(
    (response) =>
      response.url().endsWith(PUBLIC_POLICY_GLOSSARY_API) && response.ok(),
  );
  await glossaryLink.click();
  const response = await loaded;
  const responseText = await response.text();
  const glossary = JSON.parse(responseText) as PublicPolicyGlossary;
  assert.equal(response.headers()["set-cookie"], undefined);
  assert.equal((await response.request().allHeaders()).cookie, undefined);
  assert.deepEqual(
    Object.keys(glossary).sort((a, b) => a.localeCompare(b)),
    ["brand", "terms"],
  );
  assert.equal(glossary.brand.product, productName);
  assert.equal(glossary.brand.agency, e.cfg.brand.agency);
  assert.equal(glossary.terms.length, 14);
  assert.equal(new Set(glossary.terms.map((entry) => entry.key)).size, 14);
  const workflowTerms = [
    "Fair hearing",
    "Gross income",
    "Net income",
    "Overissuance",
    "Payment error rate",
    "Quality control review",
    "Underissuance",
  ];
  assert.deepEqual(
    glossary.terms
      .filter((entry) => workflowTerms.includes(entry.term))
      .map((entry) => entry.term),
    workflowTerms,
  );
  const publicExamples: Record<string, string> = {
    "Categorical eligibility": "other conditions still matter.",
    "Expedited service": "within seven calendar days",
    "Renewal condition": "must send you a renewal form.",
    "Verification requirement": "pay stubs as proof",
  };
  for (const entry of glossary.terms) {
    assert.deepEqual(
      Object.keys(entry).sort((a, b) => a.localeCompare(b)),
      ["definition", "key", "sources", "term"],
    );
    const sharedTerm = entry.term.toLowerCase().replaceAll(" ", "_");
    const sharedDefinition = inventoryTermDefinition(
      "kind",
      sharedTerm,
    ).definition;
    const example = publicExamples[entry.term];
    if (workflowTerms.includes(entry.term)) {
      assert.equal(entry.key, inventoryTermKey("concept", sharedTerm));
      assert.ok(entry.definition);
    } else if (example) {
      assert.equal(entry.key, inventoryTermKey("kind", sharedTerm));
      assert.ok(entry.definition.startsWith(`${sharedDefinition} `));
      assert.ok(
        entry.definition.slice(sharedDefinition.length).includes(example),
      );
    } else {
      assert.equal(entry.key, inventoryTermKey("kind", sharedTerm));
      assert.equal(entry.definition, sharedDefinition);
    }
    assert.ok(entry.sources.length);
    for (const source of entry.sources) {
      assert.deepEqual(
        Object.keys(source).sort((a, b) => a.localeCompare(b)),
        ["label", "url"],
      );
      const url = new URL(source.url);
      assert.equal(url.origin, "https://www.ecfr.gov");
      assert.equal(url.search, "");
    }
  }
  assert.doesNotMatch(responseText, /private-glossary|Expedited_Service/);
  for (const privateValue of [
    captured.occurrenceId,
    staffDetail.sourceId,
    staffDetail.sourceSha256,
    staffDetail.contentSha256,
    staffDetail.jsonPointer,
  ]) {
    assert.ok(privateValue);
    assert.ok(!responseText.includes(privateValue));
  }
  await page
    .getByRole("heading", { name: "Public benefits glossary" })
    .waitFor();
  await page.getByText("Showing 14 of 14 terms.").waitFor();
  await page.getByText(productName, { exact: true }).waitFor();
  assert.equal(await page.title(), `Public benefits glossary · ${productName}`);
  const search = page.getByRole("searchbox", { name: "Search glossary" });
  await search.fill("expedited");
  await page.getByText("Showing 1 of 14 terms.").waitFor();
  const term = glossary.terms.find(
    (entry) => entry.term === "Expedited service",
  )!;
  await page.getByText(term.definition, { exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole("link", { name: term.sources[0].label })
      .getAttribute("href"),
    term.sources[0].url,
  );
  await search.fill(record.program);
  await page.getByText("No terms match your search.").waitFor();
  await search.focus();
  await search.press("Control+a");
  await search.press("Backspace");
  await search.pressSequentially("proof");
  await page.getByText("Showing 1 of 14 terms.").waitFor();
  await page.getByText("Verification requirement", { exact: true }).waitFor();
  await page.keyboard.press("Tab");
  const clearBtn = page.getByRole("button", { name: "Clear search" });
  assert.equal(await clearBtn.and(page.locator(":focus")).count(), 1);
  await page.keyboard.press("Tab");
  const proofSource = page.getByRole("link", { name: "SNAP · 7 CFR 273.2(f)" });
  assert.equal(await proofSource.and(page.locator(":focus")).count(), 1);
  const sourceBounds = await proofSource.boundingBox();
  assert.ok(sourceBounds && sourceBounds.height >= 44);
  await search.clear();
  await page.getByText("Showing 14 of 14 terms.").waitFor();
  const count = page.locator(".glossary-entry__count");
  const searchPanel = page.locator(".glossary-entry__search-panel");
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    assert.ok(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth <= innerWidth",
      ),
      `the glossary fits at ${width}px`,
    );
    const [panelBounds, searchBounds, countBounds] = await Promise.all([
      searchPanel.boundingBox(),
      search.boundingBox(),
      count.boundingBox(),
    ]);
    assert.ok(panelBounds && searchBounds && countBounds);
    assert.ok(
      searchBounds.x + searchBounds.width <=
        panelBounds.x + panelBounds.width - 12,
      `the search input stays inside its panel at ${width}px`,
    );
    assert.ok(
      countBounds.width >= 200,
      `the result count stays readable at ${width}px`,
    );
    for (const [label, locator] of [
      ["product name", ".glossary-entry__brandline"],
      ["agency name", ".glossary-entry__agency"],
    ] as const) {
      const text = page.locator(locator);
      const textBounds = await text.boundingBox();
      assert.ok(
        textBounds && textBounds.width > 0,
        `${label} is visible at ${width}px`,
      );
      const fits = await page.evaluate<boolean>(
        `(() => { const element = document.querySelector(${JSON.stringify(locator)}); return element instanceof HTMLElement && element.scrollWidth <= element.clientWidth; })()`,
      );
      const textLayout = await page.evaluate<string>(
        `(() => { const element = document.querySelector(${JSON.stringify(locator)}); if (!(element instanceof HTMLElement)) return 'missing'; const style = getComputedStyle(element); return JSON.stringify({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth, whiteSpace: style.whiteSpace, parentWidth: element.parentElement?.clientWidth }); })()`,
      );
      assert.ok(fits, `${label} is not clipped at ${width}px: ${textLayout}`);
    }
  }
  assert.deepEqual(
    [...observedApis].sort((a, b) => a.localeCompare(b)),
    [
      DESIGN_SYSTEMS_PATH,
      "/api/config/public",
      PUBLIC_POLICY_GLOSSARY_API,
    ].sort((a, b) => a.localeCompare(b)),
  );
  assert.deepEqual(errors, []);

  // Use the exact record address, not a missing-record 404, to test the gate.
  for (const [method, path] of [
    ["GET", "/api/rules/inventory"],
    ["GET", "/api/rules/inventory/export"],
    ["GET", `/api/rules/inventory/assets/${captured.occurrenceId}`],
    ["GET", detailPath],
    ["GET", `${detailPath}/test-info`],
    ["POST", `${detailPath}/test`],
  ] as const) {
    const denied = await page.request.fetch(new URL(path, address).href, {
      method,
    });
    assert.equal(denied.status(), 401, `${method} ${path}`);
    assert.deepEqual(await denied.json(), {
      error: "unauthenticated",
      message: "Sign in required",
    });
    assert.equal(denied.headers()["content-disposition"], undefined);
  }
  await page.getByRole("link", { name: "Staff sign-in" }).click();
  await page.getByRole("link", { name: "Public benefits glossary" }).waitFor();
  assert.deepEqual(
    (await e.call(director, "GET", detailPath)).json,
    staffDetail,
  );

  const stalled = await browser.newPage();
  await stalled.clock.install();
  let releaseStalled: (() => void) | undefined;
  const stallRoute = async (route: {
    abort: (reason?: string) => Promise<void>;
  }) => {
    await new Promise<void>((resolve) => {
      releaseStalled = resolve;
    });
    await route.abort("timedout").catch(() => {});
  };
  await stalled.route(`**${PUBLIC_POLICY_GLOSSARY_API}`, stallRoute);
  const pending = stalled.waitForRequest((request) =>
    request.url().endsWith(PUBLIC_POLICY_GLOSSARY_API),
  );
  const glossaryUrl = new URL(PUBLIC_POLICY_GLOSSARY_PATH, address).href;
  await stalled.goto(glossaryUrl);
  await pending;
  await stalled.getByText("Loading glossary…", { exact: true }).waitFor();
  await stalled.clock.runFor(10_500);
  await stalled
    .getByRole("alert")
    .getByText("The glossary could not load.")
    .waitFor();
  await stalled.unroute(`**${PUBLIC_POLICY_GLOSSARY_API}`, stallRoute);
  releaseStalled?.();
  await stalled.getByRole("button", { name: "Try again" }).click();
  await stalled.getByText("Showing 14 of 14 terms.").waitFor();

  const missingScript = await browser.newPage();
  const glossaryScript = /\/assets\/public_policy_glossary-[^/]+\.js$/;
  await missingScript.route(glossaryScript, (route) =>
    route.fulfill({ status: 404 }),
  );
  await missingScript.goto(glossaryUrl);
  await missingScript
    .getByRole("heading", { name: "This page could not be loaded" })
    .waitFor();
  await missingScript.unroute(glossaryScript);
  await missingScript.getByRole("button", { name: "Reload the page" }).click();
  await missingScript.getByText("Showing 14 of 14 terms.").waitFor();
});
