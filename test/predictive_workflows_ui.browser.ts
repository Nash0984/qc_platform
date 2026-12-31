// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises candidate evidence, owner decisions, exact-version monitoring, both forecast screens and a director adding the active case count that blocks the payment error rate, with real application sessions.
 * @module predictive_workflows_ui.browser
 * @remarks Data handled: explicitly stored fabricated review history in isolated databases.
 * Access: ordinary sign-in routes create the server sessions used in the browser.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cpSync, mkdirSync } from "node:fs";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  chromium,
  type Browser,
  type Locator,
  type Page,
} from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { createTestActor } from "./actor_fixture.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { storePredictiveReviews } from "./predictive_review_fixture.js";
import { storeForecastHistory } from "./predictive_forecast_fixture.js";
import { attachApplication, routeExternalServer } from "./browser_transport.js";
import type { TrainingRun } from "../server/domain/second_look_training.js";
import { pendingCase } from "./pre_approval_case_fixture.js";
import { loadElementLists } from "../server/domain/second_look_elements.js";
import { PreApprovalService } from "../server/domain/pre_approval.js";
import { caseKeyFrom } from "../server/iee/load_extract.js";
import { caseKeyOf } from "../server/iee/mapping.js";
import { OAuth2Server } from "oauth2-mock-server";
type Env = Awaited<ReturnType<typeof apiEnv>>;
const out = "generated-artifacts/reports/predictive-workflows";

