// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Holds the words people read to the copy standard's sentence limit and word list, and fails when a count is above the committed baseline in scripts/copy_baseline.json. It parses the portal's TSX files with the TypeScript compiler API and counts sentences over 25 words in JSX text, the shown attributes and sentence-like strings. It reads the Markdown pages of docs/ and counts sentences over 25 words and the words "e.g.", "i.e.", "etc.", "simply", "just" and "click here" outside quotation marks. Every count may only fall, so a new long sentence fails. A count that fell prints a reminder to lower the baseline; --write-baseline rewrites the baseline from the current counts.
 * @module scripts/check_copy
 * @see docs/COPY_STANDARD.md
 * @remarks
 * Data handled: reads portal source files and docs pages only; reports file names and the first words of a hit, never personal data.
 * Access: run by a developer, the test suite or CI from the repository root; needs read access (write access to the baseline with --write-baseline) and no credentials. Options: --root DIR (default the current folder), --baseline FILE (default scripts/copy_baseline.json under the root).
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { format, resolveConfig } from "prettier";
import ts from "typescript";
import { runGuard } from "./ratchet.js";
import { comparePaths } from "../server/reference_data_storage/reference_manifest.js";
import {
  MAX_SENTENCE_WORDS,
  sentences,
  wordCount,
} from "../server/domain/reading_level.js";

/** The checks, in the order the baseline lists them. Each says what to do; the text is shown to the person who added a hit. */
export const CATEGORIES = {
  longSentenceShown: `Shorten this sentence on a screen to ${MAX_SENTENCE_WORDS} words or fewer (Copy standard, "Reading level and sentences")`,
  longSentenceDoc: `Shorten this sentence in a docs page to ${MAX_SENTENCE_WORDS} words or fewer (Copy standard, "Reading level and sentences")`,
  wordToAvoidDoc:
    'Write "for example", "that is" or "and so on" for "e.g.", "i.e." or "etc.", leave out "simply" and "just", and write link text that names the target, not "click here" (Copy standard, "Documentation pages")',
} as const;
export type Category = keyof typeof CATEGORIES;

/** Hits per category: the total and the count in each file. Lines are left out so the baseline does not change when a file gains a line above a hit. */
export type Counts = Record<
  Category,
  {
    count: number;
    files: Record<string, number>;
    /** The start of each hit, per file, for the failure message. Not saved in the baseline. */
    samples: Record<string, string[]>;
  }
>;
export type Baseline = Partial<
  Record<Category, { count: number; files: Record<string, number> }>
>;

/** JSX attributes whose string value a person reads. */
const SHOWN_ATTRIBUTES = new Set([
  "title",
  "aria-label",
  "alt",
  "placeholder",
  "label",
  "description",
  "hint",
]);
/** Elements that sit inside a sentence, so their text joins the text around them. */
const INLINE_TAGS = new Set([
  "a",
  "abbr",
  "b",
  "code",
  "em",
  "i",
  "kbd",
  "mark",
  "span",
  "strong",
  "sub",
  "sup",
  "Link",
]);
/** A string in code that reads as a sentence: it starts with a capital letter and has a space. Class lists and identifiers never do. */
const SENTENCE_LIKE = /^[A-Z][^\n]*[.!?]$/;
/** Pages and folders kept out of the docs checks, each with the reason. */
const DOCS_EXEMPT = new Map([
  [
    "docs/CHANGELOG.md",
    "A dated log of what changed, written for maintainers; entries name files and commands.",
  ],
  [
    "docs/task-history/",
    "Agent handoff records. docs/SUMMARY.md does not list them, so GitBook does not publish them.",
  ],
]);
const exempt = (file: string) =>
  [...DOCS_EXEMPT.keys()].some((k) =>
    k.endsWith("/") ? file.startsWith(k) : file === k,
  );
/** A quoted word is being named, as this standard names the words to avoid, so it does not count as used. */
function withoutQuoted(text: string): string {
  let out = "";
  let quoted = "";
  let close: string | null = null;
  for (const ch of text) {
    if (close === null) {
      if (ch === '"') close = '"';
      else if (ch === "“") close = "”";
      else out += ch;
    } else if (ch === close) {
      close = null;
      quoted = "";
      out += " ";
    } else quoted += ch;
  }
  // A quote that never closes is not a quotation, so its text still counts.
  return out + quoted;
}
const WORDS_TO_AVOID =
  /\b(?:e\.g\.|i\.e\.|etc\.|simply|just)(?=\W|$)|\bclick here\b/gi;

