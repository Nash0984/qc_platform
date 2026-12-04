// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scans tracked and non-ignored text files for private keys, API tokens, password-bearing connection strings and hard-coded secret assignments. Prints file, line and kind of each hit and exits 1 if any are found; plainly marked examples and the captured fixture folder named in CAPTURED_FIXTURES are allowed.
 * @module scripts/scan_secrets
 * @see DE-10.6 (cited in the original script comment)
 * @remarks
 * Data handled: reads tracked and non-ignored repository text; reports only file, line number and kind of match, never the matched text.
 * Access: read-only in a Git working tree; Git-ignored local files and environment state are not read.
 */
import {execFileSync} from 'node:child_process';
import {lstatSync, readFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';

const root = resolve(process.argv[2] ?? '.');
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
// Captured third-party source text, kept byte for byte as evidence. Every hit there was read and is a test fixture
// (password words such as "secret" or "unused", placeholder hosts, "must-never-be-..." API keys), so the scanner skips the folder.
const CAPTURED_FIXTURES = [
  'research/rules-mining/jawnarch-axioms/source-bodies/',
];
const TEXT = /\.(ts|tsx|js|mjs|cjs|json|sql|sh|env|ya?ml|toml|md|txt|html)$/i;

const hits: string[] = [];
let files: string[];
try {
  files = execFileSync(
    'git',
    [
      '-C',
      root,
      'ls-files',
      '--cached',
      '--others',
      '--exclude-standard',
      '-z',
    ],
    {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024},
  )
    .split('\0')
    .filter(Boolean);
} catch {
  console.error(
    'Secret scan requires a Git working tree and could not list its files.',
  );
  process.exit(2);
}
for (const name of files) {
  if (!TEXT.test(name) && !name.startsWith('.env')) continue;
  if (CAPTURED_FIXTURES.some(prefix => name.startsWith(prefix))) continue;
  const p = join(root, name);
  let st;
  try {
    st = lstatSync(p);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
    throw error;
  }
  if (!st.isFile() || st.size > 2_000_000) continue;
  readFileSync(p, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      for (const [label, re] of PATTERNS)
        if (re.test(line) && !ALLOW.test(line))
          hits.push(`${relative(root, p)}:${i + 1}  ${label}`);
    });
}
if (hits.length) {
  console.error(`Possible secrets found (${hits.length}):\n${hits.join('\n')}`);
  process.exit(1);
}
console.log('No secrets found.');
