// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Counts the ways the portal builds its own buttons, tables, alerts, form fields and colors instead of using the one design system (USWDS 3 through the components in portal/components/ui), and fails when any count is above the committed baseline in scripts/portal_ui_baseline.json. It parses portal TypeScript and TSX with the TypeScript compiler API and reads portal CSS as text with comments removed. A count that fell prints a reminder to lower the baseline; --write-baseline rewrites the baseline from the current counts.
 * @module scripts/check_portal_ui
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads portal source files only; reports file names and line numbers, never personal data.
 * Access: run by a developer, the test suite or CI from the repository root; needs read access (write access to the baseline with --write-baseline) and no credentials. Options: --root DIR (default the current folder), --baseline FILE (default scripts/portal_ui_baseline.json under the root).
 */
import {existsSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, relative, resolve, sep} from 'node:path';
import {format, resolveConfig} from 'prettier';
import ts from 'typescript';

/** The categories, in the order the baseline lists them. Each says what to use instead; the text is shown to the person who added the count. */
export const CATEGORIES = {
  rawButton:
    'Use the Button component from components/ui instead of a raw button',
  literalUsaButton:
    'Use the Button component from components/ui instead of the usa-button class',
  rawTable: 'Use the Table component from components/ui instead of a raw table',
  literalUsaAlert:
    'Use the shared alert component instead of the usa-alert class',
  softAlertBox:
    'Use the shared alert component instead of a box with a bg-*-soft color class',
  rawInput:
    'Use the form field components from components/app/form.tsx instead of a raw input',
  rawSelect:
    'Use the form field components from components/app/form.tsx instead of a raw select',
  rawTextarea:
    'Use the form field components from components/app/form.tsx instead of a raw textarea',
  rawLabel:
    'Use the form field components from components/app/form.tsx instead of a raw label',
  hexInTsx:
    'Use a theme token (a CSS variable from portal/index.css) instead of a hex color in code',
  namedPaletteClass:
    'Use a theme token class instead of a palette color class such as bg-white or text-slate-500',
  colorLiteralInCss:
    'Use a theme token (a CSS variable from portal/index.css) instead of a color value in this style file',
} as const;
export type Category = keyof typeof CATEGORIES;

/** Counts and where they are, per category. `locations` holds "file:line" and is empty for a zero count. */
export type Counts = Record<Category, {count: number; locations: string[]}>;

/** Saved baselines omit locations only for categories with no uses. */
export type Baseline = Partial<
  Record<Category, Counts[Category] | {count: 0; locations?: never}>
>;

const UI_DIR = 'portal/components/ui/';
const FORM_FILE = 'portal/components/app/form.tsx';
const TOKEN_FILE = 'portal/index.css';
const DESIGN_SYSTEM_DIR = 'portal/design-systems/';

const TAG_CATEGORY: Record<string, Category> = {
  button: 'rawButton',
  table: 'rawTable',
  input: 'rawInput',
  select: 'rawSelect',
  textarea: 'rawTextarea',
  label: 'rawLabel',
};
/** Categories where components/ui (and, for form fields, form.tsx) is the allowed home. */
const UI_ALLOWED = new Set<Category>([
  'rawButton',
  'literalUsaButton',
  'rawTable',
  'rawInput',
  'rawSelect',
  'rawTextarea',
  'rawLabel',
]);
const FIELD_CATEGORIES = new Set<Category>([
  'rawInput',
  'rawSelect',
  'rawTextarea',
  'rawLabel',
]);

const USA_BUTTON = /(?<![\w-])usa-button[\w-]*/g;
const USA_ALERT = /(?<![\w-])usa-alert(?:--[\w-]+)?(?![\w-])/g;
const SOFT_BOX = /(?<![\w-])bg-[a-z0-9-]*-soft(?![\w-])/g;
const HEX =
  /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g;
const PALETTE_NAMES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const PALETTE = new RegExp(
  `(?<![\\w-])(?:bg|text|border)-(?:(?:${PALETTE_NAMES})-\\d{2,3}|white|black)(?:/\\d{1,3})?(?![\\w-])`,
  'g',
);
const CSS_COLOR = new RegExp(
  `${HEX.source}|(?<![\\w-])(?:rgba?|hsla?|oklch|oklab)\\(`,
  'g',
);

const emptyCounts = (): Counts => {
  const counts: Partial<Counts> = {};
  for (const c of Object.keys(CATEGORIES) as Category[])
    counts[c] = {count: 0, locations: []};
  return counts as Counts;
};

