// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Scans tracked and non-ignored text files, including Python, XML, CSV, config files and credential dotfiles at any depth, for private keys, API tokens (GitHub, Google, npm, JSON web tokens), password-bearing connection strings and hard-coded secret assignments; a text file over 64 MB is reported, not skipped. Prints file, line and kind of each hit and exits 1 if any are found; plainly marked examples and the captured fixture folder named in CAPTURED_FIXTURES are allowed.
 * @module scripts/scan_secrets
 * @see DE-10.6 (cited in the original script comment)
 * @remarks
 * Data handled: reads tracked and non-ignored repository text; reports only file, line number and kind of match, never the matched text.
 * Access: read-only in a Git working tree; Git-ignored local files and environment state are not read.
 */
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, relative, resolve, sep } from "node:path";

const allowedBases = [realpathSync(process.cwd()), realpathSync(tmpdir())];

/** Resolves the scan root and keeps it inside the workspace or the temp directory. */
function safeRoot(requested: string): string {
  const resolved = realpathSync(resolve(requested));
  for (const base of allowedBases)
    if (resolved === base || resolved.startsWith(base + sep)) return resolved;
  console.error(
    "Secret scan root must be inside the current workspace or temp directory.",
  );
  process.exit(2);
}
const root = safeRoot(process.argv[2] ?? ".");
const PATTERNS: [string, RegExp][] = [
  [
    "private key block",
    /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/,
  ],
  ["AWS access key id", /\bAKIA[0-9A-Z]{16}\b/],
  ["GitHub fine-grained token", /\bgithub_pat_[A-Za-z0-9_]{22,}\b/],
  ["npm access token", /\bnpm_[A-Za-z0-9]{36}\b/],
  ["Google API key", /\bAIza[0-9A-Za-z_-]{35}\b/],
  [
    "JSON web token",
    /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  ],
  [
    "bearer or API token",
    /\b(?:ghp|gho|ghs|sk|xox[abp])[-_][A-Za-z0-9_-]{20,}\b/,
  ],
  [
    "connection string with password",
    /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^:\s/]+:[^@\s]{3,}@/,
  ],
  [
    "secret assigned in a file",
    /\b(?:password|passwd|secret|api[_-]?key|token|private[_-]?key)\b["']?\s*[:=]\s*["'][A-Za-z0-9+/=_-]{16,}["']/i,
  ],
];
// Test fixtures and example values are allowed when they are plainly marked.
const ALLOW =
  /(example|placeholder|changeme|demo|dummy|test[-_ ]only|<[^<>]+>)/i;
// Captured third-party source text, kept byte for byte as evidence. Every hit there was read and is a test fixture
// (password words such as "secret" or "unused", placeholder hosts, "must-never-be-..." API keys), so the scanner skips the folder.
const CAPTURED_FIXTURES = [
  "research/rules-mining/jawnarch-axioms/source-bodies/",
];
// Hits read and confirmed as public page content in saved copies of government web pages, allowed by file and kind.
const PUBLIC_PAGE_HITS: [string, string, string][] = [
  [
    "research/sources/federal-workflow-02-ecfr-part-275.md",
    "JSON web token",
    "a sign-in link on the eCFR page whose token only carries a redirect notice",
  ],
  [
    "settings/sources/raw/va-medicaid-expansion-adults-page-2026-10-17.htm",
    "secret assigned in a file",
    "the public translation widget key in the Virginia page source",
  ],
  [
    "settings/sources/raw/va-medicaid-work-requirement-page-2026-10-17.htm",
    "secret assigned in a file",
    "the public translation widget key in the Virginia page source",
  ],
];
const TEXT =
  /\.(ts|tsx|mts|js|mjs|cjs|json|sql|sh|py|env|ya?ml|toml|md|txt|html?|xml|csv|conf|ini|cfg|properties|css|scss|patch|mmd)$/i;
// Dotfiles that hold credentials, at any depth: .env, .env.local, .npmrc.
const SECRET_FILE = /^(\.env.*|\.npmrc)$/;
// A text file larger than this is reported, not skipped, so a secret cannot hide in a big file.
const MAX_BYTES = 64 * 1024 * 1024;

const hits: string[] = [];
let files: string[];
try {
  files = execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  )
    .split("\0")
    .filter(Boolean);
} catch {
  console.error(
    "Secret scan requires a Git working tree and could not list its files.",
  );
  process.exit(2);
}
for (const name of files) {
  if (!TEXT.test(name) && !SECRET_FILE.test(basename(name))) continue;
  if (CAPTURED_FIXTURES.some((prefix) => name.startsWith(prefix))) continue;
  const p = join(root, name);
  let st;
  try {
    st = lstatSync(p);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") continue;
    throw error;
  }
  if (!st.isFile()) continue;
  if (st.size > MAX_BYTES) {
    hits.push(`${name}:0  file too large to scan (${st.size} bytes)`);
    continue;
  }
  readFileSync(p, "utf8")
    .split("\n")
    .forEach((line, i) => {
      for (const [label, re] of PATTERNS)
        if (
          re.test(line) &&
          !ALLOW.test(line) &&
          !PUBLIC_PAGE_HITS.some(
            ([file, kind]) => file === name && kind === label,
          )
        )
          hits.push(`${relative(root, p)}:${i + 1}  ${label}`);
    });
}
if (hits.length) {
  console.error(`Possible secrets found (${hits.length}):\n${hits.join("\n")}`);
  process.exit(1);
}
console.log("No secrets found.");
