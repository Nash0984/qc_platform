// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: MIT

/**
 * @file Checks that every source file carries the project's top matter (REUSE license lines, then @file, @module, and an @remarks block with "Data handled" and "Access"), and that it still matches the code: every permission the code checks is named, every @see spec or gate id exists, and every kind of personal data the code touches (SSN, date of birth, address, name, income) is named on the "Data handled" line. With --fix it adds missing license lines, corrects @module, and inserts a stub that fails the check until a person fills it in.
 * @module scripts/check_headers
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads source files only; no personal data. It holds the words SSN, date of birth, address, name and income only as labels to look for in code.
 * Access: run by a developer, the test suite or CI from the repository root; needs read access (write access with --fix) and no credentials.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import ts from "typescript";

/** How a file type writes a comment: a line prefix, or an opening and closing mark around a block. */
type Syntax = { line: string } | { open: string; close: string };
const SLASH: Syntax = { line: "//" };
const HASH: Syntax = { line: "#" };
const COMMENT: Record<string, Syntax> = {
  ts: SLASH,
  tsx: SLASH,
  mts: SLASH,
  cts: SLASH,
  js: SLASH,
  mjs: SLASH,
  cjs: SLASH,
  sql: { line: "--" },
  py: HASH,
  sh: HASH,
  css: { open: "/*", close: "*/" },
  html: { open: "<!--", close: "-->" },
};
// Built from parts so the REUSE tool does not mistake these constants for this file's own license tags.
const TAG = "SPDX-";
const OWN_HOLDER = "Applied Policy Systems LLC";
const OWN_LICENSE = "MIT";
const COPYRIGHT = `${TAG}FileCopyrightText: 2026 ${OWN_HOLDER}`;
const LICENSE = `${TAG}License-Identifier: ${OWN_LICENSE}`;

/** The comment syntax of a file: by extension, or "#" for a file with no extension that starts with a shebang. */
export function syntaxOf(file: string, text?: string): Syntax | undefined {
  const name = file.split("/").pop()!;
  if (name.includes(".")) return COMMENT[name.split(".").pop()!];
  const first = (text ?? readFileSync(file, "utf8")).split("\n", 1)[0];
  return first.startsWith("#!") ? HASH : undefined;
}

interface Licensing {
  value: string;
  source_type: string;
}
interface FileLicensing {
  licenses: Licensing[];
  copyrights: Licensing[];
}
interface ReuseFile {
  path: string;
  spdx_expressions: Licensing[];
  copyrights: Licensing[];
}
let reuseCache: Map<string, FileLicensing> | undefined;
/**
 * Each file's license expressions and copyrights, and where each was found (its own header or REUSE.toml), from `reuse lint --json`.
 * The REUSE tool reads REUSE.toml with the spec's own path rules, so this script never re-implements them.
 */
export function licensing(): Map<string, FileLicensing> {
  if (reuseCache) return reuseCache;
  // reuse lint exits 1 when a file lacks license lines; the JSON report is complete either way.
  const run = spawnSync("reuse", ["lint", "--json"], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error || !run.stdout)
    throw new Error(
      `reuse lint did not run (${run.error?.message ?? run.stderr}). Install it: npm run tools:python`,
    );
  reuseCache ??= new Map(
    (JSON.parse(run.stdout) as { files: ReuseFile[] }).files.map((f) => [
      f.path,
      { licenses: f.spdx_expressions, copyrights: f.copyrights },
    ]),
  );
  return reuseCache;
}
/** Third-party: REUSE gives the file a license or copyright holder other than this project's. Such files keep their own top matter, if any. */
const thirdParty = (lic: FileLicensing | undefined) =>
  !!lic?.licenses.length &&
  (!lic.licenses.some((l) => l.value === OWN_LICENSE) ||
    (lic.copyrights.length > 0 &&
      !lic.copyrights.some((c) => c.value.includes(OWN_HOLDER))));

export interface Problem {
  file: string;
  message: string;
}

/**
 * Personal data the "Data handled" line must name when the code touches it. `uses` matches a code identifier (a variable, a property, an object key or a
 * one-word string key); prose in comments, JSX text and sentences in strings never counts. `named` is what the header must say for that kind of data.
 */
