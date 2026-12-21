// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that package.json is the one list of runnable scripts: every shell, Python, TypeScript or JavaScript file under scripts/, tools/, design/, ml_pipeline/ or analysis/ must be named by a package.json script, be imported by a file that is, or be a helper module listed in HELPERS below. Every package.json script that names a file must name one that exists. Every `check:*` package.json script must be run by the merge gate (the file the `verify` script runs, scripts/verify.sh) or be listed in NOT_IN_VERIFY below with where it runs instead, so a new check cannot be left out of the gate unseen.
 * @module scripts/check_scripts
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads package.json, the merge gate script and the file list from git; no personal data.
 * Access: run by a developer, the test suite or CI from the repository root; needs read access and no credentials.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, join, normalize } from "node:path";

const SCRIPT_DIRS = [
  "scripts/",
  "tools/",
  "design/",
  "ml_pipeline/",
  "analysis/",
];
const EXTS = new Set([".sh", ".py", ".ts", ".mts", ".js", ".mjs"]);

/** Helper modules that run only when another program imports them. Each entry says who uses it. */
const HELPERS: Record<string, string> = {
  "ml_pipeline/bgl_candidate_mining.py":
    "executed over private stdin by server/domain/bgl_candidate_mining.ts; not a public CLI or dataset export",
  "ml_pipeline/pilot_impact_stats.py":
    "executed over private stdin by server/domain/pilot_impact_evaluation.ts for standard scipy.stats randomization inference",
  "ml_pipeline/export_public_qc.py":
    "executed as public-data IPC by server/domain/public_qc_reference.ts; the reference builder consumes its rows without logging or retaining them",
  "ml_pipeline/public_qc_source.py":
    "imported by build_public_qc.py, export_public_qc.py and the public-reference integrity tests; shared source checksum and archive validation",
  "ml_pipeline/guard.py":
    "imported by the ml-pipeline skill notebooks; copied from the skill, not run on its own",
  "analysis/qc_platform/topology_report.py":
    "loaded by analysis/qc_platform/extract_topology.py (npm run analysis:topology) through importlib",
  "tools/dev/corpus_archive_alias.py":
    "loaded by tools/dev/unify_rules_corpus.py through importlib; verifies captured Git archive equivalence",
  "tools/dev/corpus_formats.py":
    "loaded by tools/dev/unify_rules_corpus.py through importlib; reads bounded captured container formats",
  "tools/dev/corpus_ocr.py":
    "loaded by tools/dev/unify_rules_corpus.py through importlib; performs cached offline corpus OCR",
  "tools/dev/corpus_repository.py":
    "loaded by tools/dev/unify_rules_corpus.py through importlib; reconciles captured repository bodies",
  "tools/dev/corpus_units.py":
    "loaded by tools/dev/unify_rules_corpus.py through importlib; extracts reusable non-executing source units",
  "tools/dev/capture_known_sheets.mjs":
    "imported by authorized official-SDK execution wrappers and test/rules.sheets_capture.test.ts; requires injected connector proxies, not a standalone CLI",
};

/** `check:*` scripts that the merge gate does not run by name. Each entry says where the check runs instead. */
const NOT_IN_VERIFY: Record<string, string> = {
  "check:api":
    "npm test runs the same comparison as test/api_contract.test.ts (contractText from scripts/api_spec.ts)",
  "check:headers":
    "optional local check; merge gate uses standard third-party tools (reuse, eslint, prettier)",
  "check:scripts":
    "npm test runs the same checks in test/check_scripts.test.ts",
  "check:ui": "npm test runs the same checks in test/portal_ui_guard.test.ts",
  "check:copy": "npm test runs the same checks in test/copy_guard.test.ts",
  "check:sitemap":
    "optional local check; merge gate uses standard third-party tools",
};

interface Problem {
  file: string;
  message: string;
}

