// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Labeled benefits mail samples with distinct, measurable PDF pages.
 * @module mailroom_fixture
 * @remarks Data handled: fabricated scans and receiving logs only.
 * Access: test harness only.
 */
import { PDFDocument, StandardFonts } from "pdf-lib";
import { Transformer } from "@napi-rs/image";
import type { MailroomService } from "../server/domain/mailroom/service.js";

export type MailAcknowledgment = Awaited<ReturnType<MailroomService["status"]>>;
export type MailHandoff = Awaited<ReturnType<MailroomService["attach"]>>;

export async function mailPdf(...widths: number[]) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const width of widths) {
    const p = pdf.addPage([width, 792]);
    p.drawText(`Training file: source page ${width}`, { x: 50, y: 700, font });
  }
  return Buffer.from(await pdf.save());
}

export async function imageOnlyMailPdf(
  title: "SNAP APPLICATION" | "CASE UPDATE" | "blank",
) {
  const pdf = await PDFDocument.create();
  const text =
    title === "blank"
      ? ""
      : `<text x="50" y="145" font-size="56" font-family="sans-serif" font-weight="bold">${title}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="150" height="193.75" viewBox="0 0 1200 1550"><rect width="1200" height="1550" fill="white"/>${text}</svg>`;
  const image = await new Transformer(Buffer.from(svg))
    .resize(1200, 1550)
    .png();
  const page = pdf.addPage([612, 792]);
  const raster = await pdf.embedPng(image);
  page.drawImage(raster, { x: 0, y: 0, width: 612, height: 792 });
  return Buffer.from(await pdf.save());
}
export async function mixedMailPdfWithSnapHeading() {
  const delivery = await PDFDocument.create();
  const first = await PDFDocument.load(
    await imageOnlyMailPdf("SNAP APPLICATION"),
  );
  const rest = await PDFDocument.load(await mailPdf(602, 603, 604, 605, 606));
  for (const scan of [first, rest])
    for (const page of await delivery.copyPages(scan, scan.getPageIndices()))
      delivery.addPage(page);
  return Buffer.from(await delivery.save());
}
export const RECEIVED = "2026-10-07T13:00:00.000Z";
export const SCANNED = "2026-10-12T17:00:00.000Z";
export const RESCAN = "2026-10-13T17:00:00.000Z";
export const RECEIPT = {
  kind: "agency",
  receivedAt: RECEIVED,
  postmark: "2026-10-06",
  evidence: "Agency receiving log entry R-35",
};
const pages = (name: string, n: number[]) =>
  n.map((page) => ({ file: name, page }));

export function mailManifest(wrongCaseReference: string) {
  return {
    deliveryId: "training-mixed-delivery",
    source: "Authorized test scan center",
    receivingSite: "Designated SNAP office",
    files: [
      { name: "mixed.pdf", scannedAt: SCANNED },
      { name: "missing.pdf", scannedAt: SCANNED },
    ],
    documents: [
      {
        key: "snap",
        title: "Unmatched unreadable SNAP application",
        receipt: {
          ...RECEIPT,
          envelopePolicy:
            "Training receiving policy requires the postmarked envelope",
        },
        expectedPages: 2,
        pages: pages("mixed.pdf", [1, 2]),
        envelopePages: pages("mixed.pdf", [3]),
        program: "SNAP",
        kind: "application",
        urgencySignal: "unreadable",
      },
      {
        key: "wages",
        title: "Mismatched payroll evidence",
        receipt: RECEIPT,
        expectedPages: 2,
        pages: pages("mixed.pdf", [4]),
        envelopePages: [],
        program: "other",
        kind: "other",
        urgencySignal: "none",
        caseReference: wrongCaseReference,
      },
      {
        key: "unreadable",
        title: "Unreadable non-SNAP type",
        receipt: RECEIPT,
        expectedPages: 1,
        pages: pages("missing.pdf", [1]),
        envelopePages: [],
        program: "other",
        kind: "unknown",
        urgencySignal: "unreadable",
      },
      {
        key: "late",
        title: "Later SNAP entitlement found",
        receipt: RECEIPT,
        expectedPages: 1,
        pages: pages("mixed.pdf", [6]),
        envelopePages: [],
        program: "SNAP",
        kind: "application",
        urgencySignal: "none",
      },
    ],
  };
}

export const filing = {
  date: "2026-10-07",
  mode: "designated_receipt",
  controllingEventAt: RECEIVED,
  minimumFilingRequirementsVerified: true,
  basis: "Designated intake: receiving log and signed form checked",
};
