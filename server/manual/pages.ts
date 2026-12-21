// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Splits any policy document into manual pages by a split profile (a setting kept in the database, never a document type in code), cuts pages into retrieval passages, links rules to the pages their citations name, and compares two editions page by page.
 * @module manual/pages
 * @remarks
 * A heading pattern comes from a person, so it runs on re2js (a JavaScript port of Google's RE2), whose match time grows only with the length of the line. A pattern written to backtrack cannot stall the server, and RE2 refuses look-arounds and back-references.
 * Data handled: public policy text and rule records only; no personal data.
 * Access: none - pure computation; the caller decides who may read or change profiles.
 */
import { createHash } from "node:crypto";
import { RE2JS } from "re2js";
import type { RuleRecord } from "../rules/types.js";

/** How one kind of document is cut into pages. A State or a person with permission edits these; nothing here names a manual. */
/** The whole numbers of a heading number such as "273.10" (273, 10), read left to right. */
function leadParts(found: string): number[] {
  const m = /^\s*(\d+(?:\.\d+)*)/.exec(found);
  return m ? m[1].split(".").map(Number) : [];
}
/** True when the number `a` comes strictly before `b`, comparing part by part. An empty `b` (nothing seen yet) is never after `a`. */
function before(a: number[], b: number[]): boolean {
  for (let k = 0; k < Math.min(a.length, b.length); k++)
    if (a[k] !== b[k]) return a[k] < b[k];
  return false;
}

export type SplitProfile =
  | {
      mode: "heading";
      /** Regular expression for one heading line with named groups `section` and `title`. */ pattern: string;
      /** Skip everything up to the last line that ends in dot leaders (a printed table of contents; only its first run of such lines). */ skipContents?: boolean;
      /** Only accept headings whose number keeps rising, which drops numbered list lines. */ ordered?: boolean;
      /** Largest jump in the leading number from one heading to the next (ordered only). */ maxJump?: number;
    }
  | {
      mode: "xml";
      /** Element that holds one page, such as DIV8. */ element: string;
      /** Attribute that carries the section number. */ sectionAttr: string;
      /** Element that carries the title, such as HEAD. */ titleElement?: string;
    }
  | { mode: "size"; maxChars: number }
  | { mode: "whole" };

export interface ManualPage {
  id: string;
  docId: string;
  section: string;
  title: string;
  text: string;
  hash: string;
}
export interface Passage {
  id: string;
  pageId: string;
  ordinal: number;
  text: string;
}

const sha = (s: string) =>
  "sha256:" + createHash("sha256").update(s).digest("hex");
const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCodePoint(Number.parseInt(h, 16)),
    )
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&nbsp;/g, " ");
const page = (
  docId: string,
  section: string,
  title: string,
  text: string,
): ManualPage => {
  const body = text
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
  return {
    id: `${docId}#${section}`,
    docId,
    section: section.trim(),
    title: title.replace(/\s+/g, " ").trim(),
    text: body,
    hash: sha(body),
  };
};

/** An XML element or attribute name of up to 41 letters, digits, _, : or -, starting with a letter. */
const xmlName = (v: unknown): boolean =>
  typeof v === "string" && /^[A-Za-z][\w:-]{0,40}$/.test(v);

/** Problems with a profile, in plain words. Empty means it can be used. */
export function profileProblems(p: unknown): string[] {
  const o = p as {
    mode?: unknown;
    pattern?: unknown;
    element?: unknown;
    titleElement?: unknown;
    sectionAttr?: unknown;
    maxChars?: unknown;
  } | null;
  if (!o || typeof o !== "object") return ["The profile is empty"];
  if (o.mode === "heading") {
    if (typeof o.pattern !== "string" || o.pattern.length > 300)
      return ["Give a heading pattern of up to 300 characters"];
    let named: Record<string, number>;
    try {
      named = RE2JS.compile(o.pattern).namedGroups();
    } catch {
      return [
        "Fix the heading pattern. Use a plain regular expression with no look-ahead, look-behind or back-reference",
      ];
    }
    return Object.hasOwn(named, "section")
      ? []
      : ["The pattern needs a (?<section>...) part"];
  }
  if (o.mode === "xml")
    return xmlName(o.element) &&
      xmlName(o.sectionAttr) &&
      (o.titleElement === undefined || xmlName(o.titleElement))
      ? []
      : [
          "Name the page element and the section attribute, and the title element if you use one",
        ];
  if (o.mode === "size")
    return typeof o.maxChars === "number" &&
      Number.isInteger(o.maxChars) &&
      o.maxChars >= 500 &&
      o.maxChars <= 20000
      ? []
      : ["Use a page size between 500 and 20000 characters"];
  return o.mode === "whole"
    ? []
    : ["Choose a split mode: heading, xml, size or whole"];
}

