// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks explicit PDF-browser selection without copying application secrets into its environment.
 * @module letters.browser_config.test
 * @remarks
 * Data handled: fabricated paths and environment values only; no browser or database is opened.
 * Access: none - pure configuration checks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { pdfBrowserOptions } from "../server/domain/letters_pdf.js";
import { DomainError } from "../server/domain/errors.js";

test("PDF browser: an explicit absolute path is selected without forwarding its configuration or secrets", () => {
  const options = pdfBrowserOptions({
    PATH: "/usr/bin",
    QCP_PDF_BROWSER_EXECUTABLE: "/opt/agency/chromium",
    QCP_DATA_KEY: "synthetic-not-a-key",
    DATABASE_URL: "synthetic-not-a-database",
    SESSION_SECRET: "synthetic-not-a-secret",
  });
  assert.equal(options.executablePath, "/opt/agency/chromium");
  assert.equal(options.headless, true);
  assert.deepEqual(options.env, { PATH: "/usr/bin" });
});

test("PDF browser: an unset override leaves browser selection to Playwright", () => {
  assert.equal("executablePath" in pdfBrowserOptions({}), false);
});

test("PDF browser: empty and relative overrides fail instead of falling back", () => {
  for (const value of ["", "chromium", "./chromium"])
    assert.throws(
      () => pdfBrowserOptions({ QCP_PDF_BROWSER_EXECUTABLE: value }),
      (e: unknown) => e instanceof DomainError && e.code === "pdf_unavailable",
    );
});
