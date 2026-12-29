// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Verifies batch PDF merging keeps pages in input order.
 * @module letters_pdf_merge.test
 * @remarks
 * Data handled: in-memory page dimensions only; no browser or database is opened.
 * Access: none - pure PDF merge checks.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PDFDocument } from "pdf-lib";
import { mergePdfs } from "../server/domain/letters_pdf.js";

test("batch PDF merge preserves the input page order", async () => {
  const sizes = [
    { width: 612, height: 792 },
    { width: 500, height: 700 },
    { width: 400, height: 600 },
  ];
  const parts = await Promise.all(
    sizes.map(async ({ width, height }) => {
      const document = await PDFDocument.create();
      document.addPage([width, height]);
      return document.save();
    }),
  );

  const merged = await PDFDocument.load(await mergePdfs(parts));

  assert.deepEqual(
    merged.getPages().map((page) => page.getSize()),
    sizes,
  );
});