/** Portal files to read, as paths relative to the root with forward slashes. */
function portalFiles(root: string): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(join(root, dir), {withFileTypes: true})) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
      const rel = `${dir}/${entry.name}`;
      if (entry.isDirectory()) walk(rel);
      else if (/\.(?:tsx?|css)$/.test(entry.name) && !rel.endsWith('.d.ts'))
        out.push(rel);
    }
  };
  if (existsSync(join(root, 'portal'))) walk('portal');
  return out.sort();
}

/** Blanks CSS comments but keeps every newline, so line numbers stay true. */
const stripCssComments = (text: string) =>
  text.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '));

/** Adds one entry per match of `re` in `text`, as file:line, with `base` the offset of `text` in the file. */
function addMatches(
  sf: ts.SourceFile,
  file: string,
  category: Category,
  text: string,
  base: number,
  re: RegExp,
  counts: Counts,
  onePerLine: Set<string> | undefined,
) {
  for (const m of text.matchAll(re)) {
    const line = sf.getLineAndCharacterOfPosition(base + m.index).line + 1;
    const where = `${file}:${line}`;
    if (onePerLine) {
      if (onePerLine.has(where)) continue;
      onePerLine.add(where);
    }
    counts[category].locations.push(where);
  }
}

function scanCode(root: string, file: string, counts: Counts) {
  const text = readFileSync(join(root, file), 'utf8');
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const inUi = file.startsWith(UI_DIR);
  const allowed = (c: Category) =>
    UI_ALLOWED.has(c) &&
    (inUi || (FIELD_CATEGORIES.has(c) && file === FORM_FILE));
  // A class string holds several matches in one className; count each line once per category.
  const seenLines: Partial<Record<Category, Set<string>>> = {
    literalUsaButton: new Set(),
    literalUsaAlert: new Set(),
    softAlertBox: new Set(),
  };
  const literal = (node: ts.Node) => {
    const start = node.getStart(sf);
    const raw = node.getText(sf);
    const scan = (c: Category, re: RegExp) => {
      if (allowed(c)) return;
      addMatches(sf, file, c, raw, start, re, counts, seenLines[c]);
    };
    scan('literalUsaButton', USA_BUTTON);
    scan('literalUsaAlert', USA_ALERT);
    scan('softAlertBox', SOFT_BOX);
    scan('hexInTsx', HEX);
    scan('namedPaletteClass', PALETTE);
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName;
      if (ts.isIdentifier(tag) && tag.text in TAG_CATEGORY) {
        const category = TAG_CATEGORY[tag.text];
        if (!allowed(category)) {
          const line =
            sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          counts[category].locations.push(`${file}:${line}`);
        }
      }
    }
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node)
    )
      literal(node);
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

function scanCss(root: string, file: string, counts: Counts) {
  if (file === TOKEN_FILE || file.startsWith(DESIGN_SYSTEM_DIR)) return;
  const text = stripCssComments(readFileSync(join(root, file), 'utf8'));
  text.split('\n').forEach((line, i) => {
    const found = [...line.matchAll(CSS_COLOR)].length;
    for (let k = 0; k < found; k++)
      counts.colorLiteralInCss.locations.push(`${file}:${i + 1}`);
  });
}

/** Counts every category over the portal files under `root`. */
export function scan(root: string): Counts {
  const counts = emptyCounts();
  for (const file of portalFiles(root)) {
    if (file.endsWith('.css')) scanCss(root, file, counts);
    else scanCode(root, file, counts);
  }
  for (const c of Object.values(counts)) {
    c.locations.sort((a, b) => {
      const [fa, la] = [
        a.slice(0, a.lastIndexOf(':')),
        Number(a.split(':').pop()),
      ];
      const [fb, lb] = [
        b.slice(0, b.lastIndexOf(':')),
        Number(b.split(':').pop()),
      ];
      return fa < fb ? -1 : fa > fb ? 1 : la - lb;
    });
    c.count = c.locations.length;
  }
  return counts;
}

/** A USWDS class name inside a string, a template part or a JSX class value. A name that ends in a hyphen is the front of a name the code builds, as in `usa-alert--${tone}`. */
const USWDS_NAME = /(?<![\w-])usa-[a-z0-9_-]+/g;

/** What `uswdsClassesUsed` found: each whole class name, and each name front that the code completes at run time, with the file and line of every use. */
export interface UswdsUse {
  classes: Map<string, string[]>;
  prefixes: Map<string, string[]>;
}