const emptyCounts = (): Counts => {
  const counts: Partial<Counts> = {};
  for (const c of Object.keys(CATEGORIES) as Category[])
    counts[c] = { count: 0, files: {}, samples: {} };
  return counts as Counts;
};
const add = (
  counts: Counts,
  category: Category,
  file: string,
  sample: string,
  n = 1,
) => {
  const c = counts[category];
  c.count += n;
  c.files[file] = (c.files[file] ?? 0) + n;
  (c.samples[file] ??= []).push(sample.slice(0, 70));
};

/** Source files under `dir`, as paths relative to the root with forward slashes. */
function walk(root: string, dir: string, keep: (name: string) => boolean) {
  const out: string[] = [];
  const visit = (d: string) => {
    if (!existsSync(join(root, d))) return;
    for (const entry of readdirSync(join(root, d), { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
      const rel = `${d}/${entry.name}`;
      if (entry.isDirectory()) visit(rel);
      else if (keep(entry.name)) out.push(rel);
    }
  };
  visit(dir);
  return out.sort(comparePaths);
}

/** True for a string written as a JSX child, such as <p>{'Text.'}</p>. `readChildren` reads it with the text around it, so the generic string check skips it. */
function isReadAsChild(node: ts.Node): boolean {
  return (
    ts.isJsxExpression(node.parent) &&
    (ts.isJsxElement(node.parent.parent) ||
      ts.isJsxFragment(node.parent.parent))
  );
}

/** Long sentences in the text a screen shows. components/ui keeps its authors' text (REUSE.toml). */
function scanShown(root: string, counts: Counts) {
  const files = walk(
    root,
    "portal",
    (n) => n.endsWith(".tsx") && !n.endsWith(".d.ts"),
  ).filter((f) => !f.startsWith("portal/components/ui/"));
  for (const file of files) {
    const sf = ts.createSourceFile(
      file,
      readFileSync(join(root, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TSX,
    );
    /** Only a piece of prose that ends in a full stop, question mark or exclamation mark counts. A line of labels and values, such as "Cause: {a} · {b}", is not a sentence. */
    const check = (text: string) => {
      for (const s of sentences(text))
        if (/[.!?]["”')\]]?$/.test(s) && wordCount(s) > MAX_SENTENCE_WORDS)
          add(counts, "longSentenceShown", file, s);
    };
    /** The text of a run of JSX children as a person reads it: an expression reads as one word (a quoted string reads as itself), and an inline element such as <b> joins the sentence around it. Any other element ends the run and is read on its own by `visit`. */
    const readChildren = (children: ts.NodeArray<ts.JsxChild>) => {
      let run = "";
      const flush = () => {
        if (run.trim()) check(run);
        run = "";
      };
      const inline = (node: ts.JsxChild) => {
        if (ts.isJsxText(node)) run += node.text;
        else if (ts.isJsxExpression(node))
          run +=
            node.expression && ts.isStringLiteral(node.expression)
              ? node.expression.text
              : " Item ";
        else if (
          ts.isJsxElement(node) &&
          INLINE_TAGS.has(node.openingElement.tagName.getText(sf))
        )
          node.children.forEach(inline);
        else if (ts.isJsxSelfClosingElement(node)) run += " Item ";
        else flush();
      };
      children.forEach(inline);
      flush();
    };
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
      if (
        (ts.isJsxElement(node) &&
          !INLINE_TAGS.has(node.openingElement.tagName.getText(sf))) ||
        ts.isJsxFragment(node)
      )
        readChildren(node.children);
      else if (
        ts.isJsxAttribute(node) &&
        SHOWN_ATTRIBUTES.has(node.name.getText(sf)) &&
        node.initializer &&
        ts.isStringLiteral(node.initializer)
      )
        check(node.initializer.text);
      else if (
        (ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node)) &&
        !ts.isJsxAttribute(node.parent) &&
        !isReadAsChild(node) &&
        SENTENCE_LIKE.test(node.text.trim()) &&
        node.text.trim().includes(" ")
      )
        check(node.text);
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
}

/** The prose paragraphs of a Markdown page: code blocks, tables, headings, page headers, callout tags and link definitions are skipped. Code spans become one word and links keep their text. */
export function paragraphs(markdown: string): string[] {
  const out: string[] = [];
  let buffer: string[] = [];
  let inCode = false;
  let inHeader = false;
  const flush = () => {
    if (buffer.length) out.push(buffer.join(" "));
    buffer = [];
  };
  const lines = markdown.split("\n");
  lines.forEach((line, i) => {
    if (i === 0 && line === "---") {
      inHeader = true;
      return;
    }
    if (inHeader) {
      if (line === "---") inHeader = false;
      return;
    }
    if (/^\s*(```|~~~)/.test(line)) {
      flush();
      inCode = !inCode;
      return;
    }
    if (inCode) return;
    if (/^\s*(\||#|\{%|\[[^\]]+\]:|<)/.test(line) || !line.trim()) {
      flush();
      return;
    }
    if (/^\s*([-*]|\d+\.)\s+/.test(line)) flush();
    buffer.push(
      line
        .replace(/^\s*([-*]|\d+\.)\s+/, "")
        .replace(/`[^`]*`/g, "Code")
        .replace(/\*\*|__/g, "")
        .replace(/(?<![\w*])[*_](?=\S)|(?<=\S)[*_](?![\w*])/g, "")
        .replace(/\[([^[\]]*)\]\([^()\s]*\)/g, "$1")
        .trim(),
    );
  });
  flush();
  return out;
}

/** Long sentences and words to avoid in the pages of docs/. Unlike a screen, a docs bullet or paragraph counts without a closing full stop: a reader meets it as one sentence, and many bullets in these pages carry no full stop. */
function scanDocs(root: string, counts: Counts) {
  for (const file of walk(root, "docs", (n) => n.endsWith(".md"))) {
    if (exempt(file)) continue;
    for (const paragraph of paragraphs(
      readFileSync(join(root, file), "utf8"),
    )) {
      for (const s of sentences(paragraph))
        if (wordCount(s) > MAX_SENTENCE_WORDS)
          add(counts, "longSentenceDoc", file, s);
      const found = withoutQuoted(paragraph).match(WORDS_TO_AVOID)?.length ?? 0;
      if (found) add(counts, "wordToAvoidDoc", file, paragraph, found);
    }
  }
}

/** Counts every category over the portal and docs under `root`. */
export function scan(root: string): Counts {
  const counts = emptyCounts();
  scanShown(root, counts);
  scanDocs(root, counts);
  return counts;
}

export interface Result {
  /** One plain message per file where a category rose. */
  failures: string[];
  /** One line when any count fell, empty otherwise. */
  reminder: string;
}

/** Compares current counts with the baseline. A file fails when its count in a category is above the baseline's. */
export function compare(current: Counts, baseline: Baseline): Result {
  const failures: string[] = [];
  const fell: string[] = [];
  for (const category of Object.keys(CATEGORIES) as Category[]) {
    const now = current[category];
    const before = baseline[category] ?? { count: 0, files: {} };
    for (const [file, n] of Object.entries(now.files)) {
      const allowed = before.files[file] ?? 0;
      if (n > allowed)
        failures.push(
          `${file}: ${CATEGORIES[category]}. (${category}: ${n} here, allowed ${allowed}.) Hits start: ${(now.samples[file] ?? []).map((t) => `"${t}..."`).join(", ")}`,
        );
    }
    if (now.count < before.count)
      fell.push(`${category} ${before.count} to ${now.count}`);
  }
  return {
    failures,
    reminder: fell.length
      ? `check:copy: ${fell.join(", ")}. Lower the baseline with npm run check:copy -- --write-baseline and commit it.`
      : "",
  };
}

/** The baseline file text: the total and the count in each file, for every category. */
export async function baselineText(counts: Counts): Promise<string> {
  const options = (await resolveConfig("scripts/copy_baseline.json")) ?? {};
  const saved = Object.fromEntries(
    Object.entries(counts).map(([c, { count, files }]) => [
      c,
      { count, files },
    ]),
  );
  return format(JSON.stringify(saved), { ...options, parser: "json" });
}

const guard = {
  name: "check:copy",
  baselineFile: "scripts/copy_baseline.json",
  unit: "file(s)",
  scan,
  compare,
  baselineText,
  summary: (counts: Counts) =>
    `ok (${Object.values(counts).reduce((n, c) => n + c.count, 0)} hits over ${Object.keys(CATEGORIES).length} checks, none above the baseline)`,
};

if (process.argv[1]?.endsWith("check_copy.ts"))
  await runGuard(guard, process.argv.slice(2));
