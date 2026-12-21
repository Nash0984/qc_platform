// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises every screen for each configured human role with browser password and passkey sign-in.
 * @module rbac_ui.browser
 * @remarks Data handled: isolated synthetic accounts, passwords, passkeys, case records and browser coverage only.
 * Access: normal application sign-in and authorization, with synthetic fixture roles seeded before sign-in.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { PAGES } from "../server/domain/page_registry.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

test(
  "every human RBAC role opens allowed screens and is refused forbidden screens",
  { timeout: 900_000 },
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
      cfg.auth.localSignIn = "demo";
    });
    cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
      recursive: true,
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    const results: object[] = [];
    const failures: string[] = [];
    const output =
      process.env.RBAC_REPORT ??
      "generated-artifacts/reports/verification/rbac-browser-matrix.json";
    const selectedPages =
      process.env.RBAC_PAGES === undefined
        ? PAGES
        : PAGES.filter((target) =>
            process.env.RBAC_PAGES?.split(",").includes(target.key),
          );
    mkdirSync("generated-artifacts/reports/verification", { recursive: true });
    const save = () =>
      writeFileSync(
        output,
        JSON.stringify(
          {
            scope:
              "Role/screen admission, visible controls and browser API observations; not exhaustive action completion.",
            transport:
              "Real built frontend and Fastify inject, no HTTP listener; real native password and Chromium virtual passkey.",
            configuration: "demo",
            screenCount: selectedPages.length,
            selectedPages: selectedPages.map((page) => page.key || "home"),
            humanRoles: Object.entries(e.cfg.roles)
              .filter(([, r]) => r.kind === "human")
              .map(([id]) => id),
            results,
            failures,
          },
          null,
          2,
        ),
      );
    try {
      const reportRef = "browser-assurance-test-record";
      await e.db.query(
        `INSERT INTO ops_evidence (id,agency_id,kind,performed_on,performed_by,result,findings_open,report_ref,summary,recorded_by)
         VALUES ($1,$2,'restore_test','2026-11-12','test operator','pass',0,$1,'Browser fixture restore evidence','test operator')`,
        [reportRef, e.cfg.agencyId],
      );
      const scenario = await createCaseEligibilityScenario(e);
      const fixtureId = scenario.caseIds[0];
      assert.ok(fixtureId);
      for (const [index, [roleId, role]] of Object.entries(
        e.cfg.roles,
      ).entries()) {
        if (
          process.env.RBAC_ROLES &&
          !process.env.RBAC_ROLES.split(",").includes(roleId)
        )
          continue;
        if (role.kind !== "human") {
          results.push({
            role: roleId,
            kind: role.kind,
            result: "not an interactive human role",
          });
          continue;
        }
        const email = `browser-${roleId}@demo.example`;
        const password = randomBytes(32).toString("base64url");
        const userId = await e.auth.createUser({
          email,
          name: `Test ${roleId}`,
          password,
          roles: roleId === "software_owner" ? [] : [roleId],
          mustChange: false,
          viaIdp: roleId.startsWith("iee_"),
          staffRef: `browser-staff-${roleId}`,
          office: "Riverside County",
          ...(roleId.startsWith("iee_")
            ? { staffRef: `TEST-STAFF-${roleId}` }
            : {}),
        });
        if (roleId === "software_owner")
          await claimSoftwareOwner(e.db, e.audit, e.cfg.agencyId, email);
        if (roleId === "iee_supervisor") {
          const teamMember = await e.auth.createUser({
            email: "browser-iee-training-member@demo.example",
            name: "Test IEE Team Member",
            password: randomBytes(32).toString("base64url"),
            roles: ["qc_reviewer"],
            office: "Riverside County",
            staffRef: "TEST-TRAINING-MEMBER",
          });
          await e.db.query(
            "UPDATE users SET staff_manager_ref=$2 WHERE id=$1",
            [teamMember, `TEST-STAFF-${roleId}`],
          );
        }
        if (role.permissions.includes("case:read:assigned"))
          await e.db.query("UPDATE cases SET reviewer_id=$1 WHERE id=$2", [
            userId,
            fixtureId,
          ]);
        else if (role.permissions.includes("case:read:unit"))
          await e.db.query("UPDATE cases SET reviewer_id=NULL WHERE id=$1", [
            fixtureId,
          ]);
        const context = await browser.newContext({
          viewport: { width: 1365, height: 900 },
        });
        // Distinct staff browsers are not all signing in from the same client.
        await attachApplication(context, e.app, `192.0.2.${index + 1}`);
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send("WebAuthn.enable");
        const authenticator = await cdp.send(
          "WebAuthn.addVirtualAuthenticator",
          {
            options: {
              protocol: "ctap2",
              transport: "internal",
              hasResidentKey: true,
              hasUserVerification: true,
              isUserVerified: true,
              automaticPresenceSimulation: true,
            },
          },
        );
        let currentErrors: string[] = [];
        let currentCalls: { method: string; path: string; status: number }[] =
          [];
        const requests = new WeakMap<object, typeof currentCalls>();
        page.on("request", (request) => requests.set(request, currentCalls));
        page.on("pageerror", (error) => currentErrors.push(error.message));
        page.on("response", (response) => {
          const url = new URL(response.url());
          if (url.pathname.startsWith("/api/"))
            (requests.get(response.request()) ?? currentCalls).push({
              method: response.request().method(),
              path: url.pathname,
              status: response.status(),
            });
        });
        try {
          await page.goto(BASE_URL);
          await page
            .getByRole("textbox", { name: "Email", exact: true })
            .fill(email);
          await page.getByLabel("Password", { exact: true }).fill(password);
          const signIn = async () => {
            const [response] = await Promise.all([
              page.waitForResponse(
                (res) =>
                  new URL(res.url()).pathname === "/api/auth/login" &&
                  res.request().method() === "POST",
              ),
              page
                .getByRole("button", { name: "Sign in", exact: true })
                .click(),
            ]);
            assert.equal(response.status(), 200, "Password sign-in response");
          };
          await signIn();
          await page
            .getByRole("button", {
              name: /^(Register a passkey or security key|Set up a security key or passkey)$/,
            })
            .click({ timeout: 15_000 });
          await page
            .getByRole("navigation", { name: "Main", exact: true })
            .waitFor({ timeout: 15_000 });
          const me = (await page.evaluate(async () =>
            (await fetch("/api/auth/me")).json(),
          )) as {
            authenticated: boolean;
            stage: string;
            pages: { key: string }[];
            user: { roles: string[] };
          };
          assert.equal(me.authenticated, true);
          assert.equal(me.stage, "full");
          assert.deepEqual(me.user.roles, [roleId]);
          const allowed = new Set(me.pages.map((p) => p.key));
          results.push({
            role: roleId,
            action: "browser password and passkey enrollment",
            result: "passed",
          });
          const openFinder = async (term: string) => {
            await page.keyboard.press("Control+k");
            const input = page.getByRole("combobox", {
              name: "Find a page, section or case",
            });
            await input.fill(term);
            return input;
          };
          const waitForTabAddress = (tab: string) =>
            page.waitForURL((url) =>
              new URLSearchParams(url.hash.split("?")[1] ?? "").has("tab", tab),
            );
          if (roleId === "iee_supervisor") {
            await openFinder("My team training progress");
            await page
              .getByRole("option", { name: /My team training progress/ })
              .click();
            await waitForTabAddress("team");
            await page
              .getByRole("tab", { name: "My team", exact: true })
              .waitFor();
            await page
              .getByText("Test IEE Team Member", { exact: true })
              .waitFor();
            assert.equal(
              await page
                .getByRole("heading", { name: "Assign a lesson" })
                .count(),
              0,
              "team progress does not show lesson assignment controls",
            );
            await page.keyboard.press("Control+k");
            const hiddenSearch = page.getByRole("combobox", {
              name: "Find a page, section or case",
            });
            await hiddenSearch.fill("Staff source inventory");
            assert.equal(
              await page
                .getByRole("option", { name: /Staff source inventory/ })
                .count(),
              0,
              "the staff source inventory is not listed for this role",
            );
            await page.keyboard.press("Escape");
          }
          if (roleId === "policy_staff") {
            await openFinder("Policy documents");
            await page
              .getByRole("option", { name: /Policy documents/ })
              .click();
            await waitForTabAddress("documents");
            await page
              .getByRole("heading", { name: "Register a policy document" })
              .waitFor();
          }
          if (roleId === "qc_supervisor") {
            await openFinder("Case benefit computation");
            await page
              .getByRole("option", { name: /Case benefit computation/ })
              .click();
            const caseSearch = page.getByRole("combobox", {
              name: "Find a page, section or case",
            });
            await caseSearch.fill("990001");
            await page.getByRole("option", { name: /990001/ }).click();
            await waitForTabAddress("comp");
            const computation = page.getByRole("tab", {
              name: "Computation",
              exact: true,
            });
            await computation.waitFor();
            assert.equal(
              await computation.getAttribute("data-state"),
              "active",
            );
            await page
              .getByRole("tab", { name: "Field investigation" })
              .click();
            await waitForTabAddress("field");
            await page.goBack();
            await waitForTabAddress("comp");
            await page.goForward();
            await waitForTabAddress("field");
          }
          if (roleId === "qc_reviewer") {
            await page.goto(`${BASE_URL}/#/rules?tab=documents`);
            await page
              .getByRole("heading", { name: "Rules and sources" })
              .waitFor();
            assert.equal(
              await page.getByRole("tab", { name: "Policy documents" }).count(),
              0,
              "a direct link does not expose an unauthorized policy-document tab",
            );
          }
          if (roleId === "software_owner") {
            await openFinder("Staff source inventory");
            await page
              .getByRole("option", { name: /Staff source inventory/ })
              .click();
            await page.waitForURL((url) => {
              const params = new URLSearchParams(url.hash.split("?")[1] ?? "");
              return (
                params.get("tab") === "coverage" &&
                params.get("section") === "sources"
              );
            });
            await page
              .locator("#rule-source-inventory")
              .waitFor({ state: "visible" });
            await page.waitForFunction(
              'document.activeElement?.id === "rule-source-inventory"',
            );
            await page
              .getByRole("link", { name: "Public benefits glossary" })
              .last()
              .click();
            await page.waitForURL((url) =>
              url.pathname.endsWith("/benefits-glossary"),
            );
            await page
              .getByRole("heading", { name: "Public benefits glossary" })
              .waitFor();
            await page.getByRole("link", { name: "Staff sign-in" }).click();
            await page.waitForURL(
              (url) => !url.pathname.endsWith("/benefits-glossary"),
            );
            await page
              .getByRole("heading", { name: "Owner workspace" })
              .waitFor();
            await page.addInitScript(`
              window.routeNoticeSeen = false;
              new MutationObserver(() => {
                if (document.body?.innerText.includes('Page not found'))
                  window.routeNoticeSeen = true;
              }).observe(document, {
                childList: true,
                subtree: true,
                characterData: true,
              });
            `);
            for (const [oldRoute, currentRoute] of [
              ["transmit", "transmittal"],
              ["unit", "unit-workload"],
              ["insights", "results"],
              ["actions", "corrective-actions"],
              ["rate", "payment-error-rate"],
              ["how", "how-it-works"],
              ["users", "accounts"],
            ]) {
              const redirected = page.waitForURL(
                (url) => url.hash === `#/${currentRoute}`,
              );
              await page.goto(`${BASE_URL}/#/${oldRoute}`);
              await redirected;
              assert.equal(
                await page.evaluate("window.routeNoticeSeen === true"),
                false,
                `${oldRoute} opens without a not-found flash`,
              );
            }
          }
          for (const target of selectedPages) {
            currentErrors = [];
            currentCalls = [];
            try {
              const address =
                target.key === "case" ? `case/${fixtureId}` : target.key;
              await page.goto(
                `${BASE_URL}/?rbac-screen=${encodeURIComponent(target.key)}#/${address}`,
              );
              await page
                .getByRole("heading", { level: 1 })
                .first()
                .waitFor({ timeout: 12_000 });
              await page.waitForLoadState("networkidle", { timeout: 12_000 });
              if (target.key === "") {
                const links = page
                  .getByRole("navigation", {
                    name: "Available work areas",
                    exact: true,
                  })
                  .getByRole("link");
                const destinations = await Promise.all(
                  (await links.all()).map(async (link) =>
                    (await link.getAttribute("href"))?.slice(2),
                  ),
                );
                assert.ok(destinations.length, "Home offers work destinations");
                const expected = PAGES.filter(
                  (target) =>
                    !!target.group && !!target.key && allowed.has(target.key),
                ).map((target) => target.key);
                assert.deepEqual(
                  [...destinations].sort((a, b) =>
                    (a ?? "").localeCompare(b ?? ""),
                  ),
                  [...expected].sort((a, b) => a.localeCompare(b)),
                  "Home shows every grouped page granted by the server",
                );
                for (const dest of destinations)
                  assert.ok(
                    dest && allowed.has(dest),
                    `Unauthorized Home link: ${dest}`,
                  );
                assert.equal(
                  destinations.includes("assurance"),
                  allowed.has("assurance"),
                );
                if (roleId === "qa_contractor") {
                  assert.equal(destinations.includes("cases"), false);
                  await page
                    .getByRole("link", {
                      name: "Independent assurance",
                      exact: true,
                    })
                    .click();
                  await page
                    .getByRole("heading", {
                      name: "Independent assurance",
                      exact: true,
                    })
                    .waitFor();
                  await page.goBack();
                  await page
                    .getByRole("heading", { name: "Home", exact: true })
                    .waitFor();
                  currentCalls = [];
                }
              }
              const denied =
                (await page
                  .getByRole("heading", {
                    name: "You don’t have access to this page",
                    exact: true,
                  })
                  .count()) > 0;
              const fatal =
                (await page
                  .getByText("Something went wrong", { exact: true })
                  .count()) > 0;
              const serverErrors = currentCalls.filter(
                (c) => c.status >= 500 || c.status === 401 || c.status === 403,
              );
              const passed =
                denied === !allowed.has(target.key) &&
                !fatal &&
                currentErrors.length === 0 &&
                serverErrors.length === 0;
              const controls = await page.evaluate(
                `Array.from(document.querySelectorAll('main button, main input, main select, main textarea, main a'),
                  el => ({
                    tag: el.tagName.toLowerCase(),
                    text: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 120),
                    disabled: el.hasAttribute('disabled'),
                    href: el.getAttribute('href')
                  }))`,
              );
              results.push({
                role: roleId,
                page: target.key,
                expected: allowed.has(target.key) ? "allowed" : "denied",
                result: passed ? "passed" : "failed",
                heading: await page
                  .getByRole("heading", { level: 1 })
                  .first()
                  .innerText(),
                apiCalls: currentCalls,
                errors: currentErrors,
                controls,
              });
              if (!passed)
                failures.push(
                  `${roleId}/${target.key}: ${JSON.stringify({ denied, fatal, serverErrors, errors: currentErrors })}`,
                );
              if (allowed.has(target.key)) {
                const tabs = await page.getByRole("tab").allTextContents();
                for (const label of [...new Set(tabs)]) {
                  const tab = page
                    .getByRole("tab", { name: label.trim(), exact: true })
                    .first();
                  if (!(await tab.isVisible()) || (await tab.isDisabled()))
                    continue;
                  currentCalls = [];
                  currentErrors = [];
                  await tab.click();
                  await page.waitForLoadState("networkidle");
                  const errors = currentCalls.filter(
                    (c) =>
                      c.status >= 500 || c.status === 401 || c.status === 403,
                  );
                  const ok = !errors.length && !currentErrors.length;
                  results.push({
                    role: roleId,
                    page: target.key,
                    action: `open tab: ${label.trim()}`,
                    result: ok ? "passed" : "failed",
                    apiCalls: currentCalls,
                    errors: currentErrors,
                  });
                  if (!ok)
                    failures.push(
                      `${roleId}/${target.key}/${label}: ${JSON.stringify({ errors, browserErrors: currentErrors })}`,
                    );
                }
              }
              if (target.key === "assurance" && roleId === "qa_contractor") {
                const tabs = page.getByRole("tablist", {
                  name: "Assurance sections",
                });
                const config = tabs.getByRole("tab", { name: "Configuration" });
                await config.click();
                await page
                  .getByRole("heading", { name: "Deployment configuration" })
                  .waitFor();
                await config.press("ArrowRight");
                await page
                  .getByRole("heading", {
                    name: "Rule editions and source citations",
                  })
                  .waitFor();
                const input = page.getByRole("searchbox", {
                  name: "Filter by rule, program, jurisdiction or citation",
                });
                await input.fill("no-edition-expected-to-match-this-fixture");
                await page.getByText("No matching rule editions.").waitFor();
                await input.clear();
                await page.locator("main details summary").first().click();
                await page
                  .getByText("Source:", { exact: true })
                  .first()
                  .waitFor();
                await tabs
                  .getByRole("tab", { name: "Tests and scans" })
                  .click();
                await page.getByText(reportRef, { exact: false }).waitFor();
                await page.reload();
                await page.getByText(reportRef, { exact: false }).waitFor();
                for (const width of [768, 390]) {
                  await page.setViewportSize({ width, height: 900 });
                  assert.ok(
                    await page.evaluate<boolean>(
                      "document.documentElement.scrollWidth <= innerWidth",
                    ),
                    `assurance fits a ${width}px viewport`,
                  );
                }
                await tabs.getByRole("tab", { name: "Change history" }).click();
                await page
                  .getByRole("heading", { name: "Releases and rollbacks" })
                  .waitFor();
                const audit = (
                  await e.db.query<{ resource_id: string }>(
                    "SELECT DISTINCT resource_id FROM audit_log WHERE actor_id=$1 AND action='assurance.read' AND outcome='success' ORDER BY resource_id",
                    [userId],
                  )
                ).rows;
                assert.deepEqual(
                  audit.map((row) => row.resource_id),
                  ["changes", "configuration", "rules", "tests"],
                );
                await page.setViewportSize({ width: 1365, height: 900 });
                results.push({
                  role: roleId,
                  action:
                    "open all four assurance sections, filter rules, verify evidence and audit records",
                  result: "passed",
                });
              }
            } catch (error) {
              const message =
                error instanceof Error ? error.message : String(error);
              failures.push(`${roleId}/${target.key}: ${message}`);
              results.push({
                role: roleId,
                page: target.key,
                result: "failed",
                error: message,
                apiCalls: currentCalls,
              });
            }
            save();
          }
          await page.goto(`${BASE_URL}/?rbac-action=add-passkey#/account`);
          await cdp.send("WebAuthn.removeVirtualAuthenticator", authenticator);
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
          await page
            .getByRole("button", {
              name: "Add a security key or passkey",
              exact: true,
            })
            .click();
          await page
            .getByRole("status")
            .filter({ hasText: "Security key or passkey added." })
            .waitFor();
          const keys = await e.db.query<{ n: number }>(
            "SELECT count(*)::int AS n FROM webauthn_credentials WHERE user_id=$1",
            [userId],
          );
          assert.equal(
            keys.rows[0].n,
            2,
            "both browser-enrolled passkeys were persisted",
          );
          results.push({
            role: roleId,
            action:
              "add a second passkey through account UI and verify both database records",
            result: "passed",
          });
          await page
            .getByRole("button", { name: "Sign out", exact: true })
            .click();
          await page
            .getByRole("textbox", { name: "Email", exact: true })
            .waitFor();
          const session = (await page.evaluate(async () =>
            (await fetch("/api/auth/me")).json(),
          )) as { authenticated: boolean };
          assert.equal(session.authenticated, false);
          results.push({
            role: roleId,
            action: "logout invalidates the browser session",
            result: "passed",
          });
          await page
            .getByRole("textbox", { name: "Email", exact: true })
            .fill(email);
          await page.getByLabel("Password", { exact: true }).fill(password);
          await signIn();
          await page
            .getByRole("button", {
              name: /^Use a (passkey or security key|security key or passkey)$/,
            })
            .click();
          await page
            .getByRole("navigation", { name: "Main", exact: true })
            .waitFor();
          results.push({
            role: roleId,
            action: "sign in again using the newly added passkey",
            result: "passed",
          });
        } catch (error) {
          failures.push(
            `${roleId}: ${error instanceof Error ? error.message : String(error)}`,
          );
        } finally {
          save();
          await context.close();
        }
        console.log(
          `RBAC browser: ${roleId}; accumulated failures: ${failures.length}`,
        );
      }
    } finally {
      save();
      await browser.close();
      await e.app.close();
      await e.db.close();
    }
    assert.deepEqual(failures, []);
  },
);