async function authenticatedPage(browser: Browser, e: Env, cookie: string) {
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const context = await browser.newContext();
  await attachApplication(context, e.app);
  const cut = cookie.indexOf("=");
  await context.addCookies([
    {
      name: cookie.slice(0, cut),
      value: cookie.slice(cut + 1),
      url: BASE_URL,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  return context.newPage();
}
async function dimensions(page: Page, name: string, focus?: Locator) {
  for (const width of [390, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await focus?.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${out}/${name}-${width}.png` });
    assert.ok(
      await page.evaluate<boolean>(
        "document.documentElement.scrollWidth<=innerWidth+1",
      ),
      `${name} fits ${width}px: ${await page.evaluate<string>(`JSON.stringify({width:innerWidth,scroll:document.documentElement.scrollWidth,
       last:[...document.querySelectorAll('*')].filter(e=>e.getBoundingClientRect().right>innerWidth+1).slice(-10).map(e=>({tag:e.tagName,classes:e.className,text:e.textContent?.slice(0,80)})),
       table:[...document.querySelectorAll('table')].map(t=>{const a=[];for(let e=t;e;e=e.parentElement)a.push({tag:e.tagName,classes:e.className,width:e.getBoundingClientRect().width,overflow:getComputedStyle(e).overflowX});return a;})})`)}`,
    );
  }
}

interface ButtonGeometry {
  scrollWidth: number;
  clientWidth: number;
  scrollHeight: number;
  clientHeight: number;
  getBoundingClientRect(): { left: number; right: number };
  ownerDocument: { documentElement: { clientWidth: number } };
}

test("owner trains and approves models, a signed-in worker sees exact-model suggestions, and switching off the element hides them", async (t) => {
  const provider = new OAuth2Server();
  await provider.issuer.keys.generate("RS256");
  await provider.start(0, "127.0.0.1");
  t.after(() => provider.stop());
  const issuer = provider.issuer.url!;
  provider.service.on(
    "beforeTokenSigning",
    (token: { payload: Record<string, unknown> }) => {
      Object.assign(token.payload, {
        sub: "predictive-browser-worker",
        email: "predictive-worker@example.test",
        email_verified: true,
        name: "Pre-approval browser worker",
        groups: ["iee_worker"],
        staff_ref: "BROWSER-WORKER",
        acr: "phr",
        auth_time: Math.floor(Date.now() / 1000),
      });
    },
  );
  const e = await apiEnv((c) => {
    c.softwareOwnership.soloApproval = true;
    c.softwareOwnership.localSignIn = true;
    c.brand.jurisdictionId = "DE";
    c.preApproval = { enabled: true, sourceLabel: "browser-pending-fixture" };
    c.auth.idpStaffRefClaim = "staff_ref";
    c.auth.oidc.providers = [
      {
        id: "predictive-test-agency",
        label: "Test agency sign-in",
        issuer,
        clientId: "qc-browser",
        clientSecret: "test-only-client",
        allowInsecureHttp: true,
        trustIdpMfa: true,
        jitProvision: true,
      },
    ];
    c.auth.idpRoleMapping.map = { iee_worker: ["iee_worker"] };
    c.outboundHosts = [...c.outboundHosts, new URL(issuer).host];
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  mkdirSync(out, { recursive: true });
  try {
    await storePredictiveReviews(e);
    const owner = await createTestActor(e, {
      name: "Predictive browser owner",
      roles: ["system_admin"],
    });
    await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, owner.email);
    const jar = await owner.signIn();
    const page = await authenticatedPage(browser, e, jar.cookie!);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/second-look`);
    await page.getByRole("tab", { name: "Extra check model training" }).click();
    await page
      .getByRole("heading", { name: "Available public reference", exact: true })
      .waitFor();
    const referenceOption = page.getByRole("checkbox", {
      name: /Include public SNAP reference conditions/,
    });
    assert.equal(await referenceOption.isChecked(), false);
    await referenceOption.check();
    await dimensions(page, "public-reference-source");
    const response = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname === "/api/second-look/training",
      // The request trains a real model, which takes longer than the default 30 s on a busy machine.
      { timeout: 90_000 },
    );
    await page
      .getByRole("button", { name: "Train a draft list", exact: true })
      .click();
    const trainingResponse = await response;
    assert.equal(trainingResponse.status(), 200);
    const run = (await trainingResponse.json()) as TrainingRun;
    assert.equal(run.status, "candidate");
    assert.ok(run.modelCard?.referencePool?.sha256);
    assert.equal(run.modelCard?.trainedOn.n, 1200);
    assert.equal(run.modelCard?.validatedOn.n, 1200);
    const capacity = page
      .locator("summary")
      .filter({ hasText: "Review-capacity analysis" });
    await capacity.click();
    await page
      .getByRole("columnheader", { name: "Unused slots", exact: true })
      .waitFor();
    await page.getByText(/No causal error-reduction outcome/).waitFor();
    await dimensions(page, "review-capacity");
    const disclosure = page
      .locator("summary")
      .filter({ hasText: "Element outcomes (53)" });
    await disclosure.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/360 true flags, 240 false flags/).waitFor();
    await dimensions(page, "element-results");
    const review = page.getByRole("button", {
      name: "Review element 311 in settings",
    });
    await review.focus();
    await page.keyboard.press("Enter");
    await page.getByLabel("Model scope", { exact: true }).waitFor();
    assert.equal(
      await page.getByLabel("Model scope", { exact: true }).inputValue(),
      "311",
    );
    await page
      .getByRole("heading", { name: "Evidence on file", exact: true })
      .waitFor();
    await dimensions(page, "element-settings");
    const propose = async () => {
      await page
        .getByLabel("Why are you making this change?", { exact: true })
        .fill("Owner reviews independently verified wage-element evidence");
      const pending = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/api/second-look/settings/changes",
      );
      await page
        .getByRole("button", { name: "Send for approval", exact: true })
        .click();
      assert.equal((await pending).status(), 200);
      await page
        .getByLabel("Note for your decision", { exact: true })
        .waitFor();
    };
    await propose();
    await page
      .getByLabel("Note for your decision", { exact: true })
      .fill("Owner rejects this proposal to verify the decision path");
    const rejected = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname.endsWith("/decision"),
    );
    await page.getByRole("button", { name: "Reject", exact: true }).click();
    assert.equal((await rejected).status(), 200);
    await page.getByText("Rejected", { exact: true }).waitFor();
    await propose();
    // The same-owner note must exist, accept keyboard input, and be sent.
    const note = page.getByLabel("Note for your decision", { exact: true });
    await note.focus();
    await page.keyboard.type(
      "Owner approves after reviewing the untouched evaluation",
    );
    const decided = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname.endsWith("/decision"),
    );
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    assert.equal((await decided).status(), 200);
    await page
      .getByRole("button", { name: "Switch the list off now" })
      .waitFor();
    await dimensions(page, "approved-element");
    await page
      .getByRole("tab", { name: "Extra check model training", exact: true })
      .click();
    await page
      .getByRole("button", { name: "Review in settings", exact: true })
      .click();
    assert.equal(
      await page.getByLabel("Model scope", { exact: true }).inputValue(),
      "",
    );
    await propose();
    await page
      .getByLabel("Note for your decision", { exact: true })
      .fill(
        "Owner approves the general model after reviewing its separate evidence",
      );
    const generalApproved = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname.endsWith("/decision"),
    );
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    assert.equal((await generalApproved).status(), 200);
    await page
      .getByRole("button", { name: "Switch the list off now" })
      .waitFor();

    const jobKey = caseKeyFrom(randomBytes(32));
    const caseKey = caseKeyOf(jobKey, randomUUID());
    const pending = pendingCase(caseKey, "BROWSER-WORKER", 200000);
    const encoded = JSON.stringify(pending);
    const extractId = randomUUID();
    await e.db.query(
      `INSERT INTO iee_extracts
       (id,agency_id,source_label,mapping_id,mapping_version,files_sha256,n_cases,n_rejects,loaded_by)
       VALUES ($1,$2,$3,'browser-fixture',1,$4,1,0,$5)`,
      [
        extractId,
        e.cfg.agencyId,
        e.cfg.preApproval!.sourceLabel,
        createHash("sha256").update(encoded).digest("hex"),
        owner.id,
      ],
    );
    await e.db.query(
      "INSERT INTO iee_cases (id,extract_id,agency_id,case_key,canonical) VALUES ($1,$2,$3,$4,$5)",
      [randomUUID(), extractId, e.cfg.agencyId, caseKey, encoded],
    );
    const preApproval = new PreApprovalService(
      e.db,
      e.cfg,
      e.audit,
      () => jobKey,
      e.secondLookDir,
    );
    assert.equal((await preApproval.generate("browser-fixture"))?.flags, 1);
    const workerContext = await browser.newContext();
    await attachApplication(workerContext, e.app);
    await routeExternalServer(workerContext, new URL(issuer).origin);
    const workerPage = await workerContext.newPage();
    workerPage.on("pageerror", (error) => errors.push(error.message));
    await workerPage.goto(BASE_URL);
    await workerPage
      .getByRole("link", {
        name: "Sign in with Test agency sign-in",
        exact: true,
      })
      .click();
    await workerPage
      .getByRole("heading", { name: "Home", exact: true })
      .waitFor();
    const workerIdentity = await workerPage.evaluate(
      async () =>
        (await fetch("/api/auth/me")).json() as Promise<{
          authenticated: boolean;
          stage: string;
          user: { roles: string[] };
        }>,
    );
    assert.equal(workerIdentity.authenticated, true);
    assert.equal(workerIdentity.stage, "full");
    assert.deepEqual(workerIdentity.user.roles, ["iee_worker"]);
    await workerPage.goto(`${BASE_URL}/#/pre-approval`);
    await workerPage.setViewportSize({ width: 390, height: 900 });
    const lookupAction = workerPage.getByRole("button", {
      name: "Look up the case",
      exact: true,
    });
    await lookupAction.waitFor();
    assert.ok(await lookupAction.isVisible());
    assert.ok(
      await lookupAction.evaluate((button: ButtonGeometry) => {
        const bounds = button.getBoundingClientRect();
        return (
          button.scrollWidth <= button.clientWidth &&
          button.scrollHeight <= button.clientHeight &&
          bounds.left >= 0 &&
          bounds.right <= button.ownerDocument.documentElement.clientWidth
        );
      }),
      "the phone lookup action has a visible name and is not clipped",
    );
    const why = workerPage
      .locator("summary")
      .filter({ hasText: "Why this check is suggested" });
    await why.focus();
    await workerPage.keyboard.press("Enter");
    const element = loadElementLists(e.secondLookDir).find(
      (list) => list.code === "311",
    );
    assert.ok(element);
    await workerPage
      .getByText(element.list.fileSha256, { exact: true })
      .waitFor();
    await workerPage
      .getByText("Approved model identity", { exact: true })
      .waitFor();
    await dimensions(
      workerPage,
      "preapproval-model-identity",
      workerPage.getByText("Approved model identity", { exact: true }),
    );
    await page
      .getByRole("tab", { name: "Model monitoring", exact: true })
      .click();
    await page
      .getByText(/Unmeasured: no scoreable random QC outcomes/)
      .first()
      .waitFor();
    await dimensions(page, "model-monitoring");
    await page
      .getByRole("tab", { name: "Settings and evidence", exact: true })
      .click();
    await page.getByLabel("Model scope", { exact: true }).selectOption("311");
    await page
      .getByLabel("Why are you making this change?", { exact: true })
      .first()
      .fill("Owner switches off the element while reviewing its outcomes");
    const off = page.waitForResponse(
      (r) =>
        r.request().method() === "POST" &&
        new URL(r.url()).pathname.endsWith("/emergency-off"),
    );
    await page
      .getByRole("button", { name: "Switch the list off now", exact: true })
      .click();
    assert.equal((await off).status(), 200);
    await page
      .getByText("Version 2 switched it off.", { exact: false })
      .waitFor();
    await workerPage.reload();
    await workerPage
      .getByRole("heading", {
        name: "Extra checks before approval",
        exact: true,
      })
      .waitFor();
    assert.equal(
      await workerPage
        .getByText("Approved model identity", { exact: true })
        .count(),
      0,
    );
    assert.equal(
      await workerPage
        .locator("summary")
        .filter({ hasText: "Why this check is suggested" })
        .count(),
      0,
    );
    await page.goto(`${BASE_URL}/#/training`);
    await page
      .getByRole("tab", { name: "Errors and training", exact: true })
      .click();
    await page
      .getByRole("heading", { name: "QC finding counts and related training" })
      .waitFor();
    await page.getByLabel("Last month to include").fill("2025-06");
    await page
      .getByText(/1200 cleared QC reviews/)
      .first()
      .waitFor();
    await page
      .getByText(/These counts do not measure model accuracy/)
      .waitFor();
    await dimensions(page, "training-findings");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});

