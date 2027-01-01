// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Scans every staff screen that each role can open with axe-core (WCAG 2.1 A and AA rules), writes the findings to generated-artifacts/reports/accessibility.json, and fails when a rule fails on a screen that test/data/accessibility_known.json does not list.
 * @module accessibility.browser
 * @see docs/ACCESSIBILITY_CONFORMANCE.md
 * @remarks
 * Data handled: isolated test accounts and synthetic cases only.
 * Access: normal test sign-in for each role; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import axe from "axe-core";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";
import { createTestActor } from "./actor_fixture.js";

/** The axe rule tags for WCAG 2.0 and 2.1, levels A and AA. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
/** The human roles scanned. Each signs in and opens every screen that /api/auth/me lists for it. */
const ALL_ROLES = [
  "qc_reviewer",
  "qc_supervisor",
  "qc_director",
  "policy_staff",
  "trainer",
  "system_admin",
  "security_manager",
  "security_auditor",
  "fna_reviewer",
  "county_staff",
];
/** QCP_A11Y_ROLES (comma list) narrows a run to some roles while fixing findings. A narrowed run must also set QCP_A11Y_PARTIAL=1, so it cannot pass as the full scan. */
const PARTIAL = process.env.QCP_A11Y_PARTIAL === "1";
const ROLES = process.env.QCP_A11Y_ROLES
  ? process.env.QCP_A11Y_ROLES.split(",")
  : ALL_ROLES;
const REPORT = "generated-artifacts/reports/accessibility.json";
const KNOWN = "test/data/accessibility_known.json";

interface Finding {
  rule: string;
  impact: string | null;
  screens: string[];
  roles: string[];
  count: number;
  help: string;
  targets: string[];
}

test("every screen each role can open passes the axe WCAG 2.1 A and AA rules, apart from the known list", async () => {
  assert.ok(
    ROLES === ALL_ROLES || PARTIAL,
    "A run limited by QCP_A11Y_ROLES must also set QCP_A11Y_PARTIAL=1. The full scan covers every role.",
  );
  assert.ok(
    [
      "DATABASE_URL",
      "DATABASE_URL_DIRECT",
      "TEST_DATABASE_URL",
      "TEST_DATABASE_URL_DIRECT",
    ].every((key) => !process.env[key]),
    "Browser checks require isolated test storage.",
  );
  const e = await apiEnv();
  const scenario = await createCaseEligibilityScenario(e, { caseCount: 4 });
  cpSync(process.env.QCP_BROWSER_BUILD_DIR ?? "public", WEB_ROOT, {
    recursive: true,
  });
  const browser = await chromium.launch(pdfBrowserOptions());
  const found = new Map<string, Finding>();
  const scanned: Record<string, string[]> = {};
  const skipped: Record<string, string[]> = {};
  try {
    for (const role of ROLES) {
      const actor = await createTestActor(e, {
        email: `a11y-${role}@example.test`,
        name: `Test ${role}`,
        roles: [role],
        mustChange: false,
      });
      const jar = await actor.signIn();
      const me = (
        await e.app.inject({
          method: "GET",
          url: "/api/auth/me",
          headers: { cookie: jar.cookie! },
        })
      ).json<{ pages?: { key: string }[] }>();
      const keys = (me.pages ?? []).map((p) => p.key);
      const context = await browser.newContext({
        viewport: { width: 1280, height: 900 },
      });
      await attachApplication(context, e.app);
      const cut = jar.cookie!.indexOf("=");
      await context.addCookies([
        {
          name: jar.cookie!.slice(0, cut),
          value: jar.cookie!.slice(cut + 1),
          url: BASE_URL,
          httpOnly: true,
          sameSite: "Lax",
        },
      ]);
      const page = await context.newPage();
      scanned[role] = [];
      for (const key of keys) {
        const hash =
          key === "case"
            ? `/case/${scenario.caseIds[0]}`
            : key.includes(":")
              ? null
              : `/${key}`;
        if (hash === null) {
          (skipped[role] ??= []).push(key);
          continue;
        }
        // Each screen loads once, from a blank page. Loading it and reloading at once cancelled requests in flight, and the wait below then sometimes never ended.
        await page.goto("about:blank");
        await page.goto(`${BASE_URL}/#${hash}`);
        await page.waitForLoadState("networkidle");
        await page.locator("main, h1").first().waitFor();
        assert.equal(
          await page.locator('input[type="password"]').count(),
          0,
          `${role} was sent to the sign-in screen on ${key || "home"}`,
        );
        await page.evaluate(axe.source);
        const result = await page.evaluate(
          `axe.run(document, {runOnly: {type: 'tag', values: ${JSON.stringify(TAGS)}}})`,
        );
        const violations = (
          result as {
            violations: {
              id: string;
              impact: string | null;
              help: string;
              nodes: { target: unknown[] }[];
            }[];
          }
        ).violations;
        scanned[role].push(key || "home");
        for (const v of violations) {
          const f = found.get(v.id) ?? {
            rule: v.id,
            impact: v.impact ?? null,
            screens: [],
            roles: [],
            count: 0,
            help: v.help,
            targets: [],
          };
          const label = key || "home";
          if (!f.screens.includes(label)) f.screens.push(label);
          if (!f.roles.includes(role)) f.roles.push(role);
          f.count += v.nodes.length;
          for (const n of v.nodes.slice(0, 3))
            if (f.targets.length < 6)
              f.targets.push(`${label}: ${String(n.target.join(" "))}`);
          found.set(v.id, f);
        }
      }
      assert.ok(scanned[role].length > 0, `${role} scanned no screens`);
      await context.close();
    }
  } finally {
    await browser.close();
    await e.app.close();
  }

  mkdirSync("generated-artifacts/reports", { recursive: true });
  const findings = [...found.values()].sort((a, b) =>
    a.rule.localeCompare(b.rule),
  );
  writeFileSync(
    REPORT,
    `${JSON.stringify({ tags: TAGS, partial: ROLES !== ALL_ROLES, roles: ROLES, scanned, skipped, findings }, null, 2)}\n`,
  );
  const known = JSON.parse(readFileSync(KNOWN, "utf8")) as {
    rule: string;
    screens: string[];
  }[];
  const unlisted = findings.flatMap((f) =>
    f.screens
      .filter(
        (s) => !known.some((k) => k.rule === f.rule && k.screens.includes(s)),
      )
      .map((s) => `${f.rule} on ${s} (${f.impact}): ${f.help}`),
  );
  assert.deepEqual(
    unlisted,
    [],
    "Fix these, or list them in test/data/accessibility_known.json with the owner’s approval.",
  );
});
