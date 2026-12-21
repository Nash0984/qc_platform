// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies account creation, role changes, disable/enable and first sign-in through the built browser UI.
 * @module account_lifecycle_ui.browser
 * @remarks Data handled: isolated test accounts, passwords, passkeys and audit records only.
 * Access: explicitly claimed test owner; real application permission checks and password/passkey authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { randomBytes } from "node:crypto";
import { createTestActor } from "./actor_fixture.js";

test(
  "owner creates, changes, disables and restores an account; the user changes password and enrolls a passkey",
  { timeout: 120_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
    );
    const e = await apiEnv((cfg) => {
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
    });
    const ownerActor = await createTestActor(e, {
      email: "owner@example.test",
      name: "Test software owner",
      roles: ["system_admin"],
    });
    const temporaryPassword = randomBytes(24).toString("base64url") + "Aa9!";
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const steps: string[] = [];
    let complete = false;
    try {
      await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, ownerActor.email);
      const ownerJar = await ownerActor.signIn();
      const ownerContext = await browser.newContext();
      await attachApplication(ownerContext, e.app);
      const cut = ownerJar.cookie!.indexOf("=");
      await ownerContext.addCookies([
        {
          name: ownerJar.cookie!.slice(0, cut),
          value: ownerJar.cookie!.slice(cut + 1),
          url: BASE_URL,
        },
      ]);
      const page = await ownerContext.newPage();
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.goto(`${BASE_URL}/#/accounts`);
      await page
        .getByRole("heading", { name: "Policy setup needs attention" })
        .waitFor();
      await page
        .getByRole("checkbox", {
          name: "I approve importing this policy package into this agency database.",
        })
        .waitFor();
      mkdirSync("generated-artifacts/reports/verification", {
        recursive: true,
      });
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 1050 });
        assert.ok(
          await page.evaluate(
            "document.documentElement.scrollWidth <= window.innerWidth + 1",
          ),
        );
        await page.screenshot({
          path: `generated-artifacts/reports/verification/policy-setup-${width}.png`,
          fullPage: true,
        });
      }
      await page
        .getByRole("checkbox", {
          name: "I approve importing this policy package into this agency database.",
        })
        .check();
      const importButton = page.getByRole("button", {
        name: "Import delivered policy rules",
      });
      await importButton.focus();
      await page.keyboard.press("Enter");
      await page
        .getByRole("button", { name: "Create an account", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      const email = "browser-created@demo.example";
      const name = "Synthetic browser-created account";
      await dialog.getByLabel("Email", { exact: true }).fill(email);
      await dialog.getByLabel("Name", { exact: true }).fill(name);
      await dialog
        .getByLabel("Role", { exact: true })
        .selectOption("qc_reviewer");
      await dialog
        .getByLabel("Temporary password", { exact: true })
        .fill(temporaryPassword);
      const creation = page.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/api/admin/users",
      );
      await dialog
        .getByRole("button", { name: "Create account", exact: true })
        .click();
      assert.equal((await creation).status(), 200);
      await dialog.waitFor({ state: "hidden" });
      const user = (
        await e.db.query<{
          id: string;
          status: string;
          must_change_password: boolean;
        }>("SELECT id,status,must_change_password FROM users WHERE email=$1", [
          email,
        ])
      ).rows[0];
      assert.equal(user.status, "active");
      assert.equal(user.must_change_password, true);
      steps.push(
        "Created account in browser; active account and required password change persisted.",
      );
      const row = page.getByRole("row").filter({ hasText: email });
      await row.getByRole("button", { name: /Change role or grade/ }).click();
      await dialog.getByLabel("Role", { exact: true }).selectOption("trainer");
      await dialog.getByRole("button", { name: "Save", exact: true }).click();
      await dialog.waitFor({ state: "hidden" });
      const roles = (
        await e.db.query<{ role_id: string }>(
          "SELECT role_id FROM user_roles WHERE user_id=$1",
          [user.id],
        )
      ).rows;
      assert.deepEqual(
        roles.map((r) => r.role_id),
        ["trainer"],
      );
      steps.push("Changed role through browser; trainer role persisted.");
      await row.getByRole("button", { name: /^Turn off/ }).click();
      await dialog
        .getByLabel(/Why are you turning off/)
        .fill("Synthetic browser lifecycle verification");
      await dialog
        .getByRole("button", { name: "Turn off account", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        (
          await e.db.query<{ status: string }>(
            "SELECT status FROM users WHERE id=$1",
            [user.id],
          )
        ).rows[0].status,
        "disabled",
      );
      const deniedLogin = await e.app.inject({
        method: "POST",
        url: "/api/auth/login",
        payload: { email, password: temporaryPassword },
      });
      assert.equal(deniedLogin.statusCode, 401);
      steps.push(
        "Disabled account through browser; stored status changed and sign-in was refused.",
      );
      await row.getByRole("button", { name: /^Turn on/ }).click();
      await dialog
        .getByLabel(/Why are you turning on/)
        .fill("Synthetic restoration after verified account-disable check");
      await dialog
        .getByRole("button", { name: "Turn on account", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        (
          await e.db.query<{ status: string }>(
            "SELECT status FROM users WHERE id=$1",
            [user.id],
          )
        ).rows[0].status,
        "active",
      );
      steps.push("Restored account through browser; active status persisted.");
      const userContext = await browser.newContext();
      await attachApplication(userContext, e.app);
      const userPage = await userContext.newPage();
      userPage.on("pageerror", (err) => errors.push(err.message));
      const cdp = await userContext.newCDPSession(userPage);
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
      await userPage.goto(BASE_URL);
      await userPage.getByLabel("Email", { exact: true }).fill(email);
      await userPage
        .getByLabel("Password", { exact: true })
        .fill(temporaryPassword);
      await userPage
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      await userPage
        .getByRole("heading", { name: "Set your own password", exact: true })
        .waitFor();
      await userPage
        .getByLabel("New password", { exact: true })
        .fill(`${temporaryPassword}-chosen`);
      await userPage
        .getByLabel("New password again", { exact: true })
        .fill(`${temporaryPassword}-chosen`);
      await userPage
        .getByRole("button", {
          name: "Save my password",
          exact: true,
        })
        .click();
      await userPage
        .getByRole("button", {
          name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
        })
        .click();
      await userPage
        .getByRole("navigation", { name: "Main", exact: true })
        .waitFor();
      assert.equal(
        (
          await e.db.query<{ must_change_password: boolean }>(
            "SELECT must_change_password FROM users WHERE id=$1",
            [user.id],
          )
        ).rows[0].must_change_password,
        false,
      );
      assert.equal(
        (
          await e.db.query<{ n: number }>(
            "SELECT count(*)::int n FROM webauthn_credentials WHERE user_id=$1",
            [user.id],
          )
        ).rows[0].n,
        1,
      );
      await userPage.goto(`${BASE_URL}/#/accounts`);
      await userPage
        .getByRole("heading", {
          name: "You don’t have access to this page",
          exact: true,
        })
        .waitFor();
      const forbidden = await userPage.evaluate(
        async () => (await fetch("/api/admin/users")).status,
      );
      assert.equal(forbidden, 403);
      steps.push(
        "New user completed mandatory password change and passkey enrollment; database records verified; administrator page and API refused.",
      );
      const audit = (
        await e.db.query<{ action: string }>(
          "SELECT action FROM audit_log WHERE resource_id=$1",
          [user.id],
        )
      ).rows.map((r) => r.action);
      for (const action of [
        "user.create",
        "user.roles",
        "user.disable",
        "user.enable",
      ])
        assert.ok(audit.includes(action), action);
      steps.push(
        "Creation, role change, disable and enable audit records verified.",
      );
      const anonymousContext = await browser.newContext();
      await attachApplication(anonymousContext, e.app);
      const anonymousPage = await anonymousContext.newPage();
      for (const address of ["cases", "accounts"]) {
        await anonymousPage.goto(
          `${BASE_URL}/?anonymous-screen=${address}#/${address}`,
        );
        await anonymousPage.getByLabel("Email", { exact: true }).waitFor();
        assert.equal(
          await anonymousPage
            .getByRole("navigation", { name: "Main", exact: true })
            .count(),
          0,
        );
      }
      steps.push(
        "Signed-out case and account deep links exposed no protected navigation.",
      );
      await anonymousPage.getByLabel("Email", { exact: true }).waitFor();
      await anonymousPage
        .getByText(
          "Don't have an account? Contact your agency administrator to request access.",
          { exact: true },
        )
        .waitFor();
      await anonymousPage
        .getByLabel("Email", { exact: true })
        .fill("ies-extract@demo.example");
      await anonymousPage
        .getByLabel("Password", { exact: true })
        .fill(temporaryPassword);
      const serviceLogin = anonymousPage.waitForResponse(
        (r) =>
          r.request().method() === "POST" &&
          new URL(r.url()).pathname === "/api/auth/login",
      );
      await anonymousPage
        .getByRole("button", { name: "Sign in", exact: true })
        .click();
      assert.equal((await serviceLogin).status(), 401);
      const serviceSession = (await anonymousPage.evaluate(async () =>
        (await fetch("/api/auth/me")).json(),
      )) as { authenticated: boolean };
      assert.equal(serviceSession.authenticated, false);
      steps.push("Service adapter was refused interactive browser sign-in.");
      assert.deepEqual(errors, []);
      await ownerContext.close();
      await userContext.close();
      await anonymousContext.close();
      complete = true;
    } finally {
      mkdirSync("generated-artifacts/reports/verification", {
        recursive: true,
      });
      writeFileSync(
        "generated-artifacts/reports/verification/account-lifecycle-browser.json",
        JSON.stringify({ steps, complete }, null, 2),
      );
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
  },
);
