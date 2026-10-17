// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that every source file carries the project's top matter (REUSE license lines, then @file, @module, and an @remarks block with "Data handled" and "Access"), and that it still matches the code: every permission the code checks is named, every @see spec or gate id exists, and every kind of personal data the code touches (SSN, date of birth, address, name, income) is named on the "Data handled" line. With --fix it adds missing license lines, corrects @module, and inserts a stub that fails the check until a person fills it in.
 * @module scripts/check-headers
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads source files only; no personal data. It holds the words SSN, date of birth, address, name and income only as labels to look for in code.
 * Access: run by a developer, the commit hook, the test suite or CI from the repository root; needs read access (write access with --fix) and no credentials.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript-api";

export const ROOTS = ["src/", "test/", "web/src/", "scripts/", "tools/"];
const SKIP = ["web/src/components/ui/"]; // third-party shadcn/ui code keeps its own license
const COMMENT: Record<string, string> = {
  ts: "//",
  tsx: "//",
  mts: "//",
  js: "//",
  mjs: "//",
  sql: "--",
  py: "#",
  sh: "#",
};
// Built from parts so the REUSE tool does not mistake these constants for this file's own license tags.
const TAG = "SPDX-";
const COPYRIGHT = `${TAG}FileCopyrightText: 2026 Applied Policy Systems LLC`;
const LICENSE = `${TAG}License-Identifier: LicenseRef-${"Proprietary"}`;

export type Problem = { file: string; message: string };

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

/** Spec requirement ids from the exported snapshot (config/spec/row-ids.json) and human gate ids from the policy file. */
export function knownReferences(): {
  prefixes: Set<string>;
  ids: Set<string>;
  gates: Set<string>;
} {
  const spec = JSON.parse(readFileSync("config/spec/row-ids.json", "utf8")) as {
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
  walk(JSON.parse(readFileSync("config/policy/base.json", "utf8")));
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
  const p = file.replace(/\.[^./]+$/, "");
  for (const r of ["src/", "test/", "web/src/"])
    if (p.startsWith(r)) return p.slice(r.length);
  return p;
}

export function sourceFiles(): string[] {
  return execSync("git ls-files -co --exclude-standard", { encoding: "utf8" })
    .split("\n")
    .filter(
      (f) =>
        f &&
        ROOTS.some((r) => f.startsWith(r)) &&
        !SKIP.some((s) => f.startsWith(s)) &&
        f.split(".").pop()! in COMMENT &&
        !f.includes("__pycache__"),
    );
}

/** Permission ids the platform defines (config/policy/base.json), used to catch an Access line that no longer matches the code. */
function knownPermissions(): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => {
    if (typeof v === "string") {
      if (/^[a-z][a-z_]*:[a-z_:]+$/.test(v)) out.add(v);
    } else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(JSON.parse(readFileSync("config/policy/base.json", "utf8")));
  return out;
}

/** The leading comment region: everything after any shebang up to the first line of code. */
function leading(text: string, c: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let inBlock = false;
  for (const l of lines) {
    const t = l.trim();
    if (inBlock) {
      out.push(l);
      if (t.includes("*/")) inBlock = false;
      continue;
    }
    if (t === "" || t.startsWith(c) || t.startsWith("#!")) {
      out.push(l);
      continue;
    }
    if (c === "//" && t.startsWith("/**")) {
      out.push(l);
      if (!t.includes("*/")) inBlock = true;
      continue;
    }
    break;
  }
  return out.join("\n");
}

export function checkFile(
  file: string,
  perms: Set<string>,
  refs = knownReferences(),
): Problem[] {
  const text = readFileSync(file, "utf8");
  const c = COMMENT[file.split(".").pop()!];
  const head = leading(text, c);
  const bad = (message: string): Problem => ({ file, message });
  const out: Problem[] = [];
  const tag = (name: string) =>
    new RegExp(`^[ \\t]*(?:\\*|//|--|#)?[ \\t]*@${name}\\b[ \\t]*(.*)`, "m")
      .exec(head)?.[1]
      ?.replace(/\*\/\s*$/, "")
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
  if (!file.startsWith("test/") && !file.startsWith("web/")) {
    const body = text.slice(head.length);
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
              `@see names ${id}, which is not a human gate in config/policy/base.json`,
            ),
          );
      } else if (refs.prefixes.has(x[1]!) && !specIdExists(id, refs.ids))
        out.push(
          bad(
            `@see names ${id}, which is not a row in the requirements spec (config/spec/row-ids.json)`,
          ),
        );
    }
  }
  // Personal data the code touches must be named on the "Data handled" line. Tests use synthetic data and are not checked.
  if (data && /\.(ts|tsx)$/.test(file) && !file.startsWith("test/")) {
    const words = codeWords(file, text.slice(head.length));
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
  const c = COMMENT[file.split(".").pop()!];
  let text = readFileSync(file, "utf8");
  const sb = text.startsWith("#!") ? text.slice(0, text.indexOf("\n") + 1) : "";
  text = text.slice(sb.length);
  if (!text.includes(`${c} ${LICENSE}`))
    text = `${c} ${COPYRIGHT}\n${c} ${LICENSE}\n\n${text}`;
  if (!/@file\b/.test(leading(text, c))) {
    const cut = text.indexOf("\n\n") + 2,
      a = text.slice(0, cut),
      b = text.slice(cut); // the block goes right after the license lines
    const lines = [
      "@file TODO: one or two plain-language sentences on what this file is for.",
      `@module ${expectedModule(file)}`,
      "@remarks",
      'Data handled: TODO: personal data touched and how it is protected, or "none".',
      'Access: TODO: the permission or role required, or "none - pure computation".',
    ];
    const block =
      c === "//"
        ? `/**\n${lines.map((l) => ` * ${l}`).join("\n")}\n */\n`
        : `${lines.map((l) => `${c} ${l}`).join("\n")}\n`;
    text = a + block + b;
  } else
    text = text.replace(
      /^([ \t]*(?:\/\/|#|\*)[ \t]*)@module\b[ \t]*\S*/m,
      `$1@module ${expectedModule(file)}`,
    ); // only the tag line, never the word inside prose
  writeFileSync(file, sb + text);
}

if (process.argv[1]?.endsWith("check-headers.ts")) {
  const files = process.argv.slice(2).filter((a) => !a.startsWith("--"));
  const list = files.length ? files : sourceFiles();
  if (process.argv.includes("--fix")) for (const f of list) fix(f);
  const problems = checkHeaders(list);
  for (const p of problems) console.error(`${p.file}: ${p.message}`);
  console.log(
    problems.length
      ? `${problems.length} header problem(s) in ${new Set(problems.map((p) => p.file)).size} file(s). Fix the header, or run: npm run headers:fix -- <file>`
      : `headers ok (${list.length} files)`,
  );
  process.exit(problems.length ? 1 : 0);
}