/** Tracked and untracked (not ignored) files under the script folders. */
export function scriptFiles(): string[] {
  return execFileSync("git", ["ls-files", "-co", "--exclude-standard"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter(
      (f) =>
        SCRIPT_DIRS.some((d) => f.startsWith(d)) &&
        EXTS.has(extname(f)) &&
        !/\.d\.(?:ts|mts|cts)$/.test(f) &&
        existsSync(f),
    );
}

/** Repo paths named in package.json script commands, such as `tsx scripts/db_check.ts` or `bash scripts/verify.sh`. */
export function namedPaths(scripts: Record<string, string>): Set<string> {
  const out = new Set<string>();
  for (const cmd of Object.values(scripts))
    for (const m of cmd.matchAll(
      /(?:^|[\s"'=])((?:\.\/)?[\w.-]+(?:\/[\w.-]+)+\.(?:sh|py|ts|mts|js|mjs)(?![\w-]))/g,
    ))
      out.add(normalize(m[1]));
  return out;
}

/** Repo paths a file imports with a relative specifier (TypeScript and JavaScript only). */
function relativeImports(file: string, text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(
    /(?:from|import|require\()\s*['"](\.{1,2}\/[^'"]+)['"]/g,
  )) {
    const base = normalize(join(dirname(file), m[1]));
    for (const cand of [
      base,
      base.replace(/\.js$/, ".ts"),
      `${base}.ts`,
      `${base}/index.ts`,
    ])
      if (existsSync(cand)) {
        out.push(cand);
        break;
      }
  }
  return out;
}

export function check(
  scripts: Record<string, string>,
  files: string[],
  read: (f: string) => string = (f) => readFileSync(f, "utf8"),
): Problem[] {
  const problems: Problem[] = [];
  const named = namedPaths(scripts);
  for (const p of named)
    if (!existsSync(p))
      problems.push({
        file: "package.json",
        message: `a script names ${p}, which does not exist`,
      });
  // Walk imports outward from the named files, so a helper imported by a listed script counts as listed.
  const reached = new Set<string>([...named].filter((p) => existsSync(p)));
  const queue = [...reached];
  while (queue.length) {
    const f = queue.pop()!;
    if (!/\.(ts|mts|js|mjs)$/.test(f)) continue;
    for (const dep of relativeImports(f, read(f)))
      if (!reached.has(dep)) {
        reached.add(dep);
        queue.push(dep);
      }
  }
  for (const f of files) {
    if (reached.has(f) || HELPERS[f]) continue;
    problems.push({
      file: f,
      message:
        'no package.json script runs it; add one (see docs/CONVENTIONS.md, "Scripts"), import it from one that does, or delete it',
    });
  }
  return problems;
}

/** package.json script names that a shell file runs with `npm run`, such as `npm run --silent check:links`. */
export function npmRuns(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/\bnpm run(?:\s+--?[\w-]+)*\s+([\w:.-]+)/g))
    out.add(m[1]);
  return out;
}

/** Fails a `check:*` script that the merge gate's text does not run and the exclusion list does not name, and an exclusion that is no longer needed. */
export function checkGate(
  scripts: Record<string, string>,
  gateFile: string,
  gateText: string,
  notInGate: Record<string, string> = NOT_IN_VERIFY,
): Problem[] {
  const runs = npmRuns(gateText);
  const problems: Problem[] = [];
  for (const name of Object.keys(scripts).filter((s) => s.startsWith("check:")))
    if (!runs.has(name) && !notInGate[name])
      problems.push({
        file: "package.json",
        message: `${name} is not run by ${gateFile}; add a step that runs npm run ${name}, or list it in NOT_IN_VERIFY in scripts/check_scripts.ts with where it runs instead`,
      });
  for (const name of Object.keys(notInGate))
    if (!scripts[name] || runs.has(name))
      problems.push({
        file: "scripts/check_scripts.ts",
        message: `NOT_IN_VERIFY lists ${name}, which ${scripts[name] ? `${gateFile} already runs` : "package.json has no script for"}; remove the entry`,
      });
  return problems;
}

if (process.argv[1]?.endsWith("check_scripts.ts")) {
  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  const files = scriptFiles();
  // The merge gate is the file the verify script runs (CLAUDE.md, "Git").
  const [gateFile] = namedPaths({ verify: pkg.scripts.verify ?? "" });
  const problems = [
    ...check(pkg.scripts, files),
    ...(gateFile
      ? checkGate(pkg.scripts, gateFile, readFileSync(gateFile, "utf8"))
      : [
          {
            file: "package.json",
            message: "the verify script names no merge gate file",
          },
        ]),
  ];
  for (const p of problems) console.error(`${p.file}: ${p.message}`);
  if (problems.length) {
    console.error(`check-scripts: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(
    `check-scripts: ok (${files.length} files, ${Object.keys(pkg.scripts).length} package.json scripts, ${Object.keys(HELPERS).length} helpers, ${Object.keys(NOT_IN_VERIFY).length} check script(s) run outside verify)`,
  );
}