/** Cut a document's text into pages as the profile says. The same code serves every kind of document. */
export function splitDocument(
  docId: string,
  raw: string,
  profile: SplitProfile,
  title = docId,
): ManualPage[] {
  const bad = profileProblems(profile);
  if (bad.length) throw new Error(bad[0]);
  if (profile.mode === "whole") return [page(docId, "1", title, raw)];
  if (profile.mode === "size") {
    const out: ManualPage[] = [];
    const paras = raw.split(/\n\s*\n/);
    let cur = "";
    const flush = () => {
      if (cur.trim())
        out.push(
          page(
            docId,
            String(out.length + 1),
            `${title}, part ${out.length + 1}`,
            cur,
          ),
        );
      cur = "";
    };
    for (const p of paras) {
      if (cur && cur.length + p.length > profile.maxChars) flush();
      cur += (cur ? "\n\n" : "") + p;
    }
    flush();
    return out;
  }
  if (profile.mode === "xml") {
    const el = RE2JS.quote(profile.element),
      out: ManualPage[] = [];
    const attr = RE2JS.compile(
      `\\b${RE2JS.quote(profile.sectionAttr)}="([^"]*)"`,
    );
    const titleEl = profile.titleElement && RE2JS.quote(profile.titleElement);
    const titleRe =
      titleEl && RE2JS.compile(`<${titleEl}\\b[^>]*>([\\s\\S]*?)</${titleEl}>`);
    const firstGroup = (re: RE2JS, text: string) => {
      const found = re.matcher(text);
      return found.find() ? (found.group(1) ?? undefined) : undefined;
    };
    const m = RE2JS.compile(`<${el}\\b([^>]*)>([\\s\\S]*?)</${el}>`).matcher(
      raw,
    );
    while (m.find()) {
      const attrs = m.group(1) ?? "",
        body = m.group(2) ?? "";
      const sec = firstGroup(attr, attrs);
      if (!sec) continue;
      const th = titleRe ? firstGroup(titleRe, body) : undefined;
      const t = decode((th ?? sec).replace(/<[^<>]+>/g, " "))
        .replace(/\s+/g, " ")
        .replace(/^§\s*[\d.]+\s*/, "");
      out.push(
        page(
          docId,
          decode(sec),
          t,
          decode(
            body
              .replace(/<\/(?:P|p|HEAD|head|li)>/g, "\n")
              .replace(/<[^<>]+>/g, " "),
          ),
        ),
      );
    }
    return out;
  }
  // RE2's \s is [\t\n\f\r ] and its . matches \r, where JavaScript's \s also takes no-break and other Unicode spaces.
  // Lines are split on CRLF too and Unicode spaces become plain spaces, so a heading reads the same under both engines.
  const lines = raw
    .split(/\r?\n/)
    .map((l) =>
      l.replace(
        /[\u00a0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000\ufeff\v\f]/g,
        " ",
      ),
    );
  const re = RE2JS.compile(profile.pattern);
  const hasTitle = Object.hasOwn(re.namedGroups(), "title");
  let start = 0;
  if (profile.skipContents) {
    let seen = false;
    for (let i = 0; i < lines.length; i++) {
      if (/\.{4,}[ \t]*(?:[\w-]+[ \t]*)?$/.test(lines[i])) {
        start = i + 1;
        seen = true;
      } else if (seen && i - start > 60) break;
    }
  }
  const heads: { section: string; title: string; from: number }[] = [];
  let last = -1;
  let lastParts: number[] = [];
  for (let i = start; i < lines.length; i++) {
    const m = re.matcher(lines[i]);
    if (!m.find()) continue;
    const found = m.group("section");
    if (!found) continue;
    const title = hasTitle ? m.group("title") : null;
    const lead = Number.parseFloat(found);
    const parts = leadParts(found);
    const section = found.trim();
    if (heads.some((h) => h.section === section)) continue;
    if (profile.ordered && Number.isFinite(lead)) {
      // Compare the dotted parts as whole numbers: 273.10 comes after 273.9, which parseFloat reads the other way round.
      if (
        before(parts, lastParts) ||
        (last >= 0 && lead > last + (profile.maxJump ?? 100000))
      )
        continue;
      last = lead;
      lastParts = parts;
    }
    heads.push({ section, title: title ?? section, from: i });
  }
  return heads.map((h, k) =>
    page(
      docId,
      h.section,
      h.title,
      lines
        .slice(
          h.from + 1,
          k + 1 < heads.length ? heads[k + 1].from : lines.length,
        )
        .join("\n"),
    ),
  );
}