export const PERSONAL_DATA: { kind: string; uses: RegExp; named: RegExp }[] = [
  {
    kind: "SSN",
    uses: /^(ssn\w*|socialSecurity\w*)$/i,
    named: /SSN|Social Security/i,
  },
  {
    kind: "date of birth",
    uses: /^(dob|dateOfBirth|birthDate|date_of_birth|birth_date)$/,
    named: /date of birth|birth ?date|\bDOB\b/i,
  },
  {
    kind: "address",
    uses: /^(address|street|streetAddress|zip|zipCode|postalCode)$/,
    named: /address/i,
  },
  {
    kind: "name",
    uses: /^(firstName|lastName|middleName|fullName|first_name|last_name|full_name)$/,
    named: /name/i,
  },
  {
    kind: "income",
    uses: /^(earned|unearned|wages|earnedCents|unearnedCents|grossIncome|earnedIncome|unearnedIncome)$/,
    named: /income|earn|wage/i,
  },
];

/** Identifiers and one-word string keys in a TypeScript or TSX file, from the parsed syntax tree: comments, JSX text and sentence strings are left out. */
export function codeWords(file: string, text: string): Set<string> {
  const sf = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    false,
    file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const out = new Set<string>();
  const visit = (n: ts.Node): void => {
    if (ts.isIdentifier(n) || ts.isPrivateIdentifier(n)) out.add(n.text);
    else if (
      (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) &&
      /^[A-Za-z_][\w]*$/.test(n.text)
    )
      out.add(n.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

/** Spec requirement ids from the exported snapshot (settings/spec/row-ids.json) and human gate ids from the policy file. */
export function knownReferences(): {
  prefixes: Set<string>;
  ids: Set<string>;
  gates: Set<string>;
} {
  const spec = JSON.parse(
    readFileSync("settings/spec/row-ids.json", "utf8"),
  ) as {
    prefixes: string[];
    ids: string[];
  };
  const gates = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      if (/^HG-\d+$/.test(v)) gates.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (/^HG-\d+$/.test(k)) gates.add(k);
        walk(x);
      }
    }
  };
  walk(JSON.parse(readFileSync("settings/policy/base.json", "utf8")));
  return { prefixes: new Set(spec.prefixes), ids: new Set(spec.ids), gates };
}

/** A spec id is real when it is a row id, or a section whose rows exist (X-10 for X-10.1 to X-10.9). */
export function specIdExists(id: string, ids: Set<string>): boolean {
  if (ids.has(id)) return true;
  for (const x of ids) if (x.startsWith(id + ".")) return true;
  return false;
}

/** The @module a file must declare: its path below its source root, no extension. Scripts and tools keep their folder name. */
export function expectedModule(file: string): string {
  const p = file.replace(/\.d\.[cm]?ts$|\.[^./]+$/, "");
  // Files at the top of portal/ (vite.config, index.html) keep the portal/ prefix; the rest sit below it.
  if (/^portal\/(index\.html|[a-z]+\.config\.[jt]s)$/.test(file)) return p;
  for (const r of ["server/", "test/", "portal/"])
    if (p.startsWith(r)) return p.slice(r.length);
  return p;
}

/** Current source files in the checkout; removed tracked files are skipped until Git records their deletion. Third-party files keep their own license. */
export function sourceFiles(): string[] {
  const lic = licensing();
  return execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (f) => f && existsSync(f) && syntaxOf(f) && !thirdParty(lic.get(f)),
    );
}

/** REUSE.toml carries license lines only for files that are not source code. A source file it also covers has two places to keep current. */
export function reuseOverlaps(files = sourceFiles()): Problem[] {
  const lic = licensing();
  return files
    .filter((f) =>
      lic
        .get(f)
        ?.licenses.some(
          (l) => l.value === OWN_LICENSE && l.source_type === "reuse-toml",
        ),
    )
    .map((file) => ({
      file,
      message:
        "is source code, so it carries its own license lines; take it out of the REUSE.toml annotation",
    }));
}

/** Permission ids the platform defines (settings/policy/base.json), used to catch an Access line that no longer matches the code. */
function knownPermissions(): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      if (/^[a-z][a-z_]*:[a-z_:]+$/.test(v)) out.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(JSON.parse(readFileSync("settings/policy/base.json", "utf8")));
  return out;
}

/** The leading comment region: everything after any shebang up to the first line of code. */
function leading(text: string, c: Syntax): string {
  const open = "line" in c ? "/**" : c.open;
  const close = "line" in c ? "*/" : c.close;
  const out: string[] = [];
  let inBlock = false;
  for (const l of text.split("\n")) {
    const t = l.trim();
    if (inBlock) {
      out.push(l);
      if (t.includes(close)) inBlock = false;
      continue;
    }
    if (
      t === "" ||
      t.startsWith("#!") ||
      ("line" in c && t.startsWith(c.line))
    ) {
      out.push(l);
      continue;
    }
    if ((!("line" in c) || c.line === "//") && t.startsWith(open)) {
      out.push(l);
      if (!t.slice(open.length).includes(close)) inBlock = true;
      continue;
    }
    break;
  }
  return out.join("\n");
}

