// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Reconciles and extracts ordered scan pages without altering received bytes.
 * @module domain/mailroom/scans
 * @remarks Data handled: previously virus-checked PDF bytes. Returned files are downloaded, not embedded.
 * Access: only through the mailroom service.
 */
import { PDFDocument, PDFName } from "pdf-lib";
import { DomainError } from "../errors.js";
import { documentHash } from "../documents/service.js";
import type { Grouping } from "./manifest.js";

export async function readPdf(bytes: Buffer) {
  try {
    const pdf = await PDFDocument.load(bytes, {
      updateMetadata: false,
      throwOnInvalidObject: true,
    });
    const n = pdf.getPageCount();
    if (n > 0 && n <= 500) return pdf;
  } catch {
    // Corrupt, unsupported or encrypted scans must be replaced at source.
  }
  throw new DomainError(
    "mailroom_pdf",
    "The scan is not a readable PDF with 1 to 500 pages. Send a new copy.",
    422,
  );
}

export interface ScanBytes {
  content: Uint8Array;
  content_hash: string;
}

export function checkedBytes(source: ScanBytes) {
  const bytes = Buffer.from(source.content);
  if (documentHash(bytes) !== source.content_hash)
    throw new DomainError(
      "integrity_failure",
      "The scan no longer matches its original fingerprint.",
      500,
    );
  return bytes;
}

export async function selectPages(
  group: Grouping,
  source: (key: string) => Promise<ScanBytes>,
) {
  const pdf = await PDFDocument.create();
  const inputs = new Map<string, PDFDocument>();
  for (const { file, page } of group.pages) {
    let original = inputs.get(file);
    if (!original) {
      original = await readPdf(checkedBytes(await source(file)));
      inputs.set(file, original);
    }
    const [copy] = await pdf.copyPages(original, [page - 1]);
    // Scans are shared as pages, not as interactive forms or embedded files.
    for (const entry of ["Annots", "AA", "AF", "Metadata"])
      copy.node.delete(PDFName.of(entry));
    pdf.addPage(copy);
  }
  return Buffer.from(await pdf.save());
}