test("both forecast screens show stored results and distinguish uncertainty at all screen widths", async () => {
  const e = await apiEnv();
  const browser = await chromium.launch(pdfBrowserOptions());
  mkdirSync(out, { recursive: true });
  try {
    await storeForecastHistory(e);
    const actor = await createTestActor(e, {
      name: "Forecast browser director",
      roles: ["qc_director"],
    });
    const jar = await actor.signIn();
    const page = await authenticatedPage(browser, e, jar.cookie!);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/payment-error-rate`);
    await page
      .getByRole("heading", {
        name: "Next month's error rate: forecast",
        exact: true,
      })
      .waitFor();
    await page.getByText(/forecast 20/).waitFor();
    await page
      .getByText(/This measures sample uncertainty, not the range/)
      .waitFor();
    await dimensions(page, "error-rate-forecast");
    await page.goto(`${BASE_URL}/#/unit-workload`);
    await page.getByText("150 new QC reviews", { exact: true }).waitFor();
    const more = page
      .locator("summary")
      .filter({ hasText: "What goes into this estimate?" });
    await more.focus();
    await page.keyboard.press("Enter");
    await page.getByText(/Pre-sample QA reviews are excluded/).waitFor();
    await dimensions(page, "intake-forecast");
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});

test("a director adds the active case count that blocks the payment error rate", async () => {
  const e = await apiEnv();
  const browser = await chromium.launch(pdfBrowserOptions());
  try {
    await storeForecastHistory(e);
    const actor = await createTestActor(e, {
      name: "Case count browser director",
      roles: ["qc_director"],
    });
    const jar = await actor.signIn();
    const page = await authenticatedPage(browser, e, jar.cookie!);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`${BASE_URL}/#/payment-error-rate`);
    await page
      .getByRole("heading", { name: "Payment error rate", exact: true })
      .waitFor();
    // The stored reviews have no count of active cases, so the page names the months and takes the count.
    await page
      .getByText("Add the number of active cases", { exact: true })
      .waitFor();
    const months = page.getByLabel("Sample month");
    const offered = await months.locator("option").allInnerTexts();
    assert.ok(offered.length > 0, "the form offers the months with no count");
    await page.getByLabel("Active cases that month").fill("0");
    await page.getByRole("button", { name: "Save the count" }).click();
    await page
      .getByText(
        "Enter the number of active cases as a whole number from 1 to 5,000,000",
      )
      .first()
      .waitFor();
    await page.getByLabel("Active cases that month").fill("12000");
    await page.getByRole("button", { name: "Save the count" }).click();
    await page
      .getByText(`Saved the count for ${offered[0]}.`, { exact: true })
      .waitFor();
    if (offered.length > 1) {
      await months
        .locator("option", { hasText: offered[0] })
        .waitFor({ state: "detached" });
      assert.deepEqual(
        await months.locator("option").allInnerTexts(),
        offered.slice(1),
        "the saved month leaves the list",
      );
    } else
      await page
        .getByText("Add the number of active cases", { exact: true })
        .waitFor({ state: "detached" });
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await e.app.close();
  }
});