/** The USWDS classes (usa-*) that portal TypeScript and TSX write in strings, found with the same parser as the counts above, so a class in a comment or a doc string does not count. The bridge test reads this list. */
export function uswdsClassesUsed(root: string): UswdsUse {
  const found: UswdsUse = {classes: new Map(), prefixes: new Map()};
  for (const file of portalFiles(root).filter(f => !f.endsWith('.css'))) {
    const text = readFileSync(join(root, file), 'utf8');
    const sf = ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node: ts.Node) => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
      if (
        ts.isStringLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) ||
        ts.isTemplateMiddle(node) ||
        ts.isTemplateTail(node)
      )
        for (const m of node.getText(sf).matchAll(USWDS_NAME)) {
          const line =
            sf.getLineAndCharacterOfPosition(node.getStart(sf) + m.index).line +
            1;
          const into = m[0].endsWith('-') ? found.prefixes : found.classes;
          into.set(m[0], [...(into.get(m[0]) ?? []), `${file}:${line}`]);
        }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return found;
}

const fileOf = (where: string) => where.slice(0, where.lastIndexOf(':'));

export interface Result {
  /** One plain message per file where a category rose. */
  failures: string[];
  /** One line when any count fell, empty otherwise. */
  reminder: string;
}

/** Compares current counts with the baseline. A category fails when its total is above the baseline; the message names the files where it rose. */
export function compare(current: Counts, baseline: Baseline): Result {
  const failures: string[] = [];
  const fell: string[] = [];
  for (const category of Object.keys(CATEGORIES) as Category[]) {
    const now = current[category];
    const before = baseline[category] ?? {count: 0, locations: []};
    if (now.count > before.count) {
      const perFile = (locs: string[]) => {
        const m = new Map<string, string[]>();
        for (const w of locs)
          m.set(fileOf(w), [...(m.get(fileOf(w)) ?? []), w]);
        return m;
      };
      const had = perFile(before.locations ?? []);
      for (const [file, locs] of perFile(now.locations)) {
        const extra = locs.length - (had.get(file)?.length ?? 0);
        if (extra > 0)
          failures.push(
            `${locs.slice(-extra).join(', ')}: ${CATEGORIES[category]}. (${category}: ${now.count}, allowed ${before.count}.)`,
          );
      }
    } else if (now.count < before.count)
      fell.push(`${category} ${before.count} to ${now.count}`);
  }
  return {
    failures,
    reminder: fell.length
      ? `check:ui: ${fell.join(', ')}. Lower the baseline with npm run check:ui -- --write-baseline and commit it.`
      : '',
  };
}

/** The baseline file text: counts for every category, locations for each non-zero one. */
export async function baselineText(counts: Counts): Promise<string> {
  const body = Object.fromEntries(
    (Object.keys(CATEGORIES) as Category[]).map(c => [
      c,
      counts[c].count
        ? {count: counts[c].count, locations: counts[c].locations}
        : {count: 0},
    ]),
  );
  const file = 'scripts/portal_ui_baseline.json';
  const options = (await resolveConfig(file)) ?? {};
  return format(JSON.stringify(body), {...options, parser: 'json'});
}

function option(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main(args: string[]) {
  const root = resolve(option(args, '--root') ?? '.');
  const baselineFile = resolve(
    option(args, '--baseline') ?? join(root, 'scripts/portal_ui_baseline.json'),
  );
  const counts = scan(root);
  if (args.includes('--write-baseline')) {
    writeFileSync(baselineFile, await baselineText(counts));
    console.log(
      `check:ui: wrote ${relative(process.cwd(), baselineFile).split(sep).join('/')}`,
    );
    return;
  }
  if (!existsSync(baselineFile)) {
    console.error(
      `check:ui: no baseline at ${baselineFile}. Create it with npm run check:ui -- --write-baseline.`,
    );
    process.exit(1);
  }
  const baseline = JSON.parse(readFileSync(baselineFile, 'utf8')) as Baseline;
  const {failures, reminder} = compare(counts, baseline);
  if (failures.length) {
    for (const f of failures) console.error(f);
    console.error(
      `check:ui: ${failures.length} place(s) above the baseline. Fix them, or ask the owner before raising the baseline.`,
    );
    process.exit(1);
  }
  if (reminder) console.log(reminder);
  const total = Object.values(counts).reduce((n, c) => n + c.count, 0);
  console.log(
    `check:ui: ok (${total} uses over ${Object.keys(CATEGORIES).length} categories, none above the baseline)`,
  );
}

if (process.argv[1]?.endsWith('check_portal_ui.ts'))
  await main(process.argv.slice(2));