/** Passages for retrieval: a page is cut on paragraph lines into pieces of about `size` characters, with the last paragraph repeated at the start of the next so a sentence is not lost at a cut. */
export function passagesOf(p: ManualPage, size = 900): Passage[] {
  const paras = p.text.split("\n").filter((x) => x.trim());
  const out: Passage[] = [];
  let cur: string[] = [];
  const flush = () => {
    if (cur.length)
      out.push({
        id: `${p.id}~${out.length + 1}`,
        pageId: p.id,
        ordinal: out.length + 1,
        text: cur.join("\n"),
      });
  };
  for (const para of paras) {
    if (cur.length && cur.join("\n").length + para.length > size) {
      flush();
      cur = [cur[cur.length - 1]];
    }
    cur.push(para);
  }
  flush();
  if (!out.length)
    out.push({ id: `${p.id}~1`, pageId: p.id, ordinal: 1, text: p.title });
  return out;
}

/**
 * The section numbers a rule citation names, found by looking for the pages' own section numbers in the citation text.
 * A section must not follow a digit or a digit and a dot (so 621 is not found in 1621 or 1.621), but may follow a letter and a dot, as in Handbook 310's "s.621.3".
 */
export function citedPages(
  citation: string,
  pages: ManualPage[],
): ManualPage[] {
  return pages.filter((p) => namesSection(citation, p.section));
}

const isDigit = (c: string | undefined) =>
  c !== undefined && c >= "0" && c <= "9";

/** True when `section` appears in `citation` with no digit, or digit and dot, just before it and no digit, or dot and digit, just after it. A plain text search, so a section number is never read as an expression. */
function namesSection(citation: string, section: string): boolean {
  // An empty section is found at every position and never fails the digit checks, so it names nothing.
  if (section === "") return false;
  for (
    let at = citation.indexOf(section);
    at !== -1;
    at = citation.indexOf(section, at + 1)
  ) {
    const end = at + section.length;
    const before =
      isDigit(citation[at - 1]) ||
      (citation[at - 1] === "." && isDigit(citation[at - 2]));
    const after =
      isDigit(citation[end]) ||
      (citation[end] === "." && isDigit(citation[end + 1]));
    if (!before && !after) return true;
  }
  return false;
}

/** Rule ids linked to each page id, from the rule's own citation and those of its governing sources. A rule that names no page is returned in `unlinked`. */
export function linkRules(
  rules: RuleRecord[],
  pages: ManualPage[],
): { byPage: Map<string, string[]>; unlinked: string[] } {
  const byPage = new Map<string, string[]>();
  const unlinked: string[] = [];
  for (const r of rules) {
    const cites = [
      r.source.citation,
      ...(r.source.governing ?? []).map((g) => g.citation),
    ].join(" ; ");
    const hit = citedPages(cites, pages);
    for (const p of hit)
      byPage.set(p.id, [...new Set([...(byPage.get(p.id) ?? []), r.id])]);
    if (!hit.length) unlinked.push(r.id);
  }
  return { byPage, unlinked };
}

export interface EditionDiff {
  added: ManualPage[];
  removed: ManualPage[];
  changed: { before: ManualPage; after: ManualPage }[];
}
/** Page-by-page comparison of an older and a newer edition of the same document. */
export function diffEditions(
  before: ManualPage[],
  after: ManualPage[],
): EditionDiff {
  const b = new Map(before.map((p) => [p.section, p]));
  const a = new Map(after.map((p) => [p.section, p]));
  return {
    added: after.filter((p) => !b.has(p.section)),
    removed: before.filter((p) => !a.has(p.section)),
    changed: after
      .filter((p) => b.has(p.section) && b.get(p.section)!.hash !== p.hash)
      .map((p) => ({ before: b.get(p.section)!, after: p })),
  };
}
