// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Proves real email signup, password/passkey sign-in, private work and tour persistence on phone and desktop.
 * @module practice_registration_ui.browser
 * @remarks Data handled: invented accounts and cases in an isolated database and mailbox.
 * Access: browser requests run actual application authentication and authorization hooks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync } from "node:fs";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import axe from "axe-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { randomPassword } from "./actor_fixture.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

async function assertPracticeAreaAccessible(page: Page): Promise<void> {
  await page.evaluate(axe.source);
  const violations = await page.locator("main").evaluate(async (main) => {
    const engine = (
      globalThis as unknown as {
        axe: {
          run: (
            root: unknown,
            options: { runOnly: { type: "tag"; values: string[] } },
          ) => Promise<{
            violations: {
              id: string;
              nodes: { target: string[] }[];
            }[];
          }>;
        };
      }
    ).axe;
    const result = await engine.run(main, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    });
    return result.violations.map(({ id, nodes }) => ({
      id,
      targets: nodes.map(({ target }) => target),
    }));
  });
  assert.deepEqual(
    violations,
    [],
    "practice workspace must pass WCAG 2.1 A/AA checks",
  );
}

test(
  "visitor browser signup, passkey, resumable tour and two-person/agency isolation",
  { timeout: 180_000 },
  async () => {
    const mailbox = new Map<string, string>();
    const e = await apiEnv(
      (c) => {
        c.auth.practiceRegistration = true;
      },
      undefined,
      undefined,
      {
        send: (email, code) => {
          mailbox.set(email, code);
          return Promise.resolve();
        },
      },
    );
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const errors: string[] = [];
    mkdirSync("generated-artifacts/practice", { recursive: true });
    try {
      const agency = await createCaseEligibilityScenario(e, { caseCount: 1 });
      const register = async (context: BrowserContext, email: string) => {
        await attachApplication(context, e.app);
        const page = await context.newPage();
        page.on("pageerror", (error) => errors.push(error.message));
        const password = randomPassword(email);
        await page.goto(BASE_URL);
        // Before sign-in the tab shows the product's name once.
        const product = await page.evaluate<string>(
          `fetch("/api/config/public").then((r) => r.json()).then((p) => p.brand.product)`,
        );
        for (let i = 0; i < 100 && (await page.title()) !== product; i++)
          await page.waitForTimeout(100);
        assert.equal(await page.title(), product);
        await page
          .getByRole("button", { name: "Create a practice account" })
          .click();
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page
          .getByRole("button", { name: "Email me a verification link" })
          .click();
        await page.getByRole("heading", { name: "Check your email" }).waitFor();
        const token = mailbox.get(email)!;
        assert.ok(token);
        await page.goto(`${BASE_URL}/#/register/verify/${token}`);
        await page.getByLabel("Choose a password").fill(password);
        assert.equal(new URL(page.url()).hash, "");
        await page
          .getByRole("button", { name: "Verify email and set password" })
          .click();
        await page
          .getByRole("heading", { name: "Your practice account is ready" })
          .waitFor();
        assert.equal(
          await page.evaluate(
            async () =>
              (
                (await (await fetch("/api/auth/me")).json()) as {
                  authenticated: boolean;
                }
              ).authenticated,
          ),
          false,
        );
        await page.getByRole("button", { name: "Return to sign in" }).click();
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
        await page.getByLabel("Email", { exact: true }).fill(email);
        await page.getByLabel("Password", { exact: true }).fill(password);
        await page
          .getByRole("button", { name: "Sign in", exact: true })
          .click();
        await page
          .getByRole("button", {
            name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
          })
          .click();
        await page.waitForFunction(async () => {
          const response = await fetch("/api/auth/me");
          if (!response.ok) return false;
          const me = (await response.json()) as {
            stage?: string;
            practice?: boolean;
          };
          return me.stage === "full" && me.practice === true;
        });
        const me = (await page.evaluate(async () =>
          (await fetch("/api/auth/me")).json(),
        )) as { stage: string; practice: boolean; user: { id: string } };
        assert.equal(me.stage, "full");
        assert.equal(me.practice, true);
        assert.equal(
          (
            await e.db.query(
              "SELECT id FROM webauthn_credentials WHERE user_id=$1",
              [me.user.id],
            )
          ).rows.length,
          1,
        );
        return { page, id: me.user.id };
      };
      const a = await browser.newContext({
        viewport: { width: 390, height: 844 },
      });
      const first = await register(a, "browser-visitor-one@example.test");
      const page = first.page;
      await page
        .getByRole("heading", { name: "No examples started yet" })
        .waitFor();
      await assertPracticeAreaAccessible(page);
      assert.equal(
        (
          await e.db.query("SELECT id FROM practice_cases WHERE user_id=$1", [
            first.id,
          ])
        ).rows.length,
        0,
      );
      // Real keyboard activation, with focus moved to the tour heading on each transition.
      await page.getByRole("button", { name: "Start walkthrough" }).focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Continue", exact: true }).click();
      await page
        .getByRole("heading", { name: "Review the evidence", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "Skip tour" }).click();
      await page.reload();
      await page.getByRole("button", { name: "Resume walkthrough" }).click();
      await page
        .getByRole("heading", { name: "Review the evidence", exact: true })
        .waitFor();
      await page
        .getByRole("button", { name: "Start practice", exact: true })
        .click();
      await page.getByRole("navigation", { name: "Practice cases" }).waitFor();
      await page
        .getByRole("button", { name: /SNAP initial-month budget/ })
        .click();
      await page.getByRole("button", { name: "Run calculation" }).click();
      await page.getByRole("heading", { name: "Cited rules" }).waitFor();
      await assertPracticeAreaAccessible(page);
      await page
        .getByLabel("Review note")
        .fill(
          "The cited calculation is a budget only; the remaining eligibility evidence needs human review.",
        );
      await page
        .getByLabel("Next action")
        .fill(
          "Check non-financial eligibility evidence before making a decision.",
        );
      await page
        .getByRole("checkbox", { name: "I reviewed the evidence provided" })
        .check();
      await page
        .getByRole("button", { name: "Save review", exact: true })
        .click();
      await page.getByText("Review saved.", { exact: true }).waitFor();
      await page
        .getByRole("button", { name: "Mark practice review ready" })
        .click();
      await page
        .getByRole("button", { name: "Marked ready", exact: true })
        .waitFor();
      await page.reload();
      await page
        .getByRole("button", { name: /SNAP initial-month budget/ })
        .click();
      await page
        .getByRole("button", { name: "Marked ready", exact: true })
        .waitFor();
      assert.match(
        await page.getByLabel("Review note").inputValue(),
        /budget only/,
      );
      for (let i = 0; i < 3; i++)
        await page
          .getByRole("button", { name: "Continue", exact: true })
          .click();
      await page.getByRole("button", { name: "Finish walkthrough" }).click();
      await page
        .getByRole("heading", { name: "Walkthrough complete" })
        .waitFor();
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 950 });
        assert.ok(
          await page.evaluate(
            "document.documentElement.scrollWidth <= innerWidth + 1",
          ),
          `overflow at ${width}`,
        );
        await page.screenshot({
          path: `generated-artifacts/practice/workspace-${width}.png`,
        });
      }
      await page
        .getByRole("button", { name: "Start walkthrough again" })
        .focus();
      await page.keyboard.press("Enter");
      await page
        .getByRole("heading", { name: "Welcome to QC Platform", exact: true })
        .waitFor();
      const firstCases = (
        await e.db.query<{ id: string }>(
          "SELECT id FROM practice_cases WHERE user_id=$1",
          [first.id],
        )
      ).rows;
      const b = await browser.newContext({
        viewport: { width: 1440, height: 950 },
      });
      const second = await register(b, "browser-visitor-two@example.test");
      await second.page
        .getByRole("button", { name: "Start practice", exact: true })
        .click();
      await second.page
        .getByRole("navigation", { name: "Practice cases" })
        .waitFor();
      assert.equal(
        await second.page.getByLabel("Review note").inputValue(),
        "",
      );
      const forbidden = await second.page.evaluate(
        async ({ caseId, agencyId }) => {
          const me = (await (await fetch("/api/auth/me")).json()) as {
            csrf: string;
          };
          return Promise.all([
            fetch(`/api/practice/cases/${caseId}`, {
              method: "PATCH",
              headers: {
                "content-type": "application/json",
                "x-csrf-token": me.csrf,
              },
              body: JSON.stringify({
                version: 1,
                note: "Intrusion",
                nextAction: "Intrusion",
                evidenceReviewed: true,
              }),
            }).then((r) => r.status),
            fetch(`/api/cases/${agencyId}`).then((r) => r.status),
            fetch("/api/admin/users").then((r) => r.status),
          ]);
        },
        { caseId: firstCases[0].id, agencyId: agency.caseIds[0] },
      );
      assert.deepEqual(
        forbidden,
        [404, 404, 403],
        "foreign cases are hidden as not found and administrative APIs remain forbidden",
      );
      // Real agency password and passkey session; its API has no visitor-workspace access.
      const staff = await e.signin(agency.emails.reviewerOne, agency.password);
      assert.equal((await e.call(staff, "GET", "/api/practice")).status, 403);
      assert.equal(
        (await e.call(staff, "GET", `/api/cases/${agency.caseIds[0]}`)).status,
        200,
      );
      const agencyCase = await e.db.query<{ agency_id: string }>(
        "SELECT agency_id FROM cases WHERE id=$1",
        [agency.caseIds[0]],
      );
      assert.equal(agencyCase.rows.length, 1);
      assert.equal(
        (
          await e.db.query("SELECT id FROM cases WHERE agency_id=$1", [
            agencyCase.rows[0].agency_id,
          ])
        ).rows.length,
        1,
        "practice cases stay in their isolated tenant and do not alter agency cases",
      );
      assert.deepEqual(errors, []);
      await a.close();
      await b.close();
    } finally {
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
