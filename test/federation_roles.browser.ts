// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Exercises agency OIDC sign-in, role admission, owner access and logout in a real browser.
 * @module federation_roles.browser
 * @remarks Data handled: isolated fictional identities and signed test-provider assertions only.
 * Access: the application's real authorization-code callback creates every session; no session injection.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { OAuth2Server } from "oauth2-mock-server";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication, routeExternalServer } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { claimSoftwareOwner } from "../server/auth/software_owner.js";
import { Provisioning } from "../server/auth/provisioning.js";
import { ScimService } from "../server/auth/scim.js";
import { installRuleFixture } from "./rule_fixture.js";
import { readRuleFiles } from "../server/rules/store.js";

interface IdentityReply {
  authenticated: boolean;
  stage: string;
  stepUpValid: boolean;
  csrf: string;
  user: { id: string; roles: string[] };
  stepUpProvider: { label: string };
}

test(
  "all configured human roles, including the explicitly claimed owner, sign in through OIDC and retain QC authorization",
  { timeout: 300_000 },
  async () => {
    assert.ok(
      [
        "DATABASE_URL",
        "DATABASE_URL_DIRECT",
        "TEST_DATABASE_URL",
        "TEST_DATABASE_URL_DIRECT",
      ].every((key) => !process.env[key]),
      "browser tests must not access an application database",
    );
    const provider = new OAuth2Server();
    await provider.issuer.keys.generate("RS256");
    await provider.start(0, "127.0.0.1");
    const issuer = provider.issuer.url!;
    let currentRole = "";
    provider.service.on(
      "beforeTokenSigning",
      (token: { payload: Record<string, unknown> }) => {
        Object.assign(token.payload, {
          sub: `subject-${currentRole}`,
          email: `${currentRole}@example.test`,
          email_verified: true,
          name: `Test ${currentRole}`,
          groups: currentRole === "software_owner" ? [] : [currentRole],
          staff_ref: `staff-${currentRole}`,
          acr: "phr",
          auth_time: Math.floor(Date.now() / 1000),
        });
      },
    );
    const e = await apiEnv((cfg) => {
      cfg.auth.localSignIn = "break_glass_only";
      cfg.softwareOwnership.localSignIn = true;
      cfg.softwareOwnership.soloApproval = true;
      cfg.auth.idpStaffRefClaim = "staff_ref";
      cfg.auth.oidc.providers = [
        {
          id: "agency",
          label: "Agency sign-in",
          issuer,
          clientId: "qc",
          clientSecret: "test-only-client",
          allowInsecureHttp: true,
          trustIdpMfa: true,
          jitProvision: true,
        },
      ];
      cfg.auth.idpRoleMapping.map = Object.fromEntries(
        Object.entries(cfg.roles)
          .filter(
            ([id, role]) => role.kind === "human" && id !== "software_owner",
          )
          .map(([id]) => [id, [id]]),
      );
      cfg.outboundHosts = [new URL(issuer).host];
    });
    const browser = await chromium.launch(pdfBrowserOptions());
    try {
      await installRuleFixture(
        e,
        readRuleFiles().map(({ rule }) => rule),
      );
      cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
        recursive: true,
      });
      const provisioning = new Provisioning(e.db, e.cfg, e.audit, e.auth);
      const owner = await e.auth.createUser({
        email: "software_owner@example.test",
        name: "Test software owner",
        roles: [],
        provisionedBy: "sign_in",
      });
      await provisioning.bind(owner, issuer, "subject-software_owner");
      await claimSoftwareOwner(
        e.db,
        e.audit,
        e.cfg.agencyId,
        "software_owner@example.test",
      );
      const scim = new ScimService(
        e.db,
        e.cfg,
        e.audit,
        e.auth,
        provisioning,
        "/scim/v2",
      );
      await assert.rejects(() => scim.getUser(owner), /not found/i);
      await assert.rejects(
        () =>
          provisioning.resolveAtSignIn(
            {
              id: "agency",
              kind: "oidc",
              issuer,
              jitProvision: false,
              accountResolution: "verified_email",
            },
            {
              sub: "unclaimed-owner-subject",
              email: "software_owner@example.test",
              emailVerified: true,
              groups: [],
            },
          ),
        /not set up/,
      );
      for (const [index, [roleId, role]] of Object.entries(
        e.cfg.roles,
      ).entries()) {
        if (role.kind !== "human") continue;
        currentRole = roleId;
        const context = await browser.newContext({
          viewport: { width: index % 2 ? 390 : 1365, height: 900 },
        });
        try {
          await attachApplication(context, e.app, `192.0.2.${index + 1}`);
          await routeExternalServer(context, new URL(issuer).origin);
          const page = await context.newPage();
          const errors: string[] = [];
          page.on("pageerror", (error) => errors.push(error.message));
          await page.goto(BASE_URL);
          await page
            .getByRole("link", {
              name: "Sign in with Agency sign-in",
              exact: true,
            })
            .click();
          await page
            .getByRole("heading", { name: "Home", exact: true })
            .waitFor({ timeout: 15_000 })
            .catch(async (error) => {
              throw new Error(
                `${roleId}: ${new URL(page.url()).pathname}; sign-in result=${new URL(page.url()).searchParams.get("signin")}; ${await page.locator("body").innerText()}; browser errors=${errors.join("; ")}`,
                { cause: error },
              );
            });
          const me = await page.evaluate(
            async () =>
              (await fetch("/api/auth/me")).json() as Promise<IdentityReply>,
          );
          assert.equal(me.authenticated, true, roleId);
          assert.equal(me.stage, "full", roleId);
          assert.deepEqual(me.user.roles, [roleId], roleId);
          assert.equal(me.stepUpProvider.label, "Agency sign-in");
          await page.goto(`${BASE_URL}/#/account`);
          await page
            .getByRole("heading", { name: "My account", exact: true })
            .waitFor();
          await page
            .getByRole("heading", { name: "Agency sign-in security" })
            .waitFor();
          if (roleId === "software_owner") {
            await e.db.query(
              "UPDATE sessions SET mfa_at=now()-interval '10 minutes' WHERE user_id=$1",
              [me.user.id],
            );
            await page.reload();
            await page
              .getByRole("button", { name: "Add a security key or passkey" })
              .click();
            await page
              .getByRole("dialog", { name: "Confirm it is you" })
              .waitFor();
            await page
              .getByRole("link", { name: "Confirm with Agency sign-in" })
              .click();
            await page
              .getByRole("heading", { name: "My account", exact: true })
              .waitFor();
            const renewed = await page.evaluate(
              async () =>
                (await fetch("/api/auth/me")).json() as Promise<IdentityReply>,
            );
            assert.equal(renewed.user.id, me.user.id);
            assert.equal(renewed.stepUpValid, true);
            await page.goto(
              `${BASE_URL}/?signin=step_up_identity_changed#/account`,
            );
            await page
              .getByText(
                "Confirmation used a different account. Your original session is unchanged. Try again with the account already signed in.",
                { exact: true },
              )
              .waitFor();
            const accountStatus = await page.evaluate(async () => {
              const rows = (await (await fetch("/api/admin/users")).json()) as {
                id: string;
                agencyMfa: string | null;
              }[];
              return rows;
            });
            assert.equal(
              accountStatus.find((row) => row.id === me.user.id)?.agencyMfa,
              "Agency sign-in",
            );
          } else {
            assert.equal(
              await page
                .getByRole("button", { name: "Add a security key or passkey" })
                .count(),
              0,
              `${roleId} does not need a duplicate QC authenticator`,
            );
          }
          const rows = await e.db.query<{ password_hash: string | null }>(
            "SELECT password_hash FROM users WHERE id=$1",
            [me.user.id],
          );
          assert.equal(
            rows.rows[0].password_hash,
            null,
            `${roleId} has no duplicate password`,
          );
          const checks = await page.evaluate(async () => {
            const paths = ["/api/admin/users", "/api/audit/verify"];
            return Promise.all(
              paths.map(async (path) => ({
                path,
                status: (await fetch(path)).status,
              })),
            );
          });
          const permissions = e.auth.policy.permissionsOf(
            await e.auth.principalOf(me.user.id, 2, new Date()),
          );
          assert.equal(
            checks[0].status,
            permissions.has("user:admin") ? 200 : 403,
            `${roleId} account administration`,
          );
          assert.equal(
            checks[1].status,
            permissions.has("audit:verify") ? 200 : 403,
            `${roleId} audit access`,
          );
          assert.deepEqual(errors, [], `${roleId} browser errors`);
          const signedOut = await page.evaluate(async () => {
            const me = (await (
              await fetch("/api/auth/me")
            ).json()) as IdentityReply;
            const logout = await fetch("/api/auth/logout", {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "x-csrf-token": me.csrf,
              },
              body: "{}",
            });
            return {
              status: logout.status,
              me: (await (await fetch("/api/auth/me")).json()) as IdentityReply,
            };
          });
          assert.equal(signedOut.status, 200);
          assert.equal(signedOut.me.authenticated, false, `${roleId} logout`);
        } finally {
          await context.close();
        }
      }
      assert.equal((await e.audit.verify()).ok, true);
    } finally {
      await browser.close();
      await e.app.close();
      await e.db.close();
      await provider.stop();
    }
  },
);