/** Numbered migrations remain byte-immutable after application, including comments. */
function isMigration(file: string): boolean {
  return /(?:^|\/)\d+_[^/]+\.sql$/.test(file.replaceAll("\\", "/"));
}

/** Read hash-bound descriptive metadata without editing an immutable migration. */
function migrationMetadata(file: string, text: string): string {
  const path = `${file}.metadata.json`;
  if (!existsSync(path)) return "";
  if (!isMigration(file))
    throw new Error(
      "Metadata sidecars are supported only for numbered SQL migrations.",
    );
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("Migration metadata must be a JSON object.");
  const metadata = value as Record<string, unknown>;
  const fields = ["description", "module", "dataHandled", "access"];
  if (
    metadata.schemaVersion !== 1 ||
    fields.some(
      (key) =>
        typeof metadata[key] !== "string" ||
        !metadata[key].trim() ||
        /[\r\n]/.test(metadata[key]),
    )
  )
    throw new Error("Migration metadata fields are missing or invalid.");
  if (metadata.sourceSha256 !== createHash("sha256").update(text).digest("hex"))
    throw new Error(
      "Migration metadata source digest does not match the immutable SQL bytes.",
    );
  const see = metadata.see ?? [];
  if (
    !Array.isArray(see) ||
    see.some((item) => typeof item !== "string" || /[\r\n]/.test(item))
  )
    throw new Error("Migration metadata references are invalid.");
  return [
    `-- @file ${String(metadata.description)}`,
    `-- @module ${String(metadata.module)}`,
    ...see.map((item) => `-- @see ${item}`),
    "-- @remarks",
    `-- Data handled: ${String(metadata.dataHandled)}`,
    `-- Access: ${String(metadata.access)}`,
  ].join("\n");
}

