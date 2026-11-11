// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Builds the written competitive assessment as a PDF.
 * @module research/render_competitive_report
 * @remarks
 * Data handled: public-source research and repository assessment notes, not household records or credentials.
 * Access: local report files only; no application sessions or databases.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { jsPDF } from "jspdf";

const reportPath = "research/qc-platform-competitive-analysis.md";
const outputDir = "generated-artifacts/reports";
const markdown = readFileSync(reportPath, "utf8");
mkdirSync(outputDir, { recursive: true });

const pdf = new jsPDF({ format: "letter", unit: "pt", compress: true });
const pageWidth = pdf.internal.pageSize.getWidth();
const pageHeight = pdf.internal.pageSize.getHeight();
const margin = 48;
const contentWidth = pageWidth - margin * 2;
let y = margin;
let inCode = false;
let inSources = false;
let tableHeadings = [];

const colors = {
  ink: [24, 38, 58],
  muted: [84, 102, 123],
  teal: [0, 105, 107],
  line: [218, 226, 232],
  wash: [240, 247, 247],
};

function inlineText(value) {
  return value
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, inSources ? "$1 — $2" : "[$1]")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/\\\|/g, "|")
    .trim();
}

function newPage() {
  pdf.addPage();
  y = margin;
}

function ensureRoom(height) {
  if (y + height > pageHeight - margin - 24) newPage();
}

function addWrapped(text, { size = 10, color = colors.ink, indent = 0, leading = 1.38, style = "normal", font = "helvetica" } = {}) {
  pdf.setFont(font, style);
  pdf.setFontSize(size);
  pdf.setTextColor(...color);
  const lines = pdf.splitTextToSize(text, contentWidth - indent);
  const lineHeight = size * leading;
  for (const line of lines) {
    ensureRoom(lineHeight);
    pdf.text(line, margin + indent, y);
    y += lineHeight;
  }
  y += size * 0.35;
}

function addHeading(text, level) {
  const size = level === 1 ? 25 : level === 2 ? 17 : 12;
  const gap = level === 1 ? 15 : level === 2 ? 12 : 7;
  ensureRoom(size * 1.8);
  y += gap;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(size);
  pdf.setTextColor(...(level <= 2 ? colors.ink : colors.teal));
  const lines = pdf.splitTextToSize(text, contentWidth);
  for (const line of lines) {
    ensureRoom(size * 1.35);
    pdf.text(line, margin, y);
    y += size * 1.25;
  }
  y += 3;
  if (level === 1) {
    pdf.setDrawColor(...colors.teal);
    pdf.setLineWidth(2);
    pdf.line(margin, y, margin + 56, y);
    y += 12;
  }
}

function addTableRow(cells, headings) {
  if (cells.length === 1 && /^[-:\s]+$/.test(cells[0])) return;
  const label = inlineText(cells[0] ?? "");
  const details = cells.slice(1).map((cell, index) => {
    const heading = headings[index + 1] ? `${inlineText(headings[index + 1])}: ` : "";
    return `${heading}${inlineText(cell)}`;
  });
  const all = [label, ...details].filter(Boolean);
  const rowText = all.join("\n");
  const lines = rowText.split("\n");
  const fontSize = 8.5;
  const lineHeight = 12;
  const wrapped = lines.flatMap((line) => pdf.splitTextToSize(line, contentWidth - 20));
  const boxHeight = wrapped.length * lineHeight + 17;
  ensureRoom(boxHeight);
  pdf.setFillColor(...colors.wash);
  pdf.roundedRect(margin, y - 8, contentWidth, boxHeight, 6, 6, "F");
  let rowY = y + 3;
  lines.forEach((line, index) => {
    pdf.setFont("helvetica", index === 0 ? "bold" : "normal");
    pdf.setFontSize(fontSize);
    pdf.setTextColor(...(index === 0 ? colors.ink : colors.muted));
    const textLines = pdf.splitTextToSize(line, contentWidth - 20);
    for (const textLine of textLines) {
      pdf.text(textLine, margin + 10, rowY);
      rowY += lineHeight;
    }
  });
  y += boxHeight + 7;
}

function addBullet(text, numbered = false) {
  const cleaned = inlineText(text);
  const mark = numbered ? "•" : "•";
  addWrapped(`${mark}  ${cleaned}`, { size: 9.6, indent: 10, leading: 1.35 });
}

const lines = markdown.split(/\r?\n/);
for (let index = 0; index < lines.length; index += 1) {
  const raw = lines[index].trim();
  if (!raw) {
    y += 2;
    continue;
  }
  if (raw.startsWith("```")) {
    inCode = !inCode;
    y += 3;
    continue;
  }
  if (inCode) {
    addWrapped(raw, { size: 8, color: colors.muted, indent: 8, leading: 1.2, font: "courier" });
    continue;
  }
  if (raw === "---") {
    ensureRoom(12);
    pdf.setDrawColor(...colors.line);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 13;
    continue;
  }
  if (raw.startsWith("|")) {
    const cells = raw.split("|").slice(1, -1).map((cell) => cell.trim());
    const next = lines[index + 1]?.trim();
    let headings = tableHeadings;
    const nextCells = next?.startsWith("|") ? next.split("|").slice(1, -1).map((cell) => cell.trim()) : [];
    const isDivider = nextCells.length > 0 && nextCells.every((cell) => /^:?-+:?$/.test(cell));
    if (isDivider) {
      headings = cells;
      tableHeadings = cells;
      index += 1;
      continue;
    }
    addTableRow(cells, headings);
    continue;
  }
  tableHeadings = [];
  const heading = raw.match(/^(#{1,3})\s+(.+)$/);
  if (heading) {
    addHeading(inlineText(heading[2]), heading[1].length);
    if (heading[1].length === 2 && heading[2] === "Sources") inSources = true;
    continue;
  }
  if (/^[-*]\s+/.test(raw)) {
    addBullet(raw.replace(/^[-*]\s+/, ""));
    continue;
  }
  if (/^\d+\.\s+/.test(raw)) {
    addBullet(raw.replace(/^\d+\.\s+/, ""), true);
    continue;
  }
  if (raw.startsWith("**") && raw.endsWith("**")) {
    addWrapped(inlineText(raw), { size: 10, color: colors.teal, style: "bold" });
    continue;
  }
  addWrapped(inlineText(raw), { size: 9.6 });
}

const totalPages = pdf.getNumberOfPages();
for (let page = 1; page <= totalPages; page += 1) {
  pdf.setPage(page);
  pdf.setDrawColor(...colors.line);
  pdf.line(margin, pageHeight - 31, pageWidth - margin, pageHeight - 31);
  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(7.5);
  pdf.setTextColor(...colors.muted);
  pdf.text("QC Platform  •  Competitive review  •  November 11, 2026", margin, pageHeight - 18);
  pdf.text(`${page} / ${totalPages}`, pageWidth - margin, pageHeight - 18, { align: "right" });
}

pdf.setProperties({
  title: "QC Platform Public-Benefit and Tax Accuracy Competitive Assessment",
  subject: "Public-evidence competitive assessment, product strategy, and roadmap",
  author: "QC Platform research",
  creator: "jsPDF",
});

const outputPath = `${outputDir}/qc-platform-competitive-analysis.pdf`;
writeFileSync(outputPath, Buffer.from(pdf.output("arraybuffer")));
console.log(JSON.stringify({ outputPath, pages: totalPages, bytes: readFileSync(outputPath).byteLength }));
