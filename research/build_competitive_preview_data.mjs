// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary
/**
 * @file Converts the written assessment into escaped, sectioned report-preview data.
 * @module research/build_competitive_preview_data
 * @remarks
 * Data handled: public-source research and repository assessment notes, not household records or credentials.
 * Access: local report files only; no application sessions or databases.
 */
import { readFileSync, writeFileSync } from "node:fs";

const reportPath = "research/qc-platform-competitive-analysis.md";
const outputPath = "research/competitive_report_preview_data.json";
const markdown = readFileSync(reportPath, "utf8");
const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

function inline(value) {
  const links = [];
  let text = String(value).replace(/\[([^\]]+)\]\((https:\/\/[^)]+)\)/g, (_, label, url) => {
    const index = links.length;
    const display = /^\d+$/.test(label) ? `[${label}]` : escapeHtml(label);
    links.push(
      `<a href="${escapeHtml(url)}" target="_blank" rel="noreferrer">${display}</a>`,
    );
    return `@@LINK${index}@@`;
  });
  text = escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return text.replace(/@@LINK(\d+)@@/g, (_, index) => links[Number(index)]);
}

function renderBlocks(sourceLines) {
  let html = "";
  let paragraph = [];
  let listType = "";
  let inCode = false;
  let codeLines = [];
  let index = 0;

  const flushParagraph = () => {
    if (paragraph.length) html += `<p>${inline(paragraph.join(" "))}</p>`;
    paragraph = [];
  };
  const closeList = () => {
    if (listType) html += `</${listType}>`;
    listType = "";
  };

  while (index < sourceLines.length) {
    const raw = sourceLines[index].trim();
    if (raw.startsWith("```")) {
      flushParagraph();
      closeList();
      if (inCode) {
        html += `<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`;
        codeLines = [];
      }
      inCode = !inCode;
      index += 1;
      continue;
    }
    if (inCode) {
      codeLines.push(sourceLines[index]);
      index += 1;
      continue;
    }
    if (!raw) {
      flushParagraph();
      closeList();
      index += 1;
      continue;
    }
    if (raw === "---") {
      flushParagraph();
      closeList();
      html += "<hr>";
      index += 1;
      continue;
    }
    const heading = raw.match(/^(#{3,6})\s+(.+)$/);
    if (heading) {
      flushParagraph();
      closeList();
      const level = Math.min(heading[1].length, 4);
      html += `<h${level}>${inline(heading[2])}</h${level}>`;
      index += 1;
      continue;
    }
    if (raw.startsWith("|")) {
      flushParagraph();
      closeList();
      const rows = [];
      while (index < sourceLines.length && sourceLines[index].trim().startsWith("|")) {
        const cells = sourceLines[index]
          .trim()
          .split("|")
          .slice(1, -1)
          .map((cell) => cell.trim());
        if (!cells.every((cell) => /^:?-+:?$/.test(cell))) rows.push(cells);
        index += 1;
      }
      if (rows.length) {
        const header = rows[0];
        html += `<div class="table-scroll"><table><thead><tr>${header
          .map((cell) => `<th>${inline(cell)}</th>`)
          .join("")}</tr></thead><tbody>`;
        for (const row of rows.slice(1)) {
          html += `<tr>${row.map((cell) => `<td>${inline(cell)}</td>`).join("")}</tr>`;
        }
        html += "</tbody></table></div>";
      }
      continue;
    }
    const bullet = raw.match(/^[-*]\s+(.+)$/);
    const numbered = raw.match(/^\d+\.\s+(.+)$/);
    if (bullet || numbered) {
      flushParagraph();
      const nextListType = numbered ? "ol" : "ul";
      if (listType !== nextListType) {
        closeList();
        html += `<${nextListType}>`;
        listType = nextListType;
      }
      html += `<li>${inline((bullet || numbered)[1])}</li>`;
      index += 1;
      continue;
    }
    closeList();
    const title = raw.match(/^#\s+(.+)$/);
    if (title) {
      flushParagraph();
      html += `<p class="report-title">${inline(title[1])}</p>`;
      index += 1;
      continue;
    }
    paragraph.push(raw);
    index += 1;
  }

  flushParagraph();
  closeList();
  return html;
}

const sections = [];
let current = null;
for (const line of markdown.split(/\r?\n/)) {
  const heading = line.match(/^##\s+(.+)$/);
  if (heading) {
    current = { title: heading[1], lines: [] };
    sections.push(current);
  } else if (current) {
    current.lines.push(line);
  }
}

const sourcesSection = sections.find(({ title }) => title === "Sources");
const sourceCount = sourcesSection?.lines.filter((line) =>
  /^\d+\.\s+\[[^\]]+\]\(https?:\/\//.test(line),
).length ?? 0;
if (sourceCount === 0) throw new Error("The report has no numbered sources section");

const data = {
  sourceCount,
  sections: sections.map(({ title, lines: sectionLines }) => ({
    title,
    html: renderBlocks(sectionLines),
  })),
};
writeFileSync(outputPath, JSON.stringify(data));
console.log(JSON.stringify({ outputPath, sections: data.sections.length, sourceCount }));
