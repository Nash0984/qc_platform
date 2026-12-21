// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Draws a case file as a printable PDF: the case summary and result, findings, contacts, supervisory review decisions, narratives and the document list, with page numbers and a stamp saying whether the case is complete.
 * @module domain/case_file_pdf
 * @see DB-10
 * @remarks
 * Data handled: whatever the caller puts in the model, which for a case file includes the household head's name and address and the case's findings, contacts and document titles. The function writes nothing to disk and sends nothing anywhere; it returns the bytes.
 * Access: none - pure rendering; the caller decides who may print.
 */
import PDFDocument from "pdfkit";

export interface CaseFileModel {
  state: string;
  agency: string;
  generatedAt: string;
  complete: boolean;
  stamp: string;
  summary: {
    reviewNo: string;
    caseNumber: string;
    type: string;
    sampleMonth: string;
    office: string;
    stageName: string;
    reviewer: string | null;
    head: string;
    hh: number;
    address?: string;
    item8: number | null;
    errorAmount: number | null;
  };
  findings: {
    element: string;
    nature: string;
    cause: string;
    finding: string;
    amount: number;
    discovery: string;
    occurrence: string;
    note?: string;
  }[];
  contacts: { at: string; kind: string; by: string; outcome: string }[];
  clearances: { at: string; decision: string; comment: string | null }[];
  narratives: { title: string; text: string }[];
  documents: {
    title: string;
    type: string;
    state: string;
    period: string;
    hash: string;
  }[];
}

const usd = (n: number) =>
  "$" +
  n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

/** The case file as PDF bytes. */
export function renderCaseFile(m: CaseFileModel): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: "LETTER",
      margin: 54,
      bufferPages: true,
      info: {
        Title: `Case file ${m.summary.reviewNo}`,
        Author: m.agency,
        Subject: "SNAP quality control case file",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on("error", reject);
    const H = (t: string) => {
      doc
        .moveDown(0.8)
        .font("Helvetica-Bold")
        .fontSize(13)
        .text(t)
        .moveDown(0.2);
      doc.font("Helvetica").fontSize(10);
    };
    const row = (k: string, v: string) => {
      doc
        .font("Helvetica-Bold")
        .text(k + ": ", { continued: true })
        .font("Helvetica")
        .text(v || "None");
    };
    const need = (h: number) => {
      if (doc.y + h > doc.page.height - 72) doc.addPage();
    };

    doc
      .font("Helvetica-Bold")
      .fontSize(16)
      .text(`${m.state} SNAP quality control case file`)
      .fontSize(10)
      .font("Helvetica")
      .text(m.agency);
    doc.moveDown(0.3).font("Helvetica-Bold").text(m.stamp);
    H("Case");
    const s = m.summary;
    row("Review number", s.reviewNo);
    row("Case number", s.caseNumber);
    row("Type", s.type);
    row("Sample month", s.sampleMonth);
    row("Office", s.office);
    row("Stage", s.stageName);
    row("Reviewer", s.reviewer ?? "Not assigned");
    row("Household head", s.head);
    row("Household size", String(s.hh));
    if (s.address) row("Address", s.address);
    H("Result");
    row(
      "FNS-380-1 Item 8 code",
      s.item8 === null ? "Not set" : String(s.item8),
    );
    row(
      "Error amount",
      s.errorAmount === null ? "Not set" : usd(s.errorAmount),
    );

    H("Findings");
    if (!m.findings.length) doc.text("No findings recorded.");
    m.findings.forEach((f, i) => {
      need(60);
      doc
        .font("Helvetica-Bold")
        .text(`${i + 1}. ${f.element}`)
        .font("Helvetica");
      doc
        .text(
          `Nature: ${f.nature}. Cause: ${f.cause}. Finding: ${f.finding}. Amount: ${usd(f.amount)}.`,
        )
        .text(`How found: ${f.discovery}. Occurrence: ${f.occurrence}.`);
      if (f.note) doc.text(`Note: ${f.note}`);
      doc.moveDown(0.3);
    });

    H("Contacts");
    if (!m.contacts.length) doc.text("No contacts recorded.");
    for (const c of m.contacts) {
      need(30);
      doc
        .text(`${c.at.slice(0, 10)} · ${c.kind} · ${c.by}`)
        .text(c.outcome, { indent: 12 })
        .moveDown(0.2);
    }

    H("Supervisory review");
    if (!m.clearances.length) doc.text("No review decisions recorded.");
    for (const c of m.clearances) {
      need(30);
      doc.text(
        `${c.at.slice(0, 10)} · ${c.decision}${c.comment ? ` · ${c.comment}` : ""}`,
      );
    }

    for (const n of m.narratives) {
      need(60);
      H(n.title);
      doc.text(n.text.trim() || "Not written.");
    }

    H("Documents");
    if (!m.documents.length) doc.text("No documents stored.");
    for (const d of m.documents) {
      need(30);
      doc
        .font("Helvetica-Bold")
        .text(d.title)
        .font("Helvetica")
        .text(
          `${d.type} · ${d.state}${d.period ? ` · ${d.period}` : ""} · ${d.hash.slice(0, 19)}…`,
        )
        .moveDown(0.2);
    }

    const n = doc.bufferedPageRange().count;
    for (let i = 0; i < n; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor("#444")
        .text(
          `${m.summary.reviewNo} · printed ${m.generatedAt.slice(0, 10)} · page ${i + 1} of ${n}`,
          54,
          doc.page.height - 40,
          { align: "center", width: doc.page.width - 108, lineBreak: false },
        );
    }
    doc.end();
  });
}
