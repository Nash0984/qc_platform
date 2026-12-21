// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opens the built app and checks the shared parts in portal/components/ui that draw U.S. Web Design System markup: the checkbox (usa-checkbox) keeps its name, role, 24px box, Space key and 4px focus ring; the radio group (usa-radio) moves with the arrow keys inside one named group; the segmented choice on Cases (usa-button-group--segmented) keeps its radiogroup name and pressed state; the Find a page dialog (usa-modal) keeps its dialog role, a 44px Close button and Escape; and no page scrolls sideways on a phone.
 * @module uswds_primitives.browser
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: isolated test records only.
 * Access: normal test sign-in; never bypasses application authentication.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync } from "node:fs";
import { chromium } from "playwright-core";
import { apiEnv, BASE_URL, WEB_ROOT } from "./support.js";
import { attachApplication } from "./browser_transport.js";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { createCaseEligibilityScenario } from "./case_eligibility_scenario.js";

test("the checkbox, radio group, segmented choice and dialog keep their behavior in USWDS markup", async () => {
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
  try {
    const open = async (email: string) => {
      const jar = await e.signin(email, scenario.password);
      const context = await browser.newContext();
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
      return context.newPage();
    };
    const supervisor = await open(scenario.emails.supervisor);
    for (const [width, height] of [
      [1280, 900],
      [390, 844],
    ]) {
      await supervisor.setViewportSize({ width, height });
      await supervisor.goto(`${BASE_URL}/#/letters`);
      const box = supervisor.getByRole("checkbox", { name: /Choose 990001/ });
      await box.waitFor();
      const parts = JSON.parse(
        String(
          await supervisor.evaluate(`JSON.stringify((() => {
        const el = document.querySelector('input[aria-label^="Choose 990001"]');
        const label = el.nextElementSibling;
        const frame = el.parentElement;
        const rect = frame.getBoundingClientRect();
        return {
          frame: frame.className,
          label: label.className,
          state: el.getAttribute('data-state'),
          width: rect.width,
          height: rect.height,
        };
      })())`),
        ),
      ) as {
        frame: string;
        label: string;
        state: string;
        width: number;
        height: number;
      };
      assert.match(parts.frame, /\busa-checkbox\b/);
      assert.match(parts.label, /\busa-checkbox__label\b/);
      assert.equal(parts.state, "unchecked");
      assert.ok(parts.width >= 24 && parts.height >= 24, "the box is 24px");
      await box.focus();
      const ring = String(
        await supervisor.evaluate(`(() => {
        const el = document.querySelector('input[aria-label^="Choose 990001"]');
        const style = getComputedStyle(el.nextElementSibling, '::before');
        return style.outlineStyle + ' ' + style.outlineWidth;
      })()`),
      );
      assert.equal(ring, "solid 4px", "keyboard focus is visible");
      await supervisor.keyboard.press("Space");
      assert.equal(await box.isChecked(), true, "Space checks the box");
      assert.equal(await box.getAttribute("data-state"), "checked");
      await supervisor.keyboard.press("Space");
      assert.equal(await box.isChecked(), false, "Space clears the box");
      assert.ok(
        await supervisor.evaluate(
          "document.documentElement.scrollWidth <= window.innerWidth",
        ),
        `no sideways scroll at ${width}px`,
      );
    }

    const reviewer = await open(scenario.emails.reviewerOne);
    await reviewer.setViewportSize({ width: 1280, height: 900 });
    await reviewer.goto(`${BASE_URL}/#/cases`);
    const choice = reviewer.getByRole("radiogroup", { name: "Show cases as" });
    await choice.waitFor();
    assert.equal(await choice.getByRole("radio").count(), 2);
    assert.match(
      (await choice.getAttribute("class")) ?? "",
      /\busa-button-group--segmented\b/,
    );
    const byStage = choice.getByRole("radio", { name: "By stage" });
    assert.match(
      String(
        await reviewer.evaluate(`(() => {
          const item = [...document.querySelectorAll('[role=radiogroup] [role=radio]')].find(r => r.textContent === 'By stage');
          return item.parentElement.className;
        })()`),
      ),
      /\busa-button-group__item\b/,
    );
    await byStage.click();
    assert.equal(await byStage.getAttribute("aria-checked"), "true");
    assert.equal(
      await choice
        .getByRole("radio", { name: "List" })
        .getAttribute("aria-checked"),
      "false",
    );

    await reviewer.goto(`${BASE_URL}/#/alerts`);
    await reviewer.getByRole("tab", { name: "How I get alerts" }).click();
    const radios = reviewer.getByRole("radio");
    assert.equal(await radios.count(), 2);
    const names = JSON.parse(
      String(
        await reviewer.evaluate(
          'JSON.stringify([...document.querySelectorAll("input[type=radio]")].map(el => el.name))',
        ),
      ),
    ) as string[];
    assert.ok(names[0] && names[0] === names[1], "one name for the group");
    assert.match(
      String(
        await reviewer.evaluate(
          'document.querySelector("input[type=radio]").className',
        ),
      ),
      /\busa-radio__input\b/,
    );
    await radios.first().focus();
    assert.equal(await radios.first().isChecked(), true, "the default is on");
    await reviewer.keyboard.press("ArrowDown");
    assert.equal(await radios.nth(1).isChecked(), true, "the arrow key moves");
    assert.equal(await radios.first().isChecked(), false);

    for (const [width, height] of [
      [1280, 900],
      [390, 844],
    ]) {
      await reviewer.setViewportSize({ width, height });
      await reviewer.goto(`${BASE_URL}/#/cases`);
      await reviewer
        .getByRole("radiogroup", { name: "Show cases as" })
        .waitFor();
      await reviewer.keyboard.press("Control+k");
      const dialog = reviewer.getByRole("dialog");
      await dialog.waitFor();
      assert.match((await dialog.getAttribute("class")) ?? "", /\busa-modal\b/);
      const close = dialog.getByRole("button", { name: "Close" });
      const size = await close.boundingBox();
      assert.ok(
        size && size.width >= 44 && size.height >= 44,
        `Close is a 44px target at ${width}px`,
      );
      await reviewer.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      await reviewer.keyboard.press("Control+k");
      await dialog.waitFor();
      await close.click();
      await dialog.waitFor({ state: "hidden" });
    }
  } finally {
    await browser.close();
  }
});
