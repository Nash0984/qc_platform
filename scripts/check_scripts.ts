// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that package.json is the one list of runnable scripts: every shell, Python, TypeScript or JavaScript file under scripts/, tools/, design/, ml_pipeline/ or analysis/ must be named by a package.json script, be imported by a file that is, or be a helper module listed in HELPERS below. Every package.json script that names a file must name one that exists.
 * @module scripts/check_scripts
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads package.json and the file list from git; no personal data.
 * Access: run by a developer, the commit hook, the test suite or CI from the repository root; needs read access and no credentials.
 */
import {execSync} from 'node:child_process';
import {existsSync, readFileSync} from 'node:fs';
import {dirname, extname, join, normalize} from 'node:path';

const SCRIPT_DIRS = [
  'scripts/',
  'tools/',
  'design/',
  'ml_pipeline/',
  'analysis/',
];
const EXTS = new Set(['.sh', '.py', '.ts', '.mts', '.js', '.mjs']);

/** Helper modules that run only when another program imports them. Each entry says who uses it. */
const HELPERS: Record<string, string> = {
  'ml_pipeline/guard.py':
    'imported by the ml-pipeline skill notebooks; copied from the skill, not run on its own',
  'analysis/qc_platform/topology_report.py':
    'loaded by analysis/qc_platform/extract_topology.py (npm run analysis:topology) through importlib',
};

type Problem = {file: string; message: string};

/** Tracked and untracked (not ignored) files under the script folders. */
export function scriptFiles(): string[] {
  return execSync('git ls-files -co --exclude-standard', {encoding: 'utf8'})
    .split('\n')
    .filter(
      f =>
        SCRIPT_DIRS.some(d => f.startsWith(d)) &&
        EXTS.has(extname(f)) &&
        existsSync(f),
    );
}

/** Repo paths named in package.json script commands, such as `tsx scripts/db_check.ts` or `bash scripts/verify.sh`. */
export function namedPaths(scripts: Record<string, string>): Set<string> {
  const out = new Set<string>();
  for (const cmd of Object.values(scripts))
    for (const m of cmd.matchAll(
      /(?:^|[\s"'=])((?:\.\/)?[\w.-]+(?:\/[\w.-]+)+\.(?:sh|py|ts|mts|js|mjs))/g,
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
      base.replace(/\.js$/, '.ts'),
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
  read: (f: string) => string = f => readFileSync(f, 'utf8'),
): Problem[] {
  const problems: Problem[] = [];
  const named = namedPaths(scripts);
  for (const p of named)
    if (!existsSync(p))
      problems.push({
        file: 'package.json',
        message: `a script names ${p}, which does not exist`,
      });
  // Walk imports outward from the named files, so a helper imported by a listed script counts as listed.
  const reached = new Set<string>([...named].filter(p => existsSync(p)));
  const queue = [...reached];
  while (queue.length) {
    const f = queue.pop() as string;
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

if (process.argv[1]?.endsWith('check_scripts.ts')) {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as {
    scripts: Record<string, string>;
  };
  const files = scriptFiles();
  const problems = check(pkg.scripts, files);
  for (const p of problems) console.error(`${p.file}: ${p.message}`);
  if (problems.length) {
    console.error(`check-scripts: ${problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(
    `check-scripts: ok (${files.length} files, ${Object.keys(pkg.scripts).length} package.json scripts, ${Object.keys(HELPERS).length} helpers)`,
  );
}
