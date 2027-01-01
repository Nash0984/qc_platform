// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Exercises policy-document registration, independent applicability review and its linked rule-change route.
 * @module policy_documents_ui.browser
 * @remarks Data handled: isolated policy metadata and rule fixtures only.
 * Access: normal application password and passkey sign-in; agency permissions and review gates remain active.
 */
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import {
  apiEnv,
  BASE_URL,
  WEB_ROOT,
  jsonArray,
  jsonObject,
  jsonString,
  type Jar,
} from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createTestActor } from "./actor_fixture.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";
import { ProposedRuleSchema } from "../server/domain/rule_changes.js";

const TEST_RULE = "test.param.policy_document_link";
const EFFECTIVE_FROM = "2016-12-22";
const GOVERNING_SOURCE = {
  identity: "fns-notice",
  citation: "FNS notice, test passage",
  documentType: "notice",
  url: "https://www.fns.usda.gov/example",
  sha256: `sha256:${"a".repeat(64)}`,
  retrievedAt: "2026-10-09",
  reviewedBy: "Test reviewer",
  role: "adds_or_changes_requirement",
  roleExplanation: "The notice sets the threshold for the year",
};

test(
  "policy staff register a document for a separate director review and can follow its rule-change link",
  { timeout: 180_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
      "Use isolated test storage for browser checks.",
    );
    const e = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "demo";
      cfg.softwareOwnership.localSignIn = true;
      cfg.brand.jurisdictionId = "MD";
    });
    const requestErrors: string[] = [];
    e.app.addHook("onError", async (_request, _reply, error) => {
      requestErrors.push(error.stack ?? error.message);
    });
    const policyStaff = await createTestActor(e, {
      email: "policy-doc-register@example.test",
      name: "Test Policy Registrar",
      roles: ["policy_staff"],
      mustChange: false,
    });
    const director = await createTestActor(e, {
      email: "policy-doc-review@example.test",
      name: "Test QC Director",
      roles: ["qc_director"],
      mustChange: false,
    });
    const sourceRules = readRuleFiles().map(({ rule }) => rule);
    const base = sourceRules.find(
      (rule) => rule.id === "snap.param.shelter_threshold_pct",
    );
    assert.ok(base, "the source rule used by this fixture must exist");
    await installRuleFixture(
      e,
      [
        ...sourceRules,
        {
          ...base,
          id: TEST_RULE,
          jurisdiction: "MD",
          title: "Policy document link test threshold",
          value: 50,
          effective: { from: EFFECTIVE_FROM },
          source: { ...base.source, tier: 2 },
        },
      ],
      ["PA", "MD"],
    );

    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const contexts: Awaited<ReturnType<typeof browser.newContext>>[] = [];
    const signIn = async (actor: typeof policyStaff) => {
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      contexts.push(context);
      await attachApplication(context, e.app);
      const page = await context.newPage();
      const pageErrors: string[] = [];
      page.on("pageerror", (error) => pageErrors.push(error.message));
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
      await page
        .getByRole("textbox", { name: "Email", exact: true })
        .fill(actor.email);
      await page.getByLabel("Password", { exact: true }).fill(actor.password!);
      const [response] = await Promise.all([
        page.waitForResponse(
          (res) =>
            new URL(res.url()).pathname === "/api/auth/login" &&
            res.request().method() === "POST",
        ),
        page.getByRole("button", { name: "Sign in", exact: true }).click(),
      ]);
      assert.equal(response.status(), 200);
      await page
        .getByRole("button", {
          name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
        })
        .click();
      try {
        await page
          .getByRole("navigation", { name: "Main", exact: true })
          .waitFor({ timeout: 15_000 });
      } catch (error) {
        throw new Error(
          `Sign-in did not reach the application. URL: ${page.url()}. Page errors: ${pageErrors.join("; ") || "none"}. Page: ${await page.locator("body").innerText()}`,
          { cause: error },
        );
      }
      return { context, page };
    };

    try {
      const staff = await signIn(policyStaff);
      const staffPage = staff.page;
      const staffCookies = await staff.context.cookies(BASE_URL);
      const csrf = jsonString(
        await staffPage.evaluate<unknown>(
          'fetch("/api/auth/me").then(response => response.json()).then(me => me.csrf)',
        ),
      );
      assert.ok(csrf, "the signed-in browser session has a CSRF token");
      const policyJar: Jar = {
        cookie: staffCookies
          .map((cookie) => `${cookie.name}=${cookie.value}`)
          .join("; "),
        csrf,
      };
      const served = await e.call(policyJar, "GET", `/api/rules/${TEST_RULE}`);
      assert.equal(served.status, 200);
      const raw = jsonArray(jsonObject(served.json).versions)
        .map((value) => {
          const {
            inForce: _inForce,
            hash: _hash,
            problems: _problems,
            ...record
          } = jsonObject(value);
          return ProposedRuleSchema.parse(record);
        })
        .find((rule) => rule.effective.from === EFFECTIVE_FROM);
      assert.ok(raw, "the fixture rule must be served to its proposer");
      const current = raw;
      const proposal = await e.call(policyJar, "POST", "/api/rule-changes", {
        record: {
          ...current,
          value: 55,
          source: {
            ...current.source,
            tier: 0,
            citation: "FNS notice, test passage",
            snippet: "The tolerance is $59.",
            verifiedBy: "Test reviewer",
            verifiedAt: "2026-10-09",
            governing: [GOVERNING_SOURCE],
          },
        },
        reason: "FNS published a revised test threshold",
      });
      assert.equal(proposal.status, 200);
      const ruleChangeId = jsonString(jsonObject(proposal.json).id);
      const invalidDate = await e.call(
        policyJar,
        "POST",
        "/api/policy-documents",
        {
          docType: "information_memo",
          identifier: "INVALID-DATE",
          title: "Invalid date validation check",
          issuer: "Test federal office",
          program: "SNAP",
          url: "https://www.fns.usda.gov/snap",
          sha256: `sha256:${"c".repeat(64)}`,
          effectiveOn: "2026-02-31",
        },
      );
      assert.equal(invalidDate.status, 400);
      assert.equal(
        (invalidDate.json as { error: string }).error,
        "invalid_input",
      );
      const identifier = `NAV-${randomBytes(5).toString("hex").toUpperCase()}`;
      const title = `Policy document navigation ${identifier}`;
      await staffPage.goto(`${BASE_URL}/#/rules?tab=documents`);
      await staffPage
        .getByRole("button", { name: "Register a document" })
        .click();
      await staffPage
        .getByRole("heading", { name: "Register a policy document" })
        .waitFor();
      await staffPage
        .getByLabel("Document type")
        .selectOption("information_memo");
      await staffPage.getByLabel("Document identifier").fill(identifier);
      await staffPage.getByLabel("Title", { exact: true }).fill(title);
      await staffPage
        .getByLabel("Issuing organization")
        .fill("Test federal office");
      await staffPage.getByLabel("Program", { exact: true }).fill("SNAP");
      await staffPage
        .getByLabel("Official source link")
        .fill("https://www.fns.usda.gov/snap");
      await staffPage
        .getByLabel("SHA-256 source fingerprint")
        .fill(`sha256:${"b".repeat(64)}`);
      const registrationResponse = staffPage.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === "/api/policy-documents" &&
          res.request().method() === "POST",
      );
      await staffPage
        .getByRole("button", { name: "Register for review" })
        .click();
      const registered = await registrationResponse;
      assert.equal(
        registered.status(),
        200,
        `${await registered.text()}\n${requestErrors.join("\n")}`,
      );
      const documentId = jsonString(jsonObject(await registered.json()).id);
      await staffPage.getByText(title, { exact: true }).waitFor();
      assert.equal(
        await staffPage
          .getByRole("button", { name: "Review applicability" })
          .count(),
        0,
        "the person who registered a document cannot review it",
      );
      await contexts[0].close();

      const directorSession = await signIn(director);
      const directorPage = directorSession.page;
      await directorPage.goto(`${BASE_URL}/#/rules?tab=documents`);
      await directorPage.getByText(title, { exact: true }).waitFor();
      await directorPage
        .getByRole("button", { name: "Review applicability" })
        .click();
      await directorPage
        .getByRole("heading", { name: "Review policy-document applicability" })
        .waitFor();
      const changeLink = directorPage.getByRole("checkbox", {
        name: new RegExp(ruleChangeId),
      });
      await changeLink.waitFor();
      await changeLink.check();
      await directorPage
        .getByLabel("Reason for this decision")
        .fill("The official notice applies to this agency.");
      const reviewResponse = directorPage.waitForResponse(
        (res) =>
          new URL(res.url()).pathname ===
            `/api/policy-documents/${documentId}/review` &&
          res.request().method() === "POST" &&
          res.status() === 200,
      );
      await directorPage
        .getByRole("button", { name: "Record decision" })
        .click();
      const stepUp = directorPage.getByRole("button", {
        name: "Use passkey or security key",
      });
      if (await stepUp.isVisible().catch(() => false)) await stepUp.click();
      assert.equal((await reviewResponse).status(), 200);

      await directorPage.getByLabel("Show documents").selectOption("applies");
      await directorPage.getByText(title, { exact: true }).waitFor();
      const linkedRule = directorPage.getByRole("link", {
        name: `Open rule changes · ${ruleChangeId}`,
      });
      await linkedRule.waitFor();
      const openedChange = directorPage.waitForURL((url) => {
        const params = new URLSearchParams(url.hash.split("?")[1] ?? "");
        return (
          params.get("tab") === "changes" &&
          params.get("change") === ruleChangeId
        );
      });
      await linkedRule.click();
      await openedChange;
      await directorPage
        .getByRole("heading", {
          name: "Policy document link test threshold",
        })
        .waitFor();

      const stored = (
        await e.db.query<{
          status: string;
          registered_by: string;
          reviewed_by: string;
          linked_changes: string[];
        }>(
          "SELECT status, registered_by, reviewed_by, linked_changes FROM policy_documents WHERE id=$1 AND agency_id=$2",
          [documentId, e.cfg.agencyId],
        )
      ).rows[0];
      assert.equal(stored.status, "applies");
      assert.equal(stored.registered_by, policyStaff.id);
      assert.equal(stored.reviewed_by, director.id);
      assert.deepEqual(stored.linked_changes, [ruleChangeId]);
    } finally {
      await Promise.all(contexts.map((context) => context.close()));
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
