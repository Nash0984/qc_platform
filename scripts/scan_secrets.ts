// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scans text files in the repository for secrets (private keys, cloud and API tokens, connection strings with passwords, hard-coded secret assignments) that belong in the host's secret store. Prints file, line and kind of each hit and exits 1 if any are found; plainly marked examples are allowed.
 * @module scripts/scan_secrets
 * @see DE-10.6 (cited in the original script comment)
 * @remarks
 * Data handled: reads repository files and reports only file, line number and kind of match, never the matched secret text; no personal data is stored.
 * Access: run by a developer or CI job from the command line against a folder (default: current); needs read access to the files only, with no credentials.
 */
import {readdirSync, readFileSync, statSync} from 'node:fs';
import {join, relative} from 'node:path';

const root = process.argv[2] ?? '.';
const SKIP = new Set([
  'node_modules',
  '.git',
  '.cache',
  'dist',
  'data',
  'coverage',
]);
const PATTERNS: [string, RegExp][] = [
  [
    'private key block',
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  ],
  ['AWS access key id', /\bAKIA[0-9A-Z]{16}\b/],
  [
    'bearer or API token',
    /\b(?:ghp|gho|ghs|sk|xox[abp])[-_][A-Za-z0-9_-]{20,}\b/,
  ],
  [
    'connection string with password',
    /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s]{3,}@/,
  ],
  [
    'secret assigned in a file',
    /\b(?:password|passwd|secret|api[_-]?key|token|private[_-]?key)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']/i,
  ],
];
// Test fixtures and example values are allowed when they are plainly marked.
const ALLOW =
  /(example|placeholder|changeme|demo|dummy|test[-_ ]only|<[^>]+>)/i;
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|sql|sh|env|ya?ml|toml|md|txt|html)$/i;

const hits: string[] = [];
function walk(dir: string) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const p = join(dir, name),
      st = statSync(p);
    if (st.isDirectory()) {
      walk(p);
      continue;
    }
    if ((!TEXT.test(name) && !name.startsWith('.env')) || st.size > 2_000_000)
      continue;
    readFileSync(p, 'utf8')
      .split('\n')
      .forEach((line, i) => {
        for (const [label, re] of PATTERNS)
          if (re.test(line) && !ALLOW.test(line))
            hits.push(`${relative(root, p)}:${i + 1}  ${label}`);
      });
  }
}
walk(root);
if (hits.length) {
  console.error(`Possible secrets found (${hits.length}):\n${hits.join('\n')}`);
  process.exit(1);
}
console.log('No secrets found.');
