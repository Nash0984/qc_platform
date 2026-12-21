// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Opens the built style sheets in a browser to check the USWDS bridge where a style sheet test cannot see: under forced colors a checked radio dot, a disabled label, a disabled field, a button border, a link, an alert and a focus ring keep the system colors USWDS gives them; in print a checked radio prints filled with the action color; and an invalid field edge shows the error color in each installed theme.
 * @module uswds_bridge.browser
 * @see docs/DESIGN_TOKENS.md
 * @remarks
 * Data handled: none - a fixed sample page with no person's data and no sign-in.
 * Access: none - test; reads the built style sheets from QCP_BROWSER_BUILD_DIR (default public) and makes no network call.
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "playwright-core";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { DESIGN_SYSTEMS } from "../shared/design_systems.js";

const BUILD = process.env.QCP_BROWSER_BUILD_DIR ?? "public";
const ORIGIN = "http://bridge.test";
/** The built style sheets in the order the app loads them: the shared file first, so its layer order stands. */
const sheets = readdirSync(join(BUILD, "assets"))
  .filter((name) => name.endsWith(".css"))
  .map((name) => ({
    name,
    rank: ["index", ...DESIGN_SYSTEMS.map((d) => d.id)],
  }))
  .map(({ name, rank }) => ({
    name,
    at: rank.findIndex((r) => name.startsWith(`${r}-`)),
  }))
  .filter(({ at }) => at >= 0)
  .sort((a, b) => a.at - b.at);

const SAMPLE = `<!doctype html><html data-design-system="qc-standard"><head><meta charset="utf-8">
${sheets.map(({ name }) => `<link rel="stylesheet" href="/assets/${name}">`).join("")}</head><body><main>
<button class="usa-button" id="primary">Save</button>
<button class="usa-button usa-button--outline" id="outline">Back</button>
<button class="usa-button" id="off" disabled>Off</button>
<a class="usa-link" id="link" href="#x">Link</a>
<div class="usa-alert usa-alert--error" id="alert"><div class="usa-alert__body"><p class="usa-alert__text">Error</p></div></div>
<label class="usa-label" for="bad">Invalid</label><input class="usa-input usa-input--error" id="bad">
<input class="usa-input" id="inputoff" disabled>
<div class="usa-radio"><input class="usa-radio__input" type="radio" id="r1" name="r" checked><label class="usa-radio__label" for="r1" id="l1">One</label></div>
<div class="usa-radio"><input class="usa-radio__input" type="radio" id="r2" name="q" checked disabled><label class="usa-radio__label" for="r2" id="l2">Two</label></div>
</main></body></html>`;

async function open() {
  const browser = await chromium.launch(pdfBrowserOptions());
  const page = await (await browser.newContext()).newPage();
  await page.route(`${ORIGIN}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({ contentType: "text/html", body: SAMPLE });
    return route.fulfill({
      contentType: "text/css",
      body: readFileSync(join(BUILD, path)),
    });
  });
  await page.goto(`${ORIGIN}/`);
  return { browser, page };
}

/** The computed value of a CSS property on an element or its ::before, read in the page (the test build has no DOM types). */
const read = (page: Page, selector: string, property: string, pseudo = "") =>
  page.evaluate<string>(
    `(() => getComputedStyle(document.querySelector(${JSON.stringify(selector)}), ${JSON.stringify(pseudo || null)}).getPropertyValue(${JSON.stringify(property)}))()`,
  );
/** What a color expression computes to, such as GrayText or var(--color-error). */
const colorOf = (page: Page, expression: string) =>
  page.evaluate<string>(
    `(() => { const probe = document.createElement('i'); document.body.append(probe); probe.style.color = ${JSON.stringify(expression)}; return getComputedStyle(probe).color; })()`,
  );

test("under forced colors the radio dot, disabled parts, button border, link, alert and focus ring keep the USWDS system colors", async () => {
  const { browser, page } = await open();
  try {
    await page.emulateMedia({ forcedColors: "active" });
    const dot = await read(page, "#l1", "background-color", "::before");
    assert.equal(dot, await colorOf(page, "ButtonText"), "checked radio dot");
    assert.notEqual(
      dot,
      await colorOf(page, "Canvas"),
      "dot is not the page color",
    );
    assert.equal(
      await read(page, "#l2", "background-color", "::before"),
      await colorOf(page, "GrayText"),
      "disabled checked radio dot",
    );
    assert.equal(
      await read(page, "#l2", "color"),
      await colorOf(page, "GrayText"),
      "disabled radio label",
    );
    assert.equal(
      await read(page, "#inputoff", "color"),
      await colorOf(page, "GrayText"),
      "disabled field text",
    );
    assert.equal(await read(page, "#inputoff", "border-top-width"), "2px");
    assert.equal(await read(page, "#primary", "border-top-width"), "2px");
    assert.equal(
      await read(page, "#link", "color"),
      await colorOf(page, "LinkText"),
      "link",
    );
    assert.equal(
      await read(page, "#alert", "background-color"),
      await colorOf(page, "Canvas"),
      "alert background",
    );
    await page.focus("#primary");
    assert.notEqual(await read(page, "#primary", "outline-style"), "none");
    assert.equal(await read(page, "#primary", "outline-width"), "4px");
  } finally {
    await browser.close();
  }
});

test("in print a checked radio is a filled dot in the action color", async () => {
  const { browser, page } = await open();
  try {
    await page.emulateMedia({ media: "print" });
    const shadow = await read(page, "#l1", "box-shadow", "::before");
    assert.match(shadow, /16px inset/, shadow);
    assert.ok(
      shadow.includes(await colorOf(page, "var(--color-action)")),
      `the dot uses the action color: ${shadow}`,
    );
  } finally {
    await browser.close();
  }
});

for (const { id } of DESIGN_SYSTEMS)
  test(`the invalid field edge is the error color in ${id}`, async () => {
    const { browser, page } = await open();
    try {
      await page.evaluate(
        `document.documentElement.dataset.designSystem = ${JSON.stringify(id)}`,
      );
      const error = await colorOf(page, "var(--color-error)");
      for (const side of ["top", "left", "right", "bottom"])
        assert.equal(await read(page, "#bad", `border-${side}-color`), error);
      assert.equal(await read(page, "#bad", "border-top-width"), "4px");
    } finally {
      await browser.close();
    }
  });
