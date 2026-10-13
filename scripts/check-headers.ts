// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file Checks that every source file carries the project's top matter (REUSE license lines, then @file, @module, and an @remarks block with "Data handled" and "Access"), and that it still matches the code. With --fix it adds missing license lines, corrects @module, and inserts a stub that fails the check until a person fills it in.
 * @module scripts/check-headers
 * @see docs/CONVENTIONS.md
 * @remarks
 * Data handled: reads source files only; no personal data.
 * Access: run by a developer, the commit hook, the test suite or CI from the repository root; needs read access (write access with --fix) and no credentials.
 */
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

export const ROOTS = ['src/', 'test/', 'web/src/', 'scripts/', 'tools/'];
const SKIP = ['web/src/components/ui/']; // third-party shadcn/ui code keeps its own license
const COMMENT: Record<string, string> = { ts: '//', tsx: '//', mts: '//', js: '//', mjs: '//', sql: '--', py: '#', sh: '#' };
// Built from parts so the REUSE tool does not mistake these constants for this file's own license tags.
const TAG = 'SPDX-';
const COPYRIGHT = `${TAG}FileCopyrightText: 2026 Applied Policy Systems LLC`;
const LICENSE = `${TAG}License-Identifier: LicenseRef-${'Proprietary'}`;

export type Problem = { file: string; message: string };

/** The @module a file must declare: its path below its source root, no extension. Scripts and tools keep their folder name. */
export function expectedModule(file: string): string {
  const p = file.replace(/\.[^./]+$/, '');
  for (const r of ['src/', 'test/', 'web/src/']) if (p.startsWith(r)) return p.slice(r.length);
  return p;
}

export function sourceFiles(): string[] {
  return execSync('git ls-files -co --exclude-standard', { encoding: 'utf8' }).split('\n')
    .filter((f) => f && ROOTS.some((r) => f.startsWith(r)) && !SKIP.some((s) => f.startsWith(s)) && f.split('.').pop()! in COMMENT && !f.includes('__pycache__'));
}

/** Permission ids the platform defines (config/policy/base.json), used to catch an Access line that no longer matches the code. */
function knownPermissions(): Set<string> {
  const out = new Set<string>();
  const walk = (v: unknown) => { if (typeof v === 'string') { if (/^[a-z][a-z_]*:[a-z_:]+$/.test(v)) out.add(v); } else if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') Object.values(v).forEach(walk); };
  walk(JSON.parse(readFileSync('config/policy/base.json', 'utf8')));
  return out;
}

/** The leading comment region: everything after any shebang up to the first line of code. */
function leading(text: string, c: string): string {
  const lines = text.split('\n'); const out: string[] = []; let inBlock = false;
  for (const l of lines) {
    const t = l.trim();
    if (inBlock) { out.push(l); if (t.includes('*/')) inBlock = false; continue; }
    if (t === '' || t.startsWith(c) || t.startsWith('#!')) { out.push(l); continue; }
    if (c === '//' && t.startsWith('/**')) { out.push(l); if (!t.includes('*/')) inBlock = true; continue; }
    break;
  }
  return out.join('\n');
}

export function checkFile(file: string, perms: Set<string>): Problem[] {
  const text = readFileSync(file, 'utf8'); const c = COMMENT[file.split('.').pop()!];
  const head = leading(text, c); const bad = (message: string): Problem => ({ file, message }); const out: Problem[] = [];
  if (!head.includes(`${c} ${COPYRIGHT}`) || !head.includes(`${c} ${LICENSE}`)) out.push(bad('missing the two SPDX license lines'));
  const tag = (name: string) => new RegExp(`^[ \\t]*(?:\\*|//|--|#)?[ \\t]*@${name}\\b[ \\t]*(.*)`, 'm').exec(head)?.[1]?.replace(/\*\/\s*$/, '').trim();
  const f = tag('file'); if (!f || /^TODO/i.test(f)) out.push(bad('@file is missing or still a TODO'));
  const m = tag('module'); if (m !== expectedModule(file)) out.push(bad(`@module is "${m ?? ''}", expected "${expectedModule(file)}"`));
  const data = /Data handled:\s*(\S.*)/.exec(head)?.[1]; if (!data || /^TODO/i.test(data)) out.push(bad('"Data handled:" is missing or still a TODO'));
  const access = /Access:\s*(\S.*)/.exec(head)?.[1]; if (!access || /^TODO/i.test(access)) out.push(bad('"Access:" is missing or still a TODO'));
  // A permission the code names but the header does not is a header that has gone stale.
  if (!file.startsWith('test/') && !file.startsWith('web/')) {
    const body = text.slice(head.length); const used = new Set<string>();
    for (const x of body.matchAll(/['"`]([a-z][a-z_]*:[a-z_:]+)['"`]/g)) if (perms.has(x[1])) used.add(x[1]);
    const missing = [...used].filter((p) => !head.includes(p));
    if (missing.length) out.push(bad(`the code checks ${missing.join(', ')} but Access does not mention it`));
  }
  return out;
}

export function checkHeaders(files = sourceFiles()): Problem[] {
  const perms = knownPermissions(); return files.flatMap((f) => checkFile(f, perms));
}

/** Adds what can be added mechanically. Anything that needs a person's judgment is left as a TODO that fails the check. */
function fix(file: string): void {
  const c = COMMENT[file.split('.').pop()!]; let text = readFileSync(file, 'utf8');
  const sb = text.startsWith('#!') ? text.slice(0, text.indexOf('\n') + 1) : ''; text = text.slice(sb.length);
  if (!text.includes(`${c} ${LICENSE}`)) text = `${c} ${COPYRIGHT}\n${c} ${LICENSE}\n\n${text}`;
  if (!/@file\b/.test(leading(text, c))) {
    const cut = text.indexOf('\n\n') + 2, a = text.slice(0, cut), b = text.slice(cut); // the block goes right after the license lines
    const lines = ['@file TODO: one or two plain-language sentences on what this file is for.', `@module ${expectedModule(file)}`, '@remarks', 'Data handled: TODO: personal data touched and how it is protected, or "none".', 'Access: TODO: the permission or role required, or "none - pure computation".'];
    const block = c === '//' ? `/**\n${lines.map((l) => ` * ${l}`).join('\n')}\n */\n` : `${lines.map((l) => `${c} ${l}`).join('\n')}\n`;
    text = a + block + b;
  } else text = text.replace(/^([ \t]*(?:\/\/|#|\*)[ \t]*)@module\b[ \t]*\S*/m, `$1@module ${expectedModule(file)}`); // only the tag line, never the word inside prose
  writeFileSync(file, sb + text);
}

if (process.argv[1]?.endsWith('check-headers.ts')) {
  const files = process.argv.slice(2).filter((a) => !a.startsWith('--')); const list = files.length ? files : sourceFiles();
  if (process.argv.includes('--fix')) for (const f of list) fix(f);
  const problems = checkHeaders(list);
  for (const p of problems) console.error(`${p.file}: ${p.message}`);
  console.log(problems.length ? `${problems.length} header problem(s) in ${new Set(problems.map((p) => p.file)).size} file(s). Fix the header, or run: npm run headers:fix -- <file>` : `headers ok (${list.length} files)`);
  process.exit(problems.length ? 1 : 0);
}