export function checkFile(
  file: string,
  perms: Set<string>,
  refs = knownReferences(),
): Problem[] {
  const text = readFileSync(file, "utf8");
  const c = syntaxOf(file, text);
  if (!c) return [];
  let head = leading(text, c);
  const bodyStart = head.length;
  const bad = (message: string): Problem => ({ file, message });
  const out: Problem[] = [];
  try {
    head += `\n${migrationMetadata(file, text)}`;
  } catch (error) {
    out.push(
      bad(
        error instanceof Error ? error.message : "Invalid migration metadata.",
      ),
    );
  }
  // The first line of the top matter that carries each @tag, with its comment marks taken off.
  const tags = new Map<string, string>();
  for (const [, name, rest] of head.matchAll(
    /^[ \t]*(?:(?:\*|\/\/|--|#)[ \t]*)?@(\w+)\b[ \t]*([^\r\n]*)/gm,
  ))
    if (!tags.has(name)) tags.set(name, rest);
  const tag = (name: string) =>
    tags
      .get(name)
      ?.replace(/(\*\/|-->)\s*$/, "")
      .trim();
  const f = tag("file");
  if (!f || /^TODO/i.test(f)) out.push(bad("@file is missing or still a TODO"));
  const m = tag("module");
  if (m !== expectedModule(file))
    out.push(
      bad(`@module is "${m ?? ""}", expected "${expectedModule(file)}"`),
    );
  const data = /Data handled:\s*(\S.*)/.exec(head)?.[1];
  if (!data || /^TODO/i.test(data))
    out.push(bad('"Data handled:" is missing or still a TODO'));
  const access = /Access:\s*(\S.*)/.exec(head)?.[1];
  if (!access || /^TODO/i.test(access))
    out.push(bad('"Access:" is missing or still a TODO'));
  // A permission the code names but the header does not is a header that has gone stale.
  if (!file.startsWith("test/") && !file.startsWith("portal/")) {
    const body = text.slice(bodyStart);
    const used = new Set<string>();
    for (const x of body.matchAll(/['"`]([a-z][a-z_]*:[a-z_:]+)['"`]/g))
      if (perms.has(x[1])) used.add(x[1]);
    const missing = [...used].filter((p) => !head.includes(p));
    if (missing.length)
      out.push(
        bad(
          `the code checks ${missing.join(", ")} but Access does not mention it`,
        ),
      );
  }
  // Every spec or gate id on an @see line must exist: a reference to a row that is not in the spec is worse than none.
  for (const line of head.split("\n").filter((l) => /@see\b/.test(l))) {
    for (const x of line.matchAll(/\b([A-Z]{1,3})-(\d+(?:\.\d+)?)\b/g)) {
      const id = `${x[1]}-${x[2]}`;
      if (x[1] === "HG") {
        if (!refs.gates.has(id))
          out.push(
            bad(
              `@see names ${id}, which is not a human gate in settings/policy/base.json`,
            ),
          );
      } else if (refs.prefixes.has(x[1]) && !specIdExists(id, refs.ids))
        out.push(
          bad(
            `@see names ${id}, which is not a row in the requirements spec (settings/spec/row-ids.json)`,
          ),
        );
    }
  }
  // Personal data the code touches must be named on the "Data handled" line. Tests use synthetic data and are not checked.
  if (data && /\.(ts|tsx)$/.test(file) && !file.startsWith("test/")) {
    const words = codeWords(file, text.slice(bodyStart));
    const missing = PERSONAL_DATA.filter(
      (k) => [...words].some((w) => k.uses.test(w)) && !k.named.test(data),
    ).map((k) => k.kind);
    if (missing.length)
      out.push(
        bad(
          `the code touches ${missing.join(", ")} but "Data handled" does not name it`,
        ),
      );
  }
  return out;
}

export function checkHeaders(files = sourceFiles()): Problem[] {
  const perms = knownPermissions();
  const refs = knownReferences();
  return files.flatMap((f) => checkFile(f, perms, refs));
}

/** Adds what can be added mechanically. Anything that needs a person's judgment is left as a TODO that fails the check. */
function fix(file: string): void {
  if (isMigration(file))
    throw new Error(
      "Numbered SQL migrations are immutable. Use a hash-bound .metadata.json sidecar; never rewrite applied migration bytes for header fixes.",
    );
  let text = readFileSync(file, "utf8");
  const c = syntaxOf(file, text);
  if (!c) {
    console.error(
      `${file}: this file type has no source header; its license comes from REUSE.toml`,
    );
    return;
  }
  const sb = text.startsWith("#!") ? text.slice(0, text.indexOf("\n") + 1) : "";
  text = text.slice(sb.length);
  const lines = [
    "@file TO" +
      "DO: one or two plain-language sentences on what this file is for.",
    `@module ${expectedModule(file)}`,
    "@remarks",
    "Data handled: TO" +
      'DO: personal data touched and how it is protected, or "none".',
    "Access: TO" +
      'DO: the permission or role required, or "none - pure computation".',
  ];
  if ("line" in c) {
    if (!text.includes(`${c.line} ${LICENSE}`))
      text = `${c.line} ${COPYRIGHT}\n${c.line} ${LICENSE}\n\n${text}`;
    if (!/@file\b/.test(leading(text, c))) {
      const cut = text.indexOf("\n\n") + 2; // the block goes right after the license lines
      const block =
        c.line === "//"
          ? `/**\n${lines.map((l) => ` * ${l}`).join("\n")}\n */\n`
          : `${lines.map((l) => `${c.line} ${l}`).join("\n")}\n`;
      text = text.slice(0, cut) + block + text.slice(cut);
    }
  } else if (!/@file\b/.test(leading(text, c))) {
    // A block-comment file (CSS, HTML) carries the license lines and the top matter in one block.
    const body = [COPYRIGHT, LICENSE, "", ...lines];
    text = `${c.open}\n${body.map((l) => (l ? ` * ${l}` : " *")).join("\n")}\n ${c.close}\n${text}`;
  }
  text = text.replace(
    /^([ \t]*(?:\/\/|#|--|\*)[ \t]*)@module\b[ \t]*\S*/m,
    `$1@module ${expectedModule(file)}`,
  ); // only the tag line, never the word inside prose
  writeFileSync(file, sb + text);
}

if (process.argv[1]?.endsWith("check_headers.ts")) {
  const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const list = files.length ? files : sourceFiles();
  if (process.argv.includes("--fix")) for (const f of list) fix(f);
  const problems = [
    ...checkHeaders(list),
    ...(files.length ? [] : reuseOverlaps(list)),
  ];
  for (const p of problems) console.error(`${p.file}: ${p.message}`);
  console.log(
    problems.length
      ? `${problems.length} header problem(s) in ${new Set(problems.map((p) => p.file)).size} file(s). Fix the header, or run: npm run headers:fix -- <file>`
      : `headers ok (${list.length} files)`,
  );
  process.exit(problems.length ? 1 : 0);
}
